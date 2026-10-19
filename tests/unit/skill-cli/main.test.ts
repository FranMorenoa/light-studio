/**
 * `main()` 的契约测试（skill-commands.md §3 与 §4/§5 的命令面）。
 *
 * 每个用例都从**入口**走：`main(argv, deps)` → stdout 一个 JSON 对象 + 退出码。
 * 断言的是「契约说了什么」，例如「只读命令不取锁」「begin 非幂等」「未实现命令必须
 * 以 2 退出而不是 0」——不是内部函数长什么样。
 */

import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { main } from '../../../packages/skill-cli/src/main.js';
import { copyMinimalFixture, freshDir, makeDeps, removeDir } from './helpers.js';

const ISOLATED = '01JD8Q2W3X4Y5Z6A7B8C9D0ZZF';

interface Envelope {
  readonly schemaVersion: number;
  readonly cli: { readonly name: string; readonly version: string };
  readonly command: string;
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly diagnostics?: readonly unknown[];
  readonly usage?: { readonly arg: string; readonly expected: string; readonly received: string };
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly lock?: Record<string, unknown> | null;
  readonly lockReadable?: boolean;
  readonly state?: Record<string, unknown>;
  readonly params?: Record<string, unknown>;
}

/** `--help` / `--version` 是唯一打纯文本的调用（§3.2 第 1 条），所以原样取 stdout。 */
async function invoke(
  argv: readonly string[],
  cwd: string,
): Promise<{ code: number; out: string; err: string }> {
  const { deps, out, err } = makeDeps(cwd);
  const code = await main([...argv], deps);
  return { code, out: out.join(''), err: err.join('') };
}

async function run(
  argv: readonly string[],
  cwd: string,
): Promise<{ code: number; envelope: Envelope; out: string; err: string }> {
  const result = await invoke(argv, cwd);
  return { ...result, envelope: JSON.parse(result.out) as Envelope };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

async function fixtureProject(name: string): Promise<string> {
  const dir = await copyMinimalFixture(name);
  dirs.push(dir);
  return dir;
}

describe('§3.2 stdout 与 §3.3 退出码', () => {
  it('--help 打纯文本并退出 0，不产出 JSON', async () => {
    const dir = await freshDir('help');
    dirs.push(dir);
    const result = await invoke(['--help'], dir);
    expect(result.code).toBe(0);
    expect(() => {
      JSON.parse(result.out);
    }).toThrow();
    expect(result.out).toContain('psb');
  });

  it('裸 --version 打版本号并退出 0', async () => {
    const dir = await freshDir('version');
    dirs.push(dir);
    const result = await invoke(['--version'], dir);
    expect(result.code).toBe(0);
    expect(result.out.trim()).toBe('0.0.0-test');
  });

  it('未知命令是 usage 错误：退出码 2，且 exitCode 字段与进程一致', async () => {
    const dir = await freshDir('unknown');
    dirs.push(dir);
    const result = await run(['frobnicate'], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.ok).toBe(false);
    expect(result.envelope.errorKind).toBe('usage');
    expect(result.envelope.exitCode).toBe(2);
    expect(result.envelope.schemaVersion).toBe(1);
    expect(result.envelope.cli.name).toBe('psb');
  });

  it('信封只有一个 JSON 对象（行内无多余输出）', async () => {
    const dir = await fixtureProject('one-json');
    const result = await run(['check', '--root', dir], dir);
    const lines = result.out.trim().split('\n');
    expect(lines).toHaveLength(1);
    expect(result.envelope.exitCode).toBe(result.code);
  });
});

describe('§2.1 未实现的命令', () => {
  // Wave 5 起publish 已实现（skill-commands.md §5.4），此前的 not-implemented 拒绝随之
  // 退役；命令面仍要求「未实现的命令必须显式拒绝」，由未来新增命令延续这一条。
  it('publish 在非项目目录上显式拒绝（2 / precondition / not-a-project），不许静默成功', async () => {
    const dir = await freshDir('publish-empty');
    dirs.push(dir);
    const result = await run(['publish', '--root', dir], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.errorKind).toBe('precondition');
    expect(result.envelope.precondition?.reason).toBe('not-a-project');
  });
});

describe('§5.1 init', () => {
  it('空目录初始化成功：写 project.json、git init、首次提交', async () => {
    const dir = await freshDir('init');
    dirs.push(dir);
    const result = await run(['init', '--root', dir, '--name', '示例站'], dir);
    expect(result.code).toBe(0);
    expect(result.envelope.ok).toBe(true);
    expect(existsSync(join(dir, 'project.json'))).toBe(true);
    expect(existsSync(join(dir, '.git'))).toBe(true);
    expect(result.envelope.value?.['noop']).toBe(false);

    const project = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')) as {
      site: { name: string; locales: string[]; preset: string };
    };
    expect(project.site.name).toBe('示例站');
    // §5.1：`--source-locale` 缺省 `zh`，`--locales` 缺省 `[sourceLocale]`。
    expect(project.site.locales).toEqual(['zh']);
  });

  it('显式 --source-locale / --locales 原样落进 project.json', async () => {
    const dir = await freshDir('init-locales');
    dirs.push(dir);
    const result = await invoke(
      ['init', '--root', dir, '--source-locale', 'zh-CN', '--locales', 'zh-CN,en'],
      dir,
    );
    expect(result.code).toBe(0);
    const project = JSON.parse(readFileSync(join(dir, 'project.json'), 'utf8')) as {
      site: { sourceLocale: string; locales: string[] };
    };
    expect(project.site.sourceLocale).toBe('zh-CN');
    expect(project.site.locales).toEqual(['zh-CN', 'en']);
  });

  it('第二次 init 是幂等空跑：ok、noop、created 为空，且字节不变', async () => {
    const dir = await freshDir('init-twice');
    dirs.push(dir);
    const first = await run(['init', '--root', dir, '--name', '示例站'], dir);
    expect(first.code).toBe(0);
    const before = readFileSync(join(dir, 'project.json'), 'utf8');

    const second = await run(['init', '--root', dir, '--name', '别的名字'], dir);
    expect(second.code).toBe(0);
    expect(second.envelope.value?.['noop']).toBe(true);
    expect(second.envelope.value?.['created']).toEqual([]);
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before);
  });

  it('目标目录非空且没有 project.json → 退出码 2，不覆盖', async () => {
    const dir = await freshDir('init-dirty');
    dirs.push(dir);
    const { writeFile } = await import('node:fs/promises');
    await writeFile(join(dir, 'stranger.txt'), 'x', 'utf8');
    const result = await run(['init', '--root', dir], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.precondition?.reason).toBe('target-not-empty');
  });

  it('--locales 不含 --source-locale 是 usage 错误', async () => {
    const dir = await freshDir('init-locale');
    dirs.push(dir);
    const result = await run(
      ['init', '--root', dir, '--source-locale', 'zh-CN', '--locales', 'en'],
      dir,
    );
    expect(result.code).toBe(2);
    expect(result.envelope.errorKind).toBe('usage');
    expect(result.envelope.usage?.arg).toBe('--locales');
  });
});

