/**
 * `psb publish`——阶段 2 的命令（skill-commands.md §5.4）。
 *
 * 阶段 1 **不实现**它，而且必须按 §2.1 第 2 条**明确拒绝**：
 * 退出码 2、`errorKind: 'precondition'`、`reason: 'not-implemented'`。
 *
 * 原文（§2.1 第 2 条）：阶段 1 只要求 init / check / build + session 组，
 * publish 与 verify 的语义先定义、实现留到后面；**未实现的命令必须返回退出码 2 且
 * reason 为 `not-implemented`，绝不能悄悄返回 0**——否则 Skill 会把「发布成功」
 * 当成既成事实写进用户项目的历史里。
 *
 * 为什么不在阶段 1 先凑一个能跑的版本：发布涉及 `publish-record.json`、
 * `.trash/` 保留策略、撤回与旧地址页（build-output.md §9/§10），还要按 §5.4
 * 强制重建而不是把 `.preview/` 改名顶替；这些语义在阶段 2 才冻结。
 */

import type { GlobalArgs, PublishArgs } from '../args.js';
import { preconditionError } from '../errors.js';
import { failed } from '../types.js';
import type { CommandContext, CommandOutcome } from '../types.js';

/**
 * `psb publish` 的命令入口（skill-commands.md §5.4，阶段 2 实现）。
 *
 * 现在只做一件事：按 §2.1 第 2 条返回「未实现」，不校验参数、不读项目、不碰盘。
 */
// 签名必须与其它命令一致地是 async（main.ts 统一 await），但未实现的命令没有异步工作可等。
// eslint-disable-next-line @typescript-eslint/require-await -- 阶段 2 的实现才会真的等 I/O
export async function runPublish(
  ctx: CommandContext,
  input: { readonly global: GlobalArgs; readonly publish: PublishArgs },
): Promise<CommandOutcome> {
  // 失败要说明「为什么」，但这句是解释失败、不是进度，所以不受 `--quiet` 抑制。
  // 走注入的 stderr（`KernelDeps`）而不是 `process.stderr`，测试才拿得到这句输出。
  ctx.deps.stderr(
    'psb: publish 属于阶段 2（skill-commands.md §5.4），本版本未实现：退出码 2 / precondition / not-implemented。\n',
  );
  return failed(preconditionError('not-implemented', input.global.root));
}
