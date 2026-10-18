/**
 * `ComposedPage` → `PageArtifactSkeleton` 的投影（build-output.md §3.1、D-073）。
 *
 * 骨架与最终 `PageArtifact` 只差 `bytes` / `sha256`，所以两处共用这一份投影，
 * 避免 `composeSite` 与 `finalizeManifest` 各写一遍字段表。
 */
import type { ComposedPage, PageArtifactSkeleton } from '@psb/core-schema';

/** 只取 manifest 需要的字段；可变数组按原引用带过去（调用方不再改它）。 */
export function pageSkeleton(page: ComposedPage): PageArtifactSkeleton {
  return {
    id: page.id,
    kind: page.kind,
    path: page.path,
    address: page.address,
    title: page.title,
    inputDigest: page.inputDigest,
    inputs: page.inputs,
    indexable: page.indexable,
    hreflang: page.hreflang,
  };
}
