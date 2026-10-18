/**
 * `@psb/skill-cli` 的公开面（`docs/architecture/packages.md` §5.12）。
 *
 * 契约要求的六件事在这里都能拿到：`ERROR_KINDS`、`EXIT_BY_ERROR_KIND`、`CommandContext`、
 * `CommandSpec`、`createProgram`、`main`。其余导出是让 Studio 与测试复用同一实现用的
 * （读盘层、检查装配、锁用法），不是第二套入口。
 *
 * 与 §5.12 的三处有意偏差（都在手记里列为待拍板，不在这里偷偷消化）：
 * 1. 第三方依赖 `commander` 不引入（`toolchain.md` §4.2 白名单里没有，两份冻结文档冲突）；
 * 2. `CommandSpec.args` 是自有选项描述，不是 `z.ZodTypeAny`（同上，零第三方依赖）；
 * 3. `CommandSpec.run` 回 `CommandOutcome`（带载荷），不是 `ErrorKind | 'none'`。
 */

export {
  ERROR_KINDS,
  EXIT_BY_ERROR_KIND,
  EXIT_OK,
  ENVELOPE_SCHEMA_VERSION,
  exitCodeForConclusions,
  failure,
  serializeEnvelope,
  success,
} from './envelope.js';
export type {
  Envelope,
  EnvelopeBase,
  EnvelopeConclusionSummary,
  ErrorKind,
  Failure,
  FailureEnvelope,
  LockSnapshot,
  SuccessEnvelope,
} from './envelope.js';

export { OK, failed, succeeded } from './types.js';
export type { CommandContext, CommandOutcome, KernelDeps } from './types.js';

export { COMMAND_SPECS, createProgram } from './program.js';
export type { CommandSpec, Program } from './program.js';

export { HELP_TEXT, main } from './main.js';
export { PSB_VERSION, BUILTIN_TEMPLATES_ENV, systemDeps } from './deps.js';
export { createUlid } from './ulid.js';

export {
  COMMAND_NAMES,
  COMMAND_OPTIONS,
  GLOBAL_OPTIONS,
  SESSION_ACTIONS,
  SESSION_OPTIONS,
  CHECK_LEVELS,
  parseInvocation,
} from './args.js';
export type {
  BuildArgs,
  CheckArgs,
  CommandName,
  GlobalArgs,
  InitArgs,
  Invocation,
  OptionSpec,
  ParseOutcome,
  PublishArgs,
  PublishExclude,
  SessionAction,
  SessionArgs,
} from './args.js';

export {
  RULE_LEVEL,
  runChecks,
  summarize,
  blockingDiagnostics,
  hasRuleCrashed,
} from './check-run.js';
export type { CheckLevel, CheckRun, CheckRunOptions, Conclusion } from './check-run.js';

export {
  loadLayers,
  loadContent,
  loadAssetFiles,
  versionGate,
  readFrontMatter,
} from './project.js';
export type { ContentLayers, LoadResult, ProjectLayers } from './project.js';

export { loadPreset } from './templates.js';
export type { PresetLoad, PresetLoadInput } from './templates.js';

export { buildCheckInput } from './check-input.js';
export type { CheckInputOptions } from './check-input.js';

export {
  LOCK_POLL_MS,
  assertStillWritable,
  failureForPermission,
  toLockSnapshot,
  waitForWritable,
  withWriteLock,
} from './lock.js';

export { runInit } from './commands/init.js';
export { runCheck } from './commands/check.js';
export { runBuild } from './commands/build.js';
export { runPublish } from './commands/publish.js';
export { runSession } from './commands/session.js';
