/**
 * MCP 官方板块目录与站点自定义板块检索器（ADR-0103 / D-304）。
 *
 * 复用 `@psb/templates` 与 `@psb/project-io` 的同一读取与准入校验实现，
 * 绝不硬编码任何仓库绝对路径（确保满足 desktop kernel 单文件打包路径检查）。
 */

import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import type { PageKind } from '@psb/core-schema';
import { createProjectBlocksReader } from '@psb/project-io';
import type { BlockManifest, BlockVariant, ParamsNode } from '@psb/templates';
import { loadProductionFamilyCatalog, loadProjectBlocksCatalog } from '@psb/templates';

import { collectOfficialBlockIds, createNodeResourceSource } from '../block-source.js';
import type { KernelDeps } from '../types.js';

export interface CatalogBlockSummary {
  readonly origin: 'design' | 'project';
  readonly family: {
    readonly id: string;
    readonly version: string;
    readonly digest: string;
  } | null;
  readonly blockId: string;
  readonly version: string;
  readonly name: Readonly<Record<string, string>>;
  readonly description?: Readonly<Record<string, string>>;
  readonly category: string;
  readonly pageKinds: readonly PageKind[];
  readonly inputs: readonly {
    readonly name: string;
    readonly type: string;
    readonly required: boolean;
    readonly role: string;
    readonly expand?: string;
  }[];
  readonly variants: readonly {
    readonly id: string;
    readonly name: Readonly<Record<string, string>>;
    readonly description?: Readonly<Record<string, string>>;
    readonly defaultParams: Record<string, unknown>;
    readonly hasHeadingSlot: boolean;
    readonly suppressesPageHeading: boolean;
  }[];
}

export interface SearchBlocksOptions {
  readonly root: string;
  readonly deps: KernelDeps;
  readonly query?: string;
  readonly pageKind?: PageKind;
  readonly category?: string;
  readonly familyId?: string;
  readonly origin?: 'all' | 'design' | 'project';
  readonly limit?: number;
}

export interface SearchBlocksResult {
  readonly totalOfficialFamilies: number;
  readonly totalOfficialBlocks: number;
  readonly totalProjectBlocks: number;
  readonly matchedCount: number;
  readonly items: readonly CatalogBlockSummary[];
  readonly availableCategories: readonly string[];
  readonly availableFamilies: readonly {
    readonly id: string;
    readonly version: string;
    readonly digest: string;
    readonly blockCount: number;
  }[];
}

/**
 * 解析可用的官方风格族根目录（优先使用 `deps.productionStyleFamilyRoots`；
 * 当从非仓库根调用且环境变量未指定时，按相对模块路径探测，不含硬编码绝对路径）。
 */
export function resolveProductionStyleFamilyRoots(deps: KernelDeps): readonly string[] {
  if (deps.productionStyleFamilyRoots !== undefined && deps.productionStyleFamilyRoots.length > 0) {
    return deps.productionStyleFamilyRoots;
  }
  const envDir = deps.env['PSB_PRODUCTION_STYLE_FAMILIES'];
  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    ...(typeof envDir === 'string' && envDir.trim().length > 0 ? [envDir.trim()] : []),
    // 源码结构：packages/skill-cli/src/mcp -> ../../../../apps/site-runtime/style-families
    resolve(moduleDir, '..', '..', '..', '..', 'apps', 'site-runtime', 'style-families'),
    // 打包结构：resources/kernel/server.mjs -> ../style-families
    resolve(moduleDir, '..', 'style-families'),
    // CLI 启动器结构：packages/skill-cli/dist/cli.mjs -> ../../../apps/site-runtime/style-families
    resolve(moduleDir, '..', '..', '..', 'apps', 'site-runtime', 'style-families'),
  ];

  for (const dir of candidates) {
    if (!existsSync(dir)) {
      continue;
    }
    try {
      const roots = readdirSync(dir, { withFileTypes: true })
        .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'family.json')))
        .map((entry) => join(dir, entry.name))
        .sort();
      if (roots.length > 0) {
        return roots;
      }
    } catch {
      // 忽略不可读候选目录，继续尝试下一路径。
    }
  }
  return [];
}

/** 从 `ParamsNode` 提取默认参数对象（用于 AI 快捷添加板块时自动补齐必选参数）。 */
export function extractDefaultParams(node: ParamsNode | undefined): Record<string, unknown> {
  if (node === undefined) {
    return {};
  }
  if (node.type === 'object') {
    if (node.default !== undefined) {
      return structuredClone(node.default);
    }
    const defaults: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(node.properties)) {
      const value = extractDefaultNodeValue(prop);
      if (value !== undefined) {
        defaults[key] = value;
      }
    }
    return defaults;
  }
  return {};
}

function extractDefaultNodeValue(node: ParamsNode): unknown {
  if (node.default !== undefined) {
    return structuredClone(node.default);
  }
  switch (node.type) {
    case 'boolean':
      return false;
    case 'integer':
      return node.minimum ?? 0;
    case 'number':
      return node.minimum ?? 0;
    case 'string':
      return '';
    case 'enum':
      return node.values[0];
    case 'array':
      return [];
    case 'object':
      return extractDefaultParams(node);
  }
}

