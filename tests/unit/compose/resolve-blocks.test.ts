import { describe, expect, it } from 'vitest';

import {
  createBlockSourceSnapshot,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type { Binding } from '../../../packages/core-schema/src/index.js';
import { instance, page, resource, review, snapshot } from './block-helpers.js';

describe('resolvePageBlocks', () => {
  it('preserves fixed order and expands follow only within the selected subtree', () => {
    const input = snapshot();
    const fixed = resolvePageBlocks(
      page([instance({ type: 'works', workIds: ['W2', 'W1'] })]),
      input,
      review,
    );
    expect(
      (fixed.blocks[0]?.inputs['content']?.value as { id: string }[]).map((work) => work.id),
    ).toEqual(['W2', 'W1']);
    const follow = (includeDescendants: boolean) =>
      resolvePageBlocks(
        page([
          instance({
            type: 'collection',
            collectionId: 'C1',
            includeDescendants,
            selection: 'all',
          }),
        ]),
        input,
        review,
      );
    expect(follow(false).dependencies.assetIds).toEqual(['A1']);
    expect(follow(true).dependencies.assetIds).toEqual(['A1', 'A2']);
    expect(follow(true).dependencies.collectionIds).toEqual(['C1', 'C2']);
  });

  it('distinguishes cover from ordered members and explicit assets', () => {
    const input = snapshot();
    const selected = page([instance({ type: 'works', workIds: ['W2'] })]);
    expect(resolvePageBlocks(selected, input, review).dependencies.assetIds).toEqual(['A2']);
    const members = {
      ...input,
      resources: [resource({ inputs: [{ ...resource().inputs[0]!, expand: 'members' }] })],
    };
    expect(resolvePageBlocks(selected, members, review).dependencies.assetIds).toEqual([
      'A2',
      'A3',
    ]);
    const assets = {
      ...input,
      resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'assets' }] })],
    };
    const result = resolvePageBlocks(
      page([instance({ type: 'assets', assetIds: ['A3', 'A1'] })]),
      assets,
      review,
    );
    expect(
      (result.blocks[0]?.inputs['content']?.value as { assetId: string }[]).map(
        (item) => item.assetId,
      ),
    ).toEqual(['A3', 'A1']);
    expect(JSON.stringify(result)).not.toContain('originals');
    expect(result.dependencies.assetIds).not.toContain('A4');
  });

  it('resolves localized text, entity fields and currentWork while honoring I-12', () => {
    const input = snapshot();
    const bindings: Record<string, Binding> = {
      title: { type: 'entity-field', entity: 'site', field: 'name' },
      text: { type: 'text', value: { zh: '中文' } },
      current: { type: 'current-work', fields: ['title', 'text', 'members', 'customFields'] },
    };
    const selected = {
      ...page([instance(undefined, { bindings })]),
      kind: 'detail-preset' as const,
    };
    const resources = [
      resource({
        inputs: [
          { name: 'title', type: 'text', required: true, role: 'content', localizable: true },
          { name: 'text', type: 'text', required: true, role: 'content', localizable: true },
          { name: 'current', type: 'context', required: true, role: 'content', localizable: true },
        ],
      }),
    ];
    const result = resolvePageBlocks(
      selected,
      {
        ...input,
        resources,
        project: { ...input.project, settings: { params: { enabled: false } } },
      },
      { ...review, locale: 'en', currentWorkId: 'W1' },
    );
    expect(result.contentReady).toBe(true);
    expect(result.blocks[0]?.inputs['text']?.value).toBe('中文');
    expect(result.blocks[0]?.inputs['current']?.value).toMatchObject({
      title: 'one',
      text: 'single',
      customFields: [],
    });
    const wrongContext = resolvePageBlocks(
      page([instance(undefined, { bindings })]),
      { ...input, resources },
      review,
    );
    expect(wrongContext.diagnostics.some((item) => item.code === 'block.binding_missing')).toBe(
      true,
    );
  });

  it('resolves cross-page anchors and reports missing targets with four-field diagnostics', () => {
    const target = page([instance(undefined, { instanceId: 'I2' })], 'P2');
    const selected = page([
      instance({
        type: 'links',
        entries: [
          {
            label: { zh: '跳转' },
            target: { type: 'block-anchor', pageId: 'P2', instanceId: 'I2' },
          },
        ],
      }),
    ]);
    const input = {
      ...snapshot([selected, target]),
      resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'links' }] })],
    };
    const result = resolvePageBlocks(selected, input, review);
    expect(result.blocks[0]?.inputs['content']?.value).toMatchObject([
      { href: '/photos/other/#block-I2' },
    ]);
    const missing = resolvePageBlocks(
      selected,
      { ...input, pages: [selected, page([], 'P2')] },
      review,
    );
    expect(missing.publishable).toBe(false);
    for (const item of missing.diagnostics)
      expect(Object.keys(item).sort()).toEqual(['code', 'params', 'severity', 'target']);
  });

  it('resolves safe external links without entity references or address lookup and rejects unsafe urls', () => {
    const selected = page([
      instance({
        type: 'links',
        entries: [
          {
            label: { zh: '主页' },
            target: { type: 'external', url: 'https://example.com/gallery' },
          },
          {
            label: { zh: '邮箱' },
            target: { type: 'external', url: 'mailto:hello@example.com' },
          },
        ],
      }),
    ]);
    const input = {
      ...snapshot([selected]),
      resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'links' }] })],
    };
    const result = resolvePageBlocks(selected, input, review);
    expect(result.contentReady).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.dependencies.references).toEqual([]);
    expect(result.blocks[0]?.inputs['content']?.value).toMatchObject([
      { label: '主页', href: 'https://example.com/gallery' },
      { label: '邮箱', href: 'mailto:hello@example.com' },
    ]);

    const unsafePage = page([
      instance({
        type: 'links',
        entries: [
          {
            label: { zh: '坏链' },
            target: { type: 'external', url: 'javascript:alert(1)' },
          },
        ],
      }),
    ]);
    const bad = resolvePageBlocks(unsafePage, { ...input, pages: [unsafePage] }, review);
    expect(bad.contentReady).toBe(false);
    expect(bad.publishable).toBe(false);
    expect(bad.diagnostics.some((item) => item.code === 'block.binding_missing')).toBe(true);
  });

  it('rewrites legacy section indexes to stable instance anchors and retains body and images', () => {
    const selected = page([
      {
        source: 'system',
        instanceId: 'catalog',
        blockId: 'system.legacy-module',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: {},
        legacyPayload: {
          type: 'catalog',
          entries: [
            {
              title: 'section',
              intro: '介绍',
              imageAssetId: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
              showCount: true,
              target: { kind: 'section', index: 1 },
            },
          ],
        },
      },
      {
        source: 'system',
        instanceId: 'section',
        blockId: 'system.legacy-module',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: {},
        legacyPayload: {
          type: 'section',
          title: '标题',
          intro: { zh: '正文' },
          source: { mode: 'fixed', workIds: ['01ARZ3NDEKTSV4RRFFQ69G5FAW'] },
        },
      },
      {
        source: 'system',
        instanceId: 'body',
        blockId: 'system.legacy-body',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: {},
        legacyPayload: '# 保留正文',
      },
    ]);
    const input = snapshot([selected]);
    const result = resolvePageBlocks(
      selected,
      {
        ...input,
        assets: input.assets.map((asset) =>
          asset.id === 'A1' ? { ...asset, id: '01ARZ3NDEKTSV4RRFFQ69G5FAV' } : asset,
        ),
        works: input.works.map((work) =>
          work.id === 'W2' ? { ...work, id: '01ARZ3NDEKTSV4RRFFQ69G5FAW' } : work,
        ),
      },
      review,
    );
    expect(result.publishable).toBe(true);
    expect(result.blocks.map((block) => block.instanceId)).toEqual(['catalog', 'section', 'body']);
    expect(result.blocks[0]?.inputs['entry-0']?.value).toMatchObject([
      { href: '/photos/#block-section' },
    ]);
    expect(result.blocks[0]?.inputs['entry-0-metadata']?.value).toEqual({
      showCount: true,
      count: null,
    });
    expect(result.blocks[2]?.inputs['body']?.value).toBe('# 保留正文');
    expect(result.dependencies.assetIds).toEqual(['01ARZ3NDEKTSV4RRFFQ69G5FAV', 'A2', 'A3']);
  });

  it('keeps legacy catalog counts dependent on membership and visibility without pulling target images', () => {
    const targetId = '01ARZ3NDEKTSV4RRFFQ69G5FAX';
    const collectionId = '01ARZ3NDEKTSV4RRFFQ69G5FAY';
    const catalog = page([
      {
        source: 'system',
        instanceId: 'catalog',
        blockId: 'system.legacy-module',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: {},
        legacyPayload: {
          type: 'catalog',
          entries: [
            {
              title: 'works',
              intro: '',
              imageAssetId: null,
              showCount: true,
              target: { kind: 'page', pageId: targetId },
            },
          ],
        },
      },
    ]);
    const target = page(
      [
        {
          source: 'system',
          instanceId: 'gallery',
          blockId: 'system.legacy-module',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {},
          legacyPayload: {
            type: 'gallery',
            title: 'gallery',
            source: { mode: 'follow', collectionId, includeDescendants: false },
          },
        },
      ],
      targetId,
    );
    const input = snapshot([catalog, target]);
    const content = {
      ...input,
      project: {
        ...input.project,
        addresses: { zh: { ...input.project.addresses['zh'], [targetId]: 'works' } },
      },
      collections: input.collections.map((collection) =>
        collection.id === 'C1' ? { ...collection, id: collectionId } : collection,
      ),
    };
    const result = resolvePageBlocks(catalog, content, review);
    expect(result.blocks[0]?.inputs['entry-0-metadata']?.value).toEqual({
      showCount: true,
      count: 1,
    });
    expect(result.dependencies.assetIds).toEqual([]);
    const hidden = {
      ...content,
      works: content.works.map((work) => ({ ...work, withdrawn: true })),
    };
    const changed = resolvePageBlocks(catalog, hidden, review);
    expect(changed.blocks[0]?.inputs['entry-0-metadata']?.value).toEqual({
      showCount: true,
      count: 0,
    });
    expect(changed.dependencies.digest).not.toBe(result.dependencies.digest);
  });

  it.each(['catalog', 'section', 'gallery'] as const)(
    'keeps a populated legacy %s ready when auxiliary text is empty',
    (type) => {
      const workId = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
      const targetId = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
      const selected = page([
        {
          source: 'system',
          instanceId: 'legacy',
          blockId: 'system.legacy-module',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {},
          legacyPayload:
            type === 'catalog'
              ? {
                  type,
                  entries: [
                    {
                      title: 'Works',
                      intro: '',
                      imageAssetId: null,
                      showCount: false,
                      target: { kind: 'page', pageId: targetId },
                    },
                  ],
                }
              : {
                  type,
                  title: '',
                  ...(type === 'section' ? { intro: {} } : {}),
                  source: { mode: 'fixed', workIds: [workId] },
                },
        },
      ]);
      const input = snapshot([selected, page([], targetId)]);
      const result = resolvePageBlocks(
        selected,
        {
          ...input,
          works: input.works.map((work) => (work.id === 'W1' ? { ...work, id: workId } : work)),
          project: {
            ...input.project,
            addresses: { zh: { ...input.project.addresses['zh'], [targetId]: 'works' } },
          },
        },
        review,
      );
      const block = result.blocks[0];
      expect(block?.inputs[type === 'catalog' ? 'entry-0' : 'works']).toMatchObject({
        status: 'ready',
        count: 1,
      });
      if (type === 'catalog')
        expect(block?.inputs['entry-0']?.value).toMatchObject([{ href: '/photos/works/' }]);
      expect(block?.inputs['title']).toMatchObject({ value: '', status: 'empty' });
      if (type === 'section') expect(block?.inputs['intro']?.status).toBe('empty');
      expect(block?.state).toBe('ready');
      expect(result.diagnostics).toEqual([]);
    },
  );

  it.each(['catalog', 'section', 'gallery'] as const)(
    'keeps an empty legacy %s in its real primary-content empty state',
    (type) => {
      const selected = page([
        {
          source: 'system',
          instanceId: 'legacy',
          blockId: 'system.legacy-module',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {},
          legacyPayload:
            type === 'catalog'
              ? { type, entries: [] }
              : {
                  type,
                  title: 'A real heading',
                  ...(type === 'section' ? { intro: { zh: 'Introduction' } } : {}),
                  source: { mode: 'fixed', workIds: [] },
                },
        },
      ]);
      const result = resolvePageBlocks(selected, snapshot([selected]), review);
      expect(result.blocks[0]?.state).toBe('neutral-empty');
      expect(result.contentReady).toBe(true);
      const emptyDiagnostic = result.diagnostics.find((item) => item.code === 'block.empty');
      expect(emptyDiagnostic?.params['inputName']).toBe(type === 'catalog' ? 'entries' : 'works');
    },
  );

  it.each(['content', 'decoration'] as const)(
    'treats unbound and empty optional %s text consistently without hiding real works',
    (role) => {
      const input = {
        ...snapshot(),
        resources: [
          resource({
            inputs: [
              ...resource().inputs,
              { name: 'caption', type: 'text', required: false, role, localizable: true },
            ],
          }),
        ],
      };
      const unbound = resolvePageBlocks(page(), input, review);
      const bound = resolvePageBlocks(
        page([
          instance(undefined, {
            bindings: {
              content: { type: 'works', workIds: ['W1'] },
              caption: { type: 'text', value: {} },
            },
          }),
        ]),
        input,
        review,
      );
      expect(unbound.blocks[0]?.state).toBe('ready');
      expect(bound.blocks[0]?.inputs['content']).toMatchObject({ status: 'ready', count: 1 });
      expect(bound.blocks[0]?.inputs['caption']).toMatchObject({ status: 'empty', value: '' });
      expect(bound.blocks[0]?.state).toBe(unbound.blocks[0]?.state);
      expect(bound.diagnostics).toEqual(unbound.diagnostics);
    },
  );

  it('honors an explicit neutral empty policy for optional primary content', () => {
    const input = {
      ...snapshot(),
      resources: [
        resource({
          inputs: [{ ...resource().inputs[0]!, required: false }],
          contentRequirements: { content: { empty: 'neutral' } },
        }),
      ],
    };
    const result = resolvePageBlocks(
      page([instance({ type: 'works', workIds: [] })]),
      input,
      review,
    );
    expect(result.blocks[0]?.inputs['content']).toMatchObject({ status: 'empty', count: 0 });
    expect(result.blocks[0]?.state).toBe('neutral-empty');
    expect(result.diagnostics.map((item) => item.code)).toEqual(['block.empty']);
  });

  it('keeps required decoration separate from primary empty-state policy', () => {
    const input = {
      ...snapshot(),
      resources: [
        resource({
          inputs: [
            ...resource().inputs,
            {
              name: 'caption',
              type: 'text',
              required: true,
              role: 'decoration',
              localizable: true,
            },
          ],
          contentRequirements: { caption: { empty: 'neutral' } },
        }),
      ],
    };
    const missing = resolvePageBlocks(page(), input, review);
    expect(missing.blocks[0]?.state).toBe('blocked');
    expect(missing.diagnostics.map((item) => item.code)).toContain('block.binding_missing');
    const result = resolvePageBlocks(
      page([
        instance(undefined, {
          bindings: {
            content: { type: 'works', workIds: ['W1'] },
            caption: { type: 'text', value: {} },
          },
        }),
      ]),
      input,
      review,
    );
    expect(result.blocks[0]?.state).toBe('ready');
    expect(result.diagnostics).toEqual([]);
  });

  it('keeps real primary emptiness and fixed-layout confirmation rules with optional empty text', () => {
    const input = {
      ...snapshot(),
      resources: [
        resource({
          inputs: [
            ...resource().inputs,
            {
              name: 'caption',
              type: 'text',
              required: false,
              role: 'decoration',
              localizable: true,
            },
          ],
          contentRequirements: {
            content: {
              minItems: 2,
              preferredItems: 3,
              maxItems: 3,
              insufficient: 'neutral-insufficient',
              empty: 'neutral',
            },
          },
        }),
      ],
    };
    const selected = (ids: string[], acknowledgedDigest?: string) =>
      page([
        instance(undefined, {
          bindings: {
            content: { type: 'works', workIds: ids },
            caption: { type: 'text', value: {} },
          },
          ...(acknowledgedDigest === undefined
            ? {}
            : { fallbacks: { content: { mode: 'neutral-insufficient', acknowledgedDigest } } }),
        }),
      ]);
    const empty = resolvePageBlocks(selected([]), input, review);
    expect(empty.blocks[0]?.state).toBe('neutral-empty');
    expect(
      empty.diagnostics
        .filter((item) => item.code === 'block.empty')
        .map((item) => item.params['inputName']),
    ).toEqual(['content']);
    const short = resolvePageBlocks(selected(['W1']), input, review);
    expect(short.blocks[0]?.state).toBe('blocked');
    expect(short.diagnostics.map((item) => item.code)).toContain('block.content_insufficient');
    const confirmedPage = selected(
      ['W1'],
      short.blocks[0]?.inputs['content']?.acknowledgementDigest,
    );
    const confirmed = resolvePageBlocks(confirmedPage, input, review);
    expect(confirmed.blocks[0]?.state).toBe('neutral-insufficient');
    expect(confirmed.contentReady).toBe(true);
    const changed = resolvePageBlocks(
      confirmedPage,
      {
        ...input,
        assets: input.assets.map((asset) =>
          asset.id === 'A1' ? { ...asset, title: 'Changed alt' } : asset,
        ),
      },
      review,
    );
    expect(changed.blocks[0]?.state).toBe('blocked');
    expect(changed.diagnostics.map((item) => item.code)).toContain('block.fallback_unconfirmed');
    const preferred = resolvePageBlocks(selected(['W1', 'W2']), input, review);
    expect(preferred.blocks[0]?.inputs['content']?.status).toBe('preferred-shortfall');
    expect(preferred.blocks[0]?.state).toBe('ready');
  });

  it('separates empty, min, preferred and overflow and invalidates fallback confirmations', () => {
    const input = {
      ...snapshot(),
      resources: [
        resource({
          contentRequirements: {
            content: {
              minItems: 2,
              preferredItems: 3,
              maxItems: 3,
              insufficient: 'neutral-insufficient',
            },
          },
        }),
      ],
    };
    const resolve = (ids: string[]) =>
      resolvePageBlocks(page([instance({ type: 'works', workIds: ids })]), input, review);
    expect(resolve([]).blocks[0]?.state).toBe('neutral-empty');
    expect(resolve([]).contentReady).toBe(true);
    const short = resolve(['W1']);
    expect(short.publishable).toBe(false);
    const acknowledgement = short.blocks[0]?.inputs['content']?.acknowledgementDigest ?? '';
    const confirmed = page([
      instance(undefined, {
        fallbacks: {
          content: { mode: 'neutral-insufficient', acknowledgedDigest: acknowledgement },
        },
      }),
    ]);
    expect(resolvePageBlocks(confirmed, input, review).blocks[0]?.state).toBe(
      'neutral-insufficient',
    );
    const changed = {
      ...input,
      assets: input.assets.map((asset) =>
        asset.id === 'A1' ? { ...asset, title: 'changed' } : asset,
      ),
    };
    expect(
      resolvePageBlocks(confirmed, changed, review).diagnostics.map((item) => item.code),
    ).toContain('block.fallback_unconfirmed');
    expect(resolve(['W1', 'W2']).blocks[0]?.inputs['content']?.status).toBe('preferred-shortfall');
    const overflowInput = {
      ...input,
      resources: [
        resource({
          inputs: [{ ...resource().inputs[0]!, type: 'assets' }],
          contentRequirements: { content: { maxItems: 2 } },
        }),
      ],
    };
    const overflow = resolvePageBlocks(
      page([instance({ type: 'assets', assetIds: ['A1', 'A2', 'A3'] })]),
      overflowInput,
      review,
    );
    expect(overflow.blocks[0]?.inputs['content']?.count).toBe(3);
    expect(overflow.blocks[0]?.inputs['content']?.status).toBe('overflow');
    expect(overflow.publishable).toBe(false);
  });

  it('rejects review-only production, unknown variants, invalid params and duplicate IDs', () => {
    const input = snapshot();
    expect(resolvePageBlocks(page(), input, { ...review, purpose: 'production' }).publishable).toBe(
      false,
    );
    expect(
      resolvePageBlocks(page([instance(undefined, { variantId: 'unknown' })]), input, review)
        .publishable,
    ).toBe(false);
    expect(
      resolvePageBlocks(
        page([instance(undefined, { params: { invalid: true } })]),
        input,
        review,
      ).diagnostics.map((item) => item.code),
    ).toContain('block.params_invalid');
    expect(resolvePageBlocks(page([instance(), instance()]), input, review).publishable).toBe(
      false,
    );
  });

  it('captures immutable source content and filters withdrawn entities without leaking photos', () => {
    const original = snapshot();
    const frozen = createBlockSourceSnapshot(original);
    original.assets[0]!.title = 'changed after snapshot';
    expect(frozen.assets[0]?.title).toBe('A1');
    const hidden = { ...frozen, works: frozen.works.map((work) => ({ ...work, withdrawn: true })) };
    expect(resolvePageBlocks(page(), hidden, review).dependencies.assetIds).toEqual([]);
  });

  it('rejects entity and current-work fields outside the declared input fields', () => {
    const input = {
      ...snapshot(),
      resources: [
        resource({
          inputs: [
            {
              name: 'content',
              type: 'text',
              required: true,
              role: 'content',
              localizable: true,
              fields: ['title'],
            },
          ],
        }),
      ],
    };
    const selected = page([
      instance({ type: 'entity-field', entity: 'work', id: 'W1', field: 'text' }),
    ]);
    expect(resolvePageBlocks(selected, input, review).diagnostics).toMatchObject([
      { code: 'block.incompatible' },
    ]);
    const contextInput = {
      ...input,
      resources: [resource({ inputs: [{ ...input.resources[0]!.inputs[0]!, type: 'context' }] })],
    };
    const detail = {
      ...page([instance({ type: 'current-work', fields: ['title', 'text'] })]),
      kind: 'detail-preset' as const,
    };
    expect(
      resolvePageBlocks(detail, contextInput, { ...review, currentWorkId: 'W1' }).diagnostics,
    ).toMatchObject([{ code: 'block.incompatible' }]);
  });

  it('keeps missing references for guards without including missing or text-only assets in the pixel closure', () => {
    const input = {
      ...snapshot(),
      resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'assets' }] })],
    };
    const missing = resolvePageBlocks(
      page([instance({ type: 'assets', assetIds: ['absent', 'A1'] })]),
      input,
      review,
    );
    expect(missing.dependencies.assetIds).toEqual(['A1']);
    expect(missing.dependencies.references).toContainEqual(
      expect.objectContaining({ kind: 'asset', entityId: 'absent' }),
    );
    const textInput = {
      ...input,
      resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'text' }] })],
    };
    const text = resolvePageBlocks(
      page([instance({ type: 'entity-field', entity: 'asset', id: 'A2', field: 'title' })]),
      textInput,
      review,
    );
    expect(text.dependencies.assetIds).toEqual([]);
    expect(text.blocks[0]?.inputs['content']?.value).toBe('A2');
  });

  it('produces identical acknowledgementDigest across declared locales and preview basePath', () => {
    const base = snapshot();
    const bilingualSnapshot = {
      ...base,
      project: {
        ...base.project,
        site: {
          ...base.project.site,
          sourceLocale: 'zh-CN',
          locales: ['zh-CN', 'en-US'],
          footer: { 'zh-CN': '页脚', 'en-US': 'Footer' },
        },
        addresses: {
          'zh-CN': { P1: 'index', W1: 'w1-zh' },
          'en-US': { P1: 'en-index', W1: 'works/w1-en' },
        },
      },
      assets: base.assets.map((asset) =>
        asset.id === 'A1'
          ? { ...asset, text: { 'zh-CN': '中文说明', 'en-US': 'English note' } }
          : asset,
      ),
      resources: [
        resource({
          contentRequirements: {
            content: { minItems: 2, insufficient: 'neutral-insufficient' },
          },
        }),
      ],
    };
    const shortPage = page([instance({ type: 'works', workIds: ['W1'] })]);

    const zhResolved = resolvePageBlocks(shortPage, bilingualSnapshot, {
      ...review,
      locale: 'zh-CN',
    });
    const enResolved = resolvePageBlocks(shortPage, bilingualSnapshot, {
      ...review,
      locale: 'en-US',
    });
    const previewResolved = resolvePageBlocks(
      shortPage,
      {
        ...bilingualSnapshot,
        project: {
          ...bilingualSnapshot.project,
          site: { ...bilingualSnapshot.project.site, basePath: '/__preview/zh-CN' },
        },
      },
      { ...review, locale: 'zh-CN' },
    );

    const zhDigest = zhResolved.blocks[0]?.inputs['content']?.acknowledgementDigest ?? '';
    const enDigest = enResolved.blocks[0]?.inputs['content']?.acknowledgementDigest ?? '';
    const previewDigest = previewResolved.blocks[0]?.inputs['content']?.acknowledgementDigest ?? '';
    expect(zhDigest).toMatch(/^[0-9a-f]{64}$/u);
    expect(enDigest).toBe(zhDigest);
    expect(previewDigest).toBe(zhDigest);

    const confirmedPage = page([
      instance(
        { type: 'works', workIds: ['W1'] },
        { fallbacks: { content: { mode: 'neutral-insufficient', acknowledgedDigest: zhDigest } } },
      ),
    ]);
    for (const locale of ['zh-CN', 'en-US'] as const) {
      const confirmed = resolvePageBlocks(confirmedPage, bilingualSnapshot, {
        ...review,
        locale,
      });
      expect(confirmed.blocks[0]?.state).toBe('neutral-insufficient');
      expect(confirmed.contentReady).toBe(true);
      expect(confirmed.diagnostics.map((d) => d.code)).not.toContain('block.content_insufficient');
      expect(confirmed.diagnostics.map((d) => d.code)).not.toContain('block.fallback_unconfirmed');
    }

    const editedEnglish = {
      ...bilingualSnapshot,
      assets: bilingualSnapshot.assets.map((asset) =>
        asset.id === 'A1'
          ? { ...asset, text: { 'zh-CN': '中文说明', 'en-US': 'Edited note' } }
          : asset,
      ),
    };
    for (const locale of ['zh-CN', 'en-US'] as const) {
      const invalidated = resolvePageBlocks(confirmedPage, editedEnglish, { ...review, locale });
      expect(invalidated.blocks[0]?.state).toBe('blocked');
      expect(invalidated.diagnostics.map((d) => d.code)).toContain('block.fallback_unconfirmed');
    }
  });

  it('resolves text bindings with BCP-47 cognate fallback and preserves explicit empty string', () => {
    const base = snapshot();
    const bcpSnapshot = {
      ...base,
      project: {
        ...base.project,
        site: { ...base.project.site, sourceLocale: 'zh-CN' },
      },
    };
    const bcpPage = page([
      instance({
        type: 'text',
        value: {
          'en-US': 'Hello US',
          'ja-JP': 'こんにちはJP',
          'zh-Hant': '臺灣繁體',
          'zh-Hans': '大陆简体',
        },
      }),
      instance(
        {
          type: 'text',
          value: {
            en: '',
            'zh-CN': '源语言文案',
          },
        },
        { instanceId: 'I_EMPTY' },
      ),
    ]);
    const bcpResource = resource({
      inputs: [
        { name: 'content', type: 'text', required: false, role: 'content', localizable: true },
      ],
    });
    const input = { ...bcpSnapshot, pages: [bcpPage], resources: [bcpResource] };

    expect(
      resolvePageBlocks(bcpPage, input, { ...review, locale: 'en' }).blocks.map(
        (b) => b.inputs['content']?.value,
      ),
    ).toEqual(['Hello US', '']);
    expect(
      resolvePageBlocks(bcpPage, input, { ...review, locale: 'ja' }).blocks[0]?.inputs['content']
        ?.value,
    ).toBe('こんにちはJP');
    expect(
      resolvePageBlocks(bcpPage, input, { ...review, locale: 'zh-TW' }).blocks[0]?.inputs['content']
        ?.value,
    ).toBe('臺灣繁體');
    expect(
      resolvePageBlocks(bcpPage, input, { ...review, locale: 'zh-CN' }).blocks[0]?.inputs['content']
        ?.value,
    ).toBe('大陆简体');
  });
});
