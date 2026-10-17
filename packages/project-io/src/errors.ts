/**
 * 读 `project.json` 时的「不是项目」类失败。
 *
 * 为什么是异常而不是 `Result.ok === false`：
 * `docs/specs/diagnostics.md` 的 46 条 code 是冻结集合，其中没有任何一条表示
 * 「project.json 读不出来 / JSON 语法错 / 字段形状不合法」。`Result` 的失败分支
 * 必须带上 diagnostic code（testing.md §2.5「失败必须可归因」），伪造一个不存在的
 * code 会破坏 diagnostics.md §11 的冻结条件。而 `docs/specs/skill-commands.md`
 * §3.4 已明确这类拒绝属于 CLI 层的 `errorKind: 'schema'` / `'precondition'`
 * （退出码 2），本身不带 code。
 *
 * 因此本包的分工是一条规则：**有 code 的失败走 `Result`，没 code 的失败走本异常**，
 * 由 `apps/*` / `skill-cli` 统一映射成 `errorKind`。
 */
export type ProjectFileErrorReason =
  /** 路径不存在、不可读、或不是文件。 */
  | 'unreadable'
  /** 内容不是合法 JSON。 */
  | 'invalid-json'
  /** JSON 合法但不是 `zProject` 的形状（`data-model.md` §6.4）。 */
  | 'invalid-shape';

/**
 * `project.json` 读取失败。
 *
 * 字段是机器可读的：`reason` 供上层分支，`path` 供 `evidence.path` 定位，
 * `detail` 只用于调试日志，**不得直接展示给用户**（AGENTS.md 红线 3）。
 */
export class ProjectFileError extends Error {
  readonly path: string;
  readonly reason: ProjectFileErrorReason;
  readonly detail: string;

  constructor(path: string, reason: ProjectFileErrorReason, detail: string) {
    super(`project file ${reason}: ${path}${detail === '' ? '' : ` (${detail})`}`);
    this.name = 'ProjectFileError';
    this.path = path;
    this.reason = reason;
    this.detail = detail;
  }
}
