/**
 * site-runtime 单测的共享夹具。
 *
 * 只造「渲染器需要的事实」，不复刻 compose 的推导：页面模板（`Page`）与渲染视图
 * （`Composed*`）分开给，测试才分得清「版式丢内容」与「数据本来就空」。
 */

import type {
  AssetArtifactFile,
  ComposedCatalogEntry,
  ComposedImage,
  ComposedModuleData,
  ComposedPage,
  ComposedSite,
  Module,
  Page,
  SiteManifestSkeleton,
} from '../../../packages/core-schema/src/index.js';
import { pageArtifactPath } from '../../../packages/core-schema/src/index.js';
import type { RenderContext } from '../../../packages/site-runtime/src/index.js';
import type {
  TemplateBundle,
  TemplateManifest,
  TemplateStyle,
} from '../../../packages/templates/src/index.js';

/** 测试用摘要：形状是 64 位十六进制（`build-output.md` §3）。 */
export const HASH = 'a'.repeat(64);

/** 测试用语言。 */
export const LOCALE = 'zh-CN';

/** 一张图的一个档位（`assets/<sha256 前 12 位>-<w>.webp`，§7）。 */
export function imageFile(
  w: number,
  format: AssetArtifactFile['format'] = 'webp',
): AssetArtifactFile {
  return {
    path: `assets/${HASH.slice(0, 12)}-${String(w)}.${format}`,
    w,
    format,
    bytes: 1024 * w,
    sha256: HASH,
  };
}

/** 一张图的渲染视图；默认两档 480 / 960。 */
export function composedImage(overrides: Partial<ComposedImage> = {}): ComposedImage {
  return {
    assetId: 'asset-snow',
    sha256: HASH,
    width: 1440,
    height: 960,
    alt: '雪地里的脚印',
    files: [imageFile(480), imageFile(960)],
    ...overrides,
  };
}

/** 一个目录项；默认目标存在。 */
export function catalogEntry(overrides: Partial<ComposedCatalogEntry> = {}): ComposedCatalogEntry {
  return {
    title: '雪线',
    intro: '十张雪地',
    showCount: true,
    count: 10,
    targetAddress: 'gallery',
    targetPath: 'gallery/index.html',
    image: composedImage(),
    ...overrides,
  };
}

/** 一个 catalog 模块。 */
export function catalogModule(): Module {
  return {
    type: 'catalog',
    entries: [
      {
        title: '雪线',
        intro: '十张雪地',
        imageAssetId: 'asset-snow',
        target: { kind: 'page', pageId: 'p-gallery' },
        showCount: true,
      },
    ],
  };
}

/** 一个 section 模块。 */
export function sectionModule(title = '关于'): Module {
  return {
    type: 'section',
    title,
    intro: { [LOCALE]: '在北方拍雪' },
    source: { mode: 'fixed', workIds: [] },
  };
}

/** 一个 gallery 模块。 */
export function galleryModule(title = '作品'): Module {
  return { type: 'gallery', title, source: { mode: 'fixed', workIds: [] } };
}

/** 页面模板（`Page`），与 `ComposedPage` 分开造。 */
export function pageOf(overrides: Partial<Page> = {}): Page {
  return {
    id: 'p-home',
    kind: 'home',
    parentId: null,
    title: '首页',
    intro: { [LOCALE]: '雪与山' },
    modules: [],
    inNavigation: true,
    order: 0,
    withdrawn: false,
    ...overrides,
  };
}

/** 一页的渲染视图；默认 home、一个 catalog、一条 hreflang。 */
export function composedPage(overrides: Partial<ComposedPage> = {}): ComposedPage {
  const module = catalogModule();
  const moduleData: ComposedModuleData[] = [
    { type: 'catalog', entries: [catalogEntry()], works: [] },
  ];
  return {
    id: 'page-home',
    kind: 'page',
    address: 'index',
    path: 'index.html',
    title: '首页',
    locale: LOCALE,
    sourceLocale: LOCALE,
    indexable: true,
    layout: 'home',
    page: pageOf(),
    work: null,
    modules: [module],
    moduleData,
    hreflang: [{ locale: LOCALE, address: 'index' }],
    movedFrom: null,
    movedTo: null,
    inputs: [],
    inputDigest: HASH,
    blocking: [],
    ...overrides,
  };
}