describe('§5.2 check 是只读命令', () => {
  it('不取锁、不写 dist、不提交：盘上只多出 tests/.tmp 里的这个项目', async () => {
    const dir = await fixtureProject('check-readonly');
    const before = readFileSync(join(dir, 'project.json'), 'utf8');
    const result = await run(['check', '--root', dir], dir);

    expect([0, 1]).toContain(result.code);
    expect(result.envelope.exitCode).toBe(result.code);
    expect(existsSync(join(dir, '.lock'))).toBe(false);
    expect(existsSync(join(dir, 'dist'))).toBe(false);
    expect(readFileSync(join(dir, 'project.json'), 'utf8')).toBe(before);

    if (result.envelope.ok) {
      expect(result.envelope.value?.['readonly']).toBe(false);
      expect(Array.isArray(result.envelope.value?.['conclusions'])).toBe(true);
    } else {
      expect(result.envelope.errorKind).toBe('diagnostics');
    }
  });

  it('check 上带 --no-commit 是 usage 错误（不是被静默忽略）', async () => {
    const dir = await fixtureProject('check-nocommit');
    const result = await run(['check', '--root', dir, '--no-commit'], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.errorKind).toBe('usage');
  });

  it('--only 写不存在的规则 → usage 错误', async () => {
    const dir = await fixtureProject('check-only');
    const result = await run(['check', '--root', dir, '--only', 'CHK-99'], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.errorKind).toBe('usage');
    expect(result.envelope.usage?.arg).toBe('--only');
  });
});

