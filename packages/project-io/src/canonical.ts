/**
 * JSON 规范化序列化。
 *
 * 规格：docs/specs/build-output.md §4.1「规范化（先定字节，再谈哈希）」。
 * 指纹只能建立在规范化后的字节上——缩进、键序、尾随空格都不该影响指纹。
 *
 * 本包只提供**纯函数**，不哈希任何东西：`sha256File` 的唯一实现在 `packages/media`
 * （packages.md §9 P-Q04），project-io 不得 import media（F9）。
 */

const INDENT = '  ';

/**
 * 规范化 JSON：对象键升序（JS 默认 `sort()`，即 UTF-16 码元序——不用 `localeCompare`，
 * 否则结果随系统语言变），数组保序，`undefined` 的键被丢弃，不含任何空格与换行。
 */
export function canonicalJson(value: unknown): string {
  return serialize(value, false, 0);
}

/**
 * 落盘用的稳定格式：与 `canonicalJson` 同一套键序，但两空格缩进、末尾一个 LF。
 *
 * `project.json` 是人会打开手改的文件，需要可读、可 diff。键序固定保证「内容没变时
 * 重写不产生 Git 噪声」——这是「项目文件与 Git 是唯一正式历史」的前提（AGENTS.md §1）。
 */
export function stableJson(value: unknown): string {
  return `${serialize(value, true, 0)}\n`;
}

function serialize(value: unknown, pretty: boolean, depth: number): string {
  if (value === null) return 'null';

  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError('canonical json does not support non-finite numbers');
      }
      return JSON.stringify(value);
    case 'object':
      break;
    default:
      throw new TypeError(`canonical json does not support ${typeof value}`);
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    const items = value.map((item) => serialize(item, pretty, depth + 1));
    if (!pretty) return `[${items.join(',')}]`;
    const pad = INDENT.repeat(depth + 1);
    return `[\n${items.map((item) => pad + item).join(',\n')}\n${INDENT.repeat(depth)}]`;
  }

  const source = value as Record<string, unknown>;
  const keys = Object.keys(source)
    .filter((key) => source[key] !== undefined)
    .sort();
  if (keys.length === 0) return '{}';

  const pairs = keys.map(
    (key) =>
      `${JSON.stringify(key)}:${pretty ? ' ' : ''}${serialize(source[key], pretty, depth + 1)}`,
  );
  if (!pretty) return `{${pairs.join(',')}}`;
  const pad = INDENT.repeat(depth + 1);
  return `{\n${pairs.map((pair) => pad + pair).join(',\n')}\n${INDENT.repeat(depth)}}`;
}
