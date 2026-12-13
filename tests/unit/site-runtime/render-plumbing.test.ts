import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createBlockPageView, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import type {
  Asset,
  AssetArtifactFile,
  BlockResourceView,
  BlockSourceSnapshot,
  ExifSummary,
  PageV2,
  ParamItem,
  ProjectV2,
  SeriesWork,
} from '../../../packages/core-schema/src/index.js';
import type { BlockBundle } from '../../../packages/templates/src/block-load.js';
import { blockResourceView } from '../../../packages/templates/src/index.js';
import {
  projectBlockRenderItems,
  renderBlock,
  renderBlockPage,
  type BlockRenderBundle,
} from '../../../packages/site-runtime/src/blocks.js';

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

const FAMILY_DIGEST = 'a'.repeat(64);

function makeBlockBundle(options: {
  id: string;
  inputs: BlockBundle['manifest']['inputs'];
  html: string;
  css: string;
  paramsSchema?: BlockBundle['variant']['paramsSchema'];
}): { readonly bundle: BlockBundle; readonly resource: BlockResourceView } {
  const htmlSha = sha256Hex(Buffer.from(options.html, 'utf8'));
  const cssSha = sha256Hex(Buffer.from(options.css, 'utf8'));
  const variant: BlockBundle['variant'] = {
    id: 'default',
    name: { 'zh-CN': '默认', en: 'Default' },
    files: {
      html: { path: 'index.html', sha256: htmlSha, bytes: Buffer.byteLength(options.html) },
      css: { path: 'style.css', sha256: cssSha, bytes: Buffer.byteLength(options.css) },
    },
    ...(options.paramsSchema === undefined ? {} : { paramsSchema: options.paramsSchema }),
  };
  const bundle: BlockBundle = {
    manifest: {
      manifestVersion: 1,
      renderContractVersion: 3,
      id: options.id,
      version: '1.0.0',
      styleFamilyId: 'folio-test',
      familyVersion: '1.0.0',
      name: { 'zh-CN': options.id, en: options.id },
      category: 'gallery',
      provenance: { status: 'approved', archiveBatch: 'test' },
      pageKinds: ['home', 'custom'],
      inputs: options.inputs,
      fonts: [],
      variants: [variant],
      digest: FAMILY_DIGEST,
    },
    variant,
    html: options.html,
    css: options.css,
    files: [
      { path: 'index.html', sha256: htmlSha, bytes: Buffer.byteLength(options.html) },
      { path: 'style.css', sha256: cssSha, bytes: Buffer.byteLength(options.css) },
    ],
  };
  return {
    bundle,
    resource: blockResourceView(bundle, {
      adapterVersion: '1.0.0',
      familyDigest: FAMILY_DIGEST,
      admission: 'production-approved',
    }),
  };
}

const ASSET_MAIN_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0001';
const ASSET_DEC_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0002';
const ASSET_EXTRA_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0003';
const SERIES_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0011';
const PAGE_HOME_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0021';

const MAIN_SHA = '1'.repeat(64);
const DEC_SHA = '2'.repeat(64);
const EXTRA_SHA = '3'.repeat(64);