function summarizeVariant(variant: BlockVariant): CatalogBlockSummary['variants'][number] {
  return {
    id: variant.id,
    name: variant.name,
    ...(variant.description === undefined ? {} : { description: variant.description }),
    defaultParams: extractDefaultParams(variant.paramsSchema),
    hasHeadingSlot: variant.header?.hasHeadingSlot === true,
    suppressesPageHeading: variant.header?.suppressesPageHeading === true,
  };
}

function summarizeManifest(
  manifest: BlockManifest,
  origin: 'design' | 'project',
  family: CatalogBlockSummary['family'],
): CatalogBlockSummary {
  return {
    origin,
    family,
    blockId: manifest.id,
    version: manifest.version,
    name: manifest.name,
    ...(manifest.description === undefined ? {} : { description: manifest.description }),
    category: manifest.category,
    pageKinds: manifest.pageKinds,
    inputs: manifest.inputs.map((input) => ({
      name: input.name,
      type: input.type,
      required: input.required,
      role: input.role,
      ...(input.expand === undefined ? {} : { expand: input.expand }),
    })),
    variants: manifest.variants.map(summarizeVariant),
  };
}

export async function loadAllCatalogSummaries(options: {
  readonly root?: string;
  readonly deps: KernelDeps;
}): Promise<{
  readonly blocks: readonly CatalogBlockSummary[];
  readonly families: readonly {
    readonly id: string;
    readonly version: string;
    readonly digest: string;
    readonly blockCount: number;
  }[];
  readonly officialCount: number;
  readonly projectCount: number;
}> {
  const familyRoots = resolveProductionStyleFamilyRoots(options.deps);
  const blocks: CatalogBlockSummary[] = [];
  const families: Array<{
    readonly id: string;
    readonly version: string;
    readonly digest: string;
    readonly blockCount: number;
  }> = [];

  for (const familyRoot of familyRoots) {
    const result = await loadProductionFamilyCatalog(createNodeResourceSource(familyRoot));
    if (!result.ok || result.value === null) {
      continue;
    }
    const familyRef = {
      id: result.value.id,
      version: result.value.version,
      digest: result.value.digest,
    };
    families.push({
      ...familyRef,
      blockCount: result.value.blocks.length,
    });
    for (const block of result.value.blocks) {
      blocks.push(summarizeManifest(block.manifest, 'design', familyRef));
    }
  }

  const officialCount = blocks.length;
  let projectCount = 0;

  if (options.root !== undefined && existsSync(join(options.root, 'blocks'))) {
    const officialBlockIds = await collectOfficialBlockIds(familyRoots);
    const projectCatalog = await loadProjectBlocksCatalog(createProjectBlocksReader(options.root), {
      officialBlockIds,
    });
    for (const entry of projectCatalog.blocks) {
      blocks.push(summarizeManifest(entry.manifest, 'project', null));
      projectCount += 1;
    }
  }

  return { blocks, families, officialCount, projectCount };
}

function matchesQuery(entry: CatalogBlockSummary, normalizedQuery: string): boolean {
  if (normalizedQuery === '') {
    return true;
  }
  const haystack = [
    entry.blockId,
    entry.category,
    entry.family?.id ?? 'project',
    ...Object.values(entry.name),
    ...(entry.description === undefined ? [] : Object.values(entry.description)),
    ...entry.variants.flatMap((variant) => [
      variant.id,
      ...Object.values(variant.name),
      ...(variant.description === undefined ? [] : Object.values(variant.description)),
    ]),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(normalizedQuery);
}

export async function searchBlocksCatalog(
  options: SearchBlocksOptions,
): Promise<SearchBlocksResult> {
  const loaded = await loadAllCatalogSummaries({
    root: options.root,
    deps: options.deps,
  });

  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  const originFilter = options.origin ?? 'all';
  const limit = Math.min(Math.max(1, options.limit ?? 20), 50);

  const filtered = loaded.blocks.filter((entry) => {
    if (originFilter !== 'all' && entry.origin !== originFilter) {
      return false;
    }
    if (options.familyId !== undefined && options.familyId !== '') {
      if (entry.family?.id !== options.familyId) {
        return false;
      }
    }
    if (options.category !== undefined && options.category !== '') {
      if (entry.category !== options.category) {
        return false;
      }
    }
    if (options.pageKind !== undefined) {
      if (!entry.pageKinds.includes(options.pageKind)) {
        return false;
      }
    }
    return matchesQuery(entry, normalizedQuery);
  });

  const categories = [...new Set(loaded.blocks.map((entry) => entry.category))].sort();

  return {
    totalOfficialFamilies: loaded.families.length,
    totalOfficialBlocks: loaded.officialCount,
    totalProjectBlocks: loaded.projectCount,
    matchedCount: filtered.length,
    items: filtered.slice(0, limit),
    availableCategories: categories,
    availableFamilies: loaded.families,
  };
}
