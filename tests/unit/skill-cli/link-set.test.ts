/**
 * `psb link set` 四模式的命令面测试（ADR-0037 §2.3 ⑦⑧⑨⑩）。
 *
 * typical 夹具有现成的合集父子与多模块页面（零诊断）；minimal 夹具有单条导航项。
 * 断言契约：before/after 对照、退出码（槽位冲突 2 而不是 1，ADR-0037 §2.4.3 注记）、
 * 盘上文件的真实变化。
 *
 * W16 S7 P3 迁移说明：本片在**合法 v1 项目**上给 CLI 源写动作加了只读门
 * （`cliSourceWriteGate`），因此原 ⑦⑧⑨⑩ 的 11 个写动作 `it` 在 v1 盘面一律
 * 先被门拒，不能继续在本文件以「合法 v1 直接写」的形态存在。这 11 例的**业务
 * 断言逐条保留**，已迁入 `cli-source-write-algorithm.test.ts`（受控层：局部放行
 * 旧版本上限层、改跑合法 v2 夹具，仍走真实 `main(argv, deps)` 入口；该文件不
 * 证明真实 v2 / CLI 写权限已开放）。本文件保留 1 例锁外解析层 `usage` 用例。
 * 迁移前 11 例的首败证据见仓外 `migration-first-fail.log`。
 */

import { afterEach, describe, expect, it } from 'vitest';

import { gitInit } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { copyTypicalFixture, makeDeps, removeDir } from './helpers.js';

const C_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const C_CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const W1 = '01JD8Q2W3X4Y5Z6A7B8C9DW001';

interface Envelope {
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly usage?: { readonly arg: string };
  readonly precondition?: { readonly reason: string };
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

async function typical(name: string): Promise<string> {
  const dir = await copyTypicalFixture(name);
  dirs.push(dir);
  // 写入命令默认产生 Git 记录（§7），happy path 必须有仓才能收尾。
  const initialized = await gitInit(dir);
  expect(initialized.ok).toBe(true);
  return dir;
}

describe('⑦ link set --work（挪成员关系）', () => {
  it('参数错：缺 --collection → usage；--work 模式带 --parent → usage', async () => {
    const dir = await typical('link-work-bad');
    const missing = await run(['link', 'set', '--root', dir, '--work', W1], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--collection');

    const forbidden = await run(
      ['link', 'set', '--root', dir, '--work', W1, '--collection', C_CHILD, '--parent', C_ROOT],
      dir,
    );
    expect(forbidden.code).toBe(2);
    expect(forbidden.envelope.usage?.arg).toBe('--parent');
  });
});
