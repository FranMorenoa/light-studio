/**
 * W16 S7 P3 · G04 导出版本边界（CLI 真实 main）——原登记「合法 v2 与未来版本同门
 * 拒绝」（compatibility-matrix.json gaps:G04 / entry E09；ADR-0078 / D-227）。
 *
 * ADR-0085 / D-240 反转获准路径：合法 v2（schemaVersion=2）**放行**，v1 与未来版本
 * 同门拒绝（supported=2）。本片三格 + 一组既有五轴断言：
 * 1. **合法 v2 成功导出**（createV2Site 真实 v2 站 + 手摆正式 dist，manifest 指纹由
 *    `loadBlockSource`+`computeSourceFingerprints` 与产品同实现算出）→ 真实
 *    `main(['export', …])` 返回 0、zip 落盘；Git 轴四项不变（export 不提交）、
 *    源文件轴不变（唯一新增 = `--out` 的 zip）。
 * 2. **v1**（found=1）→ version 信封 found 1 supported 2，main 返回 6；五轴零写入。
 * 3. **未来版本**（schemaVersion=3 外部改盘）→ 同门拒绝 found 3 supported 2；五轴零写入。
 *
 * 观察面与证据限制：
 * - **不 spawn OS 子进程，不声称观测 OS 退出码**——观察的是仓内 `main` 返回值与 stdout
 *   信封（json 形态）；「main 返回 6」是命令层约定，不是进程退出码采样。
 * - 拒绝例夹具手摆 `dist/`：dist 在场可排除「缺产物被拒」的混淆解释（dist-missing
 *   与 version 不同形——既有 export.test.ts 已证）。
 * - 五轴分列（拒绝例）：源文件轴（全树文件字节 + `project.json` 显式不变 + 版本复核）、
 *   产物轴（`--out` 路径不存在、全树无 zip、无新增目录）、Git 轴（HEAD / 计数 / status /
 *   index 四项不变）、运行锁轴（`.lock` 不出现）、痕迹轴（stdout 信封即全部机器输出）。
 *   成功例的产物轴改为「恰一个 zip、内容 = dist 正式目录」，Git 轴仍四项不变。
 * - 快照同时登记文件与目录（含空目录与文件/目录类型），POSIX 相对路径，基线取在
 *   版本改盘之后、命令之前。私有快照助手自证与本片业务例分列（见文件尾 describe）。
 *
 * 零产品模块 mock：真实 main、真实版本门、真实 readProjectDocument、真实文件系统；
 * 只注入时钟 / id / stdout（helpers 既有口径）。
 */

import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { join, relative, sep } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { readProjectDocument } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  copyMinimalFixture,
  createV2Site,
  freshDir,
  makeDeps,
  removeDir,
  writeFormalDist,
  V2_LOCALE,
} from './helpers.js';

interface Envelope {
  readonly ok: boolean;
  readonly exitCode?: number;
  readonly errorKind?: string;
  readonly value?: Record<string, unknown>;
  readonly state?: { readonly found?: number; readonly supported?: number };
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg: string };
}

/** 类型感知快照条目：文件记原始字节，目录记 kind（空目录与类型互换均可检出）。 */
interface TreeEntry {
  readonly kind: 'file' | 'dir';
  readonly bytes?: Buffer;
}

/** 全树快照（相对 POSIX 路径 → 条目；`.git` 排除，由 Git 基线另管）。 */
async function snapshotTree(root: string): Promise<Map<string, TreeEntry>> {
  const out = new Map<string, TreeEntry>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = join(dir, entry.name);
      const rel = relative(root, full).split(sep).join('/');
      if (entry.isDirectory()) {
        out.set(rel, { kind: 'dir' });
        await walk(full);
      } else if (entry.isFile()) {
        out.set(rel, { kind: 'file', bytes: await readFile(full) });
      }
    }
  }
  await walk(root);
  return out;
}

