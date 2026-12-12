/**
 * `psb mcp` 的只读资源（Resources）注册与读取器（ADR-0103 / D-304）。
 */

import {
  SITE_BUTTON_KIT_IDS,
  SITE_FONT_PAIR_IDS,
  SITE_PALETTE_IDS,
  SITE_RADIUS_TIER_IDS,
  SITE_SCALE_PRESET_IDS,
} from '@psb/core-schema';

import { loadAllCatalogSummaries } from './catalog.js';
import { callMcpTool, type McpRuntimeContext } from './tools.js';

export interface McpResourceDefinition {
  readonly uri: string;
  readonly name: string;
  readonly description: string;
  readonly mimeType: string;
}

export interface McpResourceContent {
  readonly uri: string;
  readonly mimeType: string;
  readonly text: string;
}

export const MCP_RESOURCES: readonly McpResourceDefinition[] = [
  {
    uri: 'psb://site/overview',
    name: '当前摄影站点概览',
    description: '实时读取当前站点的基本配置、页面清单、合集结构、计数与检查摘要。',
    mimeType: 'application/json',
  },
  {
    uri: 'psb://catalog/official-blocks',
    name: '官方板块目录索引',
    description: '汇总全部已准入官方风格族（597 块）及站点私有 blocks/ 板块的分类与 id 索引。',
    mimeType: 'application/json',
  },
  {
    uri: 'psb://site/theme-options',
    name: '全站 5 项主题可选值',
    description: '列出色盘、字体搭配、圆角档位、40 套按钮套件与字号比例的合法取值表。',
    mimeType: 'application/json',
  },
];

export async function readMcpResource(
  ctx: McpRuntimeContext,
  uri: string,
): Promise<
  | { readonly ok: true; readonly contents: readonly McpResourceContent[] }
  | { readonly ok: false; readonly message: string }
> {
  switch (uri) {
    case 'psb://site/overview': {
      const result = await callMcpTool(ctx, 'psb_site_overview', {});
      const text = result.content[0]?.text ?? '{}';
      return {
        ok: true,
        contents: [{ uri, mimeType: 'application/json', text }],
      };
    }
    case 'psb://catalog/official-blocks': {
      const loaded = await loadAllCatalogSummaries({ root: ctx.root, deps: ctx.deps });
      const summary = {
        families: loaded.families,
        officialCount: loaded.officialCount,
        projectCount: loaded.projectCount,
        blocks: loaded.blocks.map((block) => ({
          origin: block.origin,
          familyId: block.family?.id ?? null,
          blockId: block.blockId,
          version: block.version,
          category: block.category,
          pageKinds: block.pageKinds,
          name: block.name,
          variants: block.variants.map((variant) => variant.id),
        })),
      };
      return {
        ok: true,
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(summary, null, 2) }],
      };
    }
    case 'psb://site/theme-options': {
      const options = {
        palette: SITE_PALETTE_IDS,
        fontPair: SITE_FONT_PAIR_IDS,
        radiusTier: SITE_RADIUS_TIER_IDS,
        buttonKit: SITE_BUTTON_KIT_IDS,
        scalePreset: SITE_SCALE_PRESET_IDS,
      };
      return {
        ok: true,
        contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(options, null, 2) }],
      };
    }
    default:
      return { ok: false, message: `未知资源 URI：${uri}` };
  }
}
