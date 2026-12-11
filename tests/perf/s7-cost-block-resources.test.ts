/**
 * W16 §7 成本计量补充样本（C-PERF-01…04）。
 *
 * 只加计量：不引入任何性能上限阈值，不改业务实现、测量配置或既有 S7 证据文件。
 * 口径与 `tests/perf/block-resources.test.ts` 保持一致：
 * - 合成夹具走 `syntheticFixture` / `buildFixture`（`tests/support/block-build-fixture.ts`）；
 * - 资源闭包读真实 `main build` 产物 manifest v2 的 `pages[].resources` 与 `resources[]`；
 * - 每条资源按磁盘字节与 sha256 对账，`usedBy` 必须含本页 id；
 * - 请求数口径 = 按页资源闭包 + 1 个 HTML 文档；
 * - 机器信息取 `node:os` 与 `process.version`。
 *
 * 每个 `it` 只打一行 `S7_COST_BLOCK_RESOURCES {...}` 机读 JSON。
 *
 * 字体口径：生产构建的 manifest 不含 font 资源，官方模板库九个家族也没有字体文件；
 * **生产字体缺失，字形闭包 blocked；本文件不含测试字体**（测试字体只在
 * `block-resources.test.ts` 的 enhanced 构建里证明机制，不在本文件复用）。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { cpus, platform, release, totalmem } from 'node:os';
import { extname, join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { beforeAll, describe, expect, it } from 'vitest';

import { SiteManifestV2Schema } from '../../packages/core-schema/src/index.js';
import type { SiteManifestV2 } from '../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../packages/media/src/index.js';
import { readPageDocuments } from '../../packages/project-io/src/index.js';
import { main } from '../../packages/skill-cli/src/main.js';
import { createUlid } from '../../packages/skill-cli/src/ulid.js';
import {
  buildFixture,
  S5_PAGE,
  S5_WORK,
  savePage,
  syntheticFixture,
} from '../support/block-build-fixture.js';
import { makeDeps } from '../unit/skill-cli/helpers.js';

/** C-PERF-01 的三档实例数；C-PERF-03 取 3 与 9 两档做增量。 */
const TIERS = [1, 3, 9] as const;
/** C-PERF-02 的重复档：3 实例（与合成夹具默认档一致），构建 5 次。 */
const REPEAT_INSTANCES = 3;
const REPEATS = 5;
const SAMPLE_MS = 50;
const TEMPLATES = join(process.cwd(), 'tests/fixtures/legacy-test-templates');
const FONT_EXTENSIONS = new Set(['.woff', '.woff2', '.ttf', '.otf']);
/** `S5_INSTANCES` 的合法 ULID 前 25 位；末位补序号即 26 位合法实例 id。 */
const INSTANCE_PREFIX = '01JD8Q2W3X4Y5Z6A7B8C9D0F0';

const MACHINE = {
  platform: platform() + ' ' + release(),
  cpuModel: cpus()[0]?.model ?? 'unknown',
  cpus: cpus().length,
  memBytes: totalmem(),
  node: process.version,
};

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** 中位数 / 极差（max−min）/ MAD（中位数绝对偏差），全部只记录、不设上限。 */
function spread(values: readonly number[]): { median: number; range: number; mad: number } {
  if (values.length === 0) return { median: 0, range: 0, mad: 0 };
  const centre = median(values);
  return {
    median: round(centre),
    range: round(Math.max(...values) - Math.min(...values)),
    mad: round(median(values.map((value) => Math.abs(value - centre)))),
  };
}

function startRssSampler(): () => number {
  let peak = 0;
  const timer = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage().rss);
  }, SAMPLE_MS);
  return () => {
    clearInterval(timer);
    return round(peak / 1024 / 1024);
  };
}

interface BuildRecord {
  readonly instances: number;
  readonly buildMs: number;
  readonly rssPeakMb: number;
  readonly manifest: SiteManifestV2;
  readonly distRoot: string;
  readonly pagePath: string;
  readonly htmlBytes: number;
}

async function measureBuild(
  root: string,
  instances: number,
  invoke: (root: string) => Promise<void>,
): Promise<BuildRecord> {
  const stopSampler = startRssSampler();
  const start = performance.now();
  await invoke(root);
  const buildMs = performance.now() - start;
  const rssPeakMb = stopSampler();
  const distRoot = join(root, 'dist');
  const manifest = SiteManifestV2Schema.parse(
    JSON.parse(readFileSync(join(distRoot, 'zh-CN', 'site-manifest.json'), 'utf8')) as unknown,
  );
  const page = manifest.pages.find((item) => item.id === S5_PAGE);
  if (page === undefined) throw new Error('S5_PAGE missing in manifest');
  const htmlBytes = readFileSync(join(distRoot, 'zh-CN', page.path)).byteLength;
  return {
    instances,
    buildMs: round(buildMs),
    rssPeakMb,
    manifest,
    distRoot,
    pagePath: page.path,
    htmlBytes,
  };
}

