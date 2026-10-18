import type { AssetArtifactFile } from '@psb/core-schema';

/** 属性值转义：属性串会被内联进 HTML，路径与 `sizes` 都按属性值转义。 */
function escapeAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

/**
 * 由一张图的 `files` 生成 `<img>` 的属性串（`build-output.md` §3.2 / §7）。
 *
 * 契约没有规定返回格式，这里约定为可直接内联的 `srcset="…" sizes="…"`（A-04）；
 * `files` 为空返回空串——调用方据此**不输出**这两个属性，而不是输出空 `srcset`。
 * 档位按 `w` 升序（§3.2 已保证，这里再排一次防调用方传乱序）。
 */
export function buildSrcset(input: { files: AssetArtifactFile[]; sizes: string }): string {
  if (input.files.length === 0) {
    return '';
  }

  const sorted = [...input.files].sort((left, right) => left.w - right.w);
  const candidates = sorted.map((file) => `${escapeAttribute(file.path)} ${file.w}w`).join(', ');
  return `srcset="${candidates}" sizes="${escapeAttribute(input.sizes)}"`;
}
