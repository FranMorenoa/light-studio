import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import type {
  Asset,
  BlockResourceView,
  BlockSourceSnapshot,
  Collection,
  PageV2,
  ResolvedBlockInput,
  ResolvedBlockLink,
  ResolvedBlockWork,
  Work,
} from '../../../packages/core-schema/src/index.js';
import {
  createBlockPageView,
  finalizeBlockManifest,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const SHA_FAMILY = 'f'.repeat(64);
const SHA_BLOCK = 'e'.repeat(64);
const SHA_A = '1'.repeat(64);
const SHA_B = '2'.repeat(64);
const SHA_C = '3'.repeat(64);

const ID_PAGE_HOME = '01ARZ3NDEKTSV4RRFFQ69G5P01';
const ID_PAGE_ABOUT = '01ARZ3NDEKTSV4RRFFQ69G5P02';
const ID_COL_ROOT = '01ARZ3NDEKTSV4RRFFQ69G5C01';
const ID_WORK_A = '01ARZ3NDEKTSV4RRFFQ69G5W01';
const ID_WORK_B = '01ARZ3NDEKTSV4RRFFQ69G5W02';
const ID_WORK_C = '01ARZ3NDEKTSV4RRFFQ69G5W03';
const ID_WORK_WITHDRAWN = '01ARZ3NDEKTSV4RRFFQ69G5W04';
const ID_ASSET_1 = '01ARZ3NDEKTSV4RRFFQ69G5A01';
const ID_ASSET_2 = '01ARZ3NDEKTSV4RRFFQ69G5A02';
const ID_ASSET_3 = '01ARZ3NDEKTSV4RRFFQ69G5A03';
const ID_ASSET_4 = '01ARZ3NDEKTSV4RRFFQ69G5A04';
const ID_INST_1 = '01ARZ3NDEKTSV4RRFFQ69G5I01';

function makeAsset(
  id: string,
  sha256: string,
  capturedAt: string | null,
  locationName?: Record<string, string>,
): Asset {
  return {
    id,
    sha256,
    bytes: 1024,
    mime: 'image/jpeg',
    width: 1600,
    height: 1000,
    originalPath: `assets/originals/${id}.jpg`,
    importedAt: '2026-10-01T00:00:00.000Z',
    title: `Title ${id}`,
    text: { 'zh-CN': `说明 ${id}` },
    ...(locationName === undefined ? {} : { locationName }),
    exif: {
      capturedAt,
      camera: 'Leica M11',
      lens: '35mm',
      focalLength: '35mm',
      aperture: 'f/2',
      shutter: '1/125s',
      iso: 400,
      location: { lat: 35.68, lon: 139.76 },
      readOk: true,
    },
    params: [],
  };
}

function makeResource(): BlockResourceView {
  return {
    origin: 'official',
    blockId: 'gallery-wall',
    blockVersion: '1.0.0',
    variantId: 'default',
    styleFamilyId: 'folio-paper',
    familyVersion: '1.0.0',
    familyDigest: SHA_FAMILY,
    digest: SHA_BLOCK,
    adapterVersion: 'w16-s3-content-v1',
    admission: 'production-approved',
    pageKinds: ['home', 'custom'],
    inputs: [
      { name: 'gallery', type: 'collection', required: false, role: 'content', localizable: false },
      { name: 'featured', type: 'works', required: false, role: 'content', localizable: false },
      { name: 'picks', type: 'assets', required: false, role: 'content', localizable: false },
      { name: 'actions', type: 'links', required: false, role: 'content', localizable: false },
      {
        name: 'story',
        type: 'text',
        required: false,
        role: 'content',
        localizable: true,
        richText: true,
      },
    ],
    contentRequirements: {},
    defaultClickAction: 'lightbox',
    files: [
      { path: 'templates/blocks/gallery-wall/1.0.0/index.html', sha256: SHA_A, scope: 'templates' },
    ],
    resolveParams: (params) => ({ ok: true, value: params }),
  };
}

function makeSnapshot(pageOverride?: Partial<PageV2>): BlockSourceSnapshot {
  const assets: Asset[] = [
    makeAsset(ID_ASSET_1, SHA_A, '2026-08-01T10:00:00.000Z', { 'zh-CN': '京都' }),
    makeAsset(ID_ASSET_2, SHA_B, '2026-09-15T10:00:00.000Z', { 'zh-CN': '大阪' }),
    makeAsset(ID_ASSET_3, SHA_C, null, { 'zh-CN': '奈良' }),
    makeAsset(ID_ASSET_4, '4'.repeat(64), '2026-07-01T10:00:00.000Z'),
  ];

  const works: Work[] = [
    {
      id: ID_WORK_A,
      kind: 'single',
      title: 'Beta Rain',
      text: { 'zh-CN': '作品 A 说明' },
      assetId: ID_ASSET_1,
      customFields: [],
      createdAt: '2026-08-01T00:00:00.000Z',
      withdrawn: false,
    },
    {
      id: ID_WORK_B,
      kind: 'series',
      title: 'Alpha Dawn',
      text: { 'zh-CN': '作品 B 说明' },
      members: [ID_ASSET_2, ID_ASSET_3],
      coverAssetId: ID_ASSET_2,
      sceneNotes: { [ID_ASSET_2]: '场景 B2', [ID_ASSET_3]: '场景 B3' },
      customFields: [],
      createdAt: '2026-09-15T00:00:00.000Z',
      withdrawn: false,
    },
    {
      id: ID_WORK_C,
      kind: 'single',
      title: 'Gamma Mist',
      text: { 'zh-CN': '作品 C 说明' },
      assetId: ID_ASSET_4,
      customFields: [],
      createdAt: '2026-06-01T00:00:00.000Z',
      withdrawn: false,
    },
    {
      id: ID_WORK_WITHDRAWN,
      kind: 'single',
      title: 'Withdrawn Work',
      text: { 'zh-CN': '已撤下' },
      assetId: ID_ASSET_4,
      customFields: [],
      createdAt: '2026-10-01T00:00:00.000Z',
      withdrawn: true,
    },
  ];

  const collections: Collection[] = [
    {
      id: ID_COL_ROOT,
      parentId: null,
      name: 'All Works',
      order: 0,
      workIds: [ID_WORK_WITHDRAWN, ID_WORK_A, ID_WORK_B, ID_WORK_C],
      withdrawn: false,
    },
  ];

  const defaultPage: PageV2 = {
    id: ID_PAGE_HOME,
    kind: 'home',
    parentId: null,
    title: 'Home',
    intro: { 'zh-CN': '' },
    inNavigation: true,
    order: 0,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      chrome: { navigation: 'auto', footer: 'auto' },
      pageHeading: 'auto',
      blocks: [
        {
          source: 'design',
          instanceId: ID_INST_1,
          blockId: 'gallery-wall',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {
            gallery: {
              type: 'collection',
              collectionId: ID_COL_ROOT,
              includeDescendants: false,
              selection: 'all',
            },
          },
          surface: {
            tone: 'base',
            seam: 'hairline',
            scrollTransition: 'none',
          },
        },
      ],
    },
    ...pageOverride,
  };

  const aboutPage: PageV2 = {
    id: ID_PAGE_ABOUT,
    kind: 'about',
    parentId: null,
    title: 'About',
    intro: { 'zh-CN': '' },
    inNavigation: true,
    order: 1,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      chrome: { navigation: 'auto', footer: 'auto' },
      blocks: [],
    },
  };

  return {
    project: {
      schemaVersion: 2,
      site: {
        name: 'Folio',
        author: 'Lin',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: { id: 'folio-paper', version: '1.0.0', digest: SHA_FAMILY },
        favicon: null,
        footer: { 'zh-CN': 'Footer' },
        basePath: '',
        theme: { palette: 'darkroom', buttonKit: 'minimal-rail' },
      },
      settings: { params: { enabled: true } },
      navigation: [{ pageId: ID_PAGE_HOME, label: { 'zh-CN': '首页' }, order: 0 }],
      addresses: {
        'zh-CN': {
          [ID_PAGE_HOME]: 'index',
          [ID_PAGE_ABOUT]: 'about',
          [ID_WORK_A]: 'work-a',
          [ID_WORK_B]: 'work-b',
          [ID_WORK_C]: 'work-c',
        },
      },
    },
    pages: [defaultPage, aboutPage],
    works,
    collections,
    assets,
    resources: [makeResource()],
    assetFiles: {
      [ID_ASSET_1]: [{ path: 'assets/a1.webp', w: 800, format: 'webp', bytes: 100, sha256: SHA_A }],
      [ID_ASSET_2]: [{ path: 'assets/a2.webp', w: 800, format: 'webp', bytes: 100, sha256: SHA_B }],
      [ID_ASSET_3]: [{ path: 'assets/a3.webp', w: 800, format: 'webp', bytes: 100, sha256: SHA_C }],
      [ID_ASSET_4]: [
        { path: 'assets/a4.webp', w: 800, format: 'webp', bytes: 100, sha256: '4'.repeat(64) },
      ],
    },
    toolVersion: '0.1.0',
    renderContractVersion: 4,
  };
}

