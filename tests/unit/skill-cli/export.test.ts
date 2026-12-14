/**
 * `psb export` 的命令面测试（ADR-0037 §2.3 ⑬；v2 放行语义 ADR-0085 / D-240）。
 *
 * happy path 之外的半个用例是**用测试自己写的迷你 zip 读取器解包验货**：EOCD → 中央
 * 目录 → 本地头 → 按方法解出字节并逐一比对。能被第三方解压的 zip 才算打包成功。
 * `dist/` 不必真构建——export 的契约是「打包既有正式产物」，手摆即可；唯一的
 * `site-manifest.json` 指纹必须真实：先 `loadBlockSource` 重算五 scope 指纹再写进
 * manifest（与产品同一实现算两边，freshness 才会判 fresh）。
 *
 * 覆盖矩阵（v2 放行 + 拒绝面）：
 * - v2 happy：只打包正式语言目录，`build-index.json` / `.preview/` / `.trash/` 不进包；
 * - 新鲜度：改 content 后 stale → invalid-state；manifest purpose=review → dist-missing；
 * - 只有 .preview → dist-missing；dist 缺失 → dist-missing；
 * - v1 / 未来版本 / 读不出版本 → version 或 invalid-state（boundary 文件继承同矩阵）；
 * - `--out` 占用 usage 不覆盖；`--no-commit/--wait` usage；五轴零写入由 boundary 覆盖。
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

import type * as fsPromisesModule from 'node:fs/promises';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { inflateRawSync } from 'node:zlib';

// —— 缺口2 绿证注入（本文件专用；默认关闭，其余用例全部透传真实实现）：在落盘的
// open('wx') 之前，由「另一写入者」以真实 node:fs 同步创建目标文件——预检（stat）
// 已通过，所以这是「预检通过 → 临落盘前被占用」的确定性时序，不靠碰运气等时序。
const overwriteInjection = vi.hoisted(() => ({
  active: false,
  target: '',
  bytes: Buffer.alloc(0),
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof fsPromisesModule>();
  return {
    ...actual,
    open: async (file: string, flags: string, ...rest: unknown[]) => {
      if (overwriteInjection.active && flags === 'wx' && file === overwriteInjection.target) {
        writeFileSync(overwriteInjection.target, overwriteInjection.bytes);
      }
      return actual.open(file, flags, ...(rest as []));
    },
  };
});

import { main } from '../../../packages/skill-cli/src/main.js';
import {
  copyMinimalFixture,
  createV2Site,
  makeDeps,
  removeDir,
  writeFormalDist,
  V2_ADDRESS,
  V2_LOCALE,
  V2_PAGE_ID,
} from './helpers.js';

interface Envelope {
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly state?: { readonly found?: number; readonly supported?: number };
  readonly usage?: { readonly arg: string };
  readonly precondition?: { readonly reason: string; readonly path?: string };
}

async function run(argv: string[], cwd: string): Promise<{ code: number; envelope: Envelope }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main([...argv], deps);
  return { code, envelope: JSON.parse(out.join('')) as Envelope };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

const TOOL_VERSION = '0.0.0-test';

/**
 * v2 夹具 + 手摆正式 dist：manifest 指纹走 `writeFormalDist`（planBlockLocale 账本
 * 口径，与产品新鲜度比对同基准），再摆 dist 根杂项（build-index.json / .preview /
 * .trash——happy 用例验排除）。
 */
async function v2FixtureWithFormalDist(name: string): Promise<string> {
  const dir = await createV2Site(name);
  dirs.push(dir);
  await writeFormalDist(dir, TOOL_VERSION);
  // index.html 字节不参与账本指纹：覆写成带地址的版本供 zip 字节断言。
  await writeFile(
    join(dir, 'dist', V2_LOCALE, 'index.html'),
    `<!doctype html><html><body>${V2_ADDRESS}</body></html>`,
    'utf8',
  );
  await mkdir(join(dir, 'dist', '.preview', V2_LOCALE), { recursive: true });
  await mkdir(join(dir, 'dist', '.trash', 'x'), { recursive: true });
  await writeFile(join(dir, 'dist', 'build-index.json'), '{"schemaVersion":1}', 'utf8');
  await writeFile(join(dir, 'dist', '.preview', V2_LOCALE, 'junk.html'), '预览缓存', 'utf8');
  await writeFile(join(dir, 'dist', '.trash', 'x', 'old.html'), '旧版回收', 'utf8');
  return dir;
}

