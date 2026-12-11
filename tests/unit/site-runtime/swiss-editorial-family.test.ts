import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { assembleBlockPreviewSample } from '../../../apps/studio/src/server/preview-samples/index.js';
import {
  createBlockPageView,
  createBlockSourceSnapshot,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type {
  Asset,
  BlockInstance,
  BlockResourceView,
  BlockSourceSnapshot,
  Collection,
  PageV2,
  SiteTheme,
  Work,
} from '../../../packages/core-schema/src/index.js';
import {
  BLOCK_RENDER_CONTRACT_VERSION,
  BLOCK_SCROLL_TRANSITION_SOURCE,
  hasActiveScrollTransitions,
  renderBlockPage,
  type BlockRenderBundle,
  type RuntimeVendorMap,
} from '../../../packages/site-runtime/src/index.js';
import {
  createNodeResourceSource,
  loadRuntimeVendors,
} from '../../../packages/skill-cli/src/block-source.js';
import {
  blockResourceView,
  loadBlock,
  loadProductionFamilyCatalog,
  loadStyleFamily,
  type BlockBundle,
} from '../../../packages/templates/src/index.js';

const ROOT = process.cwd();
const STYLE_FAMILIES_ROOT = join(ROOT, 'apps', 'site-runtime', 'style-families');
const FAMILY_ROOT = join(STYLE_FAMILIES_ROOT, 'swiss-editorial');
const RUNTIME_VENDORS_ROOT = join(ROOT, 'apps', 'site-runtime', 'runtime-vendors');
const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const ID_PAGE_HOME = '01ARZ3NDEKTSV4RRFFQ69G5P01';
const ID_PAGE_GALLERY = '01ARZ3NDEKTSV4RRFFQ69G5P02';
const ID_PAGE_ABOUT = '01ARZ3NDEKTSV4RRFFQ69G5P03';
const ID_PAGE_DETAIL = '01ARZ3NDEKTSV4RRFFQ69G5P04';
const ID_COL_1 = '01ARZ3NDEKTSV4RRFFQ69G5C01';

const ASSET_IDS = [
  '01ARZ3NDEKTSV4RRFFQ69G5A01',
  '01ARZ3NDEKTSV4RRFFQ69G5A02',
  '01ARZ3NDEKTSV4RRFFQ69G5A03',
  '01ARZ3NDEKTSV4RRFFQ69G5A04',
  '01ARZ3NDEKTSV4RRFFQ69G5A05',
  '01ARZ3NDEKTSV4RRFFQ69G5A06',
  '01ARZ3NDEKTSV4RRFFQ69G5A07',
  '01ARZ3NDEKTSV4RRFFQ69G5A08',
] as const;

const WORK_IDS = [
  '01ARZ3NDEKTSV4RRFFQ69G5W01',
  '01ARZ3NDEKTSV4RRFFQ69G5W02',
  '01ARZ3NDEKTSV4RRFFQ69G5W03',
  '01ARZ3NDEKTSV4RRFFQ69G5W04',
  '01ARZ3NDEKTSV4RRFFQ69G5W05',
  '01ARZ3NDEKTSV4RRFFQ69G5W06',
] as const;

const FORBIDDEN_PATTERNS: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'psb-lab-divider', pattern: /psb-lab-divider/i },
  { name: 'psb-lab-dock', pattern: /psb-lab-dock/i },
  { name: 'psb-core-banner', pattern: /psb-core-banner/i },
  { name: 'psb-studio-drawer', pattern: /psb-studio-drawer/i },
  { name: 'psb-lab-studio-panel', pattern: /psb-lab-studio-panel/i },
  { name: 'catalog.js', pattern: /catalog\.js/i },
  { name: 'sourceRel', pattern: /\bsourceRel\b/ },
  { name: 'hardcoded p001..p082', pattern: /\bp0(?:[0-7]\d|8[0-2])\b/ },
  { name: 'external http(s) URL', pattern: /https?:\/\//i },
  { name: 'google fonts', pattern: /fonts\.googleapis|fonts\.gstatic/i },
  { name: 'inline script tag', pattern: /<script\b/i },
  { name: 'handwritten srcset', pattern: /\bsrcset\s*=/i },
  { name: 'css @import', pattern: /@import\b/i },
  { name: 'css @font-face', pattern: /@font-face\b/i },
  { name: 'position: fixed', pattern: /position\s*:\s*fixed\b/i },
  { name: 'hardcoded demo city/person', pattern: /沈阳|天津|付赞平|奉天工厂/ },
  { name: 'cross-port prototype ref', pattern: /\b438[89]\b/ },
];

