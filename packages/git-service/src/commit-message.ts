/**
 * 提交信息的固定格式（skill-commands.md §7 是唯一真源）。
 *
 * ```
 * psb <command>: <summary>
 *
 * - <key>: <value>
 * - <key>: <value>
 * ```
 *
 * 两条硬要求：
 * 1. **不得含时间戳或随机串**——§9 断言 6 要拿 `git log` 与预期信息逐字节比对，
 *    一旦混进 `new Date()` 或随机 id，比对就永远失败；
 * 2. **同一份输入必须产出同一串字节**——所以 `details` 的键按 UTF-16 码元序排序，
 *    不依赖对象插入顺序。
 *
 * 例外：内容摘要（sha256 之类的十六进制）不算「随机串」——它由内容决定、可复现，
 * 正是「这个提交对应哪份输入」的证据。本文件只拦 UUID 形态与时间戳。
 */

import { GitServiceError } from './errors.js';

export interface CommitMessageInput {
  /** 命令名：`init` / `build` / `publish` / `restore`。 */
  command: string;
  /** 一句话摘要（会 trim；不得为空）。 */
  summary: string;
  /** 正文键值对；键排序后输出，值一律转字符串。 */
  details?: Readonly<Record<string, string | number>>;
}

/** subject 必须是 `psb <command>: <非空摘要>`；`command` 是空格分隔的小写词序列（如 `content work delete`，skill-commands.md §2.1 / §7、ADR-0038 §2.3）。 */
const SUBJECT_PATTERN = /^psb [a-z][a-z0-9-]*(?: [a-z0-9-]+)*: \S/;

/** 正文字段行必须是 `- <key>: <value>`。 */
const DETAIL_PATTERN = /^- [^:\n]+: /;

/** ISO 8601 时间戳片段（`2026-10-18T09:00`）。 */
const TIMESTAMP_PATTERN = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** 时钟时间片段（`09:00:00`）——日期被写成 `2026/10/18 09:00:00` 时靠它兜住。 */
const CLOCK_PATTERN = /\b\d{2}:\d{2}:\d{2}\b/;

/** UUID 形态的随机串。 */
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

function invalid(message: string): GitServiceError {
  return new GitServiceError('invalid-message', message);
}

/**
 * 拼一条提交信息。**纯函数**：不读时钟、不读随机源。
 *
 * @throws GitServiceError(`invalid-message`) 摘要为空、命令名不合法或结果含时间戳/随机串
 */
export function formatCommitMessage(input: CommitMessageInput): string {
  const command = input.command.trim();
  // 命令名是空格分隔的小写词序列：既有 `init` / `build`，也有多词的内容命令
  // `content work delete`（skill-commands.md §2.1 / §7、ADR-0038 §2.3——提交标题
  // `psb content work delete: <标题>` 是契约要求，不是实现选择）。
  if (!/^[a-z][a-z0-9-]*(?: [a-z0-9-]+)*$/.test(command)) {
    throw invalid(`提交信息的命令名不合法: ${JSON.stringify(input.command)}`);
  }

  const summary = input.summary.trim();
  if (summary === '') throw invalid('提交信息的摘要不得为空');

  const lines = [`psb ${command}: ${summary}`];

  const details = Object.entries(input.details ?? {})
    .map(([key, value]) => [key.trim(), String(value)] as const)
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  if (details.length > 0) {
    lines.push('');
    for (const [key, value] of details) {
      if (key === '') throw invalid('提交信息的正文字段名不得为空');
      lines.push(`- ${key}: ${value}`);
    }
  }

  const message = lines.join('\n');
  assertDeterministicMessage(message);
  return message;
}

/**
 * 校验一条**已经拼好**的提交信息（`createGitService().commit()` 会先过这一关）。
 *
 * 与 `formatCommitMessage` 的分工：格式化负责「从结构生成」，校验负责「外部传进来的串
 * 也得符合同一套规矩」。
 */
export function assertCommitMessage(message: string): void {
  const normalized = message.replace(/\r\n/g, '\n');
  const [subject = '', ...rest] = normalized.split('\n');

  if (!SUBJECT_PATTERN.test(subject)) {
    throw invalid(
      `提交信息 subject 不符合「psb <command>: <summary>」: ${JSON.stringify(subject)}`,
    );
  }

  // 正文：允许完全没有正文；有正文时先允许一个空行，其余每行都必须是 `- k: v`。
  let index = 0;
  if (rest[0] === '') index = 1;
  for (; index < rest.length; index += 1) {
    const line = rest[index] ?? '';
    if (line === '') throw invalid('提交信息正文不允许出现连续空行');
    if (!DETAIL_PATTERN.test(line)) {
      throw invalid(`提交信息正文行不符合「- <key>: <value>」: ${JSON.stringify(line)}`);
    }
  }

  assertDeterministicMessage(normalized);
}

/** 拦时间戳与 UUID：它们会让「同一份输入产出同一串字节」失效（skill-commands.md §7）。 */
export function assertDeterministicMessage(message: string): void {
  if (TIMESTAMP_PATTERN.test(message) || CLOCK_PATTERN.test(message)) {
    throw invalid('提交信息不得含时间戳（skill-commands.md §7）');
  }
  if (UUID_PATTERN.test(message)) {
    throw invalid('提交信息不得含随机串（skill-commands.md §7）');
  }
}
