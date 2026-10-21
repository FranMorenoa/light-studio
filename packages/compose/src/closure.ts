/**
 * 引用闭包与模块取材（build-output.md C-09、§4.4；data-model.md §6.1～§6.3）。
 *
 * 只收**页面实际引用到**的素材：目录条目的配图、展列模块通过 `fixed` / `follow`
 * 展开出来的作品，以及作品自己的原图。没被引用的图片一字节都不进产物（C-09）。
 *
 * 本文件同时是 `collectClosure` 与 `composeSite` 的取材来源：前者在引用缺失时整体失败，
 * 后者把同一批诊断记到页面的 `blocking` 上，页面仍然产出以便排障（D-067 / D-070）。
 */
import type { Asset, Collection, Diagnostic, Module, Page, Work } from '@psb/core-schema';

import { diagnostic, moduleTarget } from './diagnostics.js';
import { err, ok, type Result } from './result.js';

/** 一次取材会用到的实体索引；重复 id 以第一次出现为准。 */
export interface EntityIndex {
  readonly pages: ReadonlyMap<string, Page>;
  readonly collections: ReadonlyMap<string, Collection>;
  readonly works: ReadonlyMap<string, Work>;
  readonly assets: ReadonlyMap<string, Asset>;
  /** 发布级排除的作品（ADR-0031 / D-162）：引用处直接过滤，不报缺件。 */
  readonly excludedWorks: ReadonlySet<string>;
  readonly excludedPages: ReadonlySet<string>;
  /** 撤下的作品（ADR-0041 / D-179）：与排除同口径，引用处直接过滤，不报缺件。 */
  readonly withdrawnWorks: ReadonlySet<string>;
  /** 撤下的合集（ADR-0041 / D-179）：`follow` 不再展开其成员，子合集不受牵连。 */
  readonly withdrawnCollections: ReadonlySet<string>;
}

export interface ClosureInput {
  pages: readonly Page[];
  collections: readonly Collection[];
  works: readonly Work[];
  assets: readonly Asset[];
  exclude?: {
    readonly pageIds: readonly string[];
    readonly workIds: readonly string[];
  };
}

/** 建索引；输入顺序不影响结果。 */
export function indexEntities(input: ClosureInput): EntityIndex {
  return {
    pages: new Map(input.pages.map((page) => [page.id, page])),
    collections: new Map(input.collections.map((collection) => [collection.id, collection])),
    works: new Map(input.works.map((work) => [work.id, work])),
    assets: new Map(input.assets.map((asset) => [asset.id, asset])),
    excludedWorks: new Set(input.exclude?.workIds ?? []),
    excludedPages: new Set(input.exclude?.pageIds ?? []),
    withdrawnWorks: new Set(input.works.filter((work) => work.withdrawn).map((work) => work.id)),
    withdrawnCollections: new Set(
      input.collections
        .filter((collection) => collection.withdrawn)
        .map((collection) => collection.id),
    ),
  };
}

/** 一件作品直接引用的图：单图一张，组照 members + 可选封面。 */
export function workAssetReferences(work: Work): { assetId: string; field: string }[] {
  if (work.kind === 'single') {
    return [{ assetId: work.assetId, field: 'assetId' }];
  }
  const references: { assetId: string; field: string }[] = work.members.map((assetId) => ({
    assetId,
    field: 'members',
  }));
  if (work.coverAssetId !== null) {
    references.push({ assetId: work.coverAssetId, field: 'coverAssetId' });
  }
  return references;
}

export interface WorkExpansion {
  readonly work: Work | null;
  readonly assetIds: string[];
  readonly diagnostics: Diagnostic[];
}

/**
 * 展开一件作品及其原图。
 *
 * `missingField` 说明引用位置（`collection.workIds` / `gallery.fixed.workIds` / `detail`），
 * 只在作品本身缺失时进诊断；素材缺失的诊断由 `work.missing_asset` 的 `field` 区分。
 */
export function expandWork(
  workId: string,
  index: EntityIndex,
  missingField: string,
): WorkExpansion {
  const diagnostics: Diagnostic[] = [];
  if (index.excludedWorks.has(workId) || index.withdrawnWorks.has(workId)) {
    // 用户显式排除（ADR-0031 / D-162）与撤下（ADR-0041 / D-179）都不是内容缺件：
    // 引用处静默过滤，不报缺件；详情页的落点由 composeSite 的详情循环单独处理。
    return { work: null, assetIds: [], diagnostics };
  }
  const work = index.works.get(workId);
  if (work === undefined) {
    // 作品本身不存在：`work.missing` 的 `field` 说明引用位置（dist 起稿来源见 ADR-0017 / D-077）。
    diagnostics.push(
      diagnostic(
        'work.missing',
        { kind: 'work', id: workId },
        {
          workId,
          field: missingField,
        },
      ),
    );
    return { work: null, assetIds: [], diagnostics };
  }

  const assetIds: string[] = [];
  for (const reference of workAssetReferences(work)) {
    if (!index.assets.has(reference.assetId)) {
      diagnostics.push(
        diagnostic(
          'work.missing_asset',
          { kind: 'work', id: work.id },
          {
            workId: work.id,
            assetId: reference.assetId,
            field: reference.field,
          },
        ),
      );
      continue;
    }
    if (!assetIds.includes(reference.assetId)) {
      assetIds.push(reference.assetId);
    }
  }
  return { work, assetIds, diagnostics };
}

