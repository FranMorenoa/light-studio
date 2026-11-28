/**
 * skill-cli 测试的公共脚手架。
 *
 * 三条约定：
 * 1. 一切都落在 `tests/.tmp/skill-cli/**`（仓库根 `.gitignore` 已忽略 `tests/.tmp`），
 *    绝不在真实用户目录里写东西；
 * 2. 时钟与 id 都注入，测试里不出现「今天」或随机 ULID；
 * 3. 断言的是**契约**（退出码、信封字段、盘上有没有这个文件），不是实现细节。
 */

import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll } from 'vitest';

import type { KernelDeps } from '../../../packages/skill-cli/src/index.js';
import { makeOutsideRepoDir } from '../../support/scene.js';
import { setupFamily } from '../templates/block-helpers.js';

export const REPO_ROOT = process.cwd();
export const MINIMAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'minimal');
export const TYPICAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
export const BUILTIN_TEMPLATES = join(REPO_ROOT, 'apps', 'site-runtime', 'templates');

/** 固定的时钟：契约里 `builtAt`/`checkedAt` 只作展示，测试不依赖真实时间。 */
export const FIXED_NOW = new Date('2026-10-18T00:00:00.000Z');

/** 造一套可观测的 `KernelDeps`；`overrides` 只覆盖测试关心的项。 */
export function makeDeps(
  cwd: string,
  overrides: Partial<KernelDeps> = {},
): { deps: KernelDeps; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  let counter = 0;

  const deps: KernelDeps = {
    version: '0.0.0-test',
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(counter).padStart(2, '0')}F`.slice(0, 26);
    },
    env: {},
    cwd,
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    ...overrides,
  };
  return { deps, out, err };
}

/** 测试用风格族：范围受控、来源可查（真实 family.json + 真实摘要）。 */
export interface TestStyleFamily {
  readonly root: string;
  readonly id: string;
  readonly version: string;
  readonly digest: string;
  cleanup(): Promise<void>;
}

/**
 * 造一个 approved 的临时风格族，供 `init` 写 `site.styleFamily`。
 *
 * 不用仓库里的 `black-gold`：它当前是 `quarantined`，测试要断言的是「引用必须来自
 * 真实清单」，不是某一个生产族的具体状态。`setupFamily` 会按族清单内容重算 digest，
 * 所以这里拿到的 id/version/digest 都是可核对的真值。
 */
export async function setupApprovedFamily(): Promise<TestStyleFamily> {
  const setup = await setupFamily({
    family: (manifest) => {
      manifest.provenance.status = 'approved';
    },
  });
  return {
    root: setup.root,
    id: setup.family.id,
    version: setup.family.version,
    digest: setup.family.digest,
    cleanup: () => setup.cleanup(),
  };
}

/**
 * 造一个 `quarantined` 的临时风格族（默认状态，清单与 digest 都是真的）。
 *
 * 用来证明「没有 approved 时 init 不得退回隔离族」：它可被加载，但不在现行准入内，
 * 新建必须拒绝，而不是把它写进 `site.styleFamily`。
 */
export async function setupQuarantinedFamily(): Promise<TestStyleFamily> {
  const setup = await setupFamily();
  return {
    root: setup.root,
    id: setup.family.id,
    version: setup.family.version,
    digest: setup.family.digest,
    cleanup: () => setup.cleanup(),
  };
}

/** `freshDir` 建过的仓外目录；用例没删干净的，由文件级钩子兜底。 */
const freshDirs = new Set<string>();

// e2e 的夹具脚本经 Vite SSR 载入本文件（没有 vitest 套件上下文），此时 afterAll 会抛；
// 只在该场景下跳过钩子注册，vitest 内的清理语义不变。
try {
  afterAll(async () => {
    for (const dir of [...freshDirs]) {
      try {
        await rm(dir, { recursive: true, force: true });
      } catch {
        // 仓外唯一根，下一轮不会复用；本轮不把清理失败变成测试失败。
      }
      freshDirs.delete(dir);
    }
  });
} catch {
  // 非 vitest 上下文：无套件可挂，仅供夹具生成使用。
}

/**
 * Windows 上句柄释放有延迟，删目录要带重试（同 `tests/fixtures/git-service/helpers.ts`）。
 *
 * r112：临时目录改到系统临时目录下的唯一根（`psb-tests/skill-cli-<name>-*`），
 * 不再使用固定 `tests/.tmp/skill-cli/<name>`。两套测试/两次运行共用固定名会互相删除。
 */
export async function freshDir(name: string): Promise<string> {
  const dir = await makeOutsideRepoDir(`skill-cli-${name}`);
  freshDirs.add(dir);
  return dir;
}

/**
 * 把 `tests/fixtures/minimal` 复制到一个临时项目根。
 *
 * 逐项复制而不是 `cp(MINIMAL_FIXTURE, dir)`：`fs.cp` 在目标目录已存在时会把**源目录
 * 本身**放进去（变成 `dir/minimal/project.json`），项目根就凭空多了一层，所有命令都会
 * 判成 `not-a-project`。
 */
export async function copyMinimalFixture(name: string): Promise<string> {
  const dir = await freshDir(name);
  for (const entry of await readdir(MINIMAL_FIXTURE)) {
    await cp(join(MINIMAL_FIXTURE, entry), join(dir, entry), { recursive: true });
  }
  return dir;
}

/** 把 `tests/fixtures/typical`（零诊断、多页多作品带图）复制到临时项目根。 */
export async function copyTypicalFixture(name: string): Promise<string> {
  const dir = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(dir, entry), { recursive: true });
  }
  return dir;
}

// —— v2 板块站夹具（ADR-0085 导出批；与 m1-site 同形状的最小合法 v2）——

/** 唯一页面 ULID（zId 正则排除 I/L/O/U；23 字符基 + 3 个 0 = 26，实测正则通过）。 */
export const V2_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0000';
export const V2_ADDRESS = 'export-page';
export const V2_LOCALE = 'zh';

/**
 * 造一个最小合法 v2 板块站：`project.json`（schemaVersion=2，受控 styleFamily 引用）
 * + 一个空 blocks 的 v2 页面 + 空素材索引。无 design 块 → `loadBlockSource` 不需要
 * 受控族环境变量，导出/构建测试可直接驱动。
 */
export async function createV2Site(name: string): Promise<string> {
  const dir = await freshDir(name);
  await mkdir(join(dir, 'content', 'pages'), { recursive: true });
  await writeFile(
    join(dir, 'project.json'),
    JSON.stringify(
      {
        schemaVersion: 2,
        addresses: { [V2_LOCALE]: { [V2_PAGE_ID]: V2_ADDRESS } },
        navigation: [],
        settings: { params: { enabled: true } },
        site: {
          author: '',
          basePath: '',
          favicon: null,
          footer: {},
          locales: [V2_LOCALE],
          name: '导出测试站',
          sourceLocale: V2_LOCALE,
          styleFamily: { digest: 'ab'.repeat(32), id: 'test-family', version: '1.0.0' },
        },
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );
  await writeFile(
    join(dir, 'content', 'pages', `${V2_PAGE_ID}.md`),
    [
      '---',
      `id: ${V2_PAGE_ID}`,
      'kind: gallery',
      'parentId: null',
      'title: 导出测试页',
      'intro:',
      `  ${V2_LOCALE}: ""`,
      'inNavigation: false',
      'order: 0',
      'withdrawn: false',
      'layout:',
      '  mode: blocks',
      '  blocks: []',
      '  chrome:',
      '    navigation: neutral',
      '    footer: neutral',
      '---',
      '',
      '导出测试页正文。',
      '',
    ].join('\n'),
    'utf8',
  );
  await writeFile(join(dir, 'content', 'assets.json'), '[]', 'utf8');
  await writeFile(join(dir, 'content', 'collections.json'), '[]', 'utf8');
  return dir;
}

/**
 * 给 v2 站手摆**正式 dist**：manifest 指纹走 `planBlockLocale` 内存重算（与构建
 * 同一账本口径——manifest.sourceFingerprints 是页依赖账本投影，不是 loadBlockSource
 * 全量 sourceFiles 投影，ADR-0085 导出新鲜度的比对基准）。
 *
 * @param toolVersion 必须与被测入口的 `ctx.deps.version` 一致（renderer 指纹折叠它）。
 */
export async function writeFormalDist(
  root: string,
  toolVersion: string,
  locale: string = V2_LOCALE,
): Promise<void> {
  const { loadBlockSource } = await import('../../../packages/skill-cli/src/block-source.js');
  const { loadBlockHistory, planBlockLocale } =
    await import('../../../packages/skill-cli/src/commands/block-build.js');
  const { main } = await import('../../../packages/skill-cli/src/main.js');
  const loaded = await loadBlockSource(root, { toolVersion });
  if (!loaded.ok) {
    throw new Error(`writeFormalDist: loadBlockSource 失败 ${JSON.stringify(loaded.failure)}`);
  }
  const history = await loadBlockHistory(root);
  const made = makeDeps(root);
  const planned = planBlockLocale(
    { cwd: root, deps: made.deps, json: true },
    {
      snapshot: loaded.snapshot,
      bundles: loaded.bundles,
      locale,
      buildId: '01JD8Q2W3X4Y5Z6A7B8C9DEXP0',
      purpose: 'production',
      verifySourceSnapshot: () => Promise.resolve(true),
      history,
    },
  );
  if (!planned.ok) {
    throw new Error(`writeFormalDist: planBlockLocale 失败 ${JSON.stringify(planned.failure)}`);
  }
  await mkdir(join(root, 'dist', locale), { recursive: true });
  // 盘面与清单自证一致（真实构建形态）：manifest.pages[].sha256 是计划渲染字节的
  // 摘要（finalizeBlockManifest 在 plan 阶段回填），产物文件按清单逐页落盘——
  // 导出的清单逐项核对（closure-1 缺口1）会核对 pages[].path/sha256，夹具必须
  // 像真实构建一样「盘面字节 = 清单声明」。
  type FixturePage = { path: string; address: string; bytes: number; sha256: string };
  type FixtureFile = { path: string; bytes: number; sha256: string };
  // planBlockLocale 的 value 类型是宽松 any；这里的双重断言只为把夹具操作收窄到
  // 已知形状（pages[].path/address 必有，bytes/sha256 由本循环回填），不改变其来源。
  // 指纹口径与构建同一算法（对原始字节求 SHA-256，@psb/media sha256Hex 同式）。
  const manifest = planned.value as {
    manifest: {
      pages: FixturePage[];
      resources: FixtureFile[];
      assets: { files: FixtureFile[] }[];
    };
  };
  const pages: FixturePage[] = manifest.manifest.pages;
  for (const page of pages) {
    const html = `<!doctype html><html><body>export-fixture ${page.address}</body></html>`;
    const bytes = Buffer.from(html, 'utf8');
    page.bytes = bytes.byteLength;
    page.sha256 = createHash('sha256').update(bytes).digest('hex');
    await mkdir(join(root, 'dist', locale, page.path, '..'), { recursive: true });
    await writeFile(join(root, 'dist', locale, ...page.path.split('/')), html, 'utf8');
  }
  // resources[] 与 assets[].files[] 同为清单自证条目：按「自定内容 + 回填清单」落盘，
  // 使盘面字节 = 清单声明（导出的清单逐项核对会核对全部三组声明）。
  const declaredFiles: FixtureFile[] = [
    ...manifest.manifest.resources,
    ...manifest.manifest.assets.flatMap((asset) => asset.files),
  ];
  for (const file of declaredFiles) {
    const body = `fixture-bytes:${file.path}`;
    const bytes = Buffer.from(body, 'utf8');
    file.bytes = bytes.byteLength;
    file.sha256 = createHash('sha256').update(bytes).digest('hex');
    await mkdir(join(root, 'dist', locale, file.path, '..'), { recursive: true });
    await writeFile(join(root, 'dist', locale, ...file.path.split('/')), bytes);
  }
  await writeFile(
    join(root, 'dist', locale, 'site-manifest.json'),
    JSON.stringify(manifest.manifest),
    'utf8',
  );
  await writeFile(
    join(root, 'dist', locale, 'index.html'),
    '<!doctype html><html><body>export-fixture</body></html>',
    'utf8',
  );
  void main;
}

/** 测试结束时清干净；失败也清（`afterEach` 里调用）。 */
export async function removeDir(dir: string): Promise<void> {
  if (existsSync(dir)) {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
}