const SCRIPT_CSP_FORBIDDEN_PATTERNS: readonly {
  readonly name: string;
  readonly pattern: RegExp;
}[] = [
  { name: 'setAttribute style', pattern: /setAttribute\s*\(\s*['"]style['"]/i },
  { name: 'style.cssText', pattern: /\.style\.cssText\b/i },
  { name: 'innerHTML with <script', pattern: /innerHTML[\s\S]*<script\b/i },
  {
    name: 'inline HTML event handler',
    pattern:
      /<[a-z][^>]*\bon[a-z]+\s*=|setAttribute\s*\(\s*['"]on[a-z]+['"]|\bon(?:click|dblclick|mousedown|mouseup|mousemove|mouseover|mouseout|mouseenter|mouseleave|pointerdown|pointerup|pointermove|keydown|keyup|keypress|change|input|submit|focus|blur|load|error|scroll|resize|touchstart|touchend|touchmove)\s*=\s*['"]/i,
  },
  { name: 'eval()', pattern: /\beval\s*\(/ },
  { name: 'new Function', pattern: /new\s+Function\b/ },
  { name: 'external http(s) URL', pattern: /https?:\/\//i },
  { name: 'cross-port prototype ref', pattern: /\b438[89]\b/ },
  { name: 'hardcoded demo city/person', pattern: /沈阳|天津|付赞平|奉天工厂/ },
];

function buildSampleAssets(mode: 'full' | 'no-exif'): Asset[] {
  const aspects = [
    [2400, 1020],
    [1800, 1200],
    [1200, 1600],
    [1800, 1200],
    [2000, 1333],
    [1400, 1400],
    [2400, 1020],
    [1600, 1067],
  ] as const;
  return ASSET_IDS.map((id, idx) => {
    const [width, height] = aspects[idx]!;
    return {
      id,
      sha256: sha256Hex(Buffer.from(`asset-${idx}`)),
      bytes: 2048 + idx * 100,
      mime: 'image/jpeg',
      width,
      height,
      originalPath: `assets/originals/IMG_SECRET_${String(9870 + idx)}.JPG`,
      importedAt: `2026-0${String((idx % 8) + 1)}-15T10:00:00.000Z`,
      title: mode === 'full' ? `静物与光影 ${idx + 1}` : '',
      text:
        mode === 'full' ? { 'zh-CN': `实拍样张 ${idx + 1} 说明`, 'en-US': `Plate ${idx + 1}` } : {},
      ...(mode === 'full' ? { locationName: { 'zh-CN': idx % 2 === 0 ? '东京' : '京都' } } : {}),
      exif:
        mode === 'full'
          ? {
              capturedAt: `2025-1${String(idx % 2)}-${String(10 + idx)}T08:30:00.000Z`,
              camera: 'Leica M11',
              lens: 'Summilux 35mm',
              focalLength: '35mm',
              aperture: 'f/2',
              shutter: '1/500s',
              iso: 200,
              location: { lat: 35.65, lon: 139.7 },
              readOk: true,
            }
          : null,
      params: [],
    };
  });
}

function buildSampleWorks(mode: 'full' | 'no-exif', count: number): Work[] {
  const works: Work[] = [
    {
      id: WORK_IDS[0],
      kind: 'series',
      title: mode === 'full' ? '冬日长卷系列' : '',
      text: mode === 'full' ? { 'zh-CN': '跨越三场清晨光线的组照作品。' } : {},
      members: [ASSET_IDS[0], ASSET_IDS[1], ASSET_IDS[2]],
      coverAssetId: ASSET_IDS[0],
      sceneNotes:
        mode === 'full'
          ? {
              [ASSET_IDS[0]]: '第一幕：晨雾下的桥面',
              [ASSET_IDS[1]]: '第二幕：铁轨反光',
            }
          : {},
      customFields: [],
      createdAt: '2026-01-10T00:00:00.000Z',
      withdrawn: false,
    },
    ...WORK_IDS.slice(1).map((id, i): Work => ({
      id,
      kind: 'single',
      title: mode === 'full' ? `单作 ${i + 2}` : '',
      text: mode === 'full' ? { 'zh-CN': `单张代表作 ${i + 2} 随图笔记` } : {},
      assetId: ASSET_IDS[i + 3]!,
      customFields: [],
      createdAt: `2026-02-0${String(i + 1)}T00:00:00.000Z`,
      withdrawn: false,
    })),
  ];
  return works.slice(0, count);
}

function buildSnapshot(options: {
  familyDigest: string;
  bundles: readonly BlockBundle[];
  mode: 'full' | 'empty-images' | 'few-images' | 'no-exif';
  pageKind: PageV2['kind'];
  blocks: BlockInstance[];
  theme?: SiteTheme;
}): { snapshot: BlockSourceSnapshot; renderBundles: BlockRenderBundle[]; page: PageV2 } {
  const assets = buildSampleAssets(options.mode === 'no-exif' ? 'no-exif' : 'full');
  const workCount = options.mode === 'empty-images' ? 0 : options.mode === 'few-images' ? 1 : 6;
  const works = buildSampleWorks(options.mode === 'no-exif' ? 'no-exif' : 'full', workCount);
  const collections: Collection[] = [
    {
      id: ID_COL_1,
      parentId: null,
      name: '精选作品集',
      order: 0,
      workIds: works.map((w) => w.id),
      withdrawn: false,
    },
  ];

  const assetFiles: BlockSourceSnapshot['assetFiles'] = Object.fromEntries(
    assets.map((a) => [
      a.id,
      [
        {
          path: `assets/${a.sha256.slice(0, 12)}-480.webp`,
          w: 480,
          format: 'webp' as const,
          bytes: 400,
          sha256: a.sha256,
        },
        {
          path: `assets/${a.sha256.slice(0, 12)}-960.webp`,
          w: 960,
          format: 'webp' as const,
          bytes: 900,
          sha256: a.sha256,
        },
        {
          path: `assets/${a.sha256.slice(0, 12)}-1440.webp`,
          w: 1440,
          format: 'webp' as const,
          bytes: 1400,
          sha256: a.sha256,
        },
      ],
    ]),
  );

  const resources: BlockResourceView[] = options.bundles.map((bundle) =>
    blockResourceView(bundle, {
      adapterVersion: '1.0.0',
      admission: 'production-approved',
      familyDigest: options.familyDigest,
    }),
  );

  const renderBundles: BlockRenderBundle[] = options.bundles.map((bundle, idx) => {
    const scriptFile = bundle.variant.files.script;
    const enhancement =
      bundle.script !== undefined && scriptFile !== undefined
        ? {
            source: bundle.script,
            sha256: scriptFile.sha256,
            admission: 'host-reviewed' as const,
            motion: Boolean(bundle.variant.layoutBehavior?.viewportEffects),
          }
        : undefined;
    return {
      bundle,
      resource: resources[idx]!,
      ...(enhancement === undefined ? {} : { enhancement }),
    };
  });

  const targetPage: PageV2 = {
    id: ID_PAGE_HOME,
    kind: options.pageKind,
    parentId: null,
    title: '瑞士编辑风测试页',
    intro: { 'zh-CN': '测试页面导语' },
    inNavigation: true,
    order: 0,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      chrome: { navigation: 'auto', footer: 'auto' },
      pageHeading: 'auto',
      blocks: options.blocks,
    },
  };

  const galleryPage: PageV2 = {
    id: ID_PAGE_GALLERY,
    kind: 'gallery',
    parentId: null,
    title: '画廊页',
    intro: { 'zh-CN': '' },
    inNavigation: true,
    order: 1,
    withdrawn: false,
    layout: { mode: 'blocks', chrome: { navigation: 'auto', footer: 'auto' }, blocks: [] },
  };

  const aboutPage: PageV2 = {
    id: ID_PAGE_ABOUT,
    kind: 'about',
    parentId: null,
    title: '关于与联系',
    intro: { 'zh-CN': '' },
    inNavigation: true,
    order: 2,
    withdrawn: false,
    layout: { mode: 'blocks', chrome: { navigation: 'auto', footer: 'auto' }, blocks: [] },
  };

  const detailPresetPage: PageV2 = {
    id: ID_PAGE_DETAIL,
    kind: 'detail-preset',
    parentId: null,
    title: '作品详情预设',
    intro: { 'zh-CN': '' },
    inNavigation: false,
    order: 3,
    withdrawn: false,
    layout: { mode: 'blocks', chrome: { navigation: 'auto', footer: 'auto' }, blocks: [] },
  };

  const addresses: Record<string, string> = {
    [ID_PAGE_HOME]: 'index',
    [ID_PAGE_GALLERY]: 'gallery',
    [ID_PAGE_ABOUT]: 'about',
    [ID_PAGE_DETAIL]: 'detail',
  };
  for (let i = 0; i < works.length; i += 1) {
    addresses[works[i]!.id] = `work-${i + 1}`;
  }

  const snapshot: BlockSourceSnapshot = {
    project: {
      schemaVersion: 2,
      site: {
        name: 'Swiss Portfolio',
        author: 'Photographer',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: { id: 'swiss-editorial', version: '1.0.0', digest: options.familyDigest },
        favicon: null,
        footer: { 'zh-CN': '© 2026 Portfolio' },
        basePath: '',
        theme: options.theme ?? {
          palette: 'darkroom',
          fontPair: 'sans-modern',
          radiusTier: 'sharp',
          buttonKit: 'minimal-rail',
          scalePreset: 'standard',
        },
      },
      settings: { params: { enabled: true } },
      navigation: [
        { pageId: ID_PAGE_HOME, label: { 'zh-CN': '首页' }, order: 0 },
        { pageId: ID_PAGE_ABOUT, label: { 'zh-CN': '关于' }, order: 1 },
      ],
      addresses: { 'zh-CN': addresses },
    },
    pages: [targetPage, galleryPage, aboutPage, detailPresetPage],
    works,
    collections,
    assets,
    resources,
    assetFiles,
    toolVersion: '0.1.0',
    renderContractVersion: 4,
  };

  return { snapshot, renderBundles, page: targetPage };
}

function buildBindingsForBlock(
  bundle: BlockBundle,
  mode: 'full' | 'empty-images' | 'few-images' | 'no-exif',
  availableWorkIds: readonly string[],
  availableAssetIds: readonly string[],
): BlockInstance['bindings'] {
  const bindings: BlockInstance['bindings'] = {};
  const isNoExif = mode === 'no-exif';
  const isEmptyImages = mode === 'empty-images';

  for (const input of bundle.manifest.inputs) {
    if (input.type === 'works' || input.type === 'collection') {
      if (isEmptyImages) {
        bindings[input.name] = { type: 'works', workIds: [], expand: input.expand ?? 'cover' };
      } else if (mode === 'few-images') {
        const oneWork = availableWorkIds.slice(0, 1);
        bindings[input.name] = {
          type: 'works',
          workIds: oneWork,
          expand: 'cover',
        };
      } else {
        const max = bundle.variant.contentRequirements?.[input.name]?.maxItems;
        const picked =
          max !== undefined
            ? availableWorkIds.slice(0, Math.min(max, availableWorkIds.length))
            : availableWorkIds;
        bindings[input.name] = {
          type: 'works',
          workIds: [...picked],
          expand: input.expand ?? 'cover',
          ...(isNoExif
            ? {}
            : {
                itemOverrides: {
                  [ASSET_IDS[0]]: {
                    text: { 'zh-CN': '块内局部图注覆写' },
                    locationName: { 'zh-CN': '大阪' },
                  },
                },
              }),
        };
      }
    } else if (input.type === 'assets') {
      if (isEmptyImages) {
        bindings[input.name] = { type: 'assets', assetIds: [] };
      } else {
        const max = bundle.variant.contentRequirements?.[input.name]?.maxItems ?? 1;
        bindings[input.name] = {
          type: 'assets',
          assetIds: availableAssetIds.slice(0, max),
        };
      }
    } else if (input.type === 'context') {
      bindings[input.name] = {
        type: 'current-work',
        fields: input.fields ?? ['title', 'text', 'members'],
      };
    } else if (input.type === 'links') {
      const canWholeBlockLink = bundle.variant.defaultClickAction === 'link';
      if (canWholeBlockLink || input.name === 'cta') {
        bindings[input.name] = {
          type: 'links',
          entries: [
            {
              label: { 'zh-CN': '进入作品集' },
              target: { type: 'page', pageId: ID_PAGE_GALLERY },
              role: 'primary',
            },
          ],
        };
      } else {
        bindings[input.name] = {
          type: 'links',
          entries: [
            {
              label: { 'zh-CN': '浏览画廊' },
              target: { type: 'page', pageId: ID_PAGE_GALLERY },
              role: 'primary',
            },
            {
              label: { 'zh-CN': '联系与合作' },
              target: { type: 'external', url: 'https://example.com/studio' },
              role: 'secondary',
            },
          ],
        };
      }
    } else if (input.type === 'text') {
      if (isNoExif) {
        bindings[input.name] = { type: 'text', value: { 'zh-CN': '' } };
      } else if (input.richText) {
        bindings[input.name] = {
          type: 'text',
          format: 'rich',
          value: {
            'zh-CN':
              '<p>第一段 **重点强调** 与 <em>斜体注记</em>。<script>evil()</script></p><p>第二段纯文本。' +
              (bundle.variant.defaultClickAction === 'link'
                ? ''
                : ' <a href="https://example.com/archive">参考资料</a>') +
              '</p>',
          },
        };
      } else {
        const sampleTextMap: Record<string, string> = {
          kicker: 'ARCHIVE · 01',
          title: '光影与秩序',
          heading: '光影与秩序',
          subtitle: '静谧纪实与建筑立面选辑',
          meta: '2023—2026 · 64 PLATES',
          headerKicker: 'SECTION · 01',
          headerTitle: '当代纪实展墙',
          headerSub: '保持原画幅比例与诚实拍摄参数记录',
          chronicle: '2024 街景系列展\n\n2025 建筑双年展入围',
        };
        bindings[input.name] = {
          type: 'text',
          value: { 'zh-CN': sampleTextMap[input.name] ?? `测试文案 (${input.name})` },
        };
      }
    }
  }

  return bindings;
}

describe('Stage 4 瑞士编辑风正式风格族（swiss-editorial）完整校验', () => {
  it('style-families 根目录仅含合法族目录且 swiss-editorial 通过 loadStyleFamily 与 loadProductionFamilyCatalog', async () => {
    expect(BLOCK_RENDER_CONTRACT_VERSION).toBe(4);
    const rootEntries = readdirSync(STYLE_FAMILIES_ROOT, { withFileTypes: true });
    for (const entry of rootEntries) {
      expect(entry.isDirectory(), `style-families 根目录禁止非目录文件: ${entry.name}`).toBe(true);
    }

    const source = createNodeResourceSource(FAMILY_ROOT);
    const familyRes = await loadStyleFamily(source);
    expect(familyRes.ok, familyRes.ok ? '' : JSON.stringify(familyRes.diagnostics)).toBe(true);
    if (!familyRes.ok) return;

    expect(familyRes.value.id).toBe('swiss-editorial');
    expect(familyRes.value.renderContractVersion).toBe(4);
    expect(familyRes.value.provenance.status).toBe('approved');
    expect(familyRes.value.provenance.license?.status).toBe('confirmed');
    expect(familyRes.value.fonts).toEqual([]);
    expect(familyRes.value.compositions.map((entry) => entry.id)).toEqual([
      '01JH8SE0000000000000000A03',
      '01JH8SE0000000000000000D04',
      '01JH8SE0000000000000000E05',
      '01JH8SE0000000000000000G02',
      '01JH8SE0000000000000000H01',
      '01JH8SE0000000000000000T06',
    ]);
    expect(Object.keys(familyRes.value.tokens.defaults).length).toBeGreaterThan(0);

    const catalogRes = await loadProductionFamilyCatalog(source);
    expect(catalogRes.ok, catalogRes.ok ? '' : JSON.stringify(catalogRes.diagnostics)).toBe(true);
    if (!catalogRes.ok || catalogRes.value === null) return;
    expect(catalogRes.value.compositions.map((entry) => entry.compositionId)).toEqual([
      '01JH8SE0000000000000000A03',
      '01JH8SE0000000000000000D04',
      '01JH8SE0000000000000000E05',
      '01JH8SE0000000000000000G02',
      '01JH8SE0000000000000000H01',
      '01JH8SE0000000000000000T06',
    ]);

    const expectedCategoryCounts: Record<string, number> = {
      hero: 26,
      gallery: 20,
      detail: 29,
      about: 19,
      'single-photo': 21,
      'editorial-layout': 9,
      'full-bleed': 9,
      curatorial: 9,
      accordion: 13,
      book: 12,
      fan: 4,
      interactive: 4,
      'spatial-lab': 13,
      'three-craft': 6,
      'scroll-story': 32,
      compare: 8,
      timeline: 20,
      'editorial-text': 8,
      'editorial-utility': 8,
    };
    const actualCounts: Record<string, number> = {};
    for (const entry of catalogRes.value.blocks) {
      actualCounts[entry.manifest.category] = (actualCounts[entry.manifest.category] ?? 0) + 1;
      expect(entry.manifest.provenance.status, `${entry.blockId} 必须为 approved`).toBe('approved');
    }
    expect(catalogRes.value.blocks).toHaveLength(270);
    expect(familyRes.value.blocks).toHaveLength(270);
    expect(actualCounts).toEqual(expectedCategoryCounts);
  });

  it('全部已注册板块逐块通过 loadBlock、静态安全扫描、Params UI 规范及 v4 渲染闭环', async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    const familyRes = await loadStyleFamily(source);
    if (!familyRes.ok) throw new Error(JSON.stringify(familyRes.diagnostics));

    const loadedBundles: BlockBundle[] = [];
    for (const entry of familyRes.value.blocks) {
      const loaded = await loadBlock(source, {
        blockId: entry.id,
        version: entry.version,
        variantId: 'default',
      });
      expect(loaded.ok, `${entry.id}: ${loaded.ok ? '' : JSON.stringify(loaded.diagnostics)}`).toBe(
        true,
      );
      if (!loaded.ok) continue;

      const bundle = loaded.value;
      loadedBundles.push(bundle);

      expect(bundle.manifest.renderContractVersion).toBe(4);
      expect(bundle.manifest.provenance.status).toBe('approved');
      expect(bundle.manifest.provenance.license?.status).toBe('confirmed');
      expect(bundle.manifest.fonts).toEqual([]);
      const scriptDecl = bundle.variant.files.script;
      const scriptDiskPath = join(FAMILY_ROOT, 'blocks', entry.id, entry.version, 'script.mjs');
      if (scriptDecl !== undefined) {
        const declaredScriptPath = join(
          FAMILY_ROOT,
          'blocks',
          entry.id,
          entry.version,
          scriptDecl.path,
        );
        expect(existsSync(declaredScriptPath), `${entry.id} 声明的脚本文件必须存在`).toBe(true);
        const rawScriptBytes = readFileSync(declaredScriptPath);
        expect(rawScriptBytes.byteLength, `${entry.id} script bytes 不一致`).toBe(scriptDecl.bytes);
        expect(sha256Hex(rawScriptBytes), `${entry.id} script sha256 不一致`).toBe(
          scriptDecl.sha256,
        );
        expect(bundle.script, `${entry.id} loadBlock 应返回 script 文本`).toBeTypeOf('string');
        const scriptText = bundle.script ?? '';
        expect(scriptText, `${entry.id} script.mjs 必须导出 init`).toMatch(
          /export\s+(?:async\s+)?function\s+init\b|export\s*\{[^}]*\binit\b[^}]*\}/,
        );
        for (const rule of SCRIPT_CSP_FORBIDDEN_PATTERNS) {
          expect(
            rule.pattern.test(scriptText),
            `${entry.id} script.mjs 违规命中 ${rule.name}`,
          ).toBe(false);
        }
      } else {
        expect(
          existsSync(scriptDiskPath),
          `${entry.id} 未声明 files.script 不应残留 script.mjs`,
        ).toBe(false);
        expect(bundle.script, `${entry.id} 纯静态块不应返回 script`).toBeUndefined();
      }

      if (bundle.manifest.category === 'three-craft') {
        expect(
          bundle.variant.runtimeAssets,
          `${entry.id} 必须声明 runtimeAssets: ['three']`,
        ).toEqual(['three']);
        expect(
          bundle.variant.layoutBehavior?.viewportEffects,
          `${entry.id} 必须声明 viewportEffects: true`,
        ).toBe(true);
        expect(scriptDecl, `${entry.id} three-craft 必须声明 files.script`).toBeDefined();
      }

      // Params UI 元数据与数量 <= 6
      const schema = bundle.variant.paramsSchema;
      expect(schema?.type, `${entry.id} 必须声明 paramsSchema`).toBe('object');
      if (schema?.type === 'object') {
        const propEntries = Object.entries(schema.properties);
        expect(propEntries.length, `${entry.id} 参数数量必须 <= 6`).toBeLessThanOrEqual(6);
        for (const [key, node] of propEntries) {
          expect(node.title?.['zh-CN']?.trim(), `${entry.id}.${key} 缺少中文 title`).toBeTruthy();
          expect(node.uiGroup, `${entry.id}.${key} 缺少 uiGroup`).toBeTruthy();
          expect(node.widget, `${entry.id}.${key} 缺少 widget`).toBeTruthy();
          expect(node.default, `${entry.id}.${key} 缺少 default`).not.toBeUndefined();
        }
      }

      // 静态源码净洁与响应式工程护栏检查
      const htmlPath = join(FAMILY_ROOT, 'blocks', entry.id, entry.version, 'index.html');
      const cssPath = join(FAMILY_ROOT, 'blocks', entry.id, entry.version, 'style.css');
      expect(existsSync(htmlPath)).toBe(true);
      expect(existsSync(cssPath)).toBe(true);
      const htmlText = readFileSync(htmlPath, 'utf8');
      const cssText = readFileSync(cssPath, 'utf8');

      for (const rule of FORBIDDEN_PATTERNS) {
        expect(rule.pattern.test(htmlText), `${entry.id} HTML 违规命中 ${rule.name}`).toBe(false);
        expect(rule.pattern.test(cssText), `${entry.id} CSS 违规命中 ${rule.name}`).toBe(false);
      }
      expect(cssText, `${entry.id} 缺少 overflow-x: clip`).toContain('overflow-x: clip');
      expect(cssText, `${entry.id} 缺少 prefers-reduced-motion`).toContain(
        'prefers-reduced-motion',
      );
      expect(cssText, `${entry.id} 缺少 @media (pointer: coarse)`).toContain('pointer: coarse');
      expect(cssText, `${entry.id} 缺少 100vh 禁用校验`).not.toMatch(/\b\d+s?vh\b/);
    }

    const runtimeVendors: RuntimeVendorMap = await loadRuntimeVendors([RUNTIME_VENDORS_ROOT]);
    expect(runtimeVendors.three?.bytes.byteLength).toBeGreaterThan(0);

    // 逐块执行完整 resolvePageBlocks -> createBlockPageView -> renderBlockPage（满图、0图、少图、缺EXIF）
    for (const bundle of loadedBundles) {
      const blockId = bundle.manifest.id;
      const pageKind: PageV2['kind'] = bundle.manifest.pageKinds.includes('detail-preset')
        ? 'detail-preset'
        : bundle.manifest.pageKinds.includes('about') && !bundle.manifest.pageKinds.includes('home')
          ? 'about'
          : 'home';

      const instanceId = '01ARZ3NDEKTSV4RRFFQ69G5I01';
      const familyRef = {
        id: familyRes.value.id,
        version: familyRes.value.version,
        digest: familyRes.value.digest,
      };

      // A. 满数据渲染（含多档 srcset、严格无 unsafe-inline CSP、XSS 清洗、局域覆写）
      const fullInstance: BlockInstance = {
        source: 'design',
        instanceId,
        blockId,
        blockVersion: '1.0.0',
        variantId: 'default',
        family: familyRef,
        params: {},
        bindings: buildBindingsForBlock(bundle, 'full', WORK_IDS, ASSET_IDS),
        ...(bundle.variant.defaultClickAction === 'link'
          ? { clickAction: 'link', blockLink: { type: 'page', pageId: ID_PAGE_GALLERY } }
          : {}),
      };
      const fullCtx = buildSnapshot({
        familyDigest: familyRes.value.digest,
        bundles: [bundle],
        mode: 'full',
        pageKind,
        blocks: [fullInstance],
      });
      const resolvedFull = resolvePageBlocks(fullCtx.page, fullCtx.snapshot, {
        locale: 'zh-CN',
        sha256Hex,
        ...(pageKind === 'detail-preset' ? { currentWorkId: WORK_IDS[0] } : {}),
      });
      expect(
        resolvedFull.contentReady,
        `${blockId} full resolve 失败: ${JSON.stringify(resolvedFull.diagnostics)}`,
      ).toBe(true);
      const renderedFull = renderBlockPage({
        page: createBlockPageView(fullCtx.snapshot, resolvedFull),
        bundles: fullCtx.renderBundles,
        purpose: 'production',
        sha256Hex,
        runtimeVendors,
      });
      expect(
        renderedFull.ok,
        `${blockId} full render 失败: ${renderedFull.ok ? '' : JSON.stringify(renderedFull.diagnostics)}`,
      ).toBe(true);
      if (renderedFull.ok) {
        if (bundle.variant.files.script !== undefined) {
          expect(fullCtx.renderBundles[0]?.enhancement?.admission).toBe('host-reviewed');
        }
        const htmlOut = renderedFull.value.rendered.html;
        expect(htmlOut).not.toContain("'unsafe-inline'");
        expect(htmlOut).not.toMatch(/<script(?![^>]*\bsrc=)/i);
        expect(htmlOut).not.toContain('evil()');
        expect(htmlOut).not.toContain('psb-lab-');
        expect(htmlOut).not.toContain('IMG_SECRET_');

        const scriptResources = renderedFull.value.resources.filter((r) => r.kind === 'script');
        const mjsResources = scriptResources.filter((r) => r.path.endsWith('.mjs'));
        const vendorJsResources = scriptResources.filter((r) => r.path.endsWith('.js'));
        if (bundle.variant.files.script !== undefined) {
          expect(mjsResources.length, `${blockId} 应输出外置 .mjs 资源`).toBeGreaterThanOrEqual(1);
          expect(htmlOut, `${blockId} 应挂载外置 module script`).toMatch(
            /<script type="module" src="assets\/[a-f0-9]+\.mjs"><\/script>/,
          );
        }
        if (bundle.variant.runtimeAssets?.includes('three')) {
          const threeVendor = runtimeVendors.three!;
          const expectedVendorPath = `assets/${threeVendor.sha256}.js`;
          expect(vendorJsResources.map((r) => r.path)).toEqual([expectedVendorPath]);
          expect(vendorJsResources[0]!.bytes.byteLength).toBe(threeVendor.bytes.byteLength);
          const deferTag = `<script defer src="${expectedVendorPath}"></script>`;
          expect(htmlOut).toContain(deferTag);
          expect(htmlOut.indexOf(deferTag)).toBeLessThan(
            htmlOut.indexOf('<script type="module" src="assets/'),
          );
        } else {
          expect(vendorJsResources, `${blockId} 非三维块不得输出 three.min.js`).toHaveLength(0);
          expect(htmlOut).not.toContain('<script defer');
        }

        if (bundle.variant.header?.suppressesPageHeading) {
          expect(htmlOut, `${blockId} 应抑制系统 .psb-page-heading`).not.toContain(
            'class="psb-page-heading"',
          );
        }
        const hasImagesInput = bundle.manifest.inputs.some((i) =>
          ['works', 'collection', 'assets', 'context'].includes(i.type),
        );
        if (hasImagesInput) {
          expect(htmlOut, `${blockId} 应由 runtime 注入 srcset`).toContain('srcset="');
          expect(htmlOut, `${blockId} 应由 runtime 注入 width=`).toContain('width="');
        }
      }

      // B. 0 图渲染验证：必填图片块转 neutral-empty，可选图片块正常 ready 且无 <img>
      const zeroInstance: BlockInstance = {
        source: 'design',
        instanceId,
        blockId,
        blockVersion: '1.0.0',
        variantId: 'default',
        family: familyRef,
        params: {},
        bindings: buildBindingsForBlock(bundle, 'empty-images', [], []),
      };
      const zeroCtx = buildSnapshot({
        familyDigest: familyRes.value.digest,
        bundles: [bundle],
        mode: 'empty-images',
        pageKind,
        blocks: [zeroInstance],
      });
      const resolvedZero = resolvePageBlocks(zeroCtx.page, zeroCtx.snapshot, {
        locale: 'zh-CN',
        sha256Hex,
        ...(pageKind === 'detail-preset' ? { currentWorkId: WORK_IDS[0] } : {}),
      });
      const hasRequiredImageInput = bundle.manifest.inputs.some(
        (i) => i.required && ['works', 'collection', 'assets', 'context'].includes(i.type),
      );
      if (hasRequiredImageInput) {
        expect(['neutral-empty', 'blocked']).toContain(resolvedZero.blocks[0]!.state);
      } else {
        expect(resolvedZero.contentReady).toBe(true);
        const zeroRendered = renderBlockPage({
          page: createBlockPageView(zeroCtx.snapshot, resolvedZero),
          bundles: zeroCtx.renderBundles,
          purpose: 'review',
          sha256Hex,
          runtimeVendors,
        });
        expect(zeroRendered.ok).toBe(true);
        if (zeroRendered.ok) {
          expect(zeroRendered.value.rendered.html).not.toContain('<img ');
        }
      }

      // C. 少图（1 张图）渲染验证：minItems>=2 的成对块走 neutral-insufficient，其余正常成块
      const fewInstance: BlockInstance = {
        source: 'design',
        instanceId,
        blockId,
        blockVersion: '1.0.0',
        variantId: 'default',
        family: familyRef,
        params: {},
        bindings: buildBindingsForBlock(bundle, 'few-images', [WORK_IDS[0]], [ASSET_IDS[0]]),
      };
      const fewCtx = buildSnapshot({
        familyDigest: familyRes.value.digest,
        bundles: [bundle],
        mode: 'few-images',
        pageKind,
        blocks: [fewInstance],
      });
      const resolvedFew = resolvePageBlocks(fewCtx.page, fewCtx.snapshot, {
        locale: 'zh-CN',
        sha256Hex,
        ...(pageKind === 'detail-preset' ? { currentWorkId: WORK_IDS[0] } : {}),
      });
      const twoOrMoreInputs = bundle.manifest.inputs.filter(
        (i) => (bundle.variant.contentRequirements?.[i.name]?.minItems ?? 0) >= 2,
      );
      if (twoOrMoreInputs.length > 0) {
        expect(resolvedFew.blocks[0]!.state, `${blockId} 在少图未确认前应进入 blocked`).toBe(
          'blocked',
        );
        expect(
          resolvedFew.diagnostics.some((d) => d.code === 'block.content_insufficient'),
          `${blockId} 应发出 block.content_insufficient 诊断`,
        ).toBe(true);
        for (const reqInput of twoOrMoreInputs) {
          expect(
            resolvedFew.blocks[0]!.inputs[reqInput.name]?.status,
            `${blockId}.${reqInput.name} 应为 insufficient`,
          ).toBe('insufficient');
        }

        const ackInstance: BlockInstance = {
          ...fewInstance,
          fallbacks: Object.fromEntries(
            twoOrMoreInputs.map((reqInput) => [
              reqInput.name,
              {
                mode: 'neutral-insufficient' as const,
                acknowledgedDigest:
                  resolvedFew.blocks[0]!.inputs[reqInput.name]!.acknowledgementDigest,
              },
            ]),
          ),
        };
        const ackCtx = buildSnapshot({
          familyDigest: familyRes.value.digest,
          bundles: [bundle],
          mode: 'few-images',
          pageKind,
          blocks: [ackInstance],
        });
        const resolvedAck = resolvePageBlocks(ackCtx.page, ackCtx.snapshot, {
          locale: 'zh-CN',
          sha256Hex,
          ...(pageKind === 'detail-preset' ? { currentWorkId: WORK_IDS[0] } : {}),
        });
        expect(
          resolvedAck.blocks[0]!.state,
          `${blockId} 在作者确认少图降级后应进入 neutral-insufficient`,
        ).toBe('neutral-insufficient');
        const ackRendered = renderBlockPage({
          page: createBlockPageView(ackCtx.snapshot, resolvedAck),
          bundles: ackCtx.renderBundles,
          purpose: 'production',
          sha256Hex,
          runtimeVendors,
        });
        expect(ackRendered.ok).toBe(true);
      } else {
        expect(resolvedFew.contentReady, `${blockId} 少图渲染应正常就绪`).toBe(true);
        const fewRendered = renderBlockPage({
          page: createBlockPageView(fewCtx.snapshot, resolvedFew),
          bundles: fewCtx.renderBundles,
          purpose: 'production',
          sha256Hex,
          runtimeVendors,
        });
        expect(fewRendered.ok).toBe(true);
      }

      // D. 缺 EXIF 与空图注诚实折叠（绝不出现文件名 IMG_SECRET_ 或悬空 ·）
      const noExifInstance: BlockInstance = {
        source: 'design',
        instanceId,
        blockId,
        blockVersion: '1.0.0',
        variantId: 'default',
        family: familyRef,
        params: {},
        bindings: buildBindingsForBlock(bundle, 'no-exif', WORK_IDS, ASSET_IDS),
      };
      const noExifCtx = buildSnapshot({
        familyDigest: familyRes.value.digest,
        bundles: [bundle],
        mode: 'no-exif',
        pageKind,
        blocks: [noExifInstance],
      });
      const resolvedNoExif = resolvePageBlocks(noExifCtx.page, noExifCtx.snapshot, {
        locale: 'zh-CN',
        sha256Hex,
        ...(pageKind === 'detail-preset' ? { currentWorkId: WORK_IDS[0] } : {}),
      });
      const renderedNoExif = renderBlockPage({
        page: createBlockPageView(noExifCtx.snapshot, resolvedNoExif),
        bundles: noExifCtx.renderBundles,
        purpose: 'production',
        sha256Hex,
        runtimeVendors,
      });
      expect(renderedNoExif.ok).toBe(true);
      if (renderedNoExif.ok) {
        const out = renderedNoExif.value.rendered.html;
        expect(out).not.toContain('IMG_SECRET_');
        expect(out).not.toContain(' · · ');
        expect(out).not.toContain('data-psb-omit-empty');
      }
    }
  }, 60_000);

  it('校验等高流尾行护栏、板块抬头显隐及 v4 surface 滚屏转场外置脚本与严格 CSP', async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    const familyRes = await loadStyleFamily(source);
    if (!familyRes.ok) throw new Error(JSON.stringify(familyRes.diagnostics));

    const wfCss = readFileSync(
      join(FAMILY_ROOT, 'blocks', 'wf-justified', '1.0.0', 'style.css'),
      'utf8',
    );
    expect(wfCss).toContain('.se-jf-grid::after');
    expect(wfCss).toContain('flex-grow: 1000000000');

    const targetIds = [
      'hero-scroll-aperture',
      'wf-justified',
      'text-exhibition-statement',
      'fn-colophon-spec-note',
    ] as const;
    const bundles: BlockBundle[] = [];
    for (const id of targetIds) {
      const res = await loadBlock(source, { blockId: id, version: '1.0.0', variantId: 'default' });
      if (!res.ok) throw new Error(`${id}: ${JSON.stringify(res.diagnostics)}`);
      bundles.push(res.value);
    }

    const familyRef = {
      id: familyRes.value.id,
      version: familyRes.value.version,
      digest: familyRes.value.digest,
    };

    const instancesWithLockup: BlockInstance[] = bundles.map((bundle, idx): BlockInstance => ({
      source: 'design',
      instanceId: `01ARZ3NDEKTSV4RRFFQ69G5T0${idx + 1}`,
      blockId: bundle.manifest.id,
      blockVersion: '1.0.0',
      variantId: 'default',
      family: familyRef,
      params:
        bundle.manifest.id === 'wf-justified'
          ? {
              headerPreset: 'lockup-editorial',
              headerTitle: '瑞士编辑风画廊抬头',
              headerSub: '第一辑实拍精选',
            }
          : {},
      bindings: buildBindingsForBlock(bundle, 'full', WORK_IDS, ASSET_IDS),
      surface: {
        tone: idx % 2 === 1 ? 'alt' : 'base',
        spacing: idx === 1 ? 'generous' : 'standard',
        width: idx === 0 ? 'full' : 'wide',
        seam: idx === 1 ? 'hairline' : 'whitespace',
        scrollTransition: idx === 1 ? 'curtain-reveal' : 'none',
      },
    }));

    const ctxActive = buildSnapshot({
      familyDigest: familyRes.value.digest,
      bundles,
      mode: 'full',
      pageKind: 'home',
      blocks: instancesWithLockup,
    });
    const resolvedActive = resolvePageBlocks(ctxActive.page, ctxActive.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(
      resolvedActive.contentReady,
      `resolveActive 失败: ${JSON.stringify(resolvedActive.diagnostics)}`,
    ).toBe(true);
    expect(hasActiveScrollTransitions(resolvedActive.blocks)).toBe(true);

    const runtimeVendors: RuntimeVendorMap = await loadRuntimeVendors([RUNTIME_VENDORS_ROOT]);
    const scrollTransitionPath = `assets/${sha256Hex(
      new TextEncoder().encode(BLOCK_SCROLL_TRANSITION_SOURCE),
    )}.mjs`;

    const renderedActive = renderBlockPage({
      page: createBlockPageView(ctxActive.snapshot, resolvedActive),
      bundles: ctxActive.renderBundles,
      purpose: 'production',
      sha256Hex,
      runtimeVendors,
    });
    expect(renderedActive.ok).toBe(true);
    if (renderedActive.ok) {
      const scripts = renderedActive.value.resources.filter((r) => r.kind === 'script');
      expect(scripts.some((r) => r.path === scrollTransitionPath)).toBe(true);
      const html = renderedActive.value.rendered.html;
      expect(html).toContain(`<script type="module" src="${scrollTransitionPath}">`);
      expect(html).toContain('class="psb-lockup psb-lockup--lockup-editorial"');
      expect(html).toContain('瑞士编辑风画廊抬头');
      expect(html).toContain('data-seam="hairline"');
      expect(html).toContain('data-scroll-transition="curtain-reveal"');
      expect(html).not.toContain('unsafe-inline');
    }

    // 抬头文案全空且转场关闭时：psb-lockup 诚实折叠、零外置 script 资源
    const collapsedInstances: BlockInstance[] = bundles.map((bundle, idx): BlockInstance => ({
      source: 'design',
      instanceId: `01ARZ3NDEKTSV4RRFFQ69G5C0${idx + 1}`,
      blockId: bundle.manifest.id,
      blockVersion: '1.0.0',
      variantId: 'default',
      family: familyRef,
      params:
        bundle.manifest.id === 'wf-justified'
          ? {
              headerPreset: 'lockup-editorial',
              headerTitle: '',
              headerSub: '',
            }
          : {},
      bindings: buildBindingsForBlock(bundle, 'full', WORK_IDS, ASSET_IDS),
      surface: {
        tone: 'base',
        spacing: 'standard',
        width: 'wide',
        seam: 'whitespace',
        scrollTransition: 'none',
      },
    }));

    const ctxCollapsed = buildSnapshot({
      familyDigest: familyRes.value.digest,
      bundles,
      mode: 'full',
      pageKind: 'home',
      blocks: collapsedInstances,
    });
    const resolvedCollapsed = resolvePageBlocks(ctxCollapsed.page, ctxCollapsed.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(hasActiveScrollTransitions(resolvedCollapsed.blocks)).toBe(false);
    const renderedCollapsed = renderBlockPage({
      page: createBlockPageView(ctxCollapsed.snapshot, resolvedCollapsed),
      bundles: ctxCollapsed.renderBundles,
      purpose: 'production',
      sha256Hex,
      runtimeVendors,
    });
    expect(renderedCollapsed.ok).toBe(true);
    if (renderedCollapsed.ok) {
      expect(renderedCollapsed.value.resources.some((r) => r.path === scrollTransitionPath)).toBe(
        false,
      );
      expect(renderedCollapsed.value.rendered.html).not.toContain('class="psb-lockup');
    }
  });

  it('M-03 全站外观主题切换时块 CSS 不含实例化 --psb-* 前缀且 :root 令牌随主题真实切换', async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    const familyRes = await loadStyleFamily(source);
    if (!familyRes.ok) throw new Error(JSON.stringify(familyRes.diagnostics));

    const targetIds = [
      'hero-atelier-veil',
      'curatorial-chapter-index',
      'text-exhibition-statement',
    ] as const;
    const bundles: BlockBundle[] = [];
    for (const id of targetIds) {
      const res = await loadBlock(source, { blockId: id, version: '1.0.0', variantId: 'default' });
      if (!res.ok) throw new Error(`${id}: ${JSON.stringify(res.diagnostics)}`);
      bundles.push(res.value);
    }

    const familyRef = {
      id: familyRes.value.id,
      version: familyRes.value.version,
      digest: familyRes.value.digest,
    };
    const blocks: BlockInstance[] = bundles.map((bundle, idx): BlockInstance => ({
      source: 'design',
      instanceId: `01ARZ3NDEKTSV4RRFFQ69G5M0${idx + 1}`,
      blockId: bundle.manifest.id,
      blockVersion: '1.0.0',
      variantId: 'default',
      family: familyRef,
      params: {},
      bindings: buildBindingsForBlock(bundle, 'full', WORK_IDS, ASSET_IDS),
    }));

    const darkCtx = buildSnapshot({
      familyDigest: familyRes.value.digest,
      bundles,
      mode: 'full',
      pageKind: 'home',
      blocks,
      theme: {
        palette: 'darkroom',
        fontPair: 'mono-catalog',
        radiusTier: 'sharp',
        buttonKit: 'curtain-fill',
        scalePreset: 'display',
      },
    });
    const paperCtx = buildSnapshot({
      familyDigest: familyRes.value.digest,
      bundles,
      mode: 'full',
      pageKind: 'home',
      blocks,
      theme: {
        palette: 'paper',
        fontPair: 'serif-editorial',
        radiusTier: 'round',
        buttonKit: 'minimal-rail',
        scalePreset: 'compact',
      },
    });

    const darkResolved = resolvePageBlocks(darkCtx.page, darkCtx.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const paperResolved = resolvePageBlocks(paperCtx.page, paperCtx.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const runtimeVendors: RuntimeVendorMap = await loadRuntimeVendors([RUNTIME_VENDORS_ROOT]);
    const darkRendered = renderBlockPage({
      page: createBlockPageView(darkCtx.snapshot, darkResolved),
      bundles: darkCtx.renderBundles,
      purpose: 'production',
      sha256Hex,
      runtimeVendors,
    });
    const paperRendered = renderBlockPage({
      page: createBlockPageView(paperCtx.snapshot, paperResolved),
      bundles: paperCtx.renderBundles,
      purpose: 'production',
      sha256Hex,
      runtimeVendors,
    });

    expect(darkRendered.ok).toBe(true);
    expect(paperRendered.ok).toBe(true);
    if (!darkRendered.ok || !paperRendered.ok) return;

    const collectCssText = (rendered: typeof darkRendered.value): string =>
      rendered.resources
        .filter((res) => res.kind === 'style')
        .map((res) => new TextDecoder().decode(res.bytes))
        .join('\n');

    const darkCss = collectCssText(darkRendered.value);
    const paperCss = collectCssText(paperRendered.value);
    for (const cssText of [darkCss, paperCss]) {
      expect(cssText).not.toMatch(/--01ARZ3NDEKTSV4RRFFQ69G5M0[123]-psb-/);
      expect(cssText).toContain('var(--psb-bg');
      expect(cssText).toContain('var(--psb-ink');
      expect(cssText).toContain('var(--psb-accent');
    }
    expect(darkCss).toContain('--psb-bg:#0b0c0e');
    expect(paperCss).toContain('--psb-bg:#F7F5F0');
    expect(darkCss).toContain('--psb-scale-mul:1.12');
    expect(paperCss).toContain('--psb-scale-mul:0.9');
    expect(darkRendered.value.rendered.html).toContain('data-psb-light="false"');
    expect(darkRendered.value.rendered.html).toContain('data-button-kit="curtain-fill"');
    expect(paperRendered.value.rendered.html).toContain('data-psb-light="true"');
    expect(paperRendered.value.rendered.html).toContain('data-button-kit="minimal-rail"');
  });

  it('全部 270 个板块通过 preview-samples 装配 + host-reviewed enhancement + runtimeVendors 渲染（零 psb-neutral-state 降级）', async () => {
    const source = createNodeResourceSource(FAMILY_ROOT);
    const familyRes = await loadStyleFamily(source);
    if (!familyRes.ok) throw new Error(JSON.stringify(familyRes.diagnostics));

    const runtimeVendors: RuntimeVendorMap = await loadRuntimeVendors([RUNTIME_VENDORS_ROOT]);
    const failures: string[] = [];
    let total = 0;

    for (const entry of familyRes.value.blocks) {
      total += 1;
      const loaded = await loadBlock(source, {
        blockId: entry.id,
        version: entry.version,
        variantId: 'default',
      });
      if (!loaded.ok) {
        failures.push(`${entry.id}: loadBlock failed ${JSON.stringify(loaded.diagnostics)}`);
        continue;
      }

      const bundle = loaded.value;
      const resource = blockResourceView(bundle, {
        admission: 'production-approved',
        familyDigest: familyRes.value.digest,
        adapterVersion: bundle.manifest.provenance.adapted?.adapterVersion ?? 'native',
      });

      const assembled = assembleBlockPreviewSample(resource, {
        locale: 'zh-CN',
        tone: total % 2 === 0 ? 'light' : 'dark',
      });
      const snapshot = createBlockSourceSnapshot(assembled.snapshot);
      const resolved = resolvePageBlocks(assembled.page, snapshot, {
        locale: assembled.locale,
        ...(assembled.currentWorkId === undefined
          ? {}
          : { currentWorkId: assembled.currentWorkId }),
        purpose: 'review',
        sha256Hex,
      });

      const block = resolved.blocks[0];
      if (!resolved.contentReady || block === undefined || block.state !== 'ready') {
        failures.push(`${entry.id}: state=${String(block?.state)}`);
        continue;
      }

      const scriptFile = bundle.variant.files.script;
      const enhancement =
        bundle.script !== undefined && scriptFile !== undefined
          ? {
              source: bundle.script,
              sha256: scriptFile.sha256,
              admission: 'host-reviewed' as const,
              motion: Boolean(bundle.variant.layoutBehavior?.viewportEffects),
            }
          : undefined;

      const renderBundle: BlockRenderBundle = {
        bundle,
        resource,
        ...(enhancement === undefined ? {} : { enhancement }),
      };

      const rendered = renderBlockPage({
        page: createBlockPageView(snapshot, resolved),
        bundles: [renderBundle],
        purpose: 'review',
        sha256Hex,
        runtimeVendors,
      });

      if (!rendered.ok) {
        failures.push(
          `${entry.id}: renderBlockPage failed ${JSON.stringify(rendered.diagnostics)}`,
        );
        continue;
      }
      if (rendered.value.rendered.html.includes('psb-neutral-state')) {
        failures.push(`${entry.id}: rendered degraded neutral state`);
      }
    }

    expect(total).toBe(270);
    expect(failures).toEqual([]);
  }, 60_000);
});
