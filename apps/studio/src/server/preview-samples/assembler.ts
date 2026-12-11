import type {
  Binding,
  BlockContentRequirement,
  BlockInputContract,
  BlockResourceView,
  BlockSourceSnapshot,
  DesignBlockInstance,
  LinkRole,
  PageKind,
  PageV2,
  Params,
  ProjectBlockInstance,
  ProjectV2,
  SiteButtonKitId,
  SiteTheme,
  StyleFamilyReference,
  Work,
} from '@psb/core-schema';

import {
  PREVIEW_BLOCK_INSTANCE_ID,
  PREVIEW_LOCALES,
  PREVIEW_PAGE_IDS,
  loadPreviewSamplePack,
  localizedSiteCopy,
  resolvePreviewLocale,
  sampleTextForInput,
  type PreviewLocale,
  type PreviewMediaFile,
  type PreviewSampleAspect,
  type PreviewSamplePack,
} from './catalog.js';

export type PreviewTone = 'dark' | 'light';

export interface PreviewBlockTarget {
  readonly origin?: 'official' | 'project' | undefined;
  readonly blockId: string;
  readonly blockVersion: string;
  readonly variantId: string;
  readonly styleFamilyId: string;
  readonly familyVersion: string;
  readonly familyDigest?: string | undefined;
  readonly digest: string;
  readonly pageKinds: readonly PageKind[];
  readonly inputs: readonly BlockInputContract[];
  readonly contentRequirements: Readonly<Record<string, BlockContentRequirement>>;
}

export interface PreviewManifestVariantLike {
  readonly id: string;
  readonly contentRequirements?: Readonly<Record<string, BlockContentRequirement>> | undefined;
}

export interface PreviewManifestLike {
  readonly id: string;
  readonly version: string;
  readonly styleFamilyId: string;
  readonly familyVersion: string;
  readonly digest: string;
  readonly pageKinds: readonly PageKind[];
  readonly inputs: readonly BlockInputContract[];
  readonly variants: readonly PreviewManifestVariantLike[];
}

export interface AssembleBlockPreviewOptions {
  readonly locale?: string | undefined;
  readonly tone?: PreviewTone | undefined;
  readonly theme?: Partial<SiteTheme> | undefined;
  readonly buttonKit?: SiteButtonKitId | undefined;
  readonly params?: Params | undefined;
  readonly basePath?: string | undefined;
  readonly resource?: BlockResourceView | undefined;
  readonly toolVersion?: string | undefined;
  readonly renderContractVersion?: number | undefined;
}

export interface AssembledBlockPreview {
  readonly snapshot: BlockSourceSnapshot;
  readonly page: PageV2;
  readonly instance: DesignBlockInstance | ProjectBlockInstance;
  readonly locale: PreviewLocale;
  readonly tone: PreviewTone;
  readonly currentWorkId?: string | undefined;
  readonly mediaFiles: ReadonlyMap<string, PreviewMediaFile>;
}

const ZERO_DIGEST = '0'.repeat(64);
const PAGE_KIND_PRIORITY: readonly PageKind[] = [
  'home',
  'gallery',
  'about',
  'custom',
  'detail-preset',
];
const CURRENT_WORK_ALLOWED_FIELDS = new Set(['title', 'text', 'customFields', 'cover', 'members']);
type CurrentWorkField = 'title' | 'text' | 'customFields' | 'cover' | 'members';

export function previewTargetFromManifest(
  manifest: PreviewManifestLike,
  variantId?: string,
  familyDigest?: string,
): PreviewBlockTarget {
  const variant =
    (variantId !== undefined
      ? manifest.variants.find((candidate) => candidate.id === variantId)
      : manifest.variants[0]) ?? manifest.variants[0];
  if (variant === undefined) {
    throw new Error(`Block manifest "${manifest.id}" declares no variants`);
  }
  return {
    origin: 'official',
    blockId: manifest.id,
    blockVersion: manifest.version,
    variantId: variant.id,
    styleFamilyId: manifest.styleFamilyId,
    familyVersion: manifest.familyVersion,
    ...(familyDigest === undefined ? {} : { familyDigest }),
    digest: manifest.digest,
    pageKinds: manifest.pageKinds,
    inputs: manifest.inputs,
    contentRequirements: variant.contentRequirements ?? {},
  };
}

