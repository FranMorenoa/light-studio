import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  SCROLL_TRANSITION_IDS,
  SURFACE_SEAM_IDS,
  type Asset,
  type BlockResourceView,
  type BlockSourceSnapshot,
  type PageV2,
  type Work,
} from '../../../packages/core-schema/src/index.js';
import { createBlockPageView, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import type { BlockBundle } from '../../../packages/templates/src/index.js';
import {
  BLOCK_RENDER_CONTRACT_VERSION,
  BLOCK_SCROLL_TRANSITION_SOURCE,
  SITE_SURFACE_SEAM_CSS,
  hasActiveScrollTransitions,
  renderBlock,
  renderBlockPage,
  type BlockRenderBundle,
} from '../../../packages/site-runtime/src/index.js';
import { projectBlockRenderItems } from '../../../packages/site-runtime/src/blocks.js';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const SHA_FAM = 'a'.repeat(64);
const SHA_BLK = 'b'.repeat(64);
const SHA_IMG = 'c'.repeat(64);

const ID_PAGE_HOME = '01ARZ3NDEKTSV4RRFFQ69G5P01';
const ID_PAGE_ABOUT = '01ARZ3NDEKTSV4RRFFQ69G5P02';
const ID_WORK_1 = '01ARZ3NDEKTSV4RRFFQ69G5W01';
const ID_ASSET_1 = '01ARZ3NDEKTSV4RRFFQ69G5A01';
const ID_INST_1 = '01ARZ3NDEKTSV4RRFFQ69G5I01';

function makeRenderFixture(options?: {
  html?: string;
  css?: string;
  suppressesPageHeading?: boolean;
  defaultClickAction?: 'lightbox' | 'work-detail' | 'link' | 'none';
  pageOverride?: Partial<PageV2>;
  pageKind?: PageV2['kind'];
  withdrawn?: boolean;
}) {
  const html =
    options?.html ??
    '<section class="card">{{#items}}<figure><img src="{{item.image}}" alt="{{item.alt}}"><figcaption data-psb-omit-empty>{{item.caption}}</figcaption><div data-psb-omit-empty>{{item.exifLine}}</div></figure>{{/items}}</section>';
  const css = options?.css ?? '.card { display: grid; }';
  const manifest: BlockBundle['manifest'] = {
    manifestVersion: 1,
    renderContractVersion: 4,
    id: 'story-card',
    version: '1.0.0',
    styleFamilyId: 'folio-paper',
    familyVersion: '1.0.0',
    name: { 'zh-CN': '故事卡片' },
    category: 'gallery',
    provenance: { status: 'approved', archiveBatch: 'stage4-test' },
    pageKinds: ['home', 'about', 'custom', 'detail-preset'],
    inputs: [
      {
        name: 'featured',
        type: 'works',
        required: true,
        role: 'content',
        localizable: false,
        expand: 'cover',
      },
    ],
    fonts: [],
    variants: [
      {
        id: 'default',
        name: { 'zh-CN': '默认' },
        files: {
          html: { path: 'index.html', sha256: SHA_BLK, bytes: html.length },
          css: { path: 'style.css', sha256: SHA_BLK, bytes: css.length },
        },
        ...(options?.suppressesPageHeading !== undefined
          ? { header: { suppressesPageHeading: options.suppressesPageHeading } }
          : {}),
        ...(options?.defaultClickAction !== undefined
          ? { defaultClickAction: options.defaultClickAction }
          : {}),
      },
    ],
    digest: SHA_BLK,
  };

  const bundle: BlockBundle = {
    manifest,
    variant: manifest.variants[0]!,
    html,
    css,
    familyTokens: {
      definitions: {},
      defaults: { frameBorder: '1px solid rgba(255,255,255,0.1)' },
    },
    files: [
      { path: 'index.html', bytes: html.length, sha256: SHA_BLK },
      { path: 'style.css', bytes: css.length, sha256: SHA_BLK },
    ],
  };

  const resource: BlockResourceView = {
    origin: 'official',
    blockId: 'story-card',
    blockVersion: '1.0.0',
    variantId: 'default',
    styleFamilyId: 'folio-paper',
    familyVersion: '1.0.0',
    familyDigest: SHA_FAM,
    digest: SHA_BLK,
    adapterVersion: '1.0.0',
    admission: 'production-approved',
    pageKinds: ['home', 'about', 'custom', 'detail-preset'],
    inputs: manifest.inputs,
    contentRequirements: {},
    ...(options?.suppressesPageHeading !== undefined
      ? { header: { suppressesPageHeading: options.suppressesPageHeading } }
      : {}),
    ...(options?.defaultClickAction !== undefined
      ? { defaultClickAction: options.defaultClickAction }
      : {}),
    files: [
      { path: 'templates/blocks/story-card/1.0.0/index.html', sha256: SHA_BLK, scope: 'templates' },
    ],
    resolveParams: (params) => ({ ok: true, value: params }),
  };

  const assets: Asset[] = [
    {
      id: ID_ASSET_1,
      sha256: SHA_IMG,
      bytes: 1024,
      mime: 'image/jpeg',
      width: 1600,
      height: 1000,
      originalPath: 'assets/originals/IMG_9999.JPG',
      importedAt: '2026-10-01T00:00:00.000Z',
      title: 'Night Walk',
      text: { 'zh-CN': '照片默认说明' },
      locationName: { 'zh-CN': '东京' },
      exif: {
        capturedAt: '2026-10-01T20:00:00.000Z',
        camera: 'Ricoh GR III',
        lens: null,
        focalLength: null,
        aperture: 'f/2.8',
        shutter: null,
        iso: null,
        location: { lat: 35.65, lon: 139.7 },
        readOk: true,
      },
      params: [],
    },
  ];

  const works: Work[] = [
    {
      id: ID_WORK_1,
      kind: 'single',
      title: 'Night Walk Work',
      text: { 'zh-CN': '作品集说明' },
      assetId: ID_ASSET_1,
      customFields: [],
      createdAt: '2026-10-01T00:00:00.000Z',
      withdrawn: false,
    },
  ];

  const page: PageV2 = {
    id: ID_PAGE_HOME,
    kind: options?.pageKind ?? 'home',
    parentId: null,
    title: 'Home Page',
    intro: { 'zh-CN': '页面导语' },
    inNavigation: true,
    order: 0,
    withdrawn: options?.withdrawn ?? false,
    layout: {
      mode: 'blocks',
      chrome: { navigation: 'auto', footer: 'auto' },
      pageHeading: 'auto',
      blocks: [
        {
          source: 'design',
          instanceId: ID_INST_1,
          blockId: 'story-card',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {
            featured: {
              type: 'works',
              workIds: [ID_WORK_1],
              expand: 'cover',
            },
          },
        },
      ],
    },
    ...options?.pageOverride,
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
    layout: { mode: 'blocks', chrome: { navigation: 'auto', footer: 'auto' }, blocks: [] },
  };

  const snapshot: BlockSourceSnapshot = {
    project: {
      schemaVersion: 2,
      site: {
        name: 'Demo Site',
        author: 'Lin',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: { id: 'folio-paper', version: '1.0.0', digest: SHA_FAM },
        favicon: null,
        footer: { 'zh-CN': 'Footer' },
        basePath: '',
        theme: {
          palette: 'paper',
          fontPair: 'serif-editorial',
          radiusTier: 'soft',
          buttonKit: 'editorial-pill',
          scalePreset: 'standard',
        },
      },
      settings: { params: { enabled: true } },
      navigation: [{ pageId: ID_PAGE_HOME, label: { 'zh-CN': '首页' }, order: 0 }],
      addresses: {
        'zh-CN': { [ID_PAGE_HOME]: 'index', [ID_PAGE_ABOUT]: 'about', [ID_WORK_1]: 'work-1' },
      },
    },
    pages: [page, aboutPage],
    works,
    collections: [],
    assets,
    resources: [resource],
    assetFiles: {
      [ID_ASSET_1]: [
        { path: 'assets/img1-800.webp', w: 800, format: 'webp', bytes: 500, sha256: SHA_IMG },
      ],
    },
    toolVersion: '0.1.0',
    renderContractVersion: 4,
  };

  const renderBundle: BlockRenderBundle = { bundle, resource };
  return { snapshot, renderBundle };
}

describe('Stage 4 site-runtime v4 渲染、页头抑制、交互护栏与三段式转场引擎', () => {
  it('BLOCK_RENDER_CONTRACT_VERSION 为 4', () => {
    expect(BLOCK_RENDER_CONTRACT_VERSION).toBe(4);
  });

  it('projectBlockRenderItems 透传 workText / locationName / itemOverrides 且强制 location 为 null，严禁文件名兜底', () => {
    const { snapshot, renderBundle } = makeRenderFixture();
    const page = snapshot.pages[0]!;
    const block = page.layout.blocks[0]!;
    if (block.source !== 'design') throw new Error('expected design');
    block.bindings['featured'] = {
      type: 'works',
      workIds: [ID_WORK_1],
      itemOverrides: {
        [ID_ASSET_1]: {
          text: { 'zh-CN': '块级图注覆写' },
          locationName: { 'zh-CN': '京都' },
        },
      },
    };

    const resolved = resolvePageBlocks(page, snapshot, { locale: 'zh-CN', sha256Hex });
    const view = createBlockPageView(snapshot, resolved);
    const items = projectBlockRenderItems(resolved.blocks[0]!, view, renderBundle.resource);

    expect(items).toHaveLength(1);
    expect(items[0]!.workText).toBe('作品集说明');
    expect(items[0]!.caption).toBe('块级图注覆写');
    expect(items[0]!.exifLine).toBe('京都 · Ricoh GR III · f/2.8');
    expect(items[0]!.exif?.location).toBeNull();
    expect(items[0]!.caption).not.toContain('IMG_9999');

    // 无文本与无标题时，也不得使用文件名兜底
    const { snapshot: emptyTextSnap } = makeRenderFixture();
    emptyTextSnap.assets[0]!.title = '';
    emptyTextSnap.assets[0]!.text = { 'zh-CN': '' };
    emptyTextSnap.assets[0]!.locationName = undefined;
    emptyTextSnap.works[0]!.title = '';
    emptyTextSnap.works[0]!.text = { 'zh-CN': '' };
    const resolvedEmpty = resolvePageBlocks(emptyTextSnap.pages[0]!, emptyTextSnap, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const emptyItems = projectBlockRenderItems(
      resolvedEmpty.blocks[0]!,
      createBlockPageView(emptyTextSnap, resolvedEmpty),
      renderBundle.resource,
    );
    expect(emptyItems[0]!.caption).toBe('');
    expect(emptyItems[0]!.alt).toBe('');
  });

  it('clickAction 渲染 hitarea 与 data-click-action，且整区 clickAction=link 时拦截内嵌 <a>/<button>', () => {
    const { snapshot, renderBundle } = makeRenderFixture({ defaultClickAction: 'link' });
    const page = snapshot.pages[0]!;
    const block = page.layout.blocks[0]!;
    if (block.source !== 'design') throw new Error('expected design');
    block.clickAction = 'link';
    block.blockLink = { type: 'page', pageId: ID_PAGE_ABOUT };

    const resolved = resolvePageBlocks(page, snapshot, { locale: 'zh-CN', sha256Hex });
    const view = createBlockPageView(snapshot, resolved);

    const okRes = renderBlock({
      block: resolved.blocks[0]!,
      page: view,
      bundle: renderBundle,
      sha256Hex,
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.value.html).toContain('<a class="psb-block-hitarea" href="about/index.html"');
    }

    const pageRes = renderBlockPage({
      page: view,
      bundles: [renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(pageRes.ok).toBe(true);
    if (pageRes.ok) {
      expect(pageRes.value.rendered.html).toContain('data-click-action="link"');
    }

    // 内含 <button> 时应以 block.incompatible (reason: 'nested-interactive') 拒收
    const { snapshot: badSnap, renderBundle: badBundle } = makeRenderFixture({
      html: '<section class="card"><button type="button">Inside</button></section>',
    });
    const badBlock = badSnap.pages[0]!.layout.blocks[0]!;
    if (badBlock.source !== 'design') throw new Error('expected design');
    badBlock.clickAction = 'link';
    badBlock.blockLink = { type: 'page', pageId: ID_PAGE_ABOUT };

    const badResolved = resolvePageBlocks(badSnap.pages[0]!, badSnap, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const badView = createBlockPageView(badSnap, badResolved);
    const badRes = renderBlockPage({
      page: badView,
      bundles: [badBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.diagnostics[0]).toMatchObject({
        code: 'block.incompatible',
        params: { blockId: 'story-card', reason: 'nested-interactive' },
      });
    }
  });

  it('pageHeading 抑制逻辑：auto 按首块 suppressesPageHeading 或 headerPreset+headerTitle 决定，withdrawn/moved-alias 永不显示系统页头', () => {
    // 1. auto + suppressesPageHeading=true -> 隐藏 .psb-page-heading
    const f1 = makeRenderFixture({ suppressesPageHeading: true });
    const r1 = resolvePageBlocks(f1.snapshot.pages[0]!, f1.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const p1 = renderBlockPage({
      page: createBlockPageView(f1.snapshot, r1),
      bundles: [f1.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(p1.ok).toBe(true);
    if (p1.ok) {
      expect(p1.value.rendered.html).not.toContain('class="psb-page-heading"');
    }

    // 2. auto + headerPreset + headerTitle -> 隐藏 .psb-page-heading
    const f2 = makeRenderFixture({ suppressesPageHeading: false });
    const b2 = f2.snapshot.pages[0]!.layout.blocks[0]!;
    if (b2.source !== 'design') throw new Error('expected design');
    b2.params = { headerPreset: 'lockup-editorial', headerTitle: '自定义章头' };
    const r2 = resolvePageBlocks(f2.snapshot.pages[0]!, f2.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const p2 = renderBlockPage({
      page: createBlockPageView(f2.snapshot, r2),
      bundles: [f2.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(p2.ok).toBe(true);
    if (p2.ok) {
      expect(p2.value.rendered.html).not.toContain('class="psb-page-heading"');
    }

    // 3. pageHeading === 'show' 时强制显示
    f2.snapshot.pages[0]!.layout.pageHeading = 'show';
    const r3 = resolvePageBlocks(f2.snapshot.pages[0]!, f2.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const p3 = renderBlockPage({
      page: createBlockPageView(f2.snapshot, r3),
      bundles: [f2.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(p3.ok).toBe(true);
    if (p3.ok) {
      expect(p3.value.rendered.html).toContain('class="psb-page-heading"');
    }

    // 4. withdrawn / moved-alias 即使 pageHeading === 'show' 也绝不渲染 .psb-page-heading
    const fWithdrawn = makeRenderFixture({ suppressesPageHeading: false, withdrawn: true });
    fWithdrawn.snapshot.pages[0]!.layout.pageHeading = 'show';
    const rW = resolvePageBlocks(fWithdrawn.snapshot.pages[0]!, fWithdrawn.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    const viewW = createBlockPageView(fWithdrawn.snapshot, rW);
    expect(viewW.kind).toBe('withdrawn');
    const pW = renderBlockPage({
      page: viewW,
      bundles: [fWithdrawn.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(pW.ok).toBe(true);
    if (pW.ok) {
      expect(pW.value.rendered.html).not.toContain('class="psb-page-heading"');
    }

    const pMoved = renderBlockPage({
      page: {
        ...viewW,
        kind: 'moved-alias',
        movedTo: 'about/index.html',
        pageHeading: 'show',
      },
      bundles: [fWithdrawn.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(pMoved.ok).toBe(true);
    if (pMoved.ok) {
      expect(pMoved.value.rendered.html).not.toContain('class="psb-page-heading"');
    }
  });

  it('7 种 seam、14 种 scrollTransition、外置脚本条件输出与严格 CSP（无 unsafe-inline）', () => {
    for (const seam of SURFACE_SEAM_IDS) {
      if (seam === 'follow') continue;
      expect(SITE_SURFACE_SEAM_CSS).toContain(`data-seam='${seam}'`);
    }

    // 1. scrollTransition === 'none' 时绝不生成 scrollTransition .mjs 外置脚本
    const fNone = makeRenderFixture();
    const bNone = fNone.snapshot.pages[0]!.layout.blocks[0]!;
    if (bNone.source !== 'design') throw new Error('expected design');
    bNone.surface = {
      tone: 'alt',
      spacing: 'generous',
      width: 'wide',
      seam: 'soft-arc',
      scrollTransition: 'none',
    };
    const rNone = resolvePageBlocks(fNone.snapshot.pages[0]!, fNone.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(hasActiveScrollTransitions(rNone.blocks)).toBe(false);
    const pNone = renderBlockPage({
      page: createBlockPageView(fNone.snapshot, rNone),
      bundles: [fNone.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(pNone.ok).toBe(true);
    if (pNone.ok) {
      expect(pNone.value.resources.some((r) => r.kind === 'script')).toBe(false);
      expect(pNone.value.rendered.html).toContain('data-button-kit="editorial-pill"');
      expect(pNone.value.rendered.html).toContain('data-psb-light="true"');
      expect(pNone.value.rendered.html).toContain('data-seam="soft-arc"');
      expect(pNone.value.rendered.html).not.toContain("'unsafe-inline'");
    }

    // 2. scrollTransition !== 'none' 时输出外置 .mjs 且 CSP 保持严格
    const fActive = makeRenderFixture();
    const bActive = fActive.snapshot.pages[0]!.layout.blocks[0]!;
    if (bActive.source !== 'design') throw new Error('expected design');
    bActive.params = { columns: 2 };
    bActive.surface = {
      tone: 'darkroom',
      spacing: 'standard',
      width: 'full',
      seam: 'slant-cut',
      scrollTransition: 'curtain-reveal',
    };
    const rActive = resolvePageBlocks(fActive.snapshot.pages[0]!, fActive.snapshot, {
      locale: 'zh-CN',
      sha256Hex,
    });
    expect(hasActiveScrollTransitions(rActive.blocks)).toBe(true);
    const pActive = renderBlockPage({
      page: createBlockPageView(fActive.snapshot, rActive),
      bundles: [fActive.renderBundle],
      purpose: 'production',
      sha256Hex,
    });
    expect(pActive.ok).toBe(true);
    if (pActive.ok) {
      const scripts = pActive.value.resources.filter((r) => r.kind === 'script');
      expect(scripts).toHaveLength(1);
      expect(pActive.value.rendered.html).toContain(
        `<script type="module" src="${scripts[0]!.path}">`,
      );
      expect(pActive.value.rendered.html).toContain('script-src &#39;self&#39;');
      expect(pActive.value.rendered.html).not.toContain('unsafe-inline');
      expect(pActive.value.rendered.html).toContain('style-src-attr &#39;unsafe-hashes&#39;');
    }
  });

  it('BLOCK_SCROLL_TRANSITION_SOURCE 三段式状态机（docking -> entering -> settled）、移动端降级与 reduced-motion 即时归零', async () => {
    const dataUrl = `data:text/javascript;base64,${Buffer.from(BLOCK_SCROLL_TRANSITION_SOURCE, 'utf8').toString('base64')}`;
    const mod = (await import(/* @vite-ignore */ dataUrl)) as {
      computeTransitionFrame: (
        id: string,
        progress: number,
        isMobile: boolean,
      ) => {
        clipPath: string;
        transform: string;
        opacity: string;
        filter: string;
        settled: boolean;
      };
      initScrollTransitions: (doc?: unknown) => () => void;
    };

    // 全部 13 款主动转场在 p=0.5 均有响应、在 p=1 彻底归零卸妆
    for (const id of SCROLL_TRANSITION_IDS) {
      if (id === 'none') continue;
      const mid = mod.computeTransitionFrame(id, 0.5, false);
      expect(mid.settled).toBe(false);
      expect(mid.clipPath !== '' || mid.transform !== '' || mid.opacity !== '').toBe(true);

      const done = mod.computeTransitionFrame(id, 1, false);
      expect(done).toEqual({ clipPath: '', transform: '', opacity: '', filter: '', settled: true });
    }

    // 移动端 isMobile=true 降级重滤镜/斜切
    expect(mod.computeTransitionFrame('focus-dissolve', 0.5, true).filter).toBe('');
    expect(mod.computeTransitionFrame('louver-blinds', 0.5, true).transform).toBe('');
    expect(mod.computeTransitionFrame('soft-glow', 0.5, true).filter).toBe('');

    // 3 段式 DOM 模拟：prev 长块 docking + current entering -> 滚动到 p>=1 后全部 settled 归零
    interface MockEl {
      tagName: string;
      dataset: Record<string, string>;
      style: Record<string, string>;
      previousElementSibling: MockEl | null;
      rect: { top: number; bottom: number; height: number };
      getBoundingClientRect: () => { top: number; bottom: number; height: number };
    }
    const makeEl = (
      transition: string | undefined,
      rect: { top: number; bottom: number; height: number },
      prev: MockEl | null = null,
    ): MockEl => ({
      tagName: 'SECTION',
      dataset: transition ? { scrollTransition: transition } : {},
      style: {},
      previousElementSibling: prev,
      rect,
      getBoundingClientRect() {
        return this.rect;
      },
    });

    const prevSection = makeEl(undefined, { top: -400, bottom: 800, height: 1200 });
    const nextSection = makeEl('iris-open', { top: 600, bottom: 1400, height: 800 }, prevSection);

    const listeners = new Map<string, () => void>();
    const mockWin = {
      innerHeight: 800,
      innerWidth: 1280,
      matchMedia: () => ({ matches: false }),
      addEventListener: (ev: string, fn: () => void) => listeners.set(ev, fn),
      removeEventListener: (ev: string) => listeners.delete(ev),
    };
    const mockDoc = {
      defaultView: mockWin,
      documentElement: { clientHeight: 800, clientWidth: 1280 },
      querySelectorAll: () => [nextSection],
    };

    const cleanup = mod.initScrollTransitions(mockDoc);
    expect(prevSection.dataset['transitionState']).toBe('docking');
    expect(prevSection.style['position']).toBe('sticky');
    expect(nextSection.dataset['transitionState']).toBe('entering');
    expect(nextSection.style['clipPath']).toContain('circle(');

    // 滚动到完全进入（p >= 1）-> settled 卸妆归零
    nextSection.rect = { top: 100, bottom: 900, height: 800 };
    listeners.get('scroll')?.();
    expect(nextSection.dataset['transitionState']).toBe('settled');
    expect(nextSection.style['clipPath']).toBe('');
    expect(prevSection.dataset['transitionState']).toBe('');
    expect(prevSection.style['position']).toBe('');
    cleanup();

    // prefers-reduced-motion: reduce -> 立即静态 settled，不挂动画状态
    nextSection.style['clipPath'] = 'circle(10%)';
    const reducedDoc = {
      ...mockDoc,
      defaultView: { ...mockWin, matchMedia: () => ({ matches: true }) },
    };
    mod.initScrollTransitions(reducedDoc);
    expect(nextSection.dataset['transitionState']).toBe('settled');
    expect(nextSection.style['clipPath']).toBe('');
  });
});
