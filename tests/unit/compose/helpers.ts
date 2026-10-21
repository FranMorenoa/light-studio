/**
 * `tests/unit/compose` 的共用夹具（docs/dev/testing.md §3.1：无网络、无真实 Git、≤2s）。
 *
 * 数据形状全部来自 `core-schema`，测试只组装、不重定义契约；哈希一律用 `media` 的
 * `sha256Hex` 注入，避免测试自己实现第二份摘要口径。
 */
import type {
  Asset,
  AssetArtifactFile,
  CatalogEntry,
  Collection,
  ComposeInput,
  GallerySource,
  Module,
  Page,
  Project,
  ScopedSourceFile,
  Work,
} from '../../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';

const ENCODER = new TextEncoder();

/** 测试里所有 ulid 共用的前缀（时间有序、26 字符，符合 `zId`）。 */
const PREFIX = '01ARZ3NDEKTSV4RRFFQ69G5F';

/** 固定 id：都通过 `zId` 的 26 字符 ULID 正则。 */
export const IDS = {
  assetA: `${PREFIX}AV`,
  assetB: `${PREFIX}AW`,
  assetC: `${PREFIX}B2`,
  assetD: `${PREFIX}B3`,
  workSingle: `${PREFIX}AX`,
  workSeries: `${PREFIX}AY`,
  workWithdrawn: `${PREFIX}B4`,
  pageHome: `${PREFIX}AZ`,
  pageGallery: `${PREFIX}B0`,
  pageCollection: `${PREFIX}B1`,
  pageAbout: `${PREFIX}B5`,
  pageWithdrawn: `${PREFIX}B6`,
  pageDraft: `${PREFIX}B7`,
  collectionRoot: `${PREFIX}B8`,
  collectionChild: `${PREFIX}B9`,
  collectionDraft: `${PREFIX}BA`,
  buildId: `${PREFIX}C0`,
} as const;

export const utf8 = (text: string): Uint8Array => ENCODER.encode(text);
export const digestOf = (text: string): string => sha256Hex(utf8(text));

export function makeAsset(id: string, title: string, width = 4000, height = 3000): Asset {
  const sha256 = digestOf(`asset:${id}`);
  return {
    id,
    sha256,
    bytes: 1234,
    mime: 'image/jpeg',
    width,
    height,
    originalPath: `assets/originals/${sha256.slice(0, 12)}.jpg`,
    importedAt: '2026-10-18T00:00:00.000Z',
    title,
    text: { zh: title, en: title },
    exif: null,
    params: [],
  };
}

export function makeSingleWork(
  id: string,
  assetId: string,
  title = '单图作品',
  withdrawn = false,
): Work {
  return {
    id,
    kind: 'single',
    title,
    text: { zh: title },
    customFields: [],
    createdAt: '2026-10-18T00:00:00.000Z',
    withdrawn,
    assetId,
  };
}

export function makeSeriesWork(
  id: string,
  members: string[],
  coverAssetId: string | null,
  title = '组照作品',
  withdrawn = false,
): Work {
  return {
    id,
    kind: 'series',
    title,
    text: { zh: title },
    customFields: [],
    createdAt: '2026-10-18T00:00:00.000Z',
    withdrawn,
    members,
    coverAssetId,
    sceneNotes: {},
  };
}

export function makeCollection(
  id: string,
  parentId: string | null,
  workIds: string[],
  name = '合集',
  withdrawn = false,
): Collection {
  return { id, parentId, name, order: 0, workIds, withdrawn };
}

export function makePage(
  id: string,
  kind: Page['kind'],
  title: string,
  modules: Module[] = [],
  withdrawn = false,
): Page {
  return {
    id,
    kind,
    parentId: null,
    title,
    intro: { zh: title },
    modules,
    inNavigation: false,
    order: 0,
    withdrawn,
  };
}

export function catalogEntry(overrides: Partial<CatalogEntry> = {}): CatalogEntry {
  return {
    title: '目录项',
    intro: '',
    imageAssetId: null,
    target: { kind: 'missing' },
    showCount: false,
    ...overrides,
  };
}

export function catalogModule(entries: CatalogEntry[]): Module {
  return { type: 'catalog', entries };
}

export function follow(collectionId: string, includeDescendants = true): GallerySource {
  return { mode: 'follow', collectionId, includeDescendants };
}

export function sectionModule(collectionId: string, includeDescendants = true): Module {
  return {
    type: 'section',
    title: '章节',
    intro: { zh: '章节说明' },
    source: follow(collectionId, includeDescendants),
  };
}

export function galleryModule(collectionId: string, includeDescendants = true): Module {
  return { type: 'gallery', title: '展列', source: follow(collectionId, includeDescendants) };
}

export function fixedGallery(workIds: string[], type: 'gallery' | 'section' = 'gallery'): Module {
  const source: GallerySource = { mode: 'fixed', workIds };
  return type === 'section'
    ? { type: 'section', title: '章节', intro: { zh: '章节说明' }, source }
    : { type: 'gallery', title: '展列', source };
}

export function makeProject(): Project {
  return {
    schemaVersion: 1,
    site: {
      name: '南方见',
      author: '测试作者',
      sourceLocale: 'zh',
      locales: ['en', 'zh'],
      preset: 'editorial-black',
      favicon: null,
      footer: { zh: '页脚' },
      basePath: '',
    },
    settings: { params: { enabled: false } },
    navigation: [],
    addresses: {
      zh: {
        [IDS.pageHome]: 'index',
        [IDS.pageGallery]: 'gallery',
        [IDS.pageAbout]: 'about',
        [IDS.pageWithdrawn]: 'draft',
        [IDS.workSingle]: 'photo-one',
        [IDS.workSeries]: 'photo-two',
      },
      en: {
        [IDS.pageHome]: 'index',
        [IDS.pageGallery]: 'gallery-en',
      },
    },
  };
}

