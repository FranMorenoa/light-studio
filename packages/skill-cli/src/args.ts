/**
 * 参数解析（skill-commands.md §3.1 / §5）。
 *
 * 为什么手写而不是用 `commander`：`packages.md` §5.12 把第三方依赖写成 `commander`，
 * 但 `toolchain.md` §4.2 的内核运行时依赖白名单里没有它——两份冻结文档互相矛盾，
 * 加依赖要开 ADR（AGENTS.md §4「加依赖」）。本实现因此**零第三方依赖**，把冲突写成
 * 手记里的待拍板项，而不是自己选一边。
 *
 * 解析分两步，顺序不能反：
 * 1. `tokenize` 只切词并识别「这是哪个命令的哪个选项」，不判值；
 * 2. `parseInvocation` 按 §3.1/§5 的每行规则逐条判值，失败一律造 `usage` 错误，
 *    载荷固定 `{ arg, expected, received }`（§3.4）。
 *
 * `--help` / `--version` 在判值之前短路（契约说它们是唯二打纯文本到 stdout 的调用）。
 */

import { isAbsolute, resolve } from 'node:path';

import { zId, zLocale } from '@psb/core-schema';
import type { DiagnosticCategory } from '@psb/core-schema';
import { findRule, type RuleId } from '@psb/checks';

import { usageError, type CliFailure } from './errors.js';

/** 五条业务命令 + 会话锁组。 */
export type CommandName = 'init' | 'check' | 'build' | 'publish' | 'verify' | 'session';

/** `psb session` 的四个动作。 */
export type SessionAction = 'begin' | 'status' | 'end' | 'force-unlock';

/** §3.1 的四级检查时机（与 `core-schema` 的 `DiagnosticCategory` 同值）。 */
export const CHECK_LEVELS: readonly DiagnosticCategory[] = [
  'save',
  'relation',
  'source',
  'publish',
];

export interface GlobalArgs {
  /** 已解析成绝对路径（§3.1：`--root` 必须是绝对路径）。 */
  readonly root: string;
  readonly session?: string;
  readonly waitSeconds: number;
  /** `--no-commit`；只在 init / build / publish 上合法。 */
  readonly noCommit: boolean;
  readonly quiet: boolean;
}

export interface InitArgs {
  readonly name?: string;
  readonly author: string;
  readonly sourceLocale: string;
  readonly locales: readonly string[];
  readonly preset: string;
  readonly assetsDir?: string;
}

export interface CheckArgs {
  readonly levels: readonly DiagnosticCategory[];
  readonly only: readonly string[];
  readonly assertWritable: boolean;
}

export interface BuildArgs {
  readonly locales: readonly string[];
  readonly preview: boolean;
  readonly allowPartial: boolean;
}

export interface PublishExclude {
  readonly kind: 'page' | 'work';
  readonly id: string;
}

export interface PublishArgs {
  readonly locales: readonly string[];
  readonly excludes: readonly PublishExclude[];
}

export interface SessionArgs {
  readonly action: SessionAction;
  readonly task?: string;
  readonly assertWritable: boolean;
  readonly ackIChecked: boolean;
  readonly reason?: string;
}

export interface Invocation {
  readonly command: CommandName;
  readonly sessionAction?: SessionAction;
  readonly global: GlobalArgs;
  readonly init?: InitArgs;
  readonly check?: CheckArgs;
  readonly build?: BuildArgs;
  readonly publish?: PublishArgs;
  readonly session?: SessionArgs;
  /** 规范化后的命令名，用于信封的 `command` 字段（如 `session begin`）。 */
  readonly commandLabel: string;
}

export interface ParseOutcome {
  readonly help: boolean;
  readonly version: boolean;
  /** 帮助/版本之外的正常调用。 */
  readonly invocation?: Invocation;
}

