/**
 * W16 S7 P3「发布入口失败分层与会话锁回归」——CLI 侧（真实 `main(argv, deps)`）。
 *
 * 给上片对账表（w16-s7-p3-publish-dispatch-verification-matrix.json）中标注
 * 「未实跑 / inference」的 CLI 条目补真实可复现证据，全部走真实入口与真实临时夹具，
 * **零产品模块 mock**（不 `vi.mock` 任何产品模块；只沿用 helpers 既有的
 * `now` / `newId` / `stdout` / `stderr` 注入）。覆盖：
 *
 * 1. 四类盘面的首命中层与精确信封（对账表 C05-BJ / C05-IS / C05-V2 / C05-FV）：
 *    - 合法 v2、未来版本（`schemaVersion=3`）→ 版本门（锁外、取锁前）→ `version` / 6；
 *    - 坏 JSON、`schemaVersion=1` 且形状非法 → `readProject` 抛 `ProjectFileError`
 *      → `runPublish` 顶层 catch → `internal(stage=publish)` / 5。
 * 2. 锁生命周期真实对照（C05-LK 的 session 维度补证）：
 *    - 普通 process 成功发布：前无 `.lock`、完成后无 `.lock`（完成态释放）；
 *    - 合法自有 session（真实 `session begin`）：发布前后 `.lock` 字节 / sessionId /
 *      mode 一致，发布后 `session status --assert-writable` 可写，显式 `session end`
 *      后释放；复用分支另有静态依据，未采样在途；
 *    - 他人 session 锁（不带 / 带错误 `--session`）→ `locked` / 3，原锁字节保持。
 *
 * 证据边界（写进断言注释，不夸大）：
 * - 只断言 `main` 返回值与 stdout JSON 信封；**未 spawn OS 子进程，不声称 OS 退出码**。
 * - 在途持锁不做短暂采样；只断言完成态（process 释放 / session 保持），复用分支的
 *   静态依据是 `skill-cli/src/lock.ts` 的 `permission.lock !== null` 直接执行分支。
 * - 五轴快照在**夹具就绪之后**取基线：源文件轴逐路径逐字节比较，**目录集合同账**
 *   （目录项含空目录入差分，空目录新增 / 删除均可检出，文件↔目录类型翻转报 changed）；
 *   产物轴按真实写盘断言（成功发布允许 dist，不笼统称全轴零写）；Git 轴断言 `.git`
 *   不存在（全部 `--no-commit`，不访问仓库真实 Git）；锁轴按模式分列；痕迹轴据实记录。
 * - 合法 v2 由 `writeProjectV2`（真实 v2 校验落盘）+ `readProjectDocument` 双重验证；
 *   未来版本只是**未来输入**，不声称通过不存在的 v3 schema；不裁决 v1/v2 发布政策。
 */

import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { readProjectDocument, writeProjectV2 } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';

import { assertNoGitAncestor } from '../../support/scene.js';
import { copyTypicalFixture, FIXED_NOW, makeDeps, removeDir } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir !== undefined) await removeDir(dir);
  }
});

/** 信封里与本片断言相关的字段（失败例另有 `version` / `internal` / `locked` 载荷）。 */
interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly command: string;
  readonly errorKind?: string;
  readonly state?: { readonly found: number; readonly supported: number };
  readonly params?: { readonly stage?: string };
  readonly lock?: Record<string, unknown> | null;
  readonly lockReadable?: boolean;
  readonly diagnostics?: readonly unknown[];
  readonly value?: Record<string, unknown>;
}

/** 跑一次真实 `main`；stdout 必须是单个 JSON 对象（§3.2 第 1 条），stderr 原样带回。 */
async function run(
  argv: readonly string[],
  cwd: string,
): Promise<{ readonly code: number; readonly json: Envelope; readonly stderr: string }> {
  const { deps, out, err } = makeDeps(cwd);
  const code = await main([...argv], deps);
  const lines = out.join('').trimEnd().split('\n');
  expect(lines, `stdout 应是单个 JSON 对象：${argv.join(' ')}`).toHaveLength(1);
  return { code, json: JSON.parse(lines[0] ?? '{}') as Envelope, stderr: err.join('') };
}