/**
 * 与 `buildFixture` 同一条 `main(['build', …])` 路径，唯一差别是 `newId` 用生产 ULID 生成器。
 *
 * 为什么 C-PERF-02 需要这一层：`makeDeps` 注入的 `newId` 是「每次 makeDeps 从 0 开始数」
 * 的确定性计数器，`buildFixture` 连续调用会得到同一个 buildId，无法验证「每次构建的身份
 * 不同」。这里只替换 buildId 的来源，构建口径（命令、参数、产物、测量点）不变。
 */
async function buildWithFreshBuildId(root: string): Promise<void> {
  const { deps, out, err } = makeDeps(root, { newId: createUlid });
  const code = await main(['build', '--root', root, '--no-commit'], deps);
  if (code !== 0) throw new Error(out.join('') + err.join(''));
}

/** 实例 id：合法 ULID（26 位，末位 1–9）。 */
function instanceId(index: number): string {
  return INSTANCE_PREFIX + String(index + 1);
}

/** 把 `syntheticFixture` 的 3 实例改写为 N 个实例（不动 support 文件）。 */
async function prepareRoot(name: string, count: number): Promise<string> {
  const root = await syntheticFixture(name);
  const document = (await readPageDocuments(root)).find((page) => page.value.id === S5_PAGE);
  if (document?.kind !== 'v2') throw new Error('v2 page missing');
  const blocks = Array.from({ length: count }, (_, index) => ({
    source: 'design' as const,
    instanceId: instanceId(index),
    blockId: 's5-synthetic',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: { content: { type: 'works' as const, workIds: [S5_WORK] } },
  }));
  await savePage(root, { ...document.value, layout: { ...document.value.layout, blocks } });
  return root;
}

interface KindBucket {
  files: number;
  bytes: number;
}

interface PageClosure {
  readonly id: string;
  readonly path: string;
  readonly blocks: number;
  readonly resources: number;
  readonly requests: number;
  readonly htmlBytes: number;
  readonly byKind: Record<string, KindBucket>;
}

/**
 * 按页闭包对账（C-PERF-01 的核心断言，C-PERF-03 复用同一口径）：
 * 无重复路径、每个资源 bytes/sha256 与磁盘一致、usedBy 含本页 id、请求数 = 闭包 + 1。
 * 只断言一致性，不断言任何大小或数量上限。
 */
function closureOf(record: BuildRecord): PageClosure {
  const localeRoot = join(record.distRoot, 'zh-CN');
  const siteResources = new Map(record.manifest.resources.map((item) => [item.path, item]));
  expect(siteResources.size).toBe(record.manifest.resources.length);

  const page = record.manifest.pages.find((item) => item.id === S5_PAGE);
  if (page === undefined) throw new Error('S5_PAGE missing in manifest');
  expect(page.blocks.length).toBe(record.instances);
  expect(new Set(page.blocks.map((block) => block.instanceId)).size).toBe(record.instances);

  const html = readFileSync(join(localeRoot, page.path));
  expect(html.byteLength).toBe(page.bytes);
  expect(sha256Hex(html)).toBe(page.sha256);

  const unique = new Set(page.resources);
  expect(unique.size).toBe(page.resources.length);

  const byKind: Record<string, KindBucket> = {};
  for (const path of page.resources) {
    const resource = siteResources.get(path);
    if (resource === undefined) throw new Error(page.path + ' 引用了未登记资源 ' + path);
    const bytes = readFileSync(join(localeRoot, path));
    expect(bytes.byteLength, path + ' 字节与 manifest 不一致').toBe(resource.bytes);
    expect(sha256Hex(bytes), path + ' sha256 与 manifest 不一致').toBe(resource.sha256);
    expect(resource.usedBy, path + ' usedBy 未含本页').toContain(page.id);
    const bucket = (byKind[resource.kind] ??= { files: 0, bytes: 0 });
    bucket.files += 1;
    bucket.bytes += resource.bytes;
  }

  return {
    id: page.id,
    path: page.path,
    blocks: page.blocks.length,
    resources: page.resources.length,
    requests: page.resources.length + 1,
    htmlBytes: page.bytes,
    byKind,
  };
}