/* ------------------------------------------------------------------------------------------ */
/* 选项表（§3.1 全局 + §5 逐命令）                                                              */
/* ------------------------------------------------------------------------------------------ */

type OptionKind = 'value' | 'flag';

/** 选项描述：`program.ts` 的 `CommandSpec` 直接复用这张表，避免第二份参数面。 */
export interface OptionSpec {
  readonly name: string;
  readonly kind: OptionKind;
  readonly repeatable?: boolean;
}

export const GLOBAL_OPTIONS: readonly OptionSpec[] = [
  { name: 'root', kind: 'value' },
  { name: 'session', kind: 'value' },
  { name: 'wait', kind: 'value' },
  { name: 'no-commit', kind: 'flag' },
  { name: 'quiet', kind: 'flag' },
  { name: 'help', kind: 'flag' },
  { name: 'version', kind: 'flag' },
];

export const COMMAND_OPTIONS: Readonly<Record<CommandName, readonly OptionSpec[]>> = {
  init: [
    { name: 'name', kind: 'value' },
    { name: 'author', kind: 'value' },
    { name: 'source-locale', kind: 'value' },
    { name: 'locales', kind: 'value' },
    { name: 'preset', kind: 'value' },
    { name: 'assets', kind: 'value' },
  ],
  check: [
    { name: 'level', kind: 'value', repeatable: true },
    { name: 'only', kind: 'value', repeatable: true },
    { name: 'assert-writable', kind: 'flag' },
  ],
  build: [
    { name: 'locale', kind: 'value', repeatable: true },
    { name: 'preview', kind: 'flag' },
    { name: 'allow-partial', kind: 'flag' },
  ],
  publish: [
    { name: 'locale', kind: 'value', repeatable: true },
    { name: 'exclude', kind: 'value', repeatable: true },
    { name: 'ack-i-checked', kind: 'flag' },
  ],
  verify: [],
  session: [],
};

export const SESSION_OPTIONS: Readonly<Record<SessionAction, readonly OptionSpec[]>> = {
  begin: [{ name: 'task', kind: 'value' }],
  status: [{ name: 'assert-writable', kind: 'flag' }],
  end: [],
  'force-unlock': [
    { name: 'ack-i-checked', kind: 'flag' },
    { name: 'reason', kind: 'value' },
  ],
};

export const COMMAND_NAMES: readonly CommandName[] = [
  'init',
  'check',
  'build',
  'publish',
  'verify',
  'session',
];

export const SESSION_ACTIONS: readonly SessionAction[] = ['begin', 'status', 'end', 'force-unlock'];

/* ------------------------------------------------------------------------------------------ */
/* 切词                                                                                        */
/* ------------------------------------------------------------------------------------------ */

interface RawTokens {
  readonly command: string;
  readonly subcommand: string | undefined;
  readonly values: ReadonlyMap<string, readonly string[]>;
  readonly flags: ReadonlySet<string>;
}

function isCommandName(value: string): value is CommandName {
  return (COMMAND_NAMES as readonly string[]).includes(value);
}

function isSessionAction(value: string): value is SessionAction {
  return (SESSION_ACTIONS as readonly string[]).includes(value);
}

