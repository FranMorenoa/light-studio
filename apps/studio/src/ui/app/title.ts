/**
 * 标题上限与字素计数（I-03：作品 / 组照标题 ≤20，按用户看到的字符算）。
 *
 * 一个 emoji 家庭或国旗是 1 个，不能拿 `String.length`（UTF-16 码元）或
 * `Array.from`（码点）当数。运行时没有 `Intl.Segmenter` 时退回码点计数
 * （老 WebView 的保守近似）。
 */
export const TITLE_LIMIT = 20;

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

export function countGraphemes(text: string): number {
  if (segmenter === null) {
    return Array.from(text).length;
  }
  let count = 0;
  for (const _segment of segmenter.segment(text)) {
    count += 1;
  }
  return count;
}
