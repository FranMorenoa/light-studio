import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { describe, expect, it } from 'vitest';
import { BlockLibrary } from '../../../../apps/studio/src/ui/features/page-editor/BlockLibrary.js';
import { BlockList } from '../../../../apps/studio/src/ui/features/page-editor/BlockList.js';
import {
  BlockInspector,
  ParamsFields,
} from '../../../../apps/studio/src/ui/features/page-editor/BlockInspector.js';
import { BlockEditorView } from '../../../../apps/studio/src/ui/features/page-editor/BlockEditorView.js';

describe('block builder accessible states', () => {
  it('locates a cover binding when its work exists but has no image', () => {
    const html = renderToStaticMarkup(
      createElement(BlockInspector, {
        block: {
          source: 'design',
          instanceId: 'instance',
          blockId: 'hero',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: { content: { type: 'works', workIds: ['work'] } },
        },
        manifest: {
          blockId: 'hero',
          version: '1.0.0',
          digest: 'digest',
          manifest: {
            id: 'hero',
            version: '1.0.0',
            name: { 'zh-CN': 'Hero' },
            styleFamilyId: 'family',
            pageKinds: ['home'],
            category: 'hero',
            variants: [
              {
                id: 'default',
                name: {},
                paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
              },
            ],
            inputs: [
              {
                name: 'content',
                type: 'works',
                required: true,
                role: 'content',
                localizable: false,
                expand: 'cover',
              },
            ],
          },
        },
        manifests: [],
        options: {
          pageId: 'page',
          locale: 'zh-CN',
          pages: [],
          works: [
            {
              id: 'work',
              title: 'missing image',
              kind: 'single',
              badge: 'saved',
              coverAssetId: null,
            },
          ],
          assets: [],
          collections: [],
          blocks: [],
        },
        onChange: () => {},
      }),
    );
    expect(html).toContain('block-input-instance-content-error');
    expect(html).toContain('aria-invalid="true"');
  });
  it('uses one page draft for both empty entry points and keeps the save action accessible', () => {
    const draft = {
      title: '首页',
      intro: '',
      introLocales: {},
      withdrawn: false,
      modules: [],
      layout: {
        mode: 'blocks' as const,
        blocks: [],
        chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
      },
    };
    const html = renderToStaticMarkup(
      createElement(BlockEditorView, {
        state: { status: 'ready', draft, saved: draft, saving: false, outcome: null },
        options: {
          pageId: 'page',
          locale: 'zh-CN',
          pages: [],
          works: [],
          collections: [],
          assets: [],
        },
        blocks: [],
        compositions: [],
        catalogStatus: 'ready',
        onDraftChange: () => {},
        onSave: () => {},
        preview: createElement('div'),
        onBuild: () => {},
      }),
    );
    expect(html).toContain('尚无可用板块');
    expect(html).toContain('尚无可用组合');
    expect(html).toContain('page-editor-title');
    expect(html).not.toContain('review');
  });
  it('shows a truthful empty library without review assets or another family', () => {
    const html = renderToStaticMarkup(
      createElement(BlockLibrary, { blocks: [], onInsert: () => {}, locale: 'zh-CN' }),
    );
    expect(html).toContain('尚无可用板块');
    expect(html).not.toMatch(/review|quarantined|full-frame/);
  });
  it('exposes an ordered list and keyboard instructions without a fake render', () => {
    const html = renderToStaticMarkup(
      createElement(BlockList, {
        blocks: [],
        manifests: [],
        locale: 'zh-CN',
        selectedId: null,
        onSelect: () => {},
        onMove: () => {},
        onRemove: () => {},
      }),
    );
    expect(html).toContain('aria-label="页面板块"');
    expect(html).not.toContain('<iframe');
  });
  it('renders recursive controls directly from the parameter schema', () => {
    const html = renderToStaticMarkup(
      createElement(ParamsFields, {
        id: 'instance',
        schema: {
          type: 'object',
          properties: {
            size: { type: 'integer', minimum: 2, maximum: 8 },
            label: { type: 'string', maxLength: 20 },
            visible: { type: 'boolean' },
          },
          additionalProperties: false,
        },
        value: { size: 3, label: 'name', visible: true },
        onChange: () => {},
      }),
    );
    expect(html).toContain('type="number"');
    expect(html).toContain('min="2"');
    expect(html).toContain('max="8"');
    expect(html).toContain('maxLength="20"');
    expect(html).toContain('type="checkbox"');
  });
});