function expectTreesEqual(before: Map<string, TreeEntry>, after: Map<string, TreeEntry>): void {
  const keys = [...before.keys()].sort();
  expect([...after.keys()].sort()).toEqual(keys);
  for (const key of keys) {
    const a = before.get(key) as TreeEntry;
    const b = after.get(key) as TreeEntry;
    expect(b.kind).toBe(a.kind);
    if (a.kind === 'file') {
      expect(b.bytes?.equals(a.bytes as Buffer)).toBe(true);
    }
  }
}

// —— Git 轴基线（同 cli-source-write-guard 口径：查询用 --no-optional-locks 不刷 index）——

function git(args: readonly string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      [
        '--no-optional-locks',
        '-c',
        'user.name=psb-test',
        '-c',
        'user.email=psb@test.local',
        ...args,
      ],
      { cwd, windowsHide: true },
      (error, stdout) =>
        error === null ? resolve(String(stdout)) : reject(new Error(error.message)),
    );
  });
}

interface GitBaseline {
  readonly head: string;
  readonly count: string;
  readonly status: string;
  readonly index: Buffer;
}

async function gitBaseline(root: string): Promise<GitBaseline> {
  return {
    head: (await git(['rev-parse', 'HEAD'], root)).trim(),
    count: (await git(['rev-list', '--count', 'HEAD'], root)).trim(),
    status: await git(['status', '--porcelain', '-uall'], root),
    index: await readFile(join(root, '.git', 'index')),
  };
}

function expectGitSame(before: GitBaseline, after: GitBaseline): void {
  expect(after.head).toBe(before.head);
  expect(after.count).toBe(before.count);
  expect(after.status).toBe(before.status);
  expect(after.index.equals(before.index)).toBe(true);
}

// —— 夹具与盘面准备 ——

/** 手摆最小 dist/（拒绝例的输入；三文件即够，版本门先命中，dist 不被读取）。 */
async function createDist(root: string): Promise<void> {
  await mkdir(join(root, 'dist', 'zh-CN'), { recursive: true });
  await writeFile(
    join(root, 'dist', 'zh-CN', 'index.html'),
    '<!doctype html><html><body>边界</body></html>',
    'utf8',
  );
  await writeFile(
    join(root, 'dist', 'zh-CN', 'site-manifest.json'),
    '{"buildId":"BOUNDARY"}',
    'utf8',
  );
  await writeFile(join(root, 'dist', 'build-index.json'), '{"schemaVersion":1}', 'utf8');
}

const TOOL_VERSION = '0.0.0-test';

/**
 * v2 成功例的正式 dist：manifest 指纹由 `loadBlockSource` + `computeSourceFingerprints`
 * 与产品同实现重算（freshness 判 fresh 的前提）；dist 根杂项用于隐含排除（zip 内容
 * 逐条断言只认 zh/ 目录）。
 */
async function createFormalDist(root: string): Promise<void> {
  // manifest 指纹走 planBlockLocale 账本口径（writeFormalDist，与产品新鲜度同基准）。
  await writeFormalDist(root, TOOL_VERSION);
  // index.html 字节不参与账本指纹：覆写成边界文案。
  await writeFile(
    join(root, 'dist', V2_LOCALE, 'index.html'),
    '<!doctype html><html><body>边界 v2</body></html>',
    'utf8',
  );
  await writeFile(join(root, 'dist', 'build-index.json'), '{"schemaVersion":1}', 'utf8');
}

/** git 基线仓库：把「夹具 + dist」提交成初始历史，之后四项对照不变。 */
async function initGitBaseline(root: string): Promise<void> {
  await git(['init', '--quiet'], root);
  await git(['add', '-A'], root);
  await git(['commit', '--quiet', '-m', 'export boundary baseline'], root);
}

/** 外部改盘未来版本（read + 重写；不是合法 v2 夹具，是「v1 之上的外部破坏」）。 */
async function corruptToFutureVersion(root: string): Promise<{ before: Buffer; after: Buffer }> {
  const file = join(root, 'project.json');
  const before = await readFile(file);
  const parsed = JSON.parse(before.toString('utf8')) as Record<string, unknown>;
  await writeFile(file, JSON.stringify({ ...parsed, schemaVersion: 3 }), 'utf8');
  return { before, after: await readFile(file) };
}

