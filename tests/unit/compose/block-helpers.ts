import { createHash } from 'node:crypto';

import type {
  Binding,
  BlockInstance,
  BlockResourceView,
  BlockSourceSnapshot,
  PageV2,
} from '../../../packages/core-schema/src/index.js';

export const hash = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

export function instance(
  binding: Binding = { type: 'works', workIds: ['W1'] },
  overrides: Partial<Extract<BlockInstance, { source: 'design' }>> = {},
): Extract<BlockInstance, { source: 'design' }> {
  return {
    source: 'design',
    instanceId: 'I1',
    blockId: 'wall',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: { content: binding },
    ...overrides,
  };
}

export function page(blocks: BlockInstance[] = [instance()], id = 'P1'): PageV2 {
  return {
    id,
    kind: 'gallery',
    title: id,
    parentId: null,
    intro: {},
    inNavigation: false,
    order: 0,
    withdrawn: false,
    layout: { mode: 'blocks', blocks, chrome: { navigation: 'neutral', footer: 'neutral' } },
  };
}

export function resource(overrides: Partial<BlockResourceView> = {}): BlockResourceView {
  return {
    blockId: 'wall',
    blockVersion: '1.0.0',
    variantId: 'default',
    styleFamilyId: 'black-gold',
    familyVersion: '1.0.0',
    digest: 'a'.repeat(64),
    adapterVersion: '1.0.0',
    admission: 'review-only',
    pageKinds: ['gallery', 'detail-preset'],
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
    contentRequirements: {},
    files: [
      { path: 'templates/blocks/wall/1.0.0/style.css', sha256: 'b'.repeat(64), scope: 'templates' },
    ],
    resolveParams: (params) =>
      Object.keys(params).length === 0
        ? { ok: true, value: {} }
        : { ok: false, fields: Object.keys(params) },
    ...overrides,
  };
}

export function snapshot(pages: PageV2[] = [page()]): BlockSourceSnapshot {
  return {
    project: {
      schemaVersion: 2,
      site: {
        name: 'photos',
        author: 'author',
        sourceLocale: 'zh',
        locales: ['zh', 'en'],
        styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'c'.repeat(64) },
        favicon: null,
        footer: {},
        basePath: '/photos',
      },
      settings: { params: { enabled: true } },
      navigation: [],
      addresses: {
        zh: { P1: 'index', P2: 'other', W1: 'one', W2: 'series' },
        en: { P1: 'index', P2: 'other', W1: 'one', W2: 'series' },
      },
    },
    pages,
    assets: ['A1', 'A2', 'A3', 'A4'].map((id, index) => ({
      id,
      sha256: String(index + 1).repeat(64),
      bytes: 100,
      width: 100,
      height: 200,
      title: id,
      text: { zh: `文字${id}`, en: `text ${id}` },
      mime: 'image/jpeg',
      originalPath: `assets/originals/private-${id}.jpg`,
      importedAt: '2026-11-04T00:00:00.000Z',
      exif: null,
      params: [],
    })),
    works: [
      {
        id: 'W1',
        kind: 'single',
        title: 'one',
        assetId: 'A1',
        text: { zh: '单图', en: 'single' },
        customFields: [{ key: 'camera', label: '相机', value: 'camera' }],
        createdAt: '2026-11-04T00:00:00.000Z',
        withdrawn: false,
      },
      {
        id: 'W2',
        kind: 'series',
        title: 'series',
        members: ['A2', 'A3'],
        coverAssetId: null,
        sceneNotes: {},
        text: { zh: '组照' },
        customFields: [],
        createdAt: '2026-11-04T00:00:00.000Z',
        withdrawn: false,
      },
    ],
    collections: [
      { id: 'C1', parentId: null, name: 'root', order: 0, workIds: ['W1'], withdrawn: false },
      { id: 'C2', parentId: 'C1', name: 'child', order: 0, workIds: ['W2'], withdrawn: false },
    ],
    resources: [resource()],
    toolVersion: '0.0.0',
    renderContractVersion: 3,
  };
}

export const review = { locale: 'zh', purpose: 'review' as const, sha256Hex: hash };
