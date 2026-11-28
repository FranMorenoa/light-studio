/**
 * 提交身份（ADR-0088 的随包 Git 条目接替决议）。
 *
 * 首次建站必须能在用户**没有配置过 Git 作者**的机器上完成，且首笔记录的署名要能
 * 明确归属到本应用。做法有两层：
 * - 显式身份：调用方（`psb init` 的首笔提交）传入 `APP_GIT_IDENTITY`，只以
 *   `-c user.name=... -c user.email=...` 作用于这一条命令，不写任何配置；
 * - 回退身份：后续由界面/命令产生的提交，若用户已经配置了 `user.name` 与
 *   `user.email` 就沿用用户的（`resolveCommitIdentity` 返回 `null`），否则同样用
 *   应用身份，保证「保存 = 一次提交」在裸机上也能成立。
 *
 * 不用 `git var GIT_AUTHOR_IDENT`：它在缺配置时直接以 128 退出，无法区分「没配置」
 * 与「配置坏了」；两次 `git config --get` 能给出可判定的结果。
 */

import { runGit } from './run.js';

/** 应用身份：作用域仅限单条 `git commit -c ...`，不写用户配置。 */
export const APP_GIT_IDENTITY = {
  name: 'PSB 摄影建站工具',
  email: 'psb@localhost',
} as const;

export interface CommitIdentity {
  readonly name: string;
  readonly email: string;
}

/**
 * 用户是否已经配置了完整的提交身份。
 *
 * 返回 `null` 表示两项都有非空值（沿用用户配置）；任一缺失返回 `null` 之外的
 * 应用身份，由调用方作为 `-c` 传入。
 */
export async function resolveCommitIdentity(root: string): Promise<CommitIdentity | null> {
  const name = await runGit(root, ['config', '--get', 'user.name']);
  const email = await runGit(root, ['config', '--get', 'user.email']);
  const hasName = name.exitCode === 0 && name.stdout.trim() !== '';
  const hasEmail = email.exitCode === 0 && email.stdout.trim() !== '';
  return hasName && hasEmail ? null : APP_GIT_IDENTITY;
}