export interface ModuleExpansion {
  readonly workIds: string[];
  readonly assetIds: string[];
  readonly collectionIds: string[];
  readonly diagnostics: Diagnostic[];
}

/**
 * 展开一个模块的取材：目录取配图，章节/展列取作品（follow 含后代、防环）。
 *
 * 返回的 `workIds` / `assetIds` 已去重；`collectionIds` 是实际展开到的合集（含后代）。
 */
export function expandModule(
  module: Module,
  pageId: string,
  moduleIndex: number,
  index: EntityIndex,
): ModuleExpansion {
  const workIds: string[] = [];
  const assetIds: string[] = [];
  const collectionIds: string[] = [];
  const diagnostics: Diagnostic[] = [];

  const includeWork = (workId: string, field: string): void => {
    if (workIds.includes(workId)) {
      return;
    }
    const expansion = expandWork(workId, index, field);
    diagnostics.push(...expansion.diagnostics);
    if (expansion.work === null) {
      return;
    }
    workIds.push(workId);
    for (const assetId of expansion.assetIds) {
      if (!assetIds.includes(assetId)) {
        assetIds.push(assetId);
      }
    }
  };

  const walkCollection = (
    collectionId: string,
    includeDescendants: boolean,
    ancestors: readonly string[],
  ): void => {
    if (ancestors.includes(collectionId)) {
      // 合集父子成环：`collection.cycle` 携带环上的全部 id（ADR-0017 / D-077）。
      diagnostics.push(
        diagnostic(
          'collection.cycle',
          { kind: 'collection', id: collectionId },
          {
            collectionId,
            count: ancestors.length + 1,
            ids: [...ancestors, collectionId],
          },
        ),
      );
      return;
    }
    const collection = index.collections.get(collectionId);
    if (collection === undefined) {
      diagnostics.push(
        diagnostic('page.module_follow_missing', moduleTarget(pageId, moduleIndex), {
          pageId,
          moduleIndex,
          collectionId,
        }),
      );
      return;
    }
    if (index.withdrawnCollections.has(collectionId)) {
      // 撤下的合集（ADR-0041 / D-179）：成员不进取材（站点不出现），也不计入展开到的
      // 合集；子合集不受牵连（D-131 不级联），各自按自己的状态继续展开。
      if (!includeDescendants) {
        return;
      }
      const hiddenAncestors = [...ancestors, collectionId];
      for (const child of index.collections.values()) {
        if (child.parentId === collectionId) {
          walkCollection(child.id, true, hiddenAncestors);
        }
      }
      return;
    }
    if (!collectionIds.includes(collectionId)) {
      collectionIds.push(collectionId);
    }
    for (const workId of collection.workIds) {
      includeWork(workId, 'collection.workIds');
    }
    if (!includeDescendants) {
      return;
    }
    const nextAncestors = [...ancestors, collectionId];
    for (const child of index.collections.values()) {
      if (child.parentId === collectionId) {
        walkCollection(child.id, true, nextAncestors);
      }
    }
  };

  if (module.type === 'catalog') {
    for (const entry of module.entries) {
      if (entry.imageAssetId === null) {
        continue;
      }
      if (!index.assets.has(entry.imageAssetId)) {
        diagnostics.push(
          diagnostic(
            'media.missing_original',
            { kind: 'asset', id: entry.imageAssetId },
            {
              assetId: entry.imageAssetId,
              path: 'content/assets.json',
              reason: 'catalog.imageAssetId',
            },
          ),
        );
        continue;
      }
      if (!assetIds.includes(entry.imageAssetId)) {
        assetIds.push(entry.imageAssetId);
      }
    }
    return { workIds, assetIds, collectionIds, diagnostics };
  }

  if (module.source.mode === 'follow') {
    walkCollection(module.source.collectionId, module.source.includeDescendants, []);
  } else {
    for (const workId of module.source.workIds) {
      includeWork(workId, 'gallery.fixed.workIds');
    }
  }
  return { workIds, assetIds, collectionIds, diagnostics };
}

/**
 * 收集一个语言下所有页面引用到的素材（C-09）。
 *
 * 只在引用缺失（合集 / 作品 / 素材）或合集成环时整体失败：这些是关系层错误，
 * 构建不该带着它们继续往下渲染。撤下页的模块不参与取材（`withdrawn` 页不渲染内容）。
 */
export function collectClosure(input: ClosureInput): Result<Asset[]> {
  const index = indexEntities(input);
  const diagnostics: Diagnostic[] = [];
  const referencedAssetIds = new Set<string>();

  for (const page of input.pages) {
    if (page.withdrawn || index.excludedPages.has(page.id)) {
      continue;
    }
    page.modules.forEach((module, moduleIndex) => {
      const expansion = expandModule(module, page.id, moduleIndex, index);
      diagnostics.push(...expansion.diagnostics);
      for (const assetId of expansion.assetIds) {
        referencedAssetIds.add(assetId);
      }
    });
  }

  if (diagnostics.length > 0) {
    return err(diagnostics);
  }

  const assets: Asset[] = [];
  for (const assetId of [...referencedAssetIds].sort()) {
    const asset = index.assets.get(assetId);
    if (asset !== undefined) {
      assets.push(asset);
    }
  }
  return ok(assets);
}
