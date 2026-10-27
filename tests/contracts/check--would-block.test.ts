/**
 * 契约测试（ADR-0053 §2.2-3 / D-192）：`check` 值里的 `wouldBlock[]` 只承载升级判定。
 *
 * 两条形状约束在这里钉死（与 T7 同层，随 `pnpm check` 跑）：
 * 1. 每一项的 `(code, target)` 必同时出现在本次 `conclusions[].diagnostics` 里——
 *    wouldBlock 是「诊断 + 一项诊断里没有的额外事实（上一版发布记录）」推出的结论，
 *    不是诊断的第二份存放（skill-commands.md §3.2 第 5 条：同一事实两处存放必分叉）；
 * 2. 非发布级整键省略（不是空数组）——「发布级零命中」与「非发布级」在 stdout 上
 *    必须可区分。
 *
 * 不引用 `scripts/check-skill-commands.mjs`：该脚本在仓库里不存在（ADR-0053 §4-4），
 * §2.2-3 的约束一律落在本契约测试。
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { gitInit } from '../../packages/git-service/src/index.js';
import { main } from '../../packages/skill-cli/src/main.js';

import { copyTypicalFixture, makeDeps, removeDir } from '../unit/skill-cli/helpers.js';

interface Envelope {
  readonly ok: boolean;
  readonly exitCode: number;
  readonly value?: {
    readonly conclusions?: readonly {
      readonly diagnostics?: readonly {
        readonly code: string;
        readonly target: { readonly kind: string; readonly id: string };
      }[];
    }[];
    readonly wouldBlock?: readonly {
      readonly code: string;
      readonly target: { readonly kind: string; readonly id: string };
      readonly reason: string;
    }[];
  };
}

let dir: string;

beforeAll(async () => {
  // 夹具的 W005 是天生的单帧组照：首发布（无上一版记录 → 不注入）让它「曾公开」，
  // 此后发布级 check 对同一盘面必命中恰一项——这是两条约束都能断言的最小盘面。
  dir = await copyTypicalFixture('contract-check-wouldblock');
  const init = await gitInit(dir);
  expect(init.ok).toBe(true);
  const { deps } = makeDeps(dir);
  const code = await main(['publish', '--root', dir, '--no-commit'], deps);
  expect(code).toBe(0);
});

afterAll(async () => {
  await removeDir(dir);
});

async function invoke(argv: readonly string[]): Promise<Envelope> {
  const { deps, out } = makeDeps(dir);
  const code = await main([...argv], deps);
  return { exitCode: code, ...(JSON.parse(out.join('').trimEnd()) as Omit<Envelope, 'exitCode'>) };
}

describe('ADR-0053：wouldBlock 的形状约束', () => {
  it('发布级命中：每项 (code, target) 都在 conclusions[].diagnostics 里，不复制 params / 文案', async () => {
    const result = await invoke(['check', '--root', dir, '--level', 'publish']);
    const value = result.value;
    if (value === undefined) {
      throw new Error('check 应当成功返回值');
    }
    const wouldBlock = value.wouldBlock;
    if (wouldBlock === undefined || wouldBlock.length === 0) {
      throw new Error('该盘面必命中升级（W005 曾公开且是单帧组照），wouldBlock 不应省略');
    }

    const emitted = new Set<string>();
    for (const conclusion of value.conclusions ?? []) {
      for (const diagnostic of conclusion.diagnostics ?? []) {
        emitted.add(`${diagnostic.code}|${diagnostic.target.kind}|${diagnostic.target.id}`);
      }
    }
    for (const item of wouldBlock) {
      expect(emitted.has(`${item.code}|${item.target.kind}|${item.target.id}`)).toBe(true);
      // 只承载判定：键集恰好是 code / target / reason，无 params、evidence、文案。
      expect(Object.keys(item).sort()).toEqual(['code', 'reason', 'target']);
      expect(item.reason).toBe('previously-published');
    }
  });

  it('非发布级：整键省略，不是空数组', async () => {
    const save = await invoke(['check', '--root', dir]);
    expect(save.value).toBeDefined();
    expect('wouldBlock' in (save.value ?? {})).toBe(false);
  });
});