export function defaultAssets(): Asset[] {
  return [
    makeAsset(IDS.assetA, '海边'),
    makeAsset(IDS.assetB, '山'),
    makeAsset(IDS.assetC, '未被引用'),
    makeAsset(IDS.assetD, '撤下作品'),
  ];
}

export function defaultWorks(): Work[] {
  return [
    makeSingleWork(IDS.workSingle, IDS.assetA),
    makeSeriesWork(IDS.workSeries, [IDS.assetA, IDS.assetB], IDS.assetB),
    makeSingleWork(IDS.workWithdrawn, IDS.assetD, '撤下作品'),
  ];
}

export function defaultCollections(): Collection[] {
  return [
    makeCollection(IDS.collectionRoot, null, [IDS.workSingle]),
    makeCollection(IDS.collectionChild, IDS.collectionRoot, [IDS.workSeries]),
    makeCollection(IDS.collectionDraft, null, [IDS.workWithdrawn]),
  ];
}

export function defaultPages(): Page[] {
  return [
    makePage(IDS.pageHome, 'home', '首页', [
      catalogModule([
        catalogEntry({
          title: '作品',
          imageAssetId: IDS.assetA,
          target: { kind: 'page', pageId: IDS.pageGallery },
          showCount: true,
        }),
      ]),
      sectionModule(IDS.collectionRoot),
    ]),
    makePage(IDS.pageGallery, 'gallery', '展列', [fixedGallery([IDS.workSeries])]),
    makePage(IDS.pageAbout, 'about', '关于', [fixedGallery([IDS.workSingle])]),
    makePage(
      IDS.pageWithdrawn,
      'custom',
      '撤下',
      [sectionModule(IDS.collectionDraft, false)],
      true,
    ),
    makePage(IDS.pageDraft, 'custom', '草稿', [fixedGallery([IDS.workSingle])]),
  ];
}

/** 一页的派生图档位；`w` 升序由 compose 保证，测试只给一条。 */
export function makeAssetFile(assetId: string, w = 480): AssetArtifactFile {
  // 入参是**项目里**的派生图路径（`project-layout.md` §5：`assets/public/<sha>/<w>.webp`）；
  // 产物路径由 compose 换成 `assets/<sha12>-<w>.<ext>`（D-099）。
  return {
    path: `assets/public/${digestOf(assetId)}/${String(w)}.webp`,
    w,
    format: 'webp',
    bytes: 2048,
    sha256: digestOf(`variant:${assetId}:${String(w)}`),
  };
}

export const TEMPLATE_FILES = [
  'templates/default/template.json',
  'templates/default/styles/site.css',
];

export function makeSourceFiles(
  pages: readonly Page[],
  works: readonly Work[],
  assets: readonly Asset[],
): ScopedSourceFile[] {
  const entries: { path: string; scope: ScopedSourceFile['scope'] }[] = [
    { path: 'project.json', scope: 'project' },
    { path: 'content/assets.json', scope: 'content' },
    { path: 'content/collections.json', scope: 'content' },
  ];
  for (const page of pages) {
    entries.push({ path: `content/pages/${page.id}.md`, scope: 'content' });
  }
  for (const work of works) {
    entries.push({ path: `content/works/${work.id}.md`, scope: 'content' });
  }
  for (const asset of assets) {
    entries.push({ path: asset.originalPath, scope: 'assets' });
  }
  for (const path of TEMPLATE_FILES) {
    entries.push({ path, scope: 'templates' });
  }
  return entries.map((entry) => ({ ...entry, sha256: digestOf(entry.path) }));
}

export interface ComposeFixture {
  readonly project: Project;
  readonly pages: Page[];
  readonly works: Work[];
  readonly collections: Collection[];
  readonly assets: Asset[];
}

export const defaultFixture = (): ComposeFixture => ({
  project: makeProject(),
  pages: defaultPages(),
  works: defaultWorks(),
  collections: defaultCollections(),
  assets: defaultAssets(),
});

export interface ComposeInputOptions extends Partial<ComposeFixture> {
  readonly locale?: string;
  readonly prevManifest?: ComposeInput['prevManifest'];
  readonly exclude?: ComposeInput['exclude'];
  readonly deletedPages?: ComposeInput['deletedPages'];
  readonly deletedWorks?: ComposeInput['deletedWorks'];
}

/** 组一份完整输入；模板束不进 `ComposeInput`——模板兼容性由编排层校验（ADR-0017 / D-074）。 */
export function makeComposeInput(options: ComposeInputOptions = {}): ComposeInput {
  const fixture = defaultFixture();
  const project = options.project ?? fixture.project;
  const pages = options.pages ?? fixture.pages;
  const works = options.works ?? fixture.works;
  const collections = options.collections ?? fixture.collections;
  const assets = options.assets ?? fixture.assets;
  return {
    project,
    pages,
    works,
    collections,
    assets,
    locale: options.locale ?? 'zh',
    buildId: IDS.buildId,
    toolVersion: 'tool',
    renderContractVersion: 1,
    sourceFiles: makeSourceFiles(pages, works, assets),
    assetFiles: {
      [IDS.assetA]: [makeAssetFile(IDS.assetA, 480)],
      [IDS.assetB]: [makeAssetFile(IDS.assetB, 960)],
    },
    ...(options.prevManifest === undefined ? {} : { prevManifest: options.prevManifest }),
    ...(options.exclude === undefined ? {} : { exclude: options.exclude }),
    ...(options.deletedPages === undefined ? {} : { deletedPages: options.deletedPages }),
    ...(options.deletedWorks === undefined ? {} : { deletedWorks: options.deletedWorks }),
    sha256Hex,
  };
}