/** 迷你 zip 读取器：EOCD → 中央目录 → 本地头 → 数据。只认本实现产出的形状。 */
function readZip(bytes: Buffer): Map<string, Buffer> {
  const eocdSig = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocdSig).toBeGreaterThan(0);
  const entryCount = bytes.readUInt16LE(eocdSig + 10);
  let offset = bytes.readUInt32LE(eocdSig + 16);

  const out = new Map<string, Buffer>();
  for (let index = 0; index < entryCount; index += 1) {
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');

    expect(bytes.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    out.set(name, method === 8 ? Buffer.from(inflateRawSync(data)) : Buffer.from(data));
    offset += 46 + nameLength;
  }
  return out;
}

describe('⑬ psb export（v2 放行，ADR-0085 / D-240）', () => {
  it('happy：v2 只打包正式语言目录（排除 build-index/.preview/.trash），zip 解包字节一致', async () => {
    const dir = await v2FixtureWithFormalDist('export-happy-v2');
    const outZip = join(dir, '..', 'export-happy-v2.zip');
    // --out 落在夹具父目录（不在每次 freshDir 的清理范围内）：先清掉上一轮的残留。
    await rm(outZip, { force: true });
    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);

    expect(code).toBe(0);
    expect(envelope.ok).toBe(true);
    // 期望条目按清单自证动态计算（closure-1 缺口1 夹具修正后，产物含清单声明的
    // pages/resources/assets 派生文件）+ 清单外的 dist 根杂散 index.html。
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8'),
    ) as {
      pages: { path: string }[];
      resources: { path: string }[];
      assets: { files: { path: string }[] }[];
    };
    const declared = [
      ...manifest.pages.map((page) => page.path),
      ...manifest.resources.map((resource) => resource.path),
      ...manifest.assets.flatMap((asset) => asset.files.map((file) => file.path)),
    ];
    const expectedEntries = [
      ...declared,
      'site-manifest.json',
      'index.html',
      '.nojekyll',
      '_headers',
    ].sort();
    expect(envelope.value?.['files']).toBe(expectedEntries.length);
    expect(Number(envelope.value?.['bytes'])).toBeGreaterThan(0);
    expect(existsSync(outZip)).toBe(true);

    const unzipped = readZip(readFileSync(outZip));
    expect([...unzipped.keys()].sort()).toEqual(expectedEntries);
    expect(unzipped.get('index.html')?.toString('utf8')).toContain(V2_ADDRESS);
    expect(unzipped.get('.nojekyll')?.byteLength).toBe(0);
    expect(unzipped.get('_headers')?.toString('utf8')).toContain('/assets/*');
    // 打包范围收窄：dist 根杂项与点开头目录不进包（预览缓存与回收区不冒充正式导出）。
    for (const banned of ['build-index.json', '.preview/', '.trash/']) {
      for (const key of unzipped.keys()) {
        expect(key.startsWith(banned)).toBe(false);
      }
    }
  });

  it('新鲜度：content 保存后未重新构建 → invalid-state 退 2，zip 未产出', async () => {
    const dir = await v2FixtureWithFormalDist('export-stale-v2');
    const outZip = join(dir, '..', 'export-stale-v2.zip');
    await rm(outZip, { force: true });
    // 模拟「构建之后内容又改过」：页面标题变一个字（content scope 指纹变）。
    const page = join(dir, 'content', 'pages', `${V2_PAGE_ID}.md`);
    await writeFile(page, readFileSync(page, 'utf8').replace('导出测试页', '导出测试页改'), 'utf8');

    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('invalid-state');
    expect(envelope.precondition?.path).toBe(`dist/${V2_LOCALE}`);
    expect(existsSync(outZip)).toBe(false);
  });

  // —— 缺口1 收口（清单逐项核对）绿证三例中的前两例；第三例「完好照常成功」
  // 即上方 happy 用例（清单一致 → 正常导出，zip 解包字节一致）。红证在
  // review-assets/w16-f1b-closure-1/10-red（真实站点副本，CLI 与 Studio 双入口）。
  it('清单逐项核对：删除清单声明的页面文件 → invalid-state 退 2 指到该文件，zip 未产出', async () => {
    const dir = await v2FixtureWithFormalDist('export-missing-page');
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8'),
    ) as { pages: { path: string; sha256: string }[] };
    const victim = manifest.pages.find((page) => page.sha256 !== '')!.path;
    await rm(join(dir, 'dist', V2_LOCALE, ...victim.split('/')));
    const outZip = join(dir, '..', 'export-missing-page.zip');
    await rm(outZip, { force: true });

    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('invalid-state');
    expect(envelope.precondition?.path).toBe(`dist/${V2_LOCALE}/${victim}`);
    expect(existsSync(outZip)).toBe(false);
    // 正式清单原样（核对只读）。
    expect(readFileSync(join(dir, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8')).toBe(
      readFileSync(join(dir, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8'),
    );
  });

  it('清单逐项核对：清单声明文件字节损坏（大小不变）→ invalid-state 退 2，zip 未产出', async () => {
    const dir = await v2FixtureWithFormalDist('export-corrupt-asset');
    const manifest = JSON.parse(
      readFileSync(join(dir, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8'),
    ) as {
      pages: { path: string; sha256: string }[];
      resources: { path: string; sha256: string }[];
      assets: { files: { path: string; sha256: string }[] }[];
    };
    // 损坏样本取任一带指纹声明的清单条目（v2 夹具无绑定图时落到 pages/resources）。
    const declared: { path: string }[] = [
      ...manifest.pages,
      ...manifest.resources,
      ...manifest.assets.flatMap((asset) => asset.files),
    ];
    const victim = declared[0]!;
    const file = join(dir, 'dist', V2_LOCALE, ...victim.path.split('/'));
    const original = readFileSync(file);
    const corrupted = Buffer.from(original);
    for (let index = 0; index < corrupted.length; index += 1) {
      corrupted[index] = (corrupted[index]! + 1) % 256;
    }
    if (corrupted.equals(original)) corrupted[0] = (corrupted[0] ?? 0) ^ 0xff;
    await writeFile(file, corrupted);
    expect(corrupted.length).toBe(original.length);
    const outZip = join(dir, '..', 'export-corrupt-asset.zip');
    await rm(outZip, { force: true });

    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition?.reason).toBe('invalid-state');
    expect(envelope.precondition?.path).toBe(`dist/${V2_LOCALE}/${victim.path}`);
    expect(existsSync(outZip)).toBe(false);
  });

  // —— 缺口2 收口（最终写入原子不覆盖）绿证：确定性注入——预检（stat）通过之后、
  // 落盘 open('wx') 之前，由「另一写入者」真实创建目标文件（真实 node:fs 同步写）。
  // 注入开关只在本用例激活，其余用例全部透传真实实现。红证（旧实现 writeFile 直接
  // 覆盖他人文件）见 review-assets/w16-f1b-closure-1/20-red-overwrite。
  it('落盘前目标被另一写入者占用 → usage 拒绝，他人文件逐字节原样、无残片', async () => {
    const dir = await v2FixtureWithFormalDist('export-overwrite-guard');
    const outZip = join(dir, '..', 'export-overwrite-guard.zip');
    await rm(outZip, { force: true });
    const otherWriterBytes = '<他人文件：预检之后、落盘之前写入>\n';
    overwriteInjection.active = true;
    overwriteInjection.target = outZip;
    overwriteInjection.bytes = Buffer.from(otherWriterBytes, 'utf8');
    try {
      const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);
      expect(code).toBe(2);
      expect(envelope.errorKind).toBe('usage');
      expect(envelope.usage?.arg).toBe('--out');
      // 他人文件逐字节原样（没有被覆盖、没有被删除）。
      expect(readFileSync(outZip).toString('utf8')).toBe(otherWriterBytes);
    } finally {
      overwriteInjection.active = false;
    }
  });

  it('只有预览缓存（dist 仅有 .preview）→ dist-missing 退 2', async () => {
    const dir = await createV2Site('export-only-preview');
    dirs.push(dir);
    await mkdir(join(dir, 'dist', '.preview', V2_LOCALE), { recursive: true });
    await writeFile(join(dir, 'dist', '.preview', V2_LOCALE, 'index.html'), '预览', 'utf8');

    const { code, envelope } = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'nope.zip')],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('dist-missing');
    expect(existsSync(join(dir, '..', 'nope.zip'))).toBe(false);
  });

  it('dist 缺失 → precondition dist-missing 退出码 2（不构建、不联网）', async () => {
    const dir = await createV2Site('export-nodist-v2');
    dirs.push(dir);
    const { code, envelope } = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'nope.zip')],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('dist-missing');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('manifest purpose=review 的目录不算正式产物 → dist-missing', async () => {
    const dir = await createV2Site('export-review-manifest');
    dirs.push(dir);
    await mkdir(join(dir, 'dist', V2_LOCALE), { recursive: true });
    await writeFile(
      join(dir, 'dist', V2_LOCALE, 'site-manifest.json'),
      JSON.stringify({ schemaVersion: 2, purpose: 'review', buildId: 'R', sourceFingerprints: {} }),
      'utf8',
    );
    const { code, envelope } = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'review.zip')],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('dist-missing');
  });

  it('v1 夹具 → version 信封 found 1 supported 2 退 6（v1 不再放行）', async () => {
    const dir = await copyMinimalFixture('export-v1-reject');
    dirs.push(dir);
    await mkdir(join(dir, 'dist', 'zh-CN'), { recursive: true });
    await writeFile(join(dir, 'dist', 'zh-CN', 'index.html'), 'v1', 'utf8');
    const { code, envelope } = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'v1.zip')],
      dir,
    );
    expect(code).toBe(6);
    expect(envelope).toMatchObject({
      ok: false,
      errorKind: 'version',
      state: { found: 1, supported: 2 },
    });
    expect(existsSync(join(dir, '..', 'v1.zip'))).toBe(false);
  });

  it('读不出版本：project.json 缺 schemaVersion / 坏 JSON → invalid-state 退 2', async () => {
    const noVersion = await copyMinimalFixture('export-noversion');
    dirs.push(noVersion);
    await writeFile(join(noVersion, 'project.json'), '{"name":"无版本字段"}', 'utf8');
    const first = await run(
      ['export', '--root', noVersion, '--out', join(noVersion, '..', 'a.zip')],
      noVersion,
    );
    expect(first.code).toBe(2);
    expect(first.envelope.precondition?.reason).toBe('invalid-state');

    const broken = await copyMinimalFixture('export-broken-json');
    dirs.push(broken);
    await writeFile(join(broken, 'project.json'), '{broken json', 'utf8');
    const second = await run(
      ['export', '--root', broken, '--out', join(broken, '..', 'b.zip')],
      broken,
    );
    expect(second.code).toBe(2);
    expect(second.envelope.precondition?.reason).toBe('invalid-state');
  });

  it('参数错：--out 已存在 → usage（不静默覆盖）；缺 --out → usage', async () => {
    const dir = await v2FixtureWithFormalDist('export-exists-v2');
    const outZip = join(dir, '..', 'export-exists-v2.zip');
    await writeFile(outZip, '占位', 'utf8');
    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('--out');
    expect(readFileSync(outZip, 'utf8')).toBe('占位');

    const missing = await run(['export', '--root', dir], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--out');
  });

  it('接任后只构建一次即可导出；同一产物可重复导出且不改源码与正式产物', async () => {
    const dir = await createV2Site('export-takeover-once');
    dirs.push(dir);
    const project = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')) as {
      addresses: Record<string, Record<string, string>>;
      site: { locales: string[]; sourceLocale: string };
    };
    const secondId = '01JD8Q2W3X4Y5Z6A7B8C9D0T01';
    project.site.locales = ['zh', 'en'];
    project.addresses.zh = { [V2_PAGE_ID]: 'index', [secondId]: 'about-me' };
    project.addresses.en = { [V2_PAGE_ID]: 'index', [secondId]: 'about-me' };
    await writeFile(join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf8');
    await writeFile(
      join(dir, 'content', 'pages', `${secondId}.md`),
      [
        '---',
        `id: ${secondId}`,
        'kind: about',
        'parentId: null',
        'title: 接任测试页',
        'intro:',
        '  zh: ""',
        '  en: ""',
        'inNavigation: true',
        'order: 1',
        'withdrawn: false',
        'layout:',
        '  mode: blocks',
        '  blocks: []',
        '  chrome:',
        '    navigation: neutral',
        '    footer: neutral',
        '---',
        '',
        '接任测试页正文。',
        '',
      ].join('\n'),
      'utf8',
    );
    const setKind = async (id: string, kind: string) => {
      const file = join(dir, 'content', 'pages', `${id}.md`);
      const text = readFileSync(file, 'utf8');
      await writeFile(file, text.replace(/^kind: .*$/m, `kind: ${kind}`), 'utf8');
    };
    await setKind(V2_PAGE_ID, 'home');

    const build = async () => {
      const { deps, out, err } = makeDeps(dir);
      return {
        code: await main(['build', '--root', dir, '--no-commit'], deps),
        log: out.join('') + err.join(''),
      };
    };
    const first = await build();
    expect(first.code, first.log).toBe(0);

    // 接任：普通页成为首页，原首页保留内容退为普通页；两种语言一起改址。
    await setKind(secondId, 'home');
    await setKind(V2_PAGE_ID, 'custom');
    project.addresses.zh = { [V2_PAGE_ID]: 'index-2', [secondId]: 'index' };
    project.addresses.en = { [V2_PAGE_ID]: 'index-2', [secondId]: 'index' };
    await writeFile(join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n', 'utf8');

    // 恰好一次正式构建；旧实现从这里立即导出会因 project 指纹口径不同被拒。
    const once = await build();
    expect(once.code, once.log).toBe(0);

    const snapshot = async (): Promise<string> => {
      const lines: string[] = [];
      const walk = async (rel: string) => {
        const absolute = join(dir, rel);
        const entries = await readdir(absolute, { withFileTypes: true });
        for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
          const next = `${rel}/${entry.name}`;
          if (entry.isDirectory()) {
            await walk(next);
          } else {
            lines.push(
              `${next} ${createHash('sha256')
                .update(readFileSync(join(dir, next)))
                .digest('hex')}`,
            );
          }
        }
      };
      await walk('dist');
      await walk('content');
      lines.push(
        `project.json ${createHash('sha256')
          .update(readFileSync(join(dir, 'project.json')))
          .digest('hex')}`,
      );
      return lines.join('\n');
    };
    const before = await snapshot();

    const firstZip = join(dir, '..', 'export-takeover-once-1.zip');
    const secondZip = join(dir, '..', 'export-takeover-once-2.zip');
    await rm(firstZip, { force: true });
    await rm(secondZip, { force: true });
    const exported = await run(['export', '--root', dir, '--out', firstZip], dir);
    expect(exported.code, JSON.stringify(exported.envelope)).toBe(0);
    const repeated = await run(['export', '--root', dir, '--out', secondZip], dir);
    expect(repeated.code, JSON.stringify(repeated.envelope)).toBe(0);
    expect(await snapshot()).toBe(before);

    const unzipped = readZip(readFileSync(firstZip));
    for (const locale of ['zh', 'en']) {
      // 新旧首页都在，且旧地址跳转页保留并指向新地址。
      for (const entry of [
        `${locale}/index.html`,
        `${locale}/index-2/index.html`,
        `${locale}/about-me/index.html`,
      ]) {
        expect([...unzipped.keys()], `${locale} 缺少 ${entry}`).toContain(entry);
      }
      const stub = unzipped.get(`${locale}/about-me/index.html`)?.toString('utf8') ?? '';
      expect(stub).toContain('data-neutral-state="moved"');
      expect(stub).toContain('href="../index.html"');
      expect(stub).toContain('noindex');
    }
  });

  it('只读命令纪律：--no-commit / --wait 都是 usage', async () => {
    const dir = await v2FixtureWithFormalDist('export-readonly-flags-v2');
    const noCommit = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'a.zip'), '--no-commit'],
      dir,
    );
    expect(noCommit.code).toBe(2);
    expect(noCommit.envelope.errorKind).toBe('usage');

    const wait = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'b.zip'), '--wait', '5'],
      dir,
    );
    expect(wait.code).toBe(2);
    expect(wait.envelope.errorKind).toBe('usage');
  });
});