function makeSnapshot(paramsEnabled: boolean): {
  readonly snapshot: BlockSourceSnapshot;
  readonly homePage: PageV2;
  readonly mainBlock: ReturnType<typeof makeBlockBundle>;
  readonly decEmptyBlock: ReturnType<typeof makeBlockBundle>;
} {
  const dirtyExif = {
    capturedAt: '2026-10-18T12:00:00.000Z',
    camera: 'FUJIFILM X-T5',
    lens: 'XF35mmF1.4 R',
    focalLength: '35mm',
    aperture: 'f/1.4',
    shutter: '1/500s',
    iso: 160,
    location: { lat: 31.23, lng: 121.47 },
    readOk: true,
  } as unknown as ExifSummary;

  const mainParams: ParamItem[] = [
    { key: 'camera', label: '相机', value: 'FUJIFILM X-T5', source: 'exif' },
    { key: 'note', label: '冲扫', value: '手调反转片', source: 'manual' },
  ];

  const mainAsset: Asset = {
    id: ASSET_MAIN_ID,
    sha256: MAIN_SHA,
    bytes: 4096,
    mime: 'image/jpeg',
    width: 2400,
    height: 1600,
    originalPath: `assets/originals/${MAIN_SHA}.jpg`,
    importedAt: '2026-10-18T00:00:00.000Z',
    title: '主图晨雾',
    text: { 'zh-CN': '清晨山谷薄雾。', en: 'Morning valley mist.' },
    exif: dirtyExif,
    params: mainParams,
  };

  const decAsset: Asset = {
    id: ASSET_DEC_ID,
    sha256: DEC_SHA,
    bytes: 1024,
    mime: 'image/png',
    width: 640,
    height: 480,
    originalPath: `assets/originals/${DEC_SHA}.png`,
    importedAt: '2026-10-18T00:00:00.000Z',
    title: '装饰印章',
    text: { 'zh-CN': '印章装饰纹理' },
    exif: null,
    params: [],
  };

  const extraAsset: Asset = {
    id: ASSET_EXTRA_ID,
    sha256: EXTRA_SHA,
    bytes: 1024,
    mime: 'image/png',
    width: 800,
    height: 600,
    originalPath: `assets/originals/${EXTRA_SHA}.png`,
    importedAt: '2026-10-18T00:00:00.000Z',
    title: '不在首屏序列里',
    text: {},
    exif: null,
    params: [],
  };

  const seriesWork: SeriesWork = {
    id: SERIES_ID,
    kind: 'series',
    title: '山谷组照',
    text: { 'zh-CN': '系列简介' },
    members: [ASSET_MAIN_ID],
    coverAssetId: ASSET_MAIN_ID,
    sceneNotes: {
      [ASSET_MAIN_ID]: '拍摄于日出前十分钟',
      [ASSET_EXTRA_ID]: '不属于本组照成员的场景备注',
    },
    customFields: [],
    createdAt: '2026-10-18T00:00:00.000Z',
    withdrawn: false,
  };

  const fsha = 'f'.repeat(64);
  const mainFiles: AssetArtifactFile[] = [
    {
      path: `assets/${MAIN_SHA.slice(0, 12)}-480.avif`,
      w: 480,
      format: 'avif',
      bytes: 100,
      sha256: fsha,
    },
    {
      path: `assets/${MAIN_SHA.slice(0, 12)}-480.webp`,
      w: 480,
      format: 'webp',
      bytes: 120,
      sha256: fsha,
    },
    {
      path: `assets/${MAIN_SHA.slice(0, 12)}-1440.webp`,
      w: 1440,
      format: 'webp',
      bytes: 420,
      sha256: fsha,
    },
    {
      path: `assets/${MAIN_SHA.slice(0, 12)}-960.webp`,
      w: 960,
      format: 'webp',
      bytes: 260,
      sha256: fsha,
    },
  ];
  const decFiles: AssetArtifactFile[] = [
    {
      path: `assets/${DEC_SHA.slice(0, 12)}-480.webp`,
      w: 480,
      format: 'webp',
      bytes: 80,
      sha256: fsha,
    },
    {
      path: `assets/${DEC_SHA.slice(0, 12)}-960.webp`,
      w: 960,
      format: 'webp',
      bytes: 150,
      sha256: fsha,
    },
  ];

  const mainBlock = makeBlockBundle({
    id: 'plumb-gallery',
    inputs: [
      {
        name: 'showcase',
        type: 'works',
        required: true,
        role: 'content',
        localizable: true,
        expand: 'members',
      },
      {
        name: 'ornament',
        type: 'assets',
        required: false,
        role: 'decoration',
        localizable: false,
      },
    ],
    html: '<section class="gallery">{{#items}}<figure><img src="{{item.image}}" alt="{{item.alt}}"><figcaption>{{item.title}}</figcaption></figure>{{/items}}</section>',
    css: '.gallery { accent-color: var(--psb-param-accent); gap: var(--psb-param-gap); }',
    paramsSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        accent: { type: 'string', default: '#2b5876' },
        gap: { type: 'integer', minimum: 0, default: 20 },
      },
    },
  });

  const decEmptyBlock = makeBlockBundle({
    id: 'plumb-banner',
    inputs: [
      {
        name: 'hero',
        type: 'assets',
        required: true,
        role: 'content',
        localizable: false,
      },
      {
        name: 'backdrop',
        type: 'assets',
        required: false,
        role: 'decoration',
        localizable: false,
      },
    ],
    html: '<section class="banner">{{#items}}<img src="{{item.image}}" alt="{{item.alt}}">{{/items}}</section>',
    css: '.banner { display: block; }',
  });

  const project: ProjectV2 = {
    schemaVersion: 2,
    site: {
      name: 'Plumbing Test Site',
      author: 'Test Author',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: { id: 'folio-test', version: '1.0.0', digest: FAMILY_DIGEST },
      favicon: null,
      footer: {},
      basePath: '',
    },
    navigation: [],
    addresses: {
      'zh-CN': {
        [PAGE_HOME_ID]: 'index',
        [SERIES_ID]: 'works/valley',
      },
    },
    settings: {
      params: { enabled: paramsEnabled },
    },
  };

  const homePage: PageV2 = {
    id: PAGE_HOME_ID,
    kind: 'home',
    parentId: null,
    title: '首页',
    intro: { 'zh-CN': '导语' },
    order: 0,
    inNavigation: false,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      chrome: { navigation: 'neutral', footer: 'neutral' },
      blocks: [
        {
          source: 'design',
          instanceId: '01JD8Q2W3X4Y5Z6A7B8C9D0031',
          blockId: 'plumb-gallery',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: { gap: 32 },
          bindings: {
            showcase: { type: 'works', workIds: [SERIES_ID] },
            ornament: { type: 'assets', assetIds: [ASSET_DEC_ID] },
          },
        },
        {
          source: 'design',
          instanceId: '01JD8Q2W3X4Y5Z6A7B8C9D0032',
          blockId: 'plumb-banner',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {
            hero: { type: 'assets', assetIds: [ASSET_MAIN_ID] },
            backdrop: { type: 'assets', assetIds: [] },
          },
        },
      ],
    },
  };

  const snapshot: BlockSourceSnapshot = {
    project,
    assets: [mainAsset, decAsset, extraAsset],
    works: [seriesWork],
    collections: [],
    pages: [homePage],
    resources: [mainBlock.resource, decEmptyBlock.resource],
    assetFiles: {
      [ASSET_MAIN_ID]: mainFiles,
      [ASSET_DEC_ID]: decFiles,
    },
    toolVersion: '0.1.0-test',
    renderContractVersion: 3,
  };

  return { snapshot, homePage, mainBlock, decEmptyBlock };
}