/** 骨架 manifest（D-073：无 builtAt / warnings，pages 无 bytes / sha256）。 */
export function skeletonManifest(
  overrides: Partial<SiteManifestSkeleton> = {},
): SiteManifestSkeleton {
  return {
    schemaVersion: 1,
    toolVersion: '0.0.0-test',
    renderContractVersion: 1,
    buildId: 'build-1',
    locale: LOCALE,
    sourceLocale: LOCALE,
    preset: 'editorial-black',
    presetDigest: HASH,
    site: { name: '山雪', author: '沈见山', basePath: '' },
    pages: [],
    assets: [],
    sourceFingerprints: {
      content: HASH,
      project: HASH,
      templates: HASH,
      renderer: HASH,
      assets: HASH,
    },
    inputCounts: { works: 0, assets: 1, pages: 1, collections: 0 },
    ...overrides,
  };
}

/** 站点视图；默认一页 home + about。 */
export function composedSite(
  pages: ComposedPage[] = [composedPage()],
  overrides: Partial<ComposedSite> = {},
): ComposedSite {
  return {
    locale: LOCALE,
    sourceLocale: LOCALE,
    preset: 'editorial-black',
    basePath: '',
    pages,
    navigation: pages.map((page, order) => ({
      pageId: page.id,
      label: { [LOCALE]: page.title },
      order,
      path: pageArtifactPath(page.address),
    })),
    assets: [],
    manifest: skeletonManifest({ pages: pages.map(toSkeletonPage) }),
    blocking: [],
    warnings: [],
    ...overrides,
  };
}

/** `ComposedPage` → 骨架页（manifest.pages 用）。 */
function toSkeletonPage(page: ComposedPage): SiteManifestSkeleton['pages'][number] {
  return {
    id: page.id,
    kind: page.kind,
    path: page.path,
    address: page.address,
    title: page.title,
    inputDigest: page.inputDigest,
    inputs: page.inputs,
    indexable: page.indexable,
    hreflang: page.hreflang,
  };
}

/** 渲染上下文；`tokenNames` 默认覆盖内置预设用到的几个变量。 */
export function renderContext(overrides: Partial<RenderContext> = {}): RenderContext {
  return {
    locale: LOCALE,
    sourceLocale: LOCALE,
    basePath: '',
    manifestDigest: HASH,
    tokenNames: ['--canvas', '--ink', '--radius', '--gold'],
    ...overrides,
  };
}

/** 模板 manifest；默认五个版式与 §6.1 的十个插槽都齐。 */
export function templateManifest(overrides: Partial<TemplateManifest> = {}): TemplateManifest {
  return {
    templateId: 'test-preset',
    version: '1.0.0',
    contractVersion: 1,
    name: { [LOCALE]: '测试预设' },
    slots: [
      { name: 'site.header', accepts: [], required: true },
      { name: 'site.nav', accepts: [], required: false },
      { name: 'page.hero', accepts: [], required: false },
      { name: 'page.body', accepts: ['catalog', 'section', 'gallery'], required: true },
      { name: 'page.aside', accepts: ['catalog'], required: false },
      { name: 'page.footer', accepts: [], required: true },
      { name: 'detail.meta', accepts: [], required: true },
      { name: 'detail.gallery', accepts: [], required: true },
      { name: 'list.item', accepts: [], required: false },
      { name: 'list.empty', accepts: [], required: false },
    ],
    layouts: {
      home: ['site.header', 'page.hero', 'page.body', 'page.footer'],
      about: ['site.header', 'page.body', 'page.footer'],
      gallery: ['site.header', 'page.aside', 'page.body', 'page.footer'],
      'detail-preset': ['site.header', 'detail.meta', 'detail.gallery', 'page.footer'],
      custom: ['site.header', 'page.body', 'page.footer'],
    },
    tokens: { allowed: [], defaults: { '--radius': '0px' } },
    styles: ['styles/base.css'],
    ...overrides,
  };
}

/** 一个内存里的 TemplateBundle，默认一份最小样式。 */
export function templateBundle(overrides: Partial<TemplateBundle> = {}): TemplateBundle {
  const styles: TemplateStyle[] = [
    { path: 'styles/base.css', text: '.tpl-canvas {\n  color: var(--ink);\n}\n' },
  ];
  return {
    dir: 'tests/.tmp/site-runtime/virtual',
    manifest: templateManifest(),
    styles,
    assets: [],
    ...overrides,
  };
}