function isBlockResourceView(target: PreviewBlockTarget): target is BlockResourceView {
  return (
    'resolveParams' in target &&
    typeof (target as Partial<BlockResourceView>).resolveParams === 'function'
  );
}

function resolveDesiredCount(
  req: BlockContentRequirement | undefined,
  defaultPreferred: number,
  poolSize: number,
): number {
  const min = req?.minItems ?? 0;
  const max = req?.maxItems;
  let desired: number;
  if (req?.requiresPairedCompare === true) {
    desired = Math.max(2, min);
  } else if (req?.preferredItems !== undefined) {
    desired = req.preferredItems;
  } else if (req?.recommendedRange !== undefined) {
    desired = Math.max(min, Math.min(defaultPreferred, req.recommendedRange[1]));
  } else {
    desired = Math.max(min, defaultPreferred);
  }
  if (desired === 0 && (max === undefined || max > 0)) {
    desired = Math.min(defaultPreferred, max ?? defaultPreferred);
  }
  if (desired < min) {
    desired = min;
  }
  if (max !== undefined && desired > max) {
    desired = max;
  }
  return Math.max(0, Math.min(desired, poolSize));
}

function inferAssetAspect(
  inputName: string,
  req: BlockContentRequirement | undefined,
): PreviewSampleAspect | 'any' {
  if (req?.requiresPairedCompare === true) return 'compare';
  if (req?.preferredAspect !== undefined && req.preferredAspect !== 'any') {
    return req.preferredAspect;
  }
  if (inputName === 'portrait' || inputName === 'avatar') return 'portrait';
  if (inputName === 'qr' || inputName === 'qrcodes') return 'square';
  return 'any';
}