/** 取值型的选项后面必须跟一个非选项的值；缺失时报 `usage`（§3.4）。 */
function tokenize(argv: readonly string[]): RawTokens | CliFailure {
  const values = new Map<string, string[]>();
  const flags = new Set<string>();
  const positional: string[] = [];

  let command: string | undefined;
  let subcommand: string | undefined;
  let commandSpecs: readonly OptionSpec[] = [];

  const findSpec = (name: string): OptionSpec | undefined => {
    const global = GLOBAL_OPTIONS.find((option) => option.name === name);
    if (global !== undefined) {
      return global;
    }
    const own = commandSpecs.find((option) => option.name === name);
    if (own !== undefined) {
      return own;
    }
    const sessionSpec =
      command === 'session' ? SESSION_OPTIONS[subcommand as SessionAction] : undefined;
    return sessionSpec?.find((option) => option.name === name);
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? '';
    if (token.startsWith('--')) {
      const name = token.slice(2);
      if (name === '' || name.includes('=')) {
        return usageError({ arg: token, expected: '--<kebab-case> [value]', received: token });
      }
      const spec = findSpec(name);
      if (spec === undefined) {
        return usageError({
          arg: token,
          expected: '本命令声明的选项之一（skill-commands.md §3.1 / §5）',
          received: token,
        });
      }
      if (spec.kind === 'flag') {
        if (flags.has(name)) {
          return usageError({ arg: token, expected: '最多出现一次', received: token });
        }
        flags.add(name);
        continue;
      }
      const next = argv[index + 1];
      if (next === undefined || next.startsWith('--')) {
        return usageError({ arg: token, expected: '一个值', received: next ?? '' });
      }
      index += 1;
      const bucket = values.get(name) ?? [];
      if (spec.repeatable !== true && bucket.length > 0) {
        return usageError({ arg: token, expected: '最多出现一次', received: token });
      }
      bucket.push(next);
      values.set(name, bucket);
      continue;
    }

    positional.push(token);
    if (command === undefined) {
      command = token;
      if (!isCommandName(token)) {
        return usageError({
          arg: 'command',
          expected: 'init | check | build | publish | verify | session',
          received: token,
        });
      }
      commandSpecs = COMMAND_OPTIONS[token];
      continue;
    }
    if (command === 'session' && subcommand === undefined) {
      if (!isSessionAction(token)) {
        return usageError({
          arg: 'session 的子命令',
          expected: 'begin | status | end | force-unlock',
          received: token,
        });
      }
      subcommand = token;
      continue;
    }
    return usageError({ arg: `多余的位置参数`, expected: '无', received: token });
  }

  if (command === undefined) {
    return usageError({
      arg: 'command',
      expected: 'init | check | build | publish | verify | session',
      received: '',
    });
  }

  return { command, subcommand, values, flags };
}

/* ------------------------------------------------------------------------------------------ */
/* 判值                                                                                        */
/* ------------------------------------------------------------------------------------------ */

/** 单个值：取最后一次（非重复选项已由切词阶段挡住重复）。 */
function single(tokens: RawTokens, name: string): string | undefined {
  const bucket = tokens.values.get(name);
  return bucket?.[0];
}