describe('site-runtime 渲染水管完整贯通（resolvePageBlocks -> renderBlock / renderBlockPage）', () => {
  it('打通 params 默认值、CSP styleHashes、多档 srcset/sizes/imagePaths、decoration 放行与完整元数据投影', () => {
    const { snapshot, homePage, mainBlock, decEmptyBlock } = makeSnapshot(true);
    const resolved = resolvePageBlocks(homePage, snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(resolved.diagnostics).toEqual([]);
    expect(resolved.contentReady).toBe(true);
    expect(resolved.blocks).toHaveLength(2);

    const galleryResolved = resolved.blocks[0]!;
    expect(galleryResolved.params).toEqual({ accent: '#2b5876', gap: 32 });

    const pageView = createBlockPageView(snapshot, resolved);

    // 校验完整元数据投影：Asset.text、sceneNotes、去 GPS 的 exif、params、variants 去重/排序
    const projected = projectBlockRenderItems(galleryResolved, pageView, mainBlock.resource);
    expect(projected).toHaveLength(2);

    const seriesItem = projected[0]!;
    expect(seriesItem.image).toBe(`assets/${MAIN_SHA.slice(0, 12)}-480.webp`);
    expect(seriesItem.width).toBe(2400);
    expect(seriesItem.height).toBe(1600);
    expect(seriesItem.text).toBe('清晨山谷薄雾。');
    expect(seriesItem.sceneNote).toBe('拍摄于日出前十分钟');
    expect(seriesItem.exif).toEqual({
      capturedAt: '2026-10-18T12:00:00.000Z',
      camera: 'FUJIFILM X-T5',
      lens: 'XF35mmF1.4 R',
      focalLength: '35mm',
      aperture: 'f/1.4',
      shutter: '1/500s',
      iso: 160,
      location: null,
      readOk: true,
    });
    expect(seriesItem.params).toEqual([
      { key: 'camera', label: '相机', value: 'FUJIFILM X-T5', source: 'exif' },
      { key: 'note', label: '冲扫', value: '手调反转片', source: 'manual' },
    ]);
    expect(seriesItem.variants).toEqual([
      { url: `assets/${MAIN_SHA.slice(0, 12)}-480.avif`, w: 480, format: 'avif' },
      { url: `assets/${MAIN_SHA.slice(0, 12)}-480.webp`, w: 480, format: 'webp' },
      { url: `assets/${MAIN_SHA.slice(0, 12)}-960.webp`, w: 960, format: 'webp' },
      { url: `assets/${MAIN_SHA.slice(0, 12)}-1440.webp`, w: 1440, format: 'webp' },
    ]);
    expect(seriesItem.srcset).toBe(
      `assets/${MAIN_SHA.slice(0, 12)}-480.webp 480w, assets/${MAIN_SHA.slice(0, 12)}-960.webp 960w, assets/${MAIN_SHA.slice(0, 12)}-1440.webp 1440w`,
    );
    expect(seriesItem.sizes).toBe('(min-width: 767px) 50vw, 100vw');

    // role === 'decoration' 的绑定图片放行进入 items
    const decItem = projected[1]!;
    expect(decItem.alt).toBe('装饰印章');
    expect(decItem.image).toBe(`assets/${DEC_SHA.slice(0, 12)}-480.webp`);
    expect(decItem.text).toBe('印章装饰纹理');
    expect(decItem.sceneNote).toBeUndefined();

    const bundles: BlockRenderBundle[] = [
      { bundle: mainBlock.bundle, resource: mainBlock.resource },
      { bundle: decEmptyBlock.bundle, resource: decEmptyBlock.resource },
    ];
    const singleRender = renderBlock({
      block: galleryResolved,
      page: pageView,
      bundle: bundles[0]!,
      sha256Hex,
    });
    expect(singleRender.ok).toBe(true);
    if (!singleRender.ok) return;

    expect(singleRender.value.imagePaths).toEqual([
      `assets/${MAIN_SHA.slice(0, 12)}-480.avif`,
      `assets/${MAIN_SHA.slice(0, 12)}-480.webp`,
      `assets/${MAIN_SHA.slice(0, 12)}-960.webp`,
      `assets/${MAIN_SHA.slice(0, 12)}-1440.webp`,
      `assets/${DEC_SHA.slice(0, 12)}-480.webp`,
      `assets/${DEC_SHA.slice(0, 12)}-960.webp`,
    ]);
    expect(singleRender.value.html).toContain('data-psb-picture="1"');
    expect(singleRender.value.html).toContain(
      `type="image/avif" srcset="assets/${MAIN_SHA.slice(0, 12)}-480.avif 480w"`,
    );
    expect(singleRender.value.html).toContain('data-psb-param-accent="#2b5876"');
    expect(singleRender.value.html).toContain('data-psb-param-gap="32"');
    expect(singleRender.value.html).toContain('--psb-param-accent:#2b5876');
    expect(singleRender.value.html).toContain('--psb-param-gap:32');

    const pageRender = renderBlockPage({
      page: pageView,
      bundles,
      purpose: 'production',
      sha256Hex,
    });
    expect(pageRender.ok).toBe(true);
    if (!pageRender.ok) return;

    const cspMatch = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/u.exec(
      pageRender.value.rendered.html,
    );
    expect(cspMatch).not.toBeNull();
    const cspContent = (cspMatch?.[1] ?? '').replaceAll('&#39;', "'");
    for (const hash of singleRender.value.styleHashes) {
      expect(cspContent).toContain(hash);
    }
    expect(pageRender.value.rendered.html).toContain('width="2400" height="1600"');
    expect(pageRender.value.rendered.html).toContain('width="640" height="480"');
    expect(pageRender.value.rendered.html).toContain('id="block-01JD8Q2W3X4Y5Z6A7B8C9D0032"');
    expect(pageRender.value.rendered.html).toContain('class="banner"');
    expect(
      pageRender.value.rendered.html.match(/src="assets\/111111111111-480\.webp"/gu)?.length,
    ).toBe(2);
    expect(pageRender.value.imagePaths).toEqual(
      expect.arrayContaining([
        `assets/${MAIN_SHA.slice(0, 12)}-480.webp`,
        `assets/${MAIN_SHA.slice(0, 12)}-960.webp`,
        `assets/${MAIN_SHA.slice(0, 12)}-1440.webp`,
        `assets/${DEC_SHA.slice(0, 12)}-480.webp`,
        `assets/${DEC_SHA.slice(0, 12)}-960.webp`,
      ]),
    );
  });

  it('当 project.settings.params.enabled 为 false 时隐藏 exif 与 params', () => {
    const { snapshot, homePage, mainBlock, decEmptyBlock } = makeSnapshot(false);
    const resolved = resolvePageBlocks(homePage, snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const pageView = createBlockPageView(snapshot, resolved);
    const projected = projectBlockRenderItems(resolved.blocks[0]!, pageView, mainBlock.resource);
    expect(projected[0]?.exif).toBeNull();
    expect(projected[0]?.params).toEqual([]);
    expect(projected[0]?.text).toBe('清晨山谷薄雾。');
    void decEmptyBlock;
  });
});