/**
 * 目录项哨兵：快照里目录条目的值（sha256 是十六进制串，不会与它相撞）。
 *
 * 目录集合与文件集合同入一账：空目录的新增 / 删除没有文件字节，若只登记文件就检不出
 * （主对话验收 R1 负向探针已证）。路径是稳定 POSIX 相对路径，根本身（''）不登记。
 */
const DIR_ENTRY = '\u0000dir';

/**
 * 项目根 → 相对 POSIX 路径 → 内容 sha256（文件）或目录哨兵（目录，含空目录）
 * 的全量快照（夹具就绪后调用，作五轴基线；目录集合一并入账）。
 */
function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const path = join(d, entry.name);
      const rel = relative(dir, path).split(sep).join('/');
      if (entry.isDirectory()) {
        files.set(rel, DIR_ENTRY);
        walk(path);
        continue;
      }
      files.set(rel, createHash('sha256').update(readFileSync(path)).digest('hex'));
    }
  };
  walk(dir);
  return files;
}

/**
 * 两份快照的差异（文件与目录同一差分）：拒绝例期望三个列表全空；
 * 成功例期望新增只来自 `dist/` 轴（文件与目录皆然），源侧不可新增 / 删除 / 改动。
 */
function diffOf(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): { readonly added: string[]; readonly changed: string[]; readonly removed: string[] } {
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [path, hash] of after) {
    const old = before.get(path);
    if (old === undefined) added.push(path);
    else if (old !== hash) changed.push(path);
  }
  for (const path of before.keys()) {
    if (!after.has(path)) removed.push(path);
  }
  return {
    added: [...added].sort(),
    changed: [...changed].sort(),
    removed: [...removed].sort(),
  };
}

/** 拒绝例共用的五轴断言：源与目录集合逐字节不变（含空目录）、无产物、无 Git、锁轴由用例自己分列。 */
function expectRejectionAxes(
  dir: string,
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
  options: { readonly lockShouldExist: boolean; readonly lockBytes?: string },
): void {
  const diff = diffOf(before, after);
  expect(diff.added, '源文件轴 + 锁轴 + 目录集合不允许出现新文件或新目录').toEqual([]);
  expect(diff.changed, '源文件轴不允许任何字节或文件↔目录类型变化').toEqual([]);
  expect(diff.removed, '不允许删除任何既有文件或目录（含空目录）').toEqual([]);
  expect(existsSync(join(dir, 'dist')), '产物轴：dist 不被创建').toBe(false);
  expect(existsSync(join(dir, '.git')), 'Git 轴：不得访问仓库真实 Git').toBe(false);
  expect(existsSync(join(dir, '.lock')), '锁轴：按用例分列').toBe(options.lockShouldExist);
  if (options.lockBytes !== undefined) {
    expect(readFileSync(join(dir, '.lock'), 'utf8'), '他人锁字节逐字节保持').toBe(
      options.lockBytes,
    );
  }
}

/**
 * 合法 v2 文档：经 project-io 真实 v2 writer 落盘（内部 `parseProjectV2Document` 校验），
 * 落盘后再用 `readProjectDocument` 复核 `kind: 'v2'`——不手改 `schemaVersion`。
 */
async function writeLegalV2(root: string): Promise<void> {
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name: 'site',
      author: 'author',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'a'.repeat(64) },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    navigation: [],
    settings: { params: { enabled: true } },
    addresses: {},
  });
  const document = await readProjectDocument(root);
  expect(document.ok, '夹具必须是真实可读的合法 v2').toBe(true);
  if (document.ok) {
    expect(document.value.kind, 'readProjectDocument 判定为 v2').toBe('v2');
  }
}

