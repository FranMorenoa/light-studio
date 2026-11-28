import { describe, expect, it } from 'vitest';

import { PageV2Schema } from '../../../../packages/core-schema/src/index.js';
import {
  buildPagePatch,
  readPageDraft,
  isPageDirty,
} from '../../../../apps/studio/src/ui/features/page-editor/page-editor-model.js';
import {
  createBlockInstance,
  installComposition,
  moveBlock,
  replaceBlock,
  newBlockId,
  filterBlockCatalog,
} from '../../../../apps/studio/src/ui/features/page-editor/block-editor-model.js';
import type {
  BlockManifestView,
  CompositionView,
} from '../../../../apps/studio/src/ui/features/page-editor/block-editor-model.js';

const BLOCK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV301';
const OTHER_BLOCK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV302';

function block(id = 'hero'): BlockManifestView {
  return {
    blockId: id,
    version: '1.0.0',
    digest: 'a'.repeat(64),
    manifest: {
      id,
      version: '1.0.0',
      styleFamilyId: 'black-gold',
      pageKinds: ['home'],
      name: { 'zh-CN': id },
      inputs: [
        { name: 'copy', type: 'text', required: true, role: 'content', localizable: true },
        { name: 'items', type: 'works', required: false, role: 'content', localizable: false },
      ],
      variants: [
        {
          id: 'default',
          name: { 'zh-CN': '默认' },
          paramsSchema: {
            type: 'object',
            properties: {
              density: { type: 'enum', values: ['compact', 'roomy'], default: 'compact' },
              showTitle: { type: 'boolean', default: true },
            },
            required: ['density'],
            additionalProperties: false,
          },
        },
      ],
    },
  };
}

function recipe(): CompositionView {
  return {
    compositionId: OTHER_BLOCK_ID,
    version: '1.0.0',
    digest: 'b'.repeat(64),
    recipe: {
      schemaVersion: 1,
      id: OTHER_BLOCK_ID,
      version: '1.0.0',
      styleFamilyId: 'black-gold',
      name: { 'zh-CN': '首页组合' },
      preview: 'previews/home.svg',
      pageKinds: ['home'],
      entries: [
        {
          key: 'hero',
          blockId: 'hero',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: { density: 'roomy' },
          bindingSlots: {
            copy: { type: 'text', required: true },
          },
        },
      ],
      chrome: { navigation: 'neutral', footer: 'neutral' },
    },
  };
}

describe('block page draft model', () => {
  it('generates valid unique instance IDs and filters the exact family and page kind', () => {
    expect(new Set(Array.from({ length: 100 }, () => newBlockId())).size).toBe(100);
    expect(newBlockId()).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    const family = { id: 'black-gold', version: '1.0.0', digest: 'c'.repeat(64) };
    const catalog = [{ ...family, blocks: [block()] }];
    expect(filterBlockCatalog(catalog, family, 'home')).toHaveLength(1);
    expect(filterBlockCatalog(catalog, family, 'custom')).toHaveLength(0);
    expect(filterBlockCatalog(catalog, { ...family, digest: 'd'.repeat(64) }, 'home')).toHaveLength(
      0,
    );
  });
  it('preserves v2 layout on read/save and never reintroduces legacy modules', () => {
    const layout = {
      mode: 'blocks' as const,
      blocks: [],
      chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
    };
    const saved = readPageDraft({ title: '首页', layout }, 'zh-CN');
    expect(saved.layout).toEqual(layout);
    expect(buildPagePatch(saved, {}, 'zh-CN')).toHaveProperty('layout', layout);
    expect(buildPagePatch(saved, {}, 'zh-CN')).not.toHaveProperty('modules');
    expect(
      isPageDirty(
        {
          ...saved,
          layout: { ...layout, blocks: [createBlockInstance(block(), 'default', BLOCK_ID)] },
        },
        saved,
      ),
    ).toBe(true);
  });
  it('creates schema-defaulted instances with new IDs and no recipe dependency', () => {
    const layout = installComposition(
      { mode: 'blocks', blocks: [], chrome: { navigation: 'neutral', footer: 'neutral' } },
      recipe(),
      [block()],
      () => BLOCK_ID,
    );

    expect(layout.blocks).toEqual([
      {
        source: 'design',
        instanceId: BLOCK_ID,
        blockId: 'hero',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: { density: 'roomy' },
        bindings: {},
      },
    ]);
    expect(layout).not.toHaveProperty('originComposition');
  });

  it('replacement retains the instance ID and only compatible named bindings', () => {
    const original = createBlockInstance(block(), 'default', BLOCK_ID);
    const updated = {
      ...original,
      bindings: {
        copy: { type: 'text' as const, value: { 'zh-CN': '标题' } },
        items: { type: 'works' as const, workIds: [] },
      },
    };
    const replaced = replaceBlock(updated, block('replacement'), 'default');
    expect(replaced.instanceId).toBe(BLOCK_ID);
    expect(replaced.blockId).toBe('replacement');
    expect(replaced.bindings).toEqual(updated.bindings);
  });

  it('moves blocks without changing instance identity and yields a schema-valid v2 layout', () => {
    const first = createBlockInstance(block(), 'default', BLOCK_ID);
    const second = createBlockInstance(block('second'), 'default', OTHER_BLOCK_ID);
    const layout = {
      mode: 'blocks' as const,
      blocks: moveBlock([first, second], 0, 1),
      chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
    };
    expect(layout.blocks.map((item) => item.instanceId)).toEqual([OTHER_BLOCK_ID, BLOCK_ID]);
    expect(
      PageV2Schema.safeParse({
        id: BLOCK_ID,
        kind: 'home',
        parentId: null,
        title: '首页',
        intro: { 'zh-CN': '' },
        inNavigation: false,
        order: 0,
        withdrawn: false,
        layout,
      }).success,
    ).toBe(true);
  });
});