/** 本页闭包里的 style 资源路径（排序后便于两档直接比较集合）。 */
function stylePaths(record: BuildRecord): string[] {
  const page = record.manifest.pages.find((item) => item.id === S5_PAGE);
  if (page === undefined) throw new Error('S5_PAGE missing in manifest');
  const siteResources = new Map(record.manifest.resources.map((item) => [item.path, item]));
  return page.resources
    .filter((path) => siteResources.get(path)?.kind === 'style')
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

function bytesOf(record: BuildRecord, paths: readonly string[]): number {
  const siteResources = new Map(record.manifest.resources.map((item) => [item.path, item]));
  return paths.reduce((sum, path) => sum + (siteResources.get(path)?.bytes ?? 0), 0);
}

interface CssFileDigest {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

/**
 * 本页闭包里的 style 资源按磁盘对账（C-PERF-03 沿用 C-PERF-01 口径）：
 * 路径无重复、每个路径的 bytes/sha256 与 manifest 一致。只记录，不设数量上限。
 */
function cssDigests(record: BuildRecord): CssFileDigest[] {
  const localeRoot = join(record.distRoot, 'zh-CN');
  const siteResources = new Map(record.manifest.resources.map((item) => [item.path, item]));
  const digests = stylePaths(record).map((path) => {
    const resource = siteResources.get(path);
    if (resource === undefined) throw new Error('未登记的 CSS 资源 ' + path);
    const bytes = readFileSync(join(localeRoot, path));
    expect(bytes.byteLength, path + ' 字节与 manifest 不一致').toBe(resource.bytes);
    expect(sha256Hex(bytes), path + ' sha256 与 manifest 不一致').toBe(resource.sha256);
    return { path, bytes: resource.bytes, sha256: resource.sha256 };
  });
  expect(new Set(digests.map((item) => item.path)).size).toBe(digests.length);
  return digests;
}

/** 内容哈希 → 同一内容的路径分组（记录「同一内容被几个路径各存一份」）。 */
function contentGroups(
  digests: readonly CssFileDigest[],
): Array<{ contentHash: string; paths: string[] }> {
  const groups = new Map<string, string[]>();
  for (const digest of digests) {
    const paths = groups.get(digest.sha256);
    if (paths === undefined) groups.set(digest.sha256, [digest.path]);
    else paths.push(digest.path);
  }
  return [...groups.entries()]
    .map(([contentHash, paths]) => ({ contentHash, paths }))
    .sort((left, right) =>
      left.contentHash < right.contentHash ? -1 : left.contentHash > right.contentHash ? 1 : 0,
    );
}

/** 官方模板库每个家族的字体文件数（复用 readdirSync 统计，不读真实字体内容）。 */
function scanTemplateFonts(): Array<{ family: string; files: number; fontFiles: number }> {
  const families: Array<{ family: string; files: number; fontFiles: number }> = [];
  for (const entry of readdirSync(TEMPLATES, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    let files = 0;
    let fontFiles = 0;
    const walk = (dir: string): void => {
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        const target = join(dir, item.name);
        if (item.isDirectory()) {
          walk(target);
          continue;
        }
        if (!item.isFile()) continue;
        files += 1;
        if (FONT_EXTENSIONS.has(extname(item.name).toLowerCase())) fontFiles += 1;
      }
    };
    walk(join(TEMPLATES, entry.name));
    families.push({ family: entry.name, files, fontFiles });
  }
  return families;
}

const tiers: BuildRecord[] = [];
const repeats: BuildRecord[] = [];

describe('W16 §7 成本计量补充：块实例规模 / 重复测量 / 字体缺席', () => {
  beforeAll(async () => {
    for (const instances of TIERS) {
      const root = await prepareRoot('s7-cost-block-res-' + String(instances), instances);
      tiers.push(await measureBuild(root, instances, buildFixture));
    }
    for (let run = 0; run < REPEATS; run += 1) {
      const root = await prepareRoot('s7-cost-block-repeat-' + String(run), REPEAT_INSTANCES);
      repeats.push(await measureBuild(root, REPEAT_INSTANCES, buildWithFreshBuildId));
    }
  }, 600_000);

  it('C-PERF-01 多实例页按页闭包：1/3/9 实例无重复路径、字节与 sha256 对账、usedBy、请求数', () => {
    expect(tiers.map((record) => record.instances)).toEqual([...TIERS]);
    for (const record of tiers) {
      expect(record.buildMs).toBeGreaterThan(0);
      expect(record.manifest.schemaVersion).toBe(2);
      expect(record.manifest.renderContractVersion).toBe(3);
      expect(record.manifest.purpose).toBe('production');
    }
    const closures = tiers.map((record) => closureOf(record));

    console.log(
      'S7_COST_BLOCK_RESOURCES ' +
        JSON.stringify({
          id: 'C-PERF-01',
          machine: MACHINE,
          instances: [...TIERS],
          runs: tiers.map((record) => ({
            instances: record.instances,
            buildMs: record.buildMs,
            rssPeakMb: record.rssPeakMb,
            buildId: record.manifest.buildId,
            purpose: record.manifest.purpose,
          })),
          median: null,
          range: null,
          mad: null,
          perPage: closures,
          fontAbsence: null,
          notes: {
            requestRule: 'requests = resources.length + 1（闭包 + HTML 文档）',
            thresholds: '不设任何上限阈值，只记录原值',
          },
        }),
    );
  });

  it('C-PERF-02 重复测量与离散度：3 实例构建 5 次（时延 / RSS 峰值 / 页面字节，buildId 每次不同）', () => {
    expect(repeats).toHaveLength(REPEATS);
    for (const record of repeats) {
      expect(record.buildMs).toBeGreaterThan(0);
      expect(record.rssPeakMb).toBeGreaterThan(0);
      expect(record.htmlBytes).toBeGreaterThan(0);
      expect(record.manifest.purpose).toBe('production');
      expect(record.manifest.buildId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/u);
    }
    const buildIds = repeats.map((record) => record.manifest.buildId);
    expect(new Set(buildIds).size).toBe(REPEATS);

    const buildMs = spread(repeats.map((record) => record.buildMs));
    const rssPeakMb = spread(repeats.map((record) => record.rssPeakMb));
    const htmlBytes = spread(repeats.map((record) => record.htmlBytes));

    console.log(
      'S7_COST_BLOCK_RESOURCES ' +
        JSON.stringify({
          id: 'C-PERF-02',
          machine: MACHINE,
          instances: [REPEAT_INSTANCES],
          runs: repeats.map((record) => ({
            buildMs: record.buildMs,
            rssPeakMb: record.rssPeakMb,
            htmlBytes: record.htmlBytes,
            buildId: record.manifest.buildId,
          })),
          median: {
            buildMs: buildMs.median,
            rssPeakMb: rssPeakMb.median,
            htmlBytes: htmlBytes.median,
          },
          range: { buildMs: buildMs.range, rssPeakMb: rssPeakMb.range, htmlBytes: htmlBytes.range },
          mad: { buildMs: buildMs.mad, rssPeakMb: rssPeakMb.mad, htmlBytes: htmlBytes.mad },
          perPage: [
            { pagePath: repeats[0]?.pagePath ?? '', htmlBytes: repeats[0]?.htmlBytes ?? 0 },
          ],
          fontAbsence: null,
          notes: {
            repeats: REPEATS,
            buildId:
              '该 5 次用生产 createUlid 注入 newId；buildFixture 默认的确定性 newId 会让 buildId 重复',
            thresholds: '不断言任何性能上限，只记录中位数 / 极差 / MAD',
          },
        }),
    );
  });

  it('C-PERF-03 实例增量字节：9 实例相对 3 实例的 CSS 字节 / 资源数 / 请求数增量，CSS 文件随实例子域化增长', () => {
    const three = tiers.find((record) => record.instances === 3);
    const nine = tiers.find((record) => record.instances === 9);
    if (three === undefined || nine === undefined) throw new Error('3/9 实例档缺失');

    const threeClosure = closureOf(three);
    const nineClosure = closureOf(nine);
    const cssThree = cssDigests(three);
    const cssNine = cssDigests(nine);
    // 结构性结论：块适配按实例子域化 CSS（作用域类名/变量带 instanceId），
    // 实例数增加时 CSS 文件随之增加，两档路径集合不可能相等（首轮假设已被实测推翻）。
    expect(cssNine.length).toBeGreaterThanOrEqual(cssThree.length);
    expect(cssNine.length).toBeGreaterThan(3);

    // 以下集合关系/内容哈希分组都是计量观察（观察项，非缺陷判定），
    // 不据此断言去重率或提优化建议。
    const cssThreePaths = new Set(cssThree.map((item) => item.path));
    const cssNinePaths = new Set(cssNine.map((item) => item.path));
    const sharedCss = cssThree
      .filter((item) => cssNinePaths.has(item.path))
      .map((item) => item.path);
    const extraCss = cssNine
      .filter((item) => !cssThreePaths.has(item.path))
      .map((item) => item.path);
    const threeIsSubsetOfNine = sharedCss.length === cssThree.length;

    const threeGroups = contentGroups(cssThree);
    const nineGroups = contentGroups(cssNine);
    const groupSummary = (groups: Array<{ contentHash: string; paths: string[] }>) =>
      groups.map((group) => ({
        contentHash: group.contentHash,
        paths: group.paths.length,
        pathList: group.paths,
      }));
    const duplicateContentCss = {
      three: groupSummary(threeGroups.filter((group) => group.paths.length > 1)),
      nine: groupSummary(nineGroups.filter((group) => group.paths.length > 1)),
    };

    const cssBytesThree = bytesOf(
      three,
      cssThree.map((item) => item.path),
    );
    const cssBytesNine = bytesOf(
      nine,
      cssNine.map((item) => item.path),
    );
    const delta = {
      cssBytes: round(cssBytesNine - cssBytesThree),
      resources: nineClosure.resources - threeClosure.resources,
      requests: nineClosure.requests - threeClosure.requests,
    };

    console.log(
      'S7_COST_BLOCK_RESOURCES ' +
        JSON.stringify({
          id: 'C-PERF-03',
          machine: MACHINE,
          instances: [3, 9],
          runs: [three, nine].map((record) => ({
            instances: record.instances,
            buildMs: record.buildMs,
            rssPeakMb: record.rssPeakMb,
            buildId: record.manifest.buildId,
          })),
          median: null,
          range: null,
          mad: null,
          perPage: { three: threeClosure, nine: nineClosure },
          fontAbsence: null,
          incremental: {
            cssBytes: { three: cssBytesThree, nine: cssBytesNine, delta: delta.cssBytes },
            resources: {
              three: threeClosure.resources,
              nine: nineClosure.resources,
              delta: delta.resources,
            },
            requests: {
              three: threeClosure.requests,
              nine: nineClosure.requests,
              delta: delta.requests,
            },
            css: {
              files: { three: cssThree.length, nine: cssNine.length },
              uniqueContentHashes: { three: threeGroups.length, nine: nineGroups.length },
              contentHashGroups: {
                three: groupSummary(threeGroups),
                nine: groupSummary(nineGroups),
              },
              sharedPaths: sharedCss,
              extraPaths: extraCss,
              threeIsSubsetOfNine,
              duplicateContentCss,
            },
          },
          notes: {
            cssPaths:
              '观察项，非缺陷判定：块适配按实例子域化 CSS（作用域类名/变量带 instanceId），实例数增加时 CSS 文件按实例增长；同一内容哈希被多个实例各存一份的情况见 duplicateContentCss，仅记录',
            thresholds: '不设任何上限阈值，只记录原值',
          },
        }),
    );
  });

  it('C-PERF-04 字体如实缺席：production manifest 0 个 font，模板库九个家族 0 个字体文件', () => {
    const record = tiers.find((item) => item.instances === REPEAT_INSTANCES);
    if (record === undefined) throw new Error('3 实例档缺失');
    expect(record.manifest.purpose).toBe('production');

    const fontResources = record.manifest.resources.filter((item) => item.kind === 'font');
    expect(fontResources).toHaveLength(0);

    const families = scanTemplateFonts();
    expect(families).toHaveLength(9);
    for (const family of families) {
      expect(family.fontFiles, family.family + ' 含字体文件').toBe(0);
    }
    const templateFontFiles = families.reduce((sum, family) => sum + family.fontFiles, 0);
    expect(templateFontFiles).toBe(0);

    console.log(
      'S7_COST_BLOCK_RESOURCES ' +
        JSON.stringify({
          id: 'C-PERF-04',
          machine: MACHINE,
          instances: [...TIERS],
          runs: tiers.map((item) => ({
            instances: item.instances,
            buildId: item.manifest.buildId,
            fontResources: item.manifest.resources.filter((resource) => resource.kind === 'font')
              .length,
          })),
          median: null,
          range: null,
          mad: null,
          perPage: null,
          fontAbsence: {
            productionFontResources: fontResources.length,
            templateFamilies: families.length,
            templateFontFiles,
            perFamily: families,
            statement: '生产字体缺失，字形闭包 blocked；本文件不含测试字体',
          },
        }),
    );
  });
});