describe('Stage 4 compose 绑定解析、脱敏、指纹失效与 manifest 版本透传', () => {
  it('公开产出中的 ExifSummary.location 恒为 null，同时透传 locationName', () => {
    const snap = makeSnapshot();
    const page = snap.pages[0]!;
    const resolved = resolvePageBlocks(page, snap, { locale: 'zh-CN', sha256Hex });
    const works = resolved.blocks[0]!.inputs['gallery']!.value as ResolvedBlockWork[];
    expect(works[0]!.cover?.locationName).toBe('京都');
    expect(works[0]!.cover?.exif?.location).toBeNull();
  });

  it('collection 支持 sortBy（collection / captured-desc / captured-asc / title-asc）、在过滤撤下作品后应用 limit、以及 expand cover vs members', () => {
    const makeWithSort = (
      sortBy: 'collection' | 'captured-desc' | 'captured-asc' | 'title-asc',
      limit?: number,
      expand?: 'cover' | 'members',
    ): ResolvedBlockInput => {
      const snap = makeSnapshot();
      const page = snap.pages[0]!;
      const block = page.layout.blocks[0]!;
      if (block.source !== 'design') throw new Error('expected design');
      block.bindings['gallery'] = {
        type: 'collection',
        collectionId: ID_COL_ROOT,
        includeDescendants: false,
        selection: 'all',
        sortBy,
        ...(limit === undefined ? {} : { limit }),
        ...(expand === undefined ? {} : { expand }),
      };
      const resolved = resolvePageBlocks(page, snap, { locale: 'zh-CN', sha256Hex });
      return resolved.blocks[0]!.inputs['gallery']!;
    };

    // collection order (withdrawn work filtered out BEFORE limit!)
    const colLimited = makeWithSort('collection', 2);
    expect((colLimited.value as ResolvedBlockWork[]).map((w) => w.id)).toEqual([
      ID_WORK_A,
      ID_WORK_B,
    ]);
    expect(colLimited.count).toBe(2);

    // captured-desc: B (Sep 15) -> A (Aug 01) -> C (Jul 01)
    expect((makeWithSort('captured-desc').value as ResolvedBlockWork[]).map((w) => w.id)).toEqual([
      ID_WORK_B,
      ID_WORK_A,
      ID_WORK_C,
    ]);

    // captured-asc: C (Jul 01) -> A (Aug 01) -> B (Sep 15)
    expect((makeWithSort('captured-asc').value as ResolvedBlockWork[]).map((w) => w.id)).toEqual([
      ID_WORK_C,
      ID_WORK_A,
      ID_WORK_B,
    ]);

    // title-asc: Alpha Dawn (B) -> Beta Rain (A) -> Gamma Mist (C)
    expect((makeWithSort('title-asc').value as ResolvedBlockWork[]).map((w) => w.id)).toEqual([
      ID_WORK_B,
      ID_WORK_A,
      ID_WORK_C,
    ]);

    // expand: 'members' counts all images across works (1 + 2 + 1 = 4)
    const expanded = makeWithSort('collection', undefined, 'members');
    expect(expanded.count).toBe(4);
    expect((expanded.value as ResolvedBlockWork[])[1]!.images).toHaveLength(2);
  });

  it('works 与 assets 支持 expand / limit / itemOverrides，且不污染输入 snapshot 原档案', () => {
    const snap = makeSnapshot();
    const originalAssetText = snap.assets[0]!.text['zh-CN'];
    const originalWorkTitle = snap.works[0]!.title;

    const page = snap.pages[0]!;
    const block = page.layout.blocks[0]!;
    if (block.source !== 'design') throw new Error('expected design');
    block.bindings = {
      featured: {
        type: 'works',
        workIds: [ID_WORK_B, ID_WORK_A],
        expand: 'members',
        limit: 1,
        itemOverrides: {
          [ID_WORK_B]: { title: { 'zh-CN': '块内组照新题' } },
          [ID_ASSET_3]: {
            text: { 'zh-CN': '块内单图局部覆写' },
            locationName: { 'zh-CN': '神户' },
          },
        },
      },
      picks: {
        type: 'assets',
        assetIds: [ID_ASSET_1, ID_ASSET_2],
        limit: 1,
        itemOverrides: {
          [ID_ASSET_1]: {
            title: { 'zh-CN': '覆写照片标题' },
            locationName: { 'zh-CN': '宇治' },
          },
        },
      },
      actions: {
        type: 'links',
        entries: [
          {
            label: { 'zh-CN': '看关于页' },
            target: { type: 'page', pageId: ID_PAGE_ABOUT },
            role: 'primary',
          },
        ],
      },
    };
    block.clickAction = 'link';
    block.blockLink = { type: 'page', pageId: ID_PAGE_ABOUT };

    const resolved = resolvePageBlocks(page, snap, { locale: 'zh-CN', sha256Hex });
    const resolvedBlock = resolved.blocks[0]!;
    expect(resolvedBlock.clickAction).toBe('link');
    expect(resolvedBlock.blockLink?.href).toBe('/about/');

    const featured = resolvedBlock.inputs['featured']!.value as ResolvedBlockWork[];
    expect(featured).toHaveLength(1);
    expect(featured[0]!.title).toBe('块内组照新题');
    expect(featured[0]!.images[1]!.textOverride).toBe('块内单图局部覆写');
    expect(featured[0]!.images[1]!.locationNameOverride).toBe('神户');

    const picks = resolvedBlock.inputs['picks']!.value as Array<{
      titleOverride?: string;
      locationNameOverride?: string;
    }>;
    expect(picks).toHaveLength(1);
    expect(picks[0]!.titleOverride).toBe('覆写照片标题');
    expect(picks[0]!.locationNameOverride).toBe('宇治');

    const links = resolvedBlock.inputs['actions']!.value as ResolvedBlockLink[];
    expect(links[0]!.role).toBe('primary');

    // 原 snapshot 未被回写修改
    expect(snap.assets[0]!.text['zh-CN']).toBe(originalAssetText);
    expect(snap.works[0]!.title).toBe(originalWorkTitle);
  });

  it('blockLink 指向不存在的实体时产出 block.binding_missing 诊断', () => {
    const snap = makeSnapshot();
    const page = snap.pages[0]!;
    const block = page.layout.blocks[0]!;
    if (block.source !== 'design') throw new Error('expected design');
    block.blockLink = { type: 'page', pageId: '01ARZ3NDEKTSV4RRFFQ69G5ZZZ' };

    const resolved = resolvePageBlocks(page, snap, { locale: 'zh-CN', sha256Hex });
    expect(resolved.blocks[0]!.diagnostics[0]).toMatchObject({
      code: 'block.binding_missing',
      params: {
        inputName: 'blockLink',
        kind: 'page',
      },
    });
  });

  it('修改 theme / pageHeading / surface / clickAction / blockLink / locationName / itemOverrides 均使输入指纹失效', () => {
    const base = makeSnapshot();
    const baseResolved = resolvePageBlocks(base.pages[0]!, base, { locale: 'zh-CN', sha256Hex });
    const basePageDigest = baseResolved.dependencies.digest;
    const baseBlockDigest = baseResolved.blocks[0]!.inputDigest;

    const digestAfter = (mutate: (snap: BlockSourceSnapshot) => void) => {
      const copy = makeSnapshot();
      mutate(copy);
      const res = resolvePageBlocks(copy.pages[0]!, copy, { locale: 'zh-CN', sha256Hex });
      return { pageDigest: res.dependencies.digest, blockDigest: res.blocks[0]!.inputDigest };
    };

    expect(
      digestAfter((s) => {
        s.project.site.theme = { palette: 'paper', buttonKit: 'orb-arrow' };
      }).pageDigest,
    ).not.toBe(basePageDigest);

    expect(
      digestAfter((s) => {
        s.pages[0]!.layout.pageHeading = 'hide';
      }).pageDigest,
    ).not.toBe(basePageDigest);

    expect(
      digestAfter((s) => {
        const b = s.pages[0]!.layout.blocks[0]!;
        if (b.source === 'design') b.surface = { ...b.surface, seam: 'soft-arc' };
      }).blockDigest,
    ).not.toBe(baseBlockDigest);

    expect(
      digestAfter((s) => {
        const b = s.pages[0]!.layout.blocks[0]!;
        if (b.source === 'design') b.clickAction = 'none';
      }).blockDigest,
    ).not.toBe(baseBlockDigest);

    expect(
      digestAfter((s) => {
        const b = s.pages[0]!.layout.blocks[0]!;
        if (b.source === 'design') b.blockLink = { type: 'page', pageId: ID_PAGE_ABOUT };
      }).blockDigest,
    ).not.toBe(baseBlockDigest);

    expect(
      digestAfter((s) => {
        s.assets[0]!.locationName = { 'zh-CN': '名古屋' };
      }).blockDigest,
    ).not.toBe(baseBlockDigest);

    expect(
      digestAfter((s) => {
        const b = s.pages[0]!.layout.blocks[0]!;
        if (b.source === 'design' && b.bindings['gallery']?.type === 'collection') {
          b.bindings['gallery'].itemOverrides = { [ID_ASSET_1]: { text: { 'zh-CN': '新注' } } };
        }
      }).blockDigest,
    ).not.toBe(baseBlockDigest);
  });

  it('createBlockPageView 填充 theme 与 pageHeading，finalizeBlockManifest 透传 renderContractVersion 3 或 4', () => {
    for (const contractVersion of [3, 4] as const) {
      const snap = { ...makeSnapshot(), renderContractVersion: contractVersion };
      const resolved = resolvePageBlocks(snap.pages[0]!, snap, { locale: 'zh-CN', sha256Hex });
      const view = createBlockPageView(snap, resolved);
      expect(view.theme).toEqual({ palette: 'darkroom', buttonKit: 'minimal-rail' });
      expect(view.pageHeading).toBe('auto');

      const manifest = finalizeBlockManifest({
        snapshot: snap,
        pages: [{ view, html: '<html></html>', blocks: [], resources: [] }],
        resources: [],
        assets: [],
        buildId: ID_PAGE_HOME,
        locale: 'zh-CN',
        builtAt: '2026-10-01T00:00:00.000Z',
        purpose: 'production',
        sha256Hex,
      });
      expect(manifest.renderContractVersion).toBe(contractVersion);
    }
  });
});