function pickOrderedIds(
  preferredIds: readonly string[],
  fallbackIds: readonly string[],
  count: number,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const id of preferredIds) {
    if (result.length >= count) break;
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  for (const id of fallbackIds) {
    if (result.length >= count) break;
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function selectWorksForInput(
  pack: PreviewSamplePack,
  req: BlockContentRequirement | undefined,
  count: number,
): string[] {
  const primaryIds = pack.singleWorks.slice(0, 8).map((work) => work.id);
  const allIds = pack.singleWorks.map((work) => work.id);
  if (req?.requiresPairedCompare === true) {
    return pickOrderedIds(pack.worksByAspect.compare.slice(0, 2), allIds, count);
  }
  const aspect = req?.preferredAspect;
  if (aspect === 'landscape') {
    return pickOrderedIds(
      [
        ...pack.worksByAspect.landscape.slice(0, 2),
        ...pack.worksByAspect.compare.slice(0, 2),
        ...pack.worksByAspect.wide.slice(0, 1),
        ...primaryIds,
      ],
      allIds,
      count,
    );
  }
  if (aspect === 'portrait') {
    return pickOrderedIds(
      [...pack.worksByAspect.portrait.slice(0, 2), ...primaryIds],
      allIds,
      count,
    );
  }
  if (aspect === 'wide') {
    return pickOrderedIds(
      [
        ...pack.worksByAspect.wide.slice(0, 1),
        ...pack.worksByAspect.compare.slice(0, 2),
        ...pack.worksByAspect.landscape.slice(0, 2),
        ...primaryIds,
      ],
      allIds,
      count,
    );
  }
  if (aspect === 'square') {
    return pickOrderedIds([...pack.worksByAspect.square.slice(0, 1), ...primaryIds], allIds, count);
  }
  return allIds.slice(0, count);
}

function selectAssetsForInput(
  pack: PreviewSamplePack,
  inputName: string,
  req: BlockContentRequirement | undefined,
  count: number,
): string[] {
  const allIds = pack.assets.map((asset) => asset.id);
  const aspect = inferAssetAspect(inputName, req);
  if (aspect === 'any') {
    return allIds.slice(0, count);
  }
  if (aspect === 'landscape') {
    return pickOrderedIds(
      [...pack.assetsByAspect.landscape, ...pack.assetsByAspect.compare],
      allIds,
      count,
    );
  }
  if (aspect === 'wide') {
    return pickOrderedIds(
      [...pack.assetsByAspect.wide, ...pack.assetsByAspect.landscape],
      allIds,
      count,
    );
  }
  return pickOrderedIds(pack.assetsByAspect[aspect], allIds, count);
}

function selectCollectionForInput(
  pack: PreviewSamplePack,
  req: BlockContentRequirement | undefined,
  count: number,
): string {
  if (req?.requiresPairedCompare === true) {
    return pack.collectionIds.compare;
  }
  const aspect = req?.preferredAspect;
  if (
    aspect === 'landscape' &&
    pack.worksByAspect.landscape.length + pack.worksByAspect.compare.length >= count
  ) {
    return pack.collectionIds.landscape;
  }
  if (aspect === 'portrait' && pack.worksByAspect.portrait.length >= count) {
    return pack.collectionIds.portrait;
  }
  if (
    aspect === 'wide' &&
    pack.worksByAspect.wide.length + pack.worksByAspect.landscape.length >= count
  ) {
    return pack.collectionIds.wide;
  }
  if (
    aspect === 'square' &&
    pack.worksByAspect.square.length + pack.worksByAspect.landscape.length >= count
  ) {
    return pack.collectionIds.square;
  }
  return pack.collectionIds.all;
}

function buildLocalizedTextRecord(
  inputName: string,
  richText?: boolean,
): Record<PreviewLocale, string> {
  return {
    'zh-CN': sampleTextForInput(inputName, 'zh-CN', {
      ...(richText === undefined ? {} : { richText }),
    }),
    'zh-TW': sampleTextForInput(inputName, 'zh-TW', {
      ...(richText === undefined ? {} : { richText }),
    }),
    en: sampleTextForInput(inputName, 'en', { ...(richText === undefined ? {} : { richText }) }),
    ja: sampleTextForInput(inputName, 'ja', { ...(richText === undefined ? {} : { richText }) }),
  };
}

function buildLinksBinding(count: number): Binding {
  const linkTargets: readonly { readonly pageId: string; readonly role: LinkRole }[] = [
    { pageId: PREVIEW_PAGE_IDS.gallery, role: 'primary' },
    { pageId: PREVIEW_PAGE_IDS.about, role: 'secondary' },
    { pageId: PREVIEW_PAGE_IDS.archive, role: 'link' },
    { pageId: PREVIEW_PAGE_IDS.home, role: 'link' },
  ];
  const entries = [];
  for (let index = 0; index < count; index += 1) {
    const slot = linkTargets[index % linkTargets.length]!;
    const labelIndex = index % 4;
    const label: Record<string, string> = {};
    for (const loc of PREVIEW_LOCALES) {
      const labels = localizedSiteCopy(loc).linkLabels;
      label[loc] = labels[labelIndex] ?? labels[0]!;
    }
    entries.push({
      label,
      role: slot.role,
      target: { type: 'page' as const, pageId: slot.pageId },
    });
  }
  return { type: 'links', entries };
}

function choosePageKind(target: PreviewBlockTarget): PageKind {
  const hasContextInput = target.inputs.some((input) => input.type === 'context');
  if (hasContextInput && target.pageKinds.includes('detail-preset')) {
    return 'detail-preset';
  }
  for (const preferred of PAGE_KIND_PRIORITY) {
    if (target.pageKinds.includes(preferred)) {
      return preferred;
    }
  }
  return target.pageKinds[0] ?? 'home';
}

function buildTheme(
  styleFamilyId: string,
  tone: PreviewTone,
  overrides?: Partial<SiteTheme>,
  buttonKit?: SiteButtonKitId,
): SiteTheme {
  const isSoftMinimal = styleFamilyId === 'soft-minimal';
  const base: SiteTheme = {
    palette: tone === 'light' ? (isSoftMinimal ? 'pure' : 'paper') : 'darkroom',
    fontPair: isSoftMinimal ? 'sans-modern' : 'serif-editorial',
    radiusTier: isSoftMinimal ? 'soft' : 'sharp',
    buttonKit: isSoftMinimal ? 'editorial-pill' : 'minimal-rail',
    scalePreset: 'standard',
  };
  return {
    ...base,
    ...overrides,
    ...(buttonKit === undefined ? {} : { buttonKit }),
  };
}

/**
 * 为任意官方或项目自定义板块构造一份内存态完整预览快照（零写盘、零外网）。
 * 同时供给 Slice B1-3（`scripts/capture-block-thumbs.mjs`）与 Slice B1-4（Studio 实时预览路由）。
 */
export function assembleBlockPreviewSample(
  target: PreviewBlockTarget,
  options: AssembleBlockPreviewOptions = {},
): AssembledBlockPreview {
  const pack = loadPreviewSamplePack();
  const locale = resolvePreviewLocale(options.locale);
  const tone: PreviewTone = options.tone ?? 'dark';
  const siteCopy = localizedSiteCopy(locale);
  const pageKind = choosePageKind(target);
  const hasContextInput = target.inputs.some((input) => input.type === 'context');

  const resolvedResource = options.resource ?? (isBlockResourceView(target) ? target : undefined);
  const effectiveFamilyDigest =
    resolvedResource?.familyDigest ?? target.familyDigest ?? ZERO_DIGEST;

  const familyReference: StyleFamilyReference = {
    id: target.styleFamilyId,
    version: target.familyVersion,
    digest: effectiveFamilyDigest,
  };

  let detailWork: Work = pack.detailSeriesWork;
  const bindings: Record<string, Binding> = {};

  for (const contract of target.inputs) {
    const req = target.contentRequirements[contract.name];
    switch (contract.type) {
      case 'works': {
        const count = resolveDesiredCount(req, 6, pack.singleWorks.length);
        const workIds = selectWorksForInput(pack, req, count);
        bindings[contract.name] = {
          type: 'works',
          workIds,
          ...(contract.expand === undefined ? {} : { expand: contract.expand }),
        };
        break;
      }
      case 'collection': {
        const count = resolveDesiredCount(req, 6, pack.singleWorks.length);
        const collectionId = selectCollectionForInput(pack, req, count);
        bindings[contract.name] = {
          type: 'collection',
          collectionId,
          includeDescendants: false,
          selection: 'all',
          ...(contract.expand === undefined ? {} : { expand: contract.expand }),
          ...(req?.requiresExifDate === true ? { sortBy: 'captured-desc' as const } : {}),
          limit: count,
        };
        break;
      }
      case 'assets': {
        const count = resolveDesiredCount(req, 1, pack.assets.length);
        const assetIds = selectAssetsForInput(pack, contract.name, req, count);
        bindings[contract.name] = {
          type: 'assets',
          assetIds,
        };
        break;
      }
      case 'text': {
        bindings[contract.name] = {
          type: 'text',
          value: buildLocalizedTextRecord(contract.name, contract.richText),
          ...(contract.richText === true ? { format: 'rich' as const } : {}),
        };
        break;
      }
      case 'links': {
        const count = resolveDesiredCount(req, 2, 4);
        bindings[contract.name] = buildLinksBinding(count);
        break;
      }
      case 'context': {
        const requestedFields = (contract.fields ?? ['title', 'text', 'members']).filter(
          (field): field is CurrentWorkField => CURRENT_WORK_ALLOWED_FIELDS.has(field),
        );
        const fields: CurrentWorkField[] =
          requestedFields.length > 0 ? requestedFields : ['title', 'text', 'members'];
        if (
          contract.expand !== undefined &&
          fields.length === 1 &&
          req?.maxItems !== undefined &&
          detailWork.kind === 'series' &&
          detailWork.members.length > req.maxItems
        ) {
          detailWork = {
            ...detailWork,
            members: detailWork.members.slice(0, Math.max(1, req.maxItems)),
          };
        }
        bindings[contract.name] = {
          type: 'current-work',
          fields,
        };
        break;
      }
    }
  }

  const instance: DesignBlockInstance | ProjectBlockInstance =
    target.origin === 'project'
      ? {
          source: 'project',
          instanceId: PREVIEW_BLOCK_INSTANCE_ID,
          blockId: target.blockId,
          blockVersion: target.blockVersion,
          variantId: target.variantId,
          params: options.params ?? {},
          bindings,
        }
      : {
          source: 'design',
          instanceId: PREVIEW_BLOCK_INSTANCE_ID,
          family: familyReference,
          blockId: target.blockId,
          blockVersion: target.blockVersion,
          variantId: target.variantId,
          params: options.params ?? {},
          bindings,
        };

  const pageTitle =
    pageKind === 'detail-preset'
      ? siteCopy.pageTitles.detail
      : pageKind === 'about'
        ? siteCopy.pageTitles.about
        : pageKind === 'gallery'
          ? siteCopy.pageTitles.gallery
          : siteCopy.pageTitles.home;

  const targetPage: PageV2 = {
    id: PREVIEW_PAGE_IDS.target,
    kind: pageKind,
    parentId: null,
    title: pageTitle,
    intro: {
      'zh-CN': localizedSiteCopy('zh-CN').pageTitles.home,
      'zh-TW': localizedSiteCopy('zh-TW').pageTitles.home,
      en: localizedSiteCopy('en').pageTitles.home,
      ja: localizedSiteCopy('ja').pageTitles.home,
    },
    inNavigation: pageKind !== 'detail-preset',
    order: 0,
    withdrawn: false,
    layout: {
      mode: 'blocks',
      blocks: [instance],
      chrome: { navigation: 'auto', footer: 'auto' },
      pageHeading: 'hide',
    },
  };

  const auxiliaryPages: PageV2[] = [
    {
      id: PREVIEW_PAGE_IDS.gallery,
      kind: 'gallery',
      parentId: null,
      title: siteCopy.pageTitles.gallery,
      intro: {},
      inNavigation: true,
      order: 1,
      withdrawn: false,
      layout: {
        mode: 'blocks',
        blocks: [],
        chrome: { navigation: 'auto', footer: 'auto' },
      },
    },
    {
      id: PREVIEW_PAGE_IDS.about,
      kind: 'about',
      parentId: null,
      title: siteCopy.pageTitles.about,
      intro: {},
      inNavigation: true,
      order: 2,
      withdrawn: false,
      layout: {
        mode: 'blocks',
        blocks: [],
        chrome: { navigation: 'auto', footer: 'auto' },
      },
    },
    {
      id: PREVIEW_PAGE_IDS.archive,
      kind: 'custom',
      parentId: null,
      title: siteCopy.pageTitles.archive,
      intro: {},
      inNavigation: true,
      order: 3,
      withdrawn: false,
      layout: {
        mode: 'blocks',
        blocks: [],
        chrome: { navigation: 'auto', footer: 'auto' },
      },
    },
    {
      id: PREVIEW_PAGE_IDS.home,
      kind: 'home',
      parentId: null,
      title: siteCopy.pageTitles.home,
      intro: {},
      inNavigation: false,
      order: 4,
      withdrawn: false,
      layout: {
        mode: 'blocks',
        blocks: [],
        chrome: { navigation: 'auto', footer: 'auto' },
      },
    },
  ];

  const works: readonly Work[] =
    detailWork === pack.detailSeriesWork ? pack.works : [...pack.singleWorks, detailWork];

  const addresses: Record<string, Record<string, string>> = {};
  for (const loc of PREVIEW_LOCALES) {
    const localeAddresses: Record<string, string> = {
      [PREVIEW_PAGE_IDS.target]: 'index',
      [PREVIEW_PAGE_IDS.gallery]: 'gallery',
      [PREVIEW_PAGE_IDS.about]: 'about',
      [PREVIEW_PAGE_IDS.archive]: 'archive',
      [PREVIEW_PAGE_IDS.home]: 'home-preview',
    };
    for (let i = 0; i < works.length; i += 1) {
      const work = works[i]!;
      localeAddresses[work.id] = `works/sample-${String(i + 1).padStart(2, '0')}`;
    }
    addresses[loc] = localeAddresses;
  }

  const project: ProjectV2 = {
    schemaVersion: 2,
    site: {
      name: siteCopy.siteName,
      author: siteCopy.author,
      sourceLocale: locale,
      locales: [...PREVIEW_LOCALES],
      styleFamily: target.origin === 'project' ? null : familyReference,
      favicon: null,
      footer: {
        'zh-CN': localizedSiteCopy('zh-CN').footer,
        'zh-TW': localizedSiteCopy('zh-TW').footer,
        en: localizedSiteCopy('en').footer,
        ja: localizedSiteCopy('ja').footer,
      },
      basePath: options.basePath ?? '',
      theme: buildTheme(target.styleFamilyId, tone, options.theme, options.buttonKit),
    },
    settings: {
      params: { enabled: true },
    },
    navigation: [
      {
        pageId: PREVIEW_PAGE_IDS.gallery,
        label: {
          'zh-CN': localizedSiteCopy('zh-CN').navLabels.gallery,
          'zh-TW': localizedSiteCopy('zh-TW').navLabels.gallery,
          en: localizedSiteCopy('en').navLabels.gallery,
          ja: localizedSiteCopy('ja').navLabels.gallery,
        },
        order: 0,
      },
      {
        pageId: PREVIEW_PAGE_IDS.about,
        label: {
          'zh-CN': localizedSiteCopy('zh-CN').navLabels.about,
          'zh-TW': localizedSiteCopy('zh-TW').navLabels.about,
          en: localizedSiteCopy('en').navLabels.about,
          ja: localizedSiteCopy('ja').navLabels.about,
        },
        order: 1,
      },
      {
        pageId: PREVIEW_PAGE_IDS.archive,
        label: {
          'zh-CN': localizedSiteCopy('zh-CN').navLabels.archive,
          'zh-TW': localizedSiteCopy('zh-TW').navLabels.archive,
          en: localizedSiteCopy('en').navLabels.archive,
          ja: localizedSiteCopy('ja').navLabels.archive,
        },
        order: 2,
      },
    ],
    addresses,
  };

  const snapshot: BlockSourceSnapshot = {
    project,
    pages: [targetPage, ...auxiliaryPages],
    works,
    collections: pack.collections,
    assets: pack.assets,
    resources: resolvedResource === undefined ? [] : [resolvedResource],
    assetFiles: pack.assetFiles,
    toolVersion: options.toolVersion ?? '0.0.0-preview',
    renderContractVersion: options.renderContractVersion ?? 4,
  };

  const currentWorkId = hasContextInput || pageKind === 'detail-preset' ? detailWork.id : undefined;

  return {
    snapshot,
    page: targetPage,
    instance,
    locale,
    tone,
    ...(currentWorkId === undefined ? {} : { currentWorkId }),
    mediaFiles: pack.mediaByPath,
  };
}
