/**
 * 命令注册表（`packages.md` §5.12 的 `createProgram`）。
 *
 * 契约里 `createProgram(deps: KernelDeps): Command` 返回的是 `commander` 的 `Command`，
 * 而 `commander` 不在 `toolchain.md` §4.2 的运行时依赖白名单里（两份冻结文档冲突，
 * 见手记 E-04）。所以本实现的 `Program` 是自有形状：`commands` 是只读注册表，
 * `run(argv)` 直接转给 `main`。对调用方而言用法一样（`await createProgram(deps).run(argv)`），
 * 只是拿不到 commander 的链式 API——CLI 侧也确实不需要。
 *
 * 参数面**不在这里重述**：`args.ts` 的 `GLOBAL_OPTIONS` / `COMMAND_OPTIONS` 是唯一来源，
 * 本文件只是把它按命令投影成注册表条目。加选项只改 `args.ts` 一处。
 */

import {
  COMMAND_NAMES,
  COMMAND_OPTIONS,
  GLOBAL_OPTIONS,
  SESSION_ACTIONS,
  SESSION_OPTIONS,
  type CommandName,
  type OptionSpec,
  type SessionAction,
} from './args.js';
import { main } from './main.js';
import type { KernelDeps } from './types.js';

/** 一条命令的公开描述：名字、一句话摘要、参数面、是否写盘、是否取锁（§2.1 的表）。 */
export interface CommandSpec {
  readonly name: CommandName | `${CommandName} ${SessionAction}`;
  readonly summary: string;
  /** 本命令自己的选项（不含全局选项）。 */
  readonly options: readonly OptionSpec[];
  /** 是否写盘（`check` / `verify` / `session status` 为 false）。 */
  readonly writes: boolean;
  /** 是否需要在写之前取 `.lock`。 */
  readonly takesLock: boolean;
  /** 阶段 1 是否已实现；未实现的必须回 `precondition: 'not-implemented'`（§2.1 注 2）。 */
  readonly implemented: boolean;
}

const COMMAND_SUMMARY: Readonly<Record<CommandName, string>> = {
  init: '初始化项目并做首次提交',
  check: '只读检查，不写盘不提交',
  build: '构建站点产物到 dist/',
  publish: '构建（强制重建）并发布到正式目录',
  verify: 'check --level publish 的纯别名',
  session: '会话锁：begin / status / end / force-unlock',
};

const SESSION_SUMMARY: Readonly<Record<SessionAction, string>> = {
  begin: '申请会话锁（非幂等）',
  status: '只读查看锁与写权限',
  end: '结束本会话并释放锁',
  'force-unlock': '人工确认后强制释放任意锁（不回滚、不留副本）',
};

/** 阶段 1 未实现的两条命令（`skill-commands.md` §2 的「阶段」列）。 */
// Wave 5 起 publish 已实现（skill-commands.md §5.4）；本集合为空，留给未来未实现的命令。
const NOT_IMPLEMENTED: ReadonlySet<CommandName> = new Set<CommandName>([]);

function specFor(name: CommandName): readonly CommandSpec[] {
  if (name === 'session') {
    return SESSION_ACTIONS.map((action) => ({
      name: `session ${action}` as const,
      summary: SESSION_SUMMARY[action],
      options: SESSION_OPTIONS[action],
      writes: action !== 'status',
      takesLock: action !== 'status',
      implemented: true,
    }));
  }
  return [
    {
      name,
      summary: COMMAND_SUMMARY[name],
      options: COMMAND_OPTIONS[name],
      writes: name === 'init' || name === 'build' || name === 'publish',
      // `check` / `verify` 永不取锁（§5.2 / §4.2）。
      takesLock: name === 'init' || name === 'build' || name === 'publish',
      implemented: !NOT_IMPLEMENTED.has(name),
    },
  ];
}

/** 全部命令条目（顺序与 `args.ts` 的 `COMMAND_NAMES` 一致）。 */
export const COMMAND_SPECS: readonly CommandSpec[] = COMMAND_NAMES.flatMap((name) => [
  ...specFor(name),
]);

export interface Program {
  readonly commands: readonly CommandSpec[];
  /** 全局选项表（所有命令共用，§3.1）。 */
  readonly globalOptions: readonly OptionSpec[];
  run(argv: readonly string[]): Promise<number>;
}

/** 造一个 `Program`；`deps` 由入口（`cli.ts`）或测试提供。 */
export function createProgram(deps: KernelDeps): Program {
  return {
    commands: COMMAND_SPECS,
    globalOptions: GLOBAL_OPTIONS,
    run: (argv) => main([...argv], deps),
  };
}