describe('发布失败分层：合法 v2 / 未来版本 → 版本门（version / 6）', () => {
  it('C-CLI-V2 合法 v2：versionGate(found=2>1) 在取锁前拒绝，exit 6', async () => {
    const dir = await copyTypicalFixture('pbr-cli-v2');
    created.push(dir);
    await writeLegalV2(dir);
    const before = snapshot(dir);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    // main 返回值与信封（未 spawn OS 子进程，不声称 OS 退出码）。
    expect(result.code).toBe(6);
    expect(result.json.ok).toBe(false);
    expect(result.json.command).toBe('publish');
    expect(result.json.errorKind).toBe('version');
    expect(result.json.state).toEqual({ found: 2, supported: 1 });
    expect(result.json.diagnostics).toEqual([]);

    // 锁在版本门之前未被创建；五轴：源零变化、无产物、无 Git。
    expectRejectionAxes(dir, before, snapshot(dir), { lockShouldExist: false });
    // 痕迹轴（据实）：该层失败只写 stdout 信封，stderr 无「发布内部错误」。
    expect(result.stderr).not.toContain('发布内部错误');
  });

  it('C-CLI-FV 未来版本 3：同一版本门层，state 带真实 found=3（未来输入，不声称 v3 合法）', async () => {
    const dir = await copyTypicalFixture('pbr-cli-fv');
    created.push(dir);
    // 未来输入：只把 `schemaVersion` 写成 3，不声称其余字段通过任何 v3 schema——
    // 版本门只读整数版本号，这里断言的是「高于支持值的拒绝」，不是 v3 的合法性。
    writeFileSync(
      join(dir, 'project.json'),
      JSON.stringify({ schemaVersion: 3, note: 'future-version-input' }),
      'utf8',
    );
    const before = snapshot(dir);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(6);
    expect(result.json.errorKind).toBe('version');
    expect(result.json.state).toEqual({ found: 3, supported: 1 });
    expect(result.json.diagnostics).toEqual([]);

    expectRejectionAxes(dir, before, snapshot(dir), { lockShouldExist: false });
  });
});

describe('发布失败分层：坏 JSON / 形状非法 → internal(stage=publish) / 5', () => {
  it('C-CLI-BJ 坏 JSON：readProject 抛 ProjectFileError(invalid-json) → 顶层 catch → exit 5', async () => {
    const dir = await copyTypicalFixture('pbr-cli-bj');
    created.push(dir);
    writeFileSync(join(dir, 'project.json'), '{ broken json', 'utf8');
    const before = snapshot(dir);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(5);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('internal');
    expect(result.json.params).toEqual({ stage: 'publish' });
    expect(result.json.diagnostics).toEqual([]);
    // 痕迹轴（据实）：顶层 catch 的人类描述走 stderr（§3.2 人类文本不在 stdout）。
    expect(result.stderr).toContain('psb: 发布内部错误：');

    // 与版本失败不同层：坏盘也零写、零锁（锁未取）、无产物、无 Git。
    expectRejectionAxes(dir, before, snapshot(dir), { lockShouldExist: false });
  });

  it('C-CLI-IS 合法 JSON 但形状非法（schemaVersion=1）：抛 invalid-shape → 同层 internal / 5', async () => {
    const dir = await copyTypicalFixture('pbr-cli-is');
    created.push(dir);
    // 合法 JSON、`schemaVersion=1`（不触发版本门）、缺全部必填字段 → 形状非法。
    writeFileSync(
      join(dir, 'project.json'),
      JSON.stringify({ schemaVersion: 1, site: {} }),
      'utf8',
    );
    const before = snapshot(dir);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(5);
    expect(result.json.errorKind).toBe('internal');
    expect(result.json.params).toEqual({ stage: 'publish' });
    // 形状非法与坏 JSON 同层（抛错），与版本失败（Result ok:false）不同层，不合并。
    expect(result.json.errorKind).not.toBe('version');
    expect(result.stderr).toContain('psb: 发布内部错误：');

    expectRejectionAxes(dir, before, snapshot(dir), { lockShouldExist: false });
  });
});

