/**
 * `psb check` 与 `psb verify` 的契约测试（skill-commands.md §5.2 / §2 / §3.3）。
 *
 * 这一组只钉「命令面」的事：级别选择、退出码、`verify` 与 `check --level publish` 的
 * 等价性、以及发布级在没有产物时的 `stale` 口径。规则本身的判决归 `tests/unit/checks`。
 *
 * `verify` 是 `check --level publish` 的**纯别名**（§2），不是第二份实现——所以这里的
 * 等价性用例比较的是两次 stdout，只忽略 `command` 与 `durationMs`。
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';

import { copyMinimalFixture, freshDir, makeDeps, removeDir } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  while (created.length > 0) {
    const dir = created.pop();
    if (dir !== undefined) await removeDir(dir);
  }
});

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly command: string;
  readonly durationMs?: number;
  readonly errorKind?: string;
  readonly diagnostics?: readonly { readonly code: string; readonly severity: string }[];
  readonly value?: Record<string, unknown>;
  readonly conclusions?: readonly { readonly ruleId: string; readonly verdict: string }[];
}

async function project(name: string): Promise<string> {
  const dir = await copyMinimalFixture(name);
  created.push(dir);
  const init = await gitInit(dir);
  expect(init.ok).toBe(true);
  return dir;
}

async function invoke(
  argv: readonly string[],
  cwd: string,
): Promise<{ code: number; json: Envelope; out: string }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main([...argv], deps);
  const stdout = out.join('');
  expect(stdout.endsWith('\n')).toBe(true);
  const lines = stdout.trimEnd().split('\n');
  expect(lines).toHaveLength(1);
  return { code, json: JSON.parse(lines[0] ?? '{}') as Envelope, out: stdout };
}

/** §2 的别名口径：除 `command` 与 `durationMs` 外两次输出必须一致。 */
function withoutAliasNoise(stdout: string): Record<string, unknown> {
  const parsed = JSON.parse(stdout) as Record<string, unknown>;
  delete parsed['command'];
  delete parsed['durationMs'];
  return parsed;
}

function conclusionsOf(json: Envelope): readonly { ruleId: string; verdict: string }[] {
  const value = json.value;
  const list = value?.['conclusions'];
  return Array.isArray(list) ? (list as { ruleId: string; verdict: string }[]) : [];
}

describe('§5.2 check 的级别与只读性', () => {
  it('默认跑 save/relation/source：首页地址 index 豁免保留字 ⇒ 退出 0，且不建锁、不建 dist', async () => {
    const dir = await project('check-default');
    const result = await invoke(['check', '--root', dir], dir);

    // 首页的 `index` 不是用户可选 slug，CHK-01 对它豁免（ADR-0019 / D-085）。
    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    expect(result.json.value?.['level']).toEqual(['save', 'relation', 'source']);
    expect(result.json.value?.['readOnly']).toBe(true);
    expect(result.json.diagnostics ?? []).toEqual([]);

    // §5.2「写：一个字节都不写」——只读命令也不取锁（§3.5）。
    expect(existsSync(join(dir, '.lock'))).toBe(false);
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('作品地址撞保留字仍然退出 1（豁免只给首页）', async () => {
    const dir = await project('check-reserved-work');
    const file = join(dir, 'project.json');
    const { readFileSync, writeFileSync } = await import('node:fs');
    const data = JSON.parse(readFileSync(file, 'utf8')) as {
      addresses: Record<string, Record<string, string>>;
    };
    data.addresses['zh-CN'] = {
      ...data.addresses['zh-CN'],
      '01JD8Q2W3X4Y5Z6A7B8C9D0E2G': 'works',
    };
    writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);

    const result = await invoke(['check', '--root', dir], dir);

    expect(result.code).toBe(1);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('diagnostics');
    expect(result.json.diagnostics?.map((entry) => entry.code)).toContain('address.reserved_word');
  });

  it('--only 赢过 --level：只跑 CHK-02 时没有保留字结论，退出 0', async () => {
    const dir = await project('check-only');
    const result = await invoke(['check', '--root', dir, '--only', 'CHK-02'], dir);

    expect(result.code).toBe(0);
    expect(result.json.ok).toBe(true);
    expect(conclusionsOf(result.json).map((entry) => entry.ruleId)).toEqual(['CHK-02']);
    expect(conclusionsOf(result.json)[0]?.verdict).toBe('pass');
  });

  it('check 不改 project.json 一个字节', async () => {
    const dir = await project('check-bytes');
    const before = await import('node:fs').then(({ readFileSync }) =>
      readFileSync(join(dir, 'project.json'), 'utf8'),
    );

    await invoke(['check', '--root', dir], dir);

    const after = await import('node:fs').then(({ readFileSync }) =>
      readFileSync(join(dir, 'project.json'), 'utf8'),
    );
    expect(after).toBe(before);
  });
});

describe('§5.2 发布级：没有产物是 stale，不是错误也不是通过', () => {
  it('dist 不存在 ⇒ 退出 1、CHK-12 stale、带 build.stale、artifactPresent=false', async () => {
    const dir = await project('check-publish-missing');
    const result = await invoke(['check', '--root', dir, '--level', 'publish'], dir);

    expect(result.code).toBe(1);
    expect(result.json.ok).toBe(false);
    expect(result.json.errorKind).toBe('diagnostics');
    expect(result.json.value?.['artifactPresent']).toBe(false);

    const chk12 = conclusionsOf(result.json).find((entry) => entry.ruleId === 'CHK-12');
    expect(chk12?.verdict).toBe('stale');
    // 顶层 diagnostics[] 必须放「导致失败的那条」——build.stale 是 warning 级，不能因此漏掉。
    expect(result.json.diagnostics?.map((entry) => entry.code)).toContain('build.stale');
  });

  it('build 之后再 check --level publish：artifactPresent=true', async () => {
    const dir = await project('check-publish-present');
    const built = await invoke(['build', '--root', dir], dir);
    expect(built.code).toBe(0);

    const result = await invoke(['check', '--root', dir, '--level', 'publish'], dir);

    expect(result.json.value?.['artifactPresent']).toBe(true);
  });
});

describe('§2 verify 是 check --level publish 的纯别名', () => {
  it('同一状态下两次 stdout 除 command / durationMs 外逐字节相同', async () => {
    const dir = await project('verify-alias');

    const verify = await invoke(['verify', '--root', dir], dir);
    const check = await invoke(['check', '--root', dir, '--level', 'publish'], dir);

    expect(verify.code).toBe(check.code);
    expect(verify.json.command).toBe('verify');
    expect(check.json.command).toBe('check');
    expect(withoutAliasNoise(verify.out)).toEqual(withoutAliasNoise(check.out));
  });
});

describe('§5.2 check 的读入失败', () => {
  it('不是项目目录 ⇒ 2 / precondition / not-a-project', async () => {
    const dir = await freshDir('check-not-a-project');
    created.push(dir);

    const result = await invoke(['check', '--root', dir], dir);

    expect(result.code).toBe(2);
    expect(result.json.errorKind).toBe('precondition');
  });
});