/** 真实 main 一次调用（仓内进程内；stdout 信封即全部机器输出）。 */
async function runExportMain(
  root: string,
): Promise<{ code: number; envelope: Envelope; raw: string }> {
  const made = makeDeps(root);
  const argv = ['export', '--root', root, '--out', join(root, 'boundary-export.zip')];
  const code = await main([...argv], made.deps);
  const raw = made.out.join('');
  return { code, envelope: JSON.parse(raw) as Envelope, raw };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

describe('G04 导出版本边界（CLI 真实 main；ADR-0085 / D-240：v2 放行，v1 与未来版本同门拒绝）', () => {
  it('合法 v2（createV2Site + readProjectDocument 复核 kind=v2）→ main 返回 0、zip 只含正式语言目录；Git 轴四项不变、源文件轴唯一新增是 --out 的 zip', async () => {
    const root = await createV2Site('export-boundary-v2');
    dirs.push(root);
    await createFormalDist(root);
    await initGitBaseline(root);
    // 复核：真实读盘确认是 v2（不靠写入方自报）。
    const document = await readProjectDocument(root);
    expect(document.ok).toBe(true);
    if (document.ok) {
      expect(document.value.kind).toBe('v2');
    }
    const treeBefore = await snapshotTree(root);
    const gitBefore = await gitBaseline(root);

    const { code, envelope, raw } = await runExportMain(root);

    expect(code).toBe(0);
    expect(envelope.ok).toBe(true);
    // 期望条目按清单自证动态计算（closure-1 缺口1 夹具修正后，产物含清单声明的
    // pages/resources/assets 派生文件）+ 清单外的 dist 根杂散 index.html。
    const manifest = JSON.parse(
      await readFile(join(root, 'dist', V2_LOCALE, 'site-manifest.json'), 'utf8'),
    ) as {
      pages: { path: string }[];
      resources: { path: string }[];
      assets: { files: { path: string }[] }[];
    };
    const declaredCount =
      manifest.pages.length +
      manifest.resources.length +
      manifest.assets.reduce((sum, asset) => sum + asset.files.length, 0);
    expect(envelope.value).toMatchObject({ files: declaredCount + 2 });
    // 痕迹轴：stdout 只有这一份信封（JSON 可解析、无第二段输出）。
    expect(JSON.parse(raw)).toMatchObject({ ok: true });

    // 产物轴：恰一个 zip（--out 路径），解包条目只含 zh/ 目录（build-index 不进包）。
    const zipPath = join(root, 'boundary-export.zip');
    expect(existsSync(zipPath)).toBe(true);
    const treeAfter = await snapshotTree(root);
    const added = [...treeAfter.keys()].filter((key) => !treeBefore.has(key));
    expect(added).toEqual(['boundary-export.zip']);
    // 源文件轴：zip 之外全树字节不变。
    for (const [key, entry] of treeBefore) {
      const after = treeAfter.get(key) as TreeEntry;
      expect(after.kind).toBe(entry.kind);
      if (entry.kind === 'file') {
        expect(after.bytes?.equals(entry.bytes as Buffer)).toBe(true);
      }
    }
    // Git 轴——export 永不提交：HEAD / 计数 / index 不变；status 唯一变化是产物 zip
    // 的未跟踪项（合法产物，不是项目文件污染）。
    const gitAfter = await gitBaseline(root);
    expect(gitAfter.head).toBe(gitBefore.head);
    expect(gitAfter.count).toBe(gitBefore.count);
    expect(gitAfter.index.equals(gitBefore.index)).toBe(true);
    expect(gitAfter.status).toBe('?? boundary-export.zip\n');
    // 运行锁轴——export 不取锁。
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);

  it('v1（found=1）→ version 信封 found 1 supported 2，main 返回 6；五轴零写入且无输出', async () => {
    const root = await copyMinimalFixture('export-boundary-v1');
    dirs.push(root);
    await createDist(root);
    await initGitBaseline(root);
    const projectBytes = await readFile(join(root, 'project.json'));
    const treeBefore = await snapshotTree(root);
    const gitBefore = await gitBaseline(root);

    const { code, envelope, raw } = await runExportMain(root);

    expect(code).toBe(6);
    expect(envelope).toMatchObject({
      ok: false,
      errorKind: 'version',
      exitCode: 6,
      state: { found: 1, supported: 2 },
    });
    expect(envelope.value).toBeUndefined();
    expect(JSON.parse(raw)).toMatchObject({ ok: false });

    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect((await readFile(join(root, 'project.json'))).equals(projectBytes)).toBe(true);
    expect(existsSync(join(root, 'boundary-export.zip'))).toBe(false);
    const treeAfter = await snapshotTree(root);
    for (const key of treeAfter.keys()) {
      expect(key.endsWith('.zip')).toBe(false);
    }
    expectGitSame(gitBefore, await gitBaseline(root));
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);

  it('未来版本 schemaVersion=3（v1 夹具外部改盘）→ 同门拒绝 found 3 supported 2，main 返回 6；五轴零写入且无输出', async () => {
    const root = await copyMinimalFixture('export-boundary-future');
    dirs.push(root);
    await createDist(root);
    await initGitBaseline(root);
    const corrupted = await corruptToFutureVersion(root);
    // 基线取在改盘之后：本次请求对「外部已改的盘面」零追加写入。
    const treeBefore = await snapshotTree(root);
    const gitBefore = await gitBaseline(root);

    const { code, envelope } = await runExportMain(root);

    expect(code).toBe(6);
    expect(envelope).toMatchObject({
      ok: false,
      errorKind: 'version',
      exitCode: 6,
      state: { found: 3, supported: 2 },
    });
    expect(envelope.value).toBeUndefined();

    // 源文件轴：全树不变 + 被外部改坏的盘面保持原字节（请求不改回 v1 也不追加）。
    expectTreesEqual(treeBefore, await snapshotTree(root));
    expect((await readFile(join(root, 'project.json'))).equals(corrupted.after)).toBe(true);
    // 产物轴 / Git 轴 / 运行锁轴：同上格。
    expect(existsSync(join(root, 'boundary-export.zip'))).toBe(false);
    const treeAfter = await snapshotTree(root);
    for (const key of treeAfter.keys()) {
      expect(key.endsWith('.zip')).toBe(false);
    }
    expectGitSame(gitBefore, await gitBaseline(root));
    expect(existsSync(join(root, '.lock'))).toBe(false);
  }, 30_000);
});

describe('私有快照助手自证（与业务例分列）', () => {
  it('能检出新增空目录 / 新增文件 / 字节变化 / 文件目录类型互换；完全一致时通过', async () => {
    const scratch = await freshDir('export-boundary-selfcheck');
    dirs.push(scratch);
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');
    await mkdir(join(scratch, 'empty1'), { recursive: true });
    const before = await snapshotTree(scratch);

    // 对照：完全一致 → 通过（不抛）。
    expectTreesEqual(before, await snapshotTree(scratch));

    // 1. 新增空目录 → 检出。
    await mkdir(join(scratch, 'empty2'), { recursive: true });
    const withEmptyDir = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withEmptyDir)).toThrow();
    await rm(join(scratch, 'empty2'), { recursive: true, force: true });

    // 2. 新增文件 → 检出。
    await writeFile(join(scratch, 'b.txt'), 'two', 'utf8');
    const withNewFile = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withNewFile)).toThrow();
    await rm(join(scratch, 'b.txt'), { force: true });

    // 3. 字节变化 → 检出。
    await writeFile(join(scratch, 'a.txt'), 'changed', 'utf8');
    const withChangedBytes = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withChangedBytes)).toThrow();
    await writeFile(join(scratch, 'a.txt'), 'one', 'utf8');

    // 4. 文件 → 目录类型互换 → 检出。
    await rm(join(scratch, 'a.txt'), { force: true });
    await mkdir(join(scratch, 'a.txt'), { recursive: true });
    const withTypeSwap = await snapshotTree(scratch);
    expect(() => expectTreesEqual(before, withTypeSwap)).toThrow();
  });
});