describe('锁生命周期真实对照（v1 typical 夹具 + 真实发布）', () => {
  it('C-CLI-LOCK-PROCESS 普通 process 发布：前无 .lock、成功、完成后无 .lock', async () => {
    const dir = await copyTypicalFixture('pbr-cli-lock-process');
    created.push(dir);
    expect(existsSync(join(dir, '.lock')), '发布前无 .lock').toBe(false);
    const before = snapshot(dir);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    expect(result.json.value?.['committed']).toBe(false);
    expect(result.json.value?.['locales']).toEqual(['zh-CN', 'en']);

    const after = snapshot(dir);
    const diff = diffOf(before, after);
    // 源文件轴逐字节不变（目录集合同账）；新增只来自产物轴（dist/**，文件与目录皆然）。
    expect(diff.changed).toEqual([]);
    expect(diff.removed).toEqual([]);
    for (const path of diff.added) {
      expect(
        path === 'dist' || path.startsWith('dist/'),
        `新增只允许是产物（文件或目录）：${path}`,
      ).toBe(true);
    }
    expect(
      diff.added.length,
      '产物轴真写（正常锁对照允许临时 dist，不称全轴零写）',
    ).toBeGreaterThan(0);
    // 锁轴（完成态）：process 模式发布完成后 `.lock` 已释放。
    expect(existsSync(join(dir, '.lock')), 'process 发布完成后无 .lock').toBe(false);
    expect(existsSync(join(dir, '.git')), 'Git 轴：--no-commit 且未初始化仓库，无 .git').toBe(
      false,
    );
  });

  it('C-CLI-LOCK-SESSION 合法自有 session：begin → 发布成功且 .lock 逐字节保持 → status 可写 → end 释放', async () => {
    const dir = await copyTypicalFixture('pbr-cli-lock-session');
    created.push(dir);

    // 1. 真实 `session begin` 建立会话锁（exit 0，value 带生成的 sessionId）。
    const begin = await run(['session', 'begin', '--root', dir], dir);
    expect(begin.code).toBe(0);
    expect(begin.json.ok).toBe(true);
    const sessionId = begin.json.value?.['sessionId'];
    expect(typeof sessionId).toBe('string');

    const lockPath = join(dir, '.lock');
    expect(existsSync(lockPath)).toBe(true);
    const lockRecord = JSON.parse(readFileSync(lockPath, 'utf8')) as Record<string, unknown>;
    expect(lockRecord['mode']).toBe('session');
    expect(lockRecord['sessionId']).toBe(sessionId);
    const lockBytes = readFileSync(lockPath, 'utf8');
    const before = snapshot(dir);

    // 2. 带匹配 --session 的真实发布：复用既有 session 锁（不创建 / 不改写 / 不释放）。
    const publish = await run(
      ['publish', '--root', dir, '--no-commit', '--session', String(sessionId)],
      dir,
    );
    expect(publish.code, `带自有 session 的发布应成功：${publish.stderr}`).toBe(0);

    // .lock 字节逐字节保持（sessionId / mode / pid / startedAt 都没动）。
    expect(readFileSync(lockPath, 'utf8')).toBe(lockBytes);
    const after = snapshot(dir);
    const diff = diffOf(before, after);
    // 目录集合同账：源目录不可删除 / 意外新增（changed/removed 全空覆盖目录项）。
    expect(diff.changed).toEqual([]);
    expect(diff.removed).toEqual([]);
    for (const path of diff.added) {
      expect(
        path === 'dist' || path.startsWith('dist/'),
        `发布期间新增只允许是产物（文件或目录）：${path}`,
      ).toBe(true);
    }

    // 3. 复用后的锁仍归本会话：status --assert-writable 退出 0。
    const status = await run(
      ['session', 'status', '--root', dir, '--session', String(sessionId), '--assert-writable'],
      dir,
    );
    expect(status.code).toBe(0);

    // 4. 只有显式 session end 才释放。
    const end = await run(['session', 'end', '--root', dir, '--session', String(sessionId)], dir);
    expect(end.code).toBe(0);
    expect(existsSync(lockPath), 'session end 后 .lock 释放').toBe(false);

    // 证据边界：在途持锁不采样；复用分支的静态依据是 skill-cli/src/lock.ts
    // `permission.lock !== null` 直接执行（不 withProjectLock），本用例只证完成态。
  });

  it('C-CLI-LOCK-OTHER-A 他人 session 锁、不带 --session：locked / 3，原锁字节保持', async () => {
    const dir = await copyTypicalFixture('pbr-cli-lock-other-a');
    created.push(dir);
    const lockBytes = writeForeignSessionLock(dir, '01JD8Q2W3X4Y5Z6A7B8C9DSYA1');
    const before = snapshot(dir);

    const result = await run(['publish', '--root', dir, '--no-commit'], dir);

    expect(result.code).toBe(3);
    expect(result.json.errorKind).toBe('locked');
    expect(result.json.lockReadable).toBe(true);
    expect(result.json.lock).toMatchObject({
      mode: 'session',
      sessionId: '01JD8Q2W3X4Y5Z6A7B8C9DSYA1',
    });
    expectRejectionAxes(dir, before, snapshot(dir), {
      lockShouldExist: true,
      lockBytes,
    });
  });

  it('C-CLI-LOCK-OTHER-B 他人 session 锁、--session 不匹配：同样 locked / 3，原锁字节保持', async () => {
    const dir = await copyTypicalFixture('pbr-cli-lock-other-b');
    created.push(dir);
    const lockBytes = writeForeignSessionLock(dir, '01JD8Q2W3X4Y5Z6A7B8C9DSYA1');
    const before = snapshot(dir);

    const result = await run(
      ['publish', '--root', dir, '--no-commit', '--session', '01JD8Q2W3X4Y5Z6A7B8C9DSZB2'],
      dir,
    );

    expect(result.code).toBe(3);
    expect(result.json.errorKind).toBe('locked');
    expect(result.json.lock).toMatchObject({
      mode: 'session',
      sessionId: '01JD8Q2W3X4Y5Z6A7B8C9DSYA1',
    });
    expectRejectionAxes(dir, before, snapshot(dir), {
      lockShouldExist: true,
      lockBytes,
    });
  });
});