describe('§4.3 / §5.5 session 锁语义', () => {
  it('status 是只读的：退出 0、不建锁', async () => {
    const dir = await fixtureProject('session-status');
    const result = await run(['session', 'status', '--root', dir], dir);
    expect(result.code).toBe(0);
    expect(result.envelope.value?.['writable']).toBe(true);
    expect(result.envelope.value?.['lock']).toBeNull();
    expect(existsSync(join(dir, '.lock'))).toBe(false);
  });

  it('begin 写 mode=session 的锁并返回 sessionId；第二次 begin 必须失败（3）', async () => {
    const dir = await fixtureProject('session-begin');
    const first = await run(['session', 'begin', '--root', dir, '--task', '示例任务'], dir);
    expect(first.code).toBe(0);
    const sessionId = first.envelope.value?.['sessionId'];
    expect(typeof sessionId).toBe('string');

    const lock = JSON.parse(readFileSync(join(dir, '.lock'), 'utf8')) as {
      mode: string;
      sessionId: string;
      task?: string;
    };
    expect(lock.mode).toBe('session');
    expect(lock.sessionId).toBe(sessionId);
    expect(lock.task).toBe('示例任务');

    const second = await run(['session', 'begin', '--root', dir], dir);
    expect(second.code).toBe(3);
    expect(second.envelope.errorKind).toBe('locked');
    // `task` 只进锁记录，不进 locked 快照（ADR-0003 §3）。
    expect(second.envelope.lock?.['task']).toBeUndefined();
    expect(second.envelope.lock?.['mode']).toBe('session');
  });

  it('end 的 sessionId 不匹配 → 退出 3，锁一个字节都不动', async () => {
    const dir = await fixtureProject('session-end-mismatch');
    const begun = await run(['session', 'begin', '--root', dir], dir);
    const sessionId = begun.envelope.value?.['sessionId'];
    const before = readFileSync(join(dir, '.lock'), 'utf8');

    const wrong = await run(['session', 'end', '--root', dir, '--session', ISOLATED], dir);
    expect(wrong.code).toBe(3);
    expect(readFileSync(join(dir, '.lock'), 'utf8')).toBe(before);

    const right = await run(['session', 'end', '--root', dir, '--session', String(sessionId)], dir);
    expect(right.code).toBe(0);
    expect(right.envelope.value?.['removed']).toBe(true);
    expect(existsSync(join(dir, '.lock'))).toBe(false);

    const again = await run(['session', 'end', '--root', dir, '--session', String(sessionId)], dir);
    expect(again.code).toBe(0);
    expect(again.envelope.value?.['removed']).toBe(false);
  });

  it('`.lock` 读不出来：退出 3、lock 为 null，文件一个字节都不动', async () => {
    const dir = await fixtureProject('session-end-unparsable');
    const broken = '{ this is not a lock record';
    await writeFile(join(dir, '.lock'), broken, 'utf8');

    const ended = await run(['session', 'end', '--root', dir, '--session', ISOLATED], dir);
    // §4.2 第 4 步：不可解析也按「被占用」处理，退出码 3。
    expect(ended.code).toBe(3);
    expect(ended.envelope.errorKind).toBe('locked');
    // 不伪造 pid/host：载荷明说「读不出来」，文件不动。
    expect(ended.envelope.lock).toBeNull();
    expect(ended.envelope.lockReadable).toBe(false);
    expect(readFileSync(join(dir, '.lock'), 'utf8')).toBe(broken);

    const build = await run(['build', '--root', dir], dir);
    expect(build.code).toBe(3);
    expect(build.envelope.lockReadable).toBe(false);
    expect(readFileSync(join(dir, '.lock'), 'utf8')).toBe(broken);
  });

  it('force-unlock 必须带 --ack-i-checked，且把删掉的锁内容交还', async () => {
    const dir = await fixtureProject('session-force');
    await run(['session', 'begin', '--root', dir], dir);

    const missing = await run(['session', 'force-unlock', '--root', dir], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--ack-i-checked');

    const done = await run(['session', 'force-unlock', '--root', dir, '--ack-i-checked'], dir);
    expect(done.code).toBe(0);
    expect(done.envelope.value?.['removed']).toBe(true);
    expect(typeof done.envelope.value?.['contents']).toBe('string');
    // §4.3 约定 4：CLI 不留副本，原内容必须回显到 stderr（让 agent 的日志成为证据）。
    expect(done.err).toContain('"mode": "session"');
    expect(existsSync(join(dir, '.lock'))).toBe(false);
  });

  it('session end 缺 --session 是 usage 错误（2），不是 precondition', async () => {
    const dir = await fixtureProject('session-end-missing');
    const result = await run(['session', 'end', '--root', dir], dir);
    expect(result.code).toBe(2);
    expect(result.envelope.errorKind).toBe('usage');
    expect(result.envelope.usage?.arg).toBe('--session');
  });
});
