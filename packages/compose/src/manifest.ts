/**
 * 构建的第二阶段（ADR-0016 / D-073）：把渲染结果回填进骨架 manifest。
 *
 * `composeSite` 产出的 `SiteManifestSkeleton` 缺 `pages[].bytes` / `pages[].sha256`
 * 与 `builtAt` / `warnings`；`site-runtime` 逐页渲染出 `RenderedPage[]` 之后，由
 * `finalizeManifest` 用页面实际字节补齐，得到最终 `SiteManifest`。
 */
import { SiteManifestSchema } from '@psb/core-schema';
import type {
  ComposedSite,
  PageArtifact,
  RenderedPage,
  Sha256Hex,
  SiteManifest,
  SiteManifestV2,
} from '@psb/core-schema';
import { canonicalJson } from '@psb/project-io';

import { pageSkeleton } from './page-artifact.js';

const ENCODER = new TextEncoder();

export interface FinalizeManifestInput {
  /** 骨架 manifest 与告警清单；最终 pages 由 `composed.pages` 与 `rendered` 对齐得出。 */
  readonly composed: ComposedSite;
  readonly rendered: readonly RenderedPage[];
  readonly sha256Hex: Sha256Hex;
  readonly builtAt: string;
}

/** 序列化最终 manifest 的唯一口径（build-output.md §4：canonicalJson，键排序）。 */
export function serializeManifest(manifest: SiteManifest | SiteManifestV2): string {
  return canonicalJson(manifest);
}

/**
 * 按 path 对齐渲染结果，回填 `bytes` / `sha256` / `builtAt` / `warnings`，
 * 最后用 `SiteManifestSchema.parse` 自检（失败自然抛错）。
 *
 * 缺页、重复页、计划外的页面都抛 `Error`——静默丢页会让「产物里有什么」与
 * 「清单说有」不一致（§9）。
 */
export function finalizeManifest(input: FinalizeManifestInput): SiteManifest {
  const renderedByPath = new Map<string, RenderedPage>();
  for (const page of input.rendered) {
    if (renderedByPath.has(page.path)) {
      throw new Error(`finalizeManifest: 同一路径被渲染了两次（${page.path}）`);
    }
    renderedByPath.set(page.path, page);
  }

  const plannedPaths = new Set(input.composed.pages.map((page) => page.path));
  for (const path of renderedByPath.keys()) {
    if (!plannedPaths.has(path)) {
      throw new Error(`finalizeManifest: 渲染结果里有多余的页面（${path}）`);
    }
  }

  const pages: PageArtifact[] = input.composed.pages.map((page) => {
    const rendered = renderedByPath.get(page.path);
    if (rendered === undefined) {
      throw new Error(
        `finalizeManifest: ${page.path}（kind=${page.kind}）缺少渲染结果；` +
          '渲染清单必须与 composeSite 的 pages 一一对应',
      );
    }
    const bytes = ENCODER.encode(rendered.html);
    return {
      ...pageSkeleton(page),
      bytes: bytes.byteLength,
      sha256: input.sha256Hex(bytes),
    };
  });

  const warnings: Record<string, number> = {};
  for (const item of input.composed.warnings) {
    warnings[item.code] = (warnings[item.code] ?? 0) + 1;
  }

  return SiteManifestSchema.parse({
    ...input.composed.manifest,
    pages,
    builtAt: input.builtAt,
    warnings,
  });
}