function repeated(tokens: RawTokens, name: string): readonly string[] {
  return tokens.values.get(name) ?? [];
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

/** `--root`：绝对化 + 单段长度预算 + Windows 保留名（§3.1）。 */
function parseRoot(raw: string | undefined, cwd: string): string | CliFailure {
  if (raw === undefined) {
    return resolve(cwd);
  }
  if (raw.trim() === '') {
    return usageError({ arg: '--root', expected: '非空路径', received: raw });
  }
  const absolute = isAbsolute(raw) ? raw : resolve(cwd, raw);
  if (absolute.length > 240) {
    return usageError({ arg: '--root', expected: '路径长度 ≤ 240', received: absolute });
  }
  for (const segment of absolute.replaceAll('\\', '/').split('/')) {
    if (WINDOWS_RESERVED.test(segment)) {
      return usageError({
        arg: '--root',
        expected: '不含 Windows 保留名（con / prn / aux / nul / com1-9 / lpt1-9）',
        received: segment,
      });
    }
  }
  return absolute;
}

function parseSessionId(
  raw: string | undefined,
  arg = '--session',
): string | undefined | CliFailure {
  if (raw === undefined) {
    return undefined;
  }
  const parsed = zId.safeParse(raw);
  if (!parsed.success) {
    return usageError({ arg, expected: '26 位大写 ULID', received: raw });
  }
  return parsed.data;
}

/**
 * §3.1：`--session` 的默认值是环境变量 `PSB_SESSION_ID`。
 *
 * 只有「命令行没给」时才看环境：命令行已给（哪怕是空串）就以命令行为准，
 * 这样用户可以显式覆盖一个坏掉的环境变量，而不是被它卡死。
 */
function sessionFromEnv(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const raw = env['PSB_SESSION_ID'];
  return raw === undefined || raw === '' ? undefined : raw;
}

function parseWait(raw: string | undefined): number | CliFailure {
  if (raw === undefined) {
    return 0;
  }
  if (!/^\d+$/.test(raw)) {
    return usageError({ arg: '--wait', expected: '整数 0–300', received: raw });
  }
  const value = Number.parseInt(raw, 10);
  if (value < 0 || value > 300) {
    return usageError({ arg: '--wait', expected: '整数 0–300', received: raw });
  }
  return value;
}

function parseLocaleValue(arg: string, raw: string): string | CliFailure {
  const parsed = zLocale.safeParse(raw);
  if (!parsed.success) {
    return usageError({ arg, expected: 'BCP 47 语言标签（如 zh-CN / en）', received: raw });
  }
  return parsed.data;
}

function isFailure(value: unknown): value is CliFailure {
  return typeof value === 'object' && value !== null && 'errorKind' in value;
}

function parseGlobal(
  tokens: RawTokens,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): GlobalArgs | CliFailure {
  const root = parseRoot(single(tokens, 'root'), cwd);
  if (isFailure(root)) {
    return root;
  }
  const explicitSession = single(tokens, 'session');
  const session = parseSessionId(
    explicitSession ?? sessionFromEnv(env),
    explicitSession === undefined ? 'PSB_SESSION_ID' : '--session',
  );
  if (isFailure(session)) {
    return session;
  }
  const waitSeconds = parseWait(single(tokens, 'wait'));
  if (isFailure(waitSeconds)) {
    return waitSeconds;
  }
  return {
    root,
    ...(session === undefined ? {} : { session }),
    waitSeconds,
    noCommit: tokens.flags.has('no-commit'),
    quiet: tokens.flags.has('quiet'),
  };
}

function parseInit(tokens: RawTokens): InitArgs | CliFailure {
  const name = single(tokens, 'name');
  if (name !== undefined) {
    if (name.trim() === '') {
      return usageError({ arg: '--name', expected: '非空文本', received: name });
    }
    if (name.endsWith('.') || name.endsWith(' ')) {
      return usageError({ arg: '--name', expected: '不得以 `.` 或空格结尾', received: name });
    }
  }

  const sourceRaw = single(tokens, 'source-locale') ?? 'zh';
  const sourceLocale = parseLocaleValue('--source-locale', sourceRaw);
  if (isFailure(sourceLocale)) {
    return sourceLocale;
  }

  const localesRaw = single(tokens, 'locales');
  const locales: string[] = [];
  if (localesRaw !== undefined) {
    for (const part of localesRaw.split(',')) {
      const locale = parseLocaleValue('--locales', part.trim());
      if (isFailure(locale)) {
        return locale;
      }
      if (!locales.includes(locale)) {
        locales.push(locale);
      }
    }
    if (!locales.includes(sourceLocale)) {
      return usageError({
        arg: '--locales',
        expected: `必须包含 --source-locale（${sourceLocale}）`,
        received: localesRaw,
      });
    }
  } else {
    locales.push(sourceLocale);
  }

  const preset = single(tokens, 'preset') ?? 'default';
  if (!/^[a-z0-9-]+$/.test(preset)) {
    return usageError({ arg: '--preset', expected: '匹配 [a-z0-9-]+', received: preset });
  }

  const assetsDir = single(tokens, 'assets');
  return {
    ...(name === undefined ? {} : { name }),
    author: single(tokens, 'author') ?? '',
    sourceLocale,
    locales,
    preset,
    ...(assetsDir === undefined ? {} : { assetsDir }),
  };
}

function parseCheck(tokens: RawTokens, command: CommandName): CheckArgs | CliFailure {
  const levels: DiagnosticCategory[] = [];
  for (const raw of repeated(tokens, 'level')) {
    if (!(CHECK_LEVELS as readonly string[]).includes(raw)) {
      return usageError({
        arg: '--level',
        expected: 'save | relation | source | publish',
        received: raw,
      });
    }
    const level = raw as DiagnosticCategory;
    if (!levels.includes(level)) {
      levels.push(level);
    }
  }

  const only: string[] = [];
  for (const raw of repeated(tokens, 'only')) {
    // 先按形状挡，再查表：`findRule` 的入参是 `RuleId` 联合，形状不对时不能先断言。
    if (!/^CHK-(0[1-9]|1[0-2])$/u.test(raw) || findRule(raw as RuleId) === undefined) {
      return usageError({
        arg: '--only',
        expected: 'checks.md §3 里存在的 CHK-01…CHK-12',
        received: raw,
      });
    }
    if (!only.includes(raw)) {
      only.push(raw);
    }
  }

  // `verify` 是 `check --level publish` 的纯别名（§2.1）：参数面与默认值必须一致。
  if (command === 'verify') {
    return { levels: ['publish'], only, assertWritable: false };
  }

  return {
    levels: levels.length > 0 ? levels : ['save', 'relation', 'source'],
    only,
    assertWritable: tokens.flags.has('assert-writable'),
  };
}

function parseBuild(tokens: RawTokens): BuildArgs | CliFailure {
  const locales: string[] = [];
  for (const raw of repeated(tokens, 'locale')) {
    const locale = parseLocaleValue('--locale', raw);
    if (isFailure(locale)) {
      return locale;
    }
    if (!locales.includes(locale)) {
      locales.push(locale);
    }
  }
  return {
    locales,
    preview: tokens.flags.has('preview'),
    allowPartial: tokens.flags.has('allow-partial'),
  };
}

function parsePublish(tokens: RawTokens): PublishArgs | CliFailure {
  const locales: string[] = [];
  for (const raw of repeated(tokens, 'locale')) {
    const locale = parseLocaleValue('--locale', raw);
    if (isFailure(locale)) {
      return locale;
    }
    if (!locales.includes(locale)) {
      locales.push(locale);
    }
  }

  const excludes: PublishExclude[] = [];
  for (const raw of repeated(tokens, 'exclude')) {
    const match = /^(page|work):(.+)$/.exec(raw);
    if (match === null) {
      return usageError({ arg: '--exclude', expected: '<page|work>:<ULID>', received: raw });
    }
    const id = zId.safeParse(match[2]);
    if (!id.success) {
      return usageError({ arg: '--exclude', expected: '26 位大写 ULID', received: match[2] ?? '' });
    }
    excludes.push({ kind: match[1] as 'page' | 'work', id: id.data });
  }
  return { locales, excludes };
}

function parseSession(tokens: RawTokens): SessionArgs | CliFailure {
  const action = tokens.subcommand;
  if (action === undefined || !isSessionAction(action)) {
    return usageError({
      arg: 'session 的子命令',
      expected: 'begin | status | end | force-unlock',
      received: tokens.subcommand ?? '',
    });
  }
  if (action === 'force-unlock' && !tokens.flags.has('ack-i-checked')) {
    return usageError({
      arg: '--ack-i-checked',
      expected: '必填：人已确认没有其它实例在编辑',
      received: '',
    });
  }
  return {
    action,
    ...(single(tokens, 'task') === undefined ? {} : { task: single(tokens, 'task') as string }),
    assertWritable: tokens.flags.has('assert-writable'),
    ackIChecked: tokens.flags.has('ack-i-checked'),
    ...(single(tokens, 'reason') === undefined
      ? {}
      : { reason: single(tokens, 'reason') as string }),
  };
}

/** `--no-commit` / `--wait` 只对写命令合法（§3.1）；多传是 `usage`，不是被忽略。 */
function rejectReadOnlyGlobalFlags(
  tokens: RawTokens,
  command: CommandName,
  action: SessionAction | undefined,
): CliFailure | null {
  const writeCommands: readonly CommandName[] = ['init', 'build', 'publish'];
  const isWriteSession = command === 'session' && action !== undefined && action !== 'status';
  const writable = writeCommands.includes(command) || isWriteSession;
  if (writable) {
    return null;
  }
  if (tokens.flags.has('no-commit')) {
    return usageError({
      arg: '--no-commit',
      expected: '只在 init / build / publish 上合法',
      received: `--no-commit（命令 ${command}${action === undefined ? '' : ` ${action}`}）`,
    });
  }
  if (tokens.values.has('wait')) {
    return usageError({
      arg: '--wait',
      expected: '只在写命令上合法',
      received: `--wait（命令 ${command}${action === undefined ? '' : ` ${action}`}）`,
    });
  }
  return null;
}

/**
 * 解析整条 argv。返回 `{ help }` / `{ version }` 时调用方应打纯文本并退出 0；
 * 返回 `Failure` 时调用方直接把它装进信封（退出码由表查出）。
 */
export function parseInvocation(
  argv: readonly string[],
  cwd: string,
  env: Readonly<Record<string, string | undefined>> = {},
): ParseOutcome | CliFailure {
  // `--help` / `--version` 在**分词之前**就短路：裸调用（还没有命令名）也必须成功，
  // 而 `tokenize` 会把「没有命令」当 usage 错误。§3.1 说它们是唯二打纯文本的调用。
  if (argv.includes('--help')) {
    return { help: true, version: false };
  }
  if (argv.includes('--version')) {
    return { help: false, version: true };
  }

  const tokens = tokenize(argv);
  if (isFailure(tokens)) {
    return tokens;
  }

  // `--help` / `--version` 先短路：它们是唯二打纯文本的调用，不因别的参数非法而失败。
  if (tokens.flags.has('help')) {
    return { help: true, version: false };
  }
  if (tokens.flags.has('version')) {
    return { help: false, version: true };
  }

  const global = parseGlobal(tokens, cwd, env);
  if (isFailure(global)) {
    return global;
  }

  const command = tokens.command as CommandName;
  const action = tokens.subcommand as SessionAction | undefined;

  const rejected = rejectReadOnlyGlobalFlags(tokens, command, action);
  if (rejected !== null) {
    return rejected;
  }

  switch (command) {
    case 'init': {
      const init = parseInit(tokens);
      if (isFailure(init)) {
        return init;
      }
      return {
        help: false,
        version: false,
        invocation: { command, global, init, commandLabel: 'init' },
      };
    }
    case 'check':
    case 'verify': {
      const check = parseCheck(tokens, command);
      if (isFailure(check)) {
        return check;
      }
      return {
        help: false,
        version: false,
        invocation: { command, global, check, commandLabel: command },
      };
    }
    case 'build': {
      const build = parseBuild(tokens);
      if (isFailure(build)) {
        return build;
      }
      return {
        help: false,
        version: false,
        invocation: { command, global, build, commandLabel: 'build' },
      };
    }
    case 'publish': {
      const publish = parsePublish(tokens);
      if (isFailure(publish)) {
        return publish;
      }
      return {
        help: false,
        version: false,
        invocation: { command, global, publish, commandLabel: 'publish' },
      };
    }
    case 'session': {
      const session = parseSession(tokens);
      if (isFailure(session)) {
        return session;
      }
      return {
        help: false,
        version: false,
        invocation: {
          command,
          ...(session.action === undefined ? {} : { sessionAction: session.action }),
          global,
          session,
          commandLabel: `session ${session.action}`,
        },
      };
    }
  }
}
