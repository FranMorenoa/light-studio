import type { Diagnostic } from '@psb/core-schema';
import { createProjectBlocksReader } from '@psb/project-io';
import {
  collectOfficialBlockIds,
  createNodeResourceSource,
  loadProductionFamilyCatalog,
  loadProjectBlocksCatalog,
  type ProductionFamilyCatalog,
  type ProjectBlockCatalogEntry,
} from '@psb/skill-cli';

import type { StudioFailure } from './types.js';

type CatalogResult<T> = { readonly ok: true; readonly value: T } | StudioFailure;

export interface StudioCatalogFamily {
  readonly id: string;
  readonly version: string;
  readonly digest: string;
  readonly blocks: ProductionFamilyCatalog['blocks'];
  readonly compositions: ProductionFamilyCatalog['compositions'];
}

export interface StudioCatalogValue {
  readonly families: readonly StudioCatalogFamily[];
  readonly projectBlocks?: readonly ProjectBlockCatalogEntry[];
  readonly projectBlockDiagnostics?: readonly Diagnostic[];
}

export async function readProductionCatalog(
  roots: readonly string[],
): Promise<CatalogResult<StudioCatalogValue>> {
  const families: StudioCatalogFamily[] = [];
  for (const root of roots) {
    const result = await loadProductionFamilyCatalog(createNodeResourceSource(root));
    if (!result.ok) {
      return { ok: false, errorKind: 'diagnostics', diagnostics: result.diagnostics };
    }
    if (result.value === null) {
      continue;
    }
    families.push(result.value);
  }
  families.sort((left, right) =>
    left.id !== right.id ? (left.id < right.id ? -1 : 1) : left.version < right.version ? -1 : 1,
  );
  return { ok: true, value: { families } };
}

/**
 * 只读取站点实际引用的那一个风格族（按 id/version/digest 精确定位）。
 *
 * 与 `readProductionCatalog` 的差别只在失败范围：风格搜索根里未被本站引用的坏包
 * 不应挡住接任（ADR-0087 的守卫只管本站族与涉及板块），但也不能把“根解析失败”
 * 当成“族不存在”——遍历完仍未命中且至少有一个根读不了时，原样返回该 diagnostics，
 * 让调用方在写入前拒绝。根顺序不影响结果。
 *
 * 传入 `blocks` 时只加载这些引用（接任涉及的两页板块，含版本与变体），同族内其余
 * 板块与配方不读取；省略时保持全目录行为（全局目录浏览仍走 `readProductionCatalog`）。
 */
export async function readProductionFamily(
  roots: readonly string[],
  selector: { readonly id: string; readonly version: string; readonly digest: string },
  blocks?: readonly {
    readonly blockId: string;
    readonly version: string;
    readonly variantId?: string;
  }[],
): Promise<CatalogResult<StudioCatalogFamily | null>> {
  let firstFailure: StudioFailure | null = null;
  for (const root of roots) {
    const source = createNodeResourceSource(root);
    const result = await loadProductionFamilyCatalog(source, blocks);
    if (!result.ok) {
      firstFailure ??= { ok: false, errorKind: 'diagnostics', diagnostics: result.diagnostics };
      continue;
    }
    const family = result.value;
    if (family === null) {
      continue;
    }
    if (
      family.id === selector.id &&
      family.version === selector.version &&
      family.digest === selector.digest
    ) {
      return { ok: true, value: family };
    }
  }
  if (firstFailure !== null) {
    return firstFailure;
  }
  return { ok: true, value: null };
}

export async function withProjectBlocks(
  root: string | null,
  officialFamilyRoots: readonly string[],
  catalog: StudioCatalogValue,
): Promise<StudioCatalogValue> {
  if (root === null) {
    return catalog;
  }
  const officialBlockIds = await collectOfficialBlockIds(officialFamilyRoots);
  const projectCatalog = await loadProjectBlocksCatalog(createProjectBlocksReader(root), {
    officialBlockIds,
  });
  return {
    ...catalog,
    ...(projectCatalog.blocks.length > 0 ? { projectBlocks: projectCatalog.blocks } : {}),
    ...(projectCatalog.diagnostics.length > 0
      ? { projectBlockDiagnostics: projectCatalog.diagnostics }
      : {}),
  };
}

export function blocksCatalog(value: StudioCatalogValue): {
  readonly families: readonly unknown[];
  readonly projectBlocks?: readonly unknown[];
  readonly projectBlockDiagnostics?: readonly Diagnostic[];
} {
  return {
    families: value.families.map(({ id, version, digest, blocks }) => ({
      id,
      version,
      digest,
      blocks,
    })),
    ...(value.projectBlocks !== undefined && value.projectBlocks.length > 0
      ? {
          projectBlocks: value.projectBlocks.map(({ blockId, version, digest, manifest }) => ({
            origin: 'project' as const,
            blockId,
            version,
            digest,
            manifest,
          })),
        }
      : {}),
    ...(value.projectBlockDiagnostics !== undefined && value.projectBlockDiagnostics.length > 0
      ? { projectBlockDiagnostics: value.projectBlockDiagnostics }
      : {}),
  };
}

export function compositionsCatalog(value: StudioCatalogValue): {
  readonly families: readonly unknown[];
} {
  return {
    families: value.families.map(({ id, version, digest, compositions }) => ({
      id,
      version,
      digest,
      compositions,
    })),
  };
}
