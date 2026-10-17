/**
 * `@psb/git-service` 的公共出口。
 *
 * 只导出契约（packages.md §5.4）与本轮任务点名的六个命令。**不导出**内部辅助
 * （`parseStatusHeader` / `parseCommitRecords` / `collectStatusEntry`）——它们随时可以改。
 */

export type {
  CommitEntry,
  CommitResult,
  Diagnostic,
  DiagnosticParam,
  DiagnosticTarget,
  DiagnosticTargetKind,
  GitInfo,
  GitStatus,
  Result,
  Severity,
} from './types.js';

export { GitServiceError } from './errors.js';
export type { GitServiceErrorReason } from './errors.js';

export { gitIndexLockPath, probeGit, runGit, throwForFailure } from './run.js';
export type { GitRunResult, RunGitOptions } from './run.js';

export { createGitQueue } from './queue.js';
export type { GitQueue } from './queue.js';

export {
  assertCommitMessage,
  assertDeterministicMessage,
  formatCommitMessage,
} from './commit-message.js';
export type { CommitMessageInput } from './commit-message.js';

export { indexLockConflictDiagnostic } from './diagnostics.js';

export { gitAdd, gitCommit, gitDiff, gitInit, gitLog, gitStatus } from './commands.js';

export { createGitService } from './service.js';
export type { GitService } from './service.js';