/**
 * 预写一把**他人**的 session 锁（与 project-io `serializeLock` 同形：2 空格缩进 + 末尾换行）。
 *
 * `pid` 用本测试进程（真实存活）不影响结论：写权限判定（§4.2 第 5、6 步）只看
 * mode / sessionId 是否匹配，**不看 pid 是否存活**——这里断言的是「不匹配即拒绝」。
 */
function writeForeignSessionLock(dir: string, sessionId: string): string {
  const record = {
    pid: process.pid,
    host: 'pbr-other-host',
    startedAt: FIXED_NOW.toISOString(),
    appVersion: '0.0.0-test',
    mode: 'session',
    sessionId,
  };
  const text = `${JSON.stringify(record, null, 2)}\n`;
  writeFileSync(join(dir, '.lock'), text, 'utf8');
  return text;
}

describe('snapshot/diffOf 助手自证（目录集合盲区回归）', () => {
  /**
   * 本例只自证**测试助手自身**（快照与差分函数），不触产品、不构成产品红绿：
   * 在文件字节完全不变的前提下，空目录的新增与删除都必须被 diffOf 检出——
   * 主对话验收 R1 的负向探针证明旧助手漏检，这里是修复后的最小可复现反例。
   */
  it('文件字节不变时，空目录新增与删除均被检出（含嵌套空目录）', () => {
    const dir = freshDirSync('pbr-helper-proof-cli');
    created.push(dir);
    writeFileSync(join(dir, 'a.txt'), 'payload', 'utf8');

    const before = snapshot(dir);
    expect(before.get('a.txt')).toBeDefined();

    // 同一文件字节下新增空目录（两级）：added 恰含两条目录路径。
    mkdirSync(join(dir, 'unintended-empty', 'nested'), { recursive: true });
    const withEmptyDir = snapshot(dir);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('payload');
    expect(diffOf(before, withEmptyDir).added).toEqual([
      'unintended-empty',
      'unintended-empty/nested',
    ]);
    expect(diffOf(before, withEmptyDir).changed).toEqual([]);
    expect(diffOf(before, withEmptyDir).removed).toEqual([]);

    // 再删除该空目录：与「含目录快照」差分，removed 恰含同两条路径，文件字节仍不变。
    rmSync(join(dir, 'unintended-empty'), { recursive: true });
    const afterRemoval = snapshot(dir);
    expect(readFileSync(join(dir, 'a.txt'), 'utf8')).toBe('payload');
    const removalDiff = diffOf(withEmptyDir, afterRemoval);
    expect(removalDiff.added).toEqual([]);
    expect(removalDiff.changed).toEqual([]);
    expect(removalDiff.removed).toEqual(['unintended-empty', 'unintended-empty/nested']);
  });
});

/** freshDir 的同步版：本自证例需要同步建仓外唯一临时目录。 */
function freshDirSync(name: string): string {
  const base = join(tmpdir(), 'psb-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `skill-cli-${name}-`));
  assertNoGitAncestor(dir);
  return dir;
}
