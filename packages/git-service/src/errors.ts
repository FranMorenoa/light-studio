/**
 * `git-service` 的失败模型。
 *
 * 规则与 `project-io/src/errors.ts` 同一条：**有诊断 code 的失败走 `Result`，没有 code
 * 的失败走类型化异常**。diagnostics.md 的 46 条 code 里与 git 相关的只有 `git.lock_conflict`
 * 一条（§6.8），因此「git 未安装 / 不是仓库 / git 命令失败 / 提交信息不合规」这四类只能
 * 抛异常，由 `apps/*` 与 `skill-cli` 映射成 `errorKind: 'env' | 'precondition' | 'schema'`
 * （skill-commands.md §3.4，退出码 4 / 2 / 2）。
 *
 * 为什么不伪造一个 `repo.*` code：packages.md §5.4 提到「映射成 `repo.*` 诊断」，但
 * diagnostics.md 里**没有任何 `repo.*` code**，新增 code 必须走 §11 的冻结流程。属于契约
 * 缺口，已记进 `_handoff/D.md` 待拍板，不在本轮擅自扩集合。
 */

export type GitServiceErrorReason =
  /** PATH 上找不到 `git`（`execa` 抛 ENOENT）。 */
  | 'git-not-found'
  /** 目标目录不是 git 仓库（`git` 退出码非 0 且 stderr 说明 not a git repository）。 */
  | 'not-a-repository'
  /** `git` 正常启动但命令失败（非 ENOENT、非「不是仓库」）。 */
  | 'git-failed'
  /** 提交信息不符合 skill-commands.md §7 的固定格式，或含时间戳/随机串。 */
  | 'invalid-message';

/**
 * git 层的失败。
 *
 * 字段机器可读：`reason` 供上层分支，`exitCode` / `stderr` 是「输出留档」要求
 * （packages.md §5.4 拥有「系统 git 调用与输出留档」）的载体，**不得直接展示给用户**
 * （文案按 code 查表，AGENTS.md 红线 3）。
 */
export class GitServiceError extends Error {
  readonly reason: GitServiceErrorReason;
  readonly exitCode: number | null;
  readonly stderr: string;
  /** 出错的子命令（不含 `-c` 前置项），只用于日志与 evidence。 */
  readonly command: readonly string[];

  constructor(
    reason: GitServiceErrorReason,
    message: string,
    options: {
      exitCode?: number | null;
      stderr?: string;
      command?: readonly string[];
      cause?: unknown;
    } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'GitServiceError';
    this.reason = reason;
    this.exitCode = options.exitCode ?? null;
    this.stderr = options.stderr ?? '';
    this.command = options.command ?? [];
  }
}
