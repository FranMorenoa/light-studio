/**
 * 公开面白名单（docs/architecture/packages.md §5.5）与插槽封闭集（template-contract.md §6.1）。
 *
 * 导出集用「运行时模块命名空间的键」精确断言：§5.5 之外多出一个值导出就红。类型导出在运行时
 * 不存在，由 `tsc` 与各测试的类型引用兜底。
 */

import { describe, expect, it } from 'vitest';

import * as templates from '../../../packages/templates/src/index.js';
import { MODULE_TYPES } from '../../../packages/templates/src/slots.js';
import {
  BlockManifestSchema,
  FamilyManifestSchema,
  SLOT_NAMES,
  TemplateManifestSchema,
} from '../../../packages/templates/src/index.js';

describe('公开面（packages.md §5.5）', () => {
  it('值导出恰为 §5.5 的 6 个函数 + listTemplates + SLOT_NAMES + TemplateManifestSchema + v3 板块资源面（ADR-0062）', () => {
    expect(Object.keys(templates).sort()).toEqual([
      'BLOCK_RESOURCE_MANIFEST_VERSION',
      'BLOCK_RESOURCE_RENDER_CONTRACT_VERSION',
      'BlockManifestSchema',
      'FamilyManifestSchema',
      'MAX_CUSTOM_BLOCK_SCRIPT_BYTES',
      'SLOT_NAMES',
      'TemplateManifestSchema',
      'blockResourceView',
      'checkSwapCompatibility',
      'collectPresetFiles',
      'computeFileSha256',
      'computeManifestDigest',
      'createBlockRegistry',
      'isWithinRoot',
      'listBlocks',
      'listCompositionRecipes',
      'listCompositions',
      'listTemplates',
      'loadBlock',
      'loadProductionFamilyCatalog',
      'loadProjectBlock',
      'loadProjectBlockVariants',
      'loadProjectBlocksCatalog',
      'loadStyleFamily',
      'loadTemplate',
      'planFamilySnapshotInstall',
      'projectBlockResourceView',
      'resolveTemplate',
      'scanStyles',
      'validateCustomBlockScript',
      'validateParamsValue',
      'validateRelativePath',
    ]);
  });

  it('FamilyManifestSchema / BlockManifestSchema 是 zod schema（有 safeParse）', () => {
    expect(typeof FamilyManifestSchema.safeParse).toBe('function');
    expect(typeof BlockManifestSchema.safeParse).toBe('function');
  });

  it('TemplateManifestSchema 是 zod schema（有 safeParse）', () => {
    expect(typeof TemplateManifestSchema.safeParse).toBe('function');
  });

  it('SLOT_NAMES 恰好 10 个，顺序与 §6.1 的表格一致', () => {
    expect(SLOT_NAMES).toEqual([
      'site.header',
      'site.nav',
      'page.hero',
      'page.body',
      'page.aside',
      'page.footer',
      'detail.meta',
      'detail.gallery',
      'list.item',
      'list.empty',
    ]);
    expect(new Set(SLOT_NAMES).size).toBe(10);
  });

  it('模块类型封闭集恰为三类（data-model.md §6.3）', () => {
    expect([...MODULE_TYPES]).toEqual(['catalog', 'section', 'gallery']);
  });
});
