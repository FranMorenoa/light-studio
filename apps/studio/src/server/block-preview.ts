/**
 * 单块实时预览 HTML 与内容寻址子资源只读通道（ADR-0099 / D-300）：
 * - `GET /api/blocks/preview/:familyId/:blockId/:version`
 * - `GET /api/blocks/preview-asset/:hash`
 *
 * 全程纯内存、零写盘、不取项目 `.lock`、零外网请求；`origin=official` 时无需打开用户项目即可服务。
 * 渲染复用 `packages/site-runtime` 的 `renderBlockPage({ purpose: 'review', runtimeVendors })`，
 * 保持严格 `script-src 'self'` 与零 `'unsafe-inline'` CSP。
 */
import { extname } from 'node:path';

import {
  BlockSlugSchema,
  ExactVersionSchema,
  SiteButtonKitIdSchema,
  type BlockResourceView,
  type SiteButtonKitId,
} from '@psb/core-schema';
import { sha256Hex } from '@psb/media';
import { createProjectBlocksReader } from '@psb/project-io';
import {
  blockResourceView,
  collectOfficialBlockIds,
  createBlockPageView,
  createBlockSourceSnapshot,
  createNodeResourceSource,
  loadBlock,
  loadProjectBlock,
  loadRuntimeVendors,
  loadStyleFamily,
  projectBlockResourceView,
  renderBlockPage,
  resolvePageBlocks,
  type BlockBundle,
  type BlockOutputFile,
  type BlockRenderBundle,
} from '@psb/skill-cli';

import type { BinaryResponse } from './http.js';
import {
  PREVIEW_LOCALES,
  assembleBlockPreviewSample,
  findPreviewMediaByPath,
  type PreviewLocale,
  type PreviewTone,
} from './preview-samples/index.js';
import type { StudioFailure } from './types.js';

export const PREVIEW_ASSET_BASE_PATH = '/api/blocks/preview-asset';
export const PREVIEW_ASSET_HASH_PATTERN = /^[a-f0-9][a-f0-9_-]*\.(?:css|mjs|js|webp|woff2)$/u;

const ASSET_CACHE_CONTROL = 'private, max-age=3600, immutable';
const DEFAULT_MAX_LRU_ENTRIES = 512;
const DEFAULT_MAX_LRU_BYTES = 32 * 1024 * 1024;

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

export interface StoredPreviewAsset {
  readonly bytes: Buffer;
  readonly contentType: string;
  readonly etag: string;
}

/**
 * 有界内存 LRU：按内容哈希存放单块实时预览生成的静态子资源（CSS / MJS / WebP / WOFF2 / three.js）。
 */
export class BlockPreviewAssetStore {
  private readonly entries = new Map<string, StoredPreviewAsset>();
  private totalBytes = 0;

  constructor(
    private readonly maxEntries = DEFAULT_MAX_LRU_ENTRIES,
    private readonly maxTotalBytes = DEFAULT_MAX_LRU_BYTES,
  ) {}

  set(key: string, value: StoredPreviewAsset): void {
    const existing = this.entries.get(key);
    if (existing !== undefined) {
      this.totalBytes -= existing.bytes.byteLength;
      this.entries.delete(key);
    }
    this.entries.set(key, value);
    this.totalBytes += value.bytes.byteLength;
    this.evictIfNeeded();
  }

  get(key: string): StoredPreviewAsset | undefined {
    const existing = this.entries.get(key);
    if (existing === undefined) {
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, existing);
    return existing;
  }

  get size(): number {
    return this.entries.size;
  }

  private evictIfNeeded(): void {
    while (this.entries.size > this.maxEntries || this.totalBytes > this.maxTotalBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      const oldest = this.entries.get(oldestKey);
      if (oldest !== undefined) {
        this.totalBytes -= oldest.bytes.byteLength;
      }
      this.entries.delete(oldestKey);
    }
  }
}

export interface RenderSingleBlockPreviewOptions {
  readonly familyId: string;
  readonly blockId: string;
  readonly version: string;
  readonly variant?: string | null | undefined;
  readonly tone?: string | null | undefined;
  readonly locale?: string | null | undefined;
  readonly buttonKit?: string | null | undefined;
  readonly origin?: string | null | undefined;
  readonly productionStyleFamilyRoots: readonly string[];
  readonly runtimeVendorRoots: readonly string[];
  readonly projectRoot: string | null;
  readonly assetStore: BlockPreviewAssetStore;
  readonly appVersion: string;
}

export type BlockPreviewHtmlResult =
  | { readonly ok: true; readonly html: string; readonly contentType: 'text/html; charset=utf-8' }
  | { readonly ok: false; readonly status: 400 | 404; readonly failure: StudioFailure };

export type BlockPreviewAssetResult =
  | { readonly ok: true; readonly value: BinaryResponse }
  | { readonly ok: false; readonly status: 404; readonly failure: StudioFailure };

function notFoundPreview(path: string): BlockPreviewHtmlResult {
  return {
    ok: false,
    status: 404,
    failure: {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path },
    },
  };
}

function badPreviewQuery(arg: string, expected: string, received: string): BlockPreviewHtmlResult {
  return {
    ok: false,
    status: 400,
    failure: {
      ok: false,
      errorKind: 'usage',
      usage: { arg, expected, received },
    },
  };
}

function parseTone(raw: string | null | undefined): PreviewTone | null {
  if (raw === undefined || raw === null || raw === '') return 'dark';
  if (raw === 'dark' || raw === 'light') return raw;
  return null;
}

function parseOrigin(raw: string | null | undefined): 'official' | 'project' | null {
  if (raw === undefined || raw === null || raw === '') return 'official';
  if (raw === 'official' || raw === 'project') return raw;
  return null;
}

function parseLocale(raw: string | null | undefined): PreviewLocale | null {
  if (raw === undefined || raw === null || raw === '') return 'zh-CN';
  if ((PREVIEW_LOCALES as readonly string[]).includes(raw)) {
    return raw as PreviewLocale;
  }
  return null;
}

function parseButtonKit(raw: string | null | undefined): SiteButtonKitId | null {
  if (raw === undefined || raw === null || raw === '') return 'minimal-rail';
  const parsed = SiteButtonKitIdSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function assetKeyFromRelativePath(relPath: string): string {
  return relPath.startsWith('assets/') ? relPath.slice('assets/'.length) : relPath;
}

function contentTypeForAssetKey(key: string): string {
  return CONTENT_TYPES[extname(key).toLowerCase()] ?? 'application/octet-stream';
}

function rewritePreviewAssetUrls(text: string): string {
  return text.replaceAll(`${PREVIEW_ASSET_BASE_PATH}/assets/`, `${PREVIEW_ASSET_BASE_PATH}/`);
}

interface LoadedPreviewBlock {
  readonly bundle: BlockBundle;
  readonly resource: BlockResourceView;
  readonly runtimeFiles: Readonly<Record<string, BlockOutputFile>>;
  readonly enhancement?: BlockRenderBundle['enhancement'];
}

async function loadTargetBlock(options: {
  readonly origin: 'official' | 'project';
  readonly familyId: string;
  readonly blockId: string;
  readonly version: string;
  readonly variantId?: string;
  readonly productionStyleFamilyRoots: readonly string[];
  readonly projectRoot: string | null;
}): Promise<LoadedPreviewBlock | null> {
  if (options.origin === 'project') {
    if (options.projectRoot === null) {
      return null;
    }
    const officialBlockIds = await collectOfficialBlockIds(options.productionStyleFamilyRoots);
    const reader = createProjectBlocksReader(options.projectRoot);
    const loaded = await loadProjectBlock(
      reader,
      {
        blockId: options.blockId,
        version: options.version,
        ...(options.variantId === undefined ? {} : { variantId: options.variantId }),
      },
      { officialBlockIds },
    );
    if (!loaded.ok) {
      return null;
    }
    const resource = projectBlockResourceView(loaded.value);
    const script = loaded.value.bundle.script;
    const scriptSha256 = loaded.value.scriptSha256;
    return {
      bundle: loaded.value.bundle,
      resource,
      runtimeFiles: {},
      ...(script !== undefined && scriptSha256 !== undefined
        ? {
            enhancement: {
              source: script,
              sha256: scriptSha256,
              admission: 'project-guarded' as const,
              motion: Boolean(loaded.value.bundle.variant.layoutBehavior?.viewportEffects),
            },
          }
        : {}),
    };
  }

  for (const familyRoot of options.productionStyleFamilyRoots) {
    const source = createNodeResourceSource(familyRoot);
    const family = await loadStyleFamily(source);
    if (!family.ok || family.value.provenance.status !== 'approved') {
      continue;
    }
    if (family.value.id !== options.familyId) {
      continue;
    }
    const entry = family.value.blocks.find(
      (candidate) => candidate.id === options.blockId && candidate.version === options.version,
    );
    if (entry === undefined) {
      return null;
    }

    let resolvedVariantId = options.variantId;
    if (resolvedVariantId === undefined) {
      // 多变体未指定时回落到清单声明的首变体（studio-http.md §3）
      const rawManifestBytes = await source.readFile(
        `blocks/${options.blockId}/${options.version}/block.json`,
      );
      if (rawManifestBytes !== null) {
        try {
          const parsed = JSON.parse(new TextDecoder().decode(rawManifestBytes)) as {
            variants?: Array<{ id?: unknown }>;
          };
          const firstId = parsed.variants?.[0]?.id;
          if (typeof firstId === 'string') {
            resolvedVariantId = firstId;
          }
        } catch {
          return null;
        }
      }
    }

    const loaded = await loadBlock(source, {
      blockId: options.blockId,
      version: options.version,
      ...(resolvedVariantId === undefined ? {} : { variantId: resolvedVariantId }),
    });
    if (!loaded.ok) {
      return null;
    }

    const bundle = loaded.value;
    const runtimeFiles: Record<string, BlockOutputFile> = {};
    for (const usedFont of bundle.manifest.fonts) {
      const font = family.value.fonts.find((candidate) => candidate.id === usedFont.id);
      if (font === undefined) continue;
      const bytes = await source.readFile(font.path);
      if (bytes !== null) {
        runtimeFiles[font.path] = {
          kind: 'font',
          bytes,
          sha256: font.sha256,
          path: `assets/${font.sha256}.${font.path.split('.').at(-1) ?? 'woff2'}`,
        };
      }
    }

    const resource = blockResourceView(bundle, {
      admission: 'production-approved',
      familyDigest: family.value.digest,
      adapterVersion: bundle.manifest.provenance.adapted?.adapterVersion ?? 'native',
    });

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
      resource,
      runtimeFiles,
      ...(enhancement === undefined ? {} : { enhancement }),
    };
  }

  return null;
}

export async function renderSingleBlockPreview(
  options: RenderSingleBlockPreviewOptions,
): Promise<BlockPreviewHtmlResult> {
  const tone = parseTone(options.tone);
  if (tone === null) {
    return badPreviewQuery('tone', 'dark | light', String(options.tone));
  }
  const origin = parseOrigin(options.origin);
  if (origin === null) {
    return badPreviewQuery('origin', 'official | project', String(options.origin));
  }
  const locale = parseLocale(options.locale);
  if (locale === null) {
    return badPreviewQuery('locale', PREVIEW_LOCALES.join(' | '), String(options.locale));
  }
  const buttonKit = parseButtonKit(options.buttonKit);
  if (buttonKit === null) {
    return badPreviewQuery('buttonKit', 'SiteButtonKitId', String(options.buttonKit));
  }

  if (
    !BlockSlugSchema.safeParse(options.familyId).success ||
    !BlockSlugSchema.safeParse(options.blockId).success ||
    !ExactVersionSchema.safeParse(options.version).success
  ) {
    return notFoundPreview(`${options.familyId}/${options.blockId}/${options.version}`);
  }

  let variantId: string | undefined;
  if (options.variant !== undefined && options.variant !== null && options.variant !== '') {
    if (!BlockSlugSchema.safeParse(options.variant).success) {
      return badPreviewQuery('variant', 'BlockSlug', options.variant);
    }
    variantId = options.variant;
  }

  const loaded = await loadTargetBlock({
    origin,
    familyId: options.familyId,
    blockId: options.blockId,
    version: options.version,
    ...(variantId === undefined ? {} : { variantId }),
    productionStyleFamilyRoots: options.productionStyleFamilyRoots,
    projectRoot: options.projectRoot,
  });
  if (loaded === null) {
    return notFoundPreview(`${options.familyId}/${options.blockId}/${options.version}`);
  }

  const requestedVendors = loaded.resource.runtimeAssets;
  const runtimeVendors =
    requestedVendors !== undefined && requestedVendors.length > 0
      ? await loadRuntimeVendors(options.runtimeVendorRoots, requestedVendors)
      : undefined;

  const assembled = assembleBlockPreviewSample(loaded.resource, {
    locale,
    tone,
    buttonKit,
    basePath: PREVIEW_ASSET_BASE_PATH,
    toolVersion: options.appVersion,
  });
  const snapshot = createBlockSourceSnapshot(assembled.snapshot);
  const resolved = resolvePageBlocks(assembled.page, snapshot, {
    locale: assembled.locale,
    ...(assembled.currentWorkId === undefined ? {} : { currentWorkId: assembled.currentWorkId }),
    purpose: 'review',
    sha256Hex,
  });
  const pageView = createBlockPageView(snapshot, resolved);

  const renderBundle: BlockRenderBundle = {
    bundle: loaded.bundle,
    resource: loaded.resource,
    files: loaded.runtimeFiles,
    ...(loaded.enhancement === undefined ? {} : { enhancement: loaded.enhancement }),
  };

  const rendered = renderBlockPage({
    page: pageView,
    bundles: [renderBundle],
    purpose: 'review',
    sha256Hex,
    ...(runtimeVendors === undefined ? {} : { runtimeVendors }),
  });

  if (!rendered.ok) {
    return notFoundPreview(`${options.familyId}/${options.blockId}/${options.version}`);
  }

  for (const resourceFile of rendered.value.resources) {
    const key = assetKeyFromRelativePath(resourceFile.path);
    if (!PREVIEW_ASSET_HASH_PATTERN.test(key)) {
      continue;
    }
    let bytes = resourceFile.bytes;
    if (resourceFile.kind === 'style') {
      const cssText = new TextDecoder().decode(bytes);
      if (cssText.includes(`${PREVIEW_ASSET_BASE_PATH}/assets/`)) {
        bytes = new TextEncoder().encode(rewritePreviewAssetUrls(cssText));
      }
    }
    options.assetStore.set(key, {
      bytes: Buffer.from(bytes),
      contentType: contentTypeForAssetKey(key),
      etag: `"${resourceFile.sha256}"`,
    });
  }

  for (const imagePath of rendered.value.imagePaths) {
    const sample = assembled.mediaFiles.get(imagePath);
    if (sample === undefined) continue;
    const key = assetKeyFromRelativePath(imagePath);
    if (!PREVIEW_ASSET_HASH_PATTERN.test(key)) continue;
    options.assetStore.set(key, {
      bytes: Buffer.from(sample.bytes),
      contentType: sample.mime,
      etag: `"${sample.sha256}"`,
    });
  }

  const html = rewritePreviewAssetUrls(rendered.value.rendered.html);
  return {
    ok: true,
    html,
    contentType: 'text/html; charset=utf-8',
  };
}

export function readBlockPreviewAsset(
  assetStore: BlockPreviewAssetStore,
  hash: string,
): BlockPreviewAssetResult {
  if (!PREVIEW_ASSET_HASH_PATTERN.test(hash)) {
    return {
      ok: false,
      status: 404,
      failure: {
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found', path: hash },
      },
    };
  }

  const cached = assetStore.get(hash);
  if (cached !== undefined) {
    return {
      ok: true,
      value: {
        bytes: cached.bytes,
        contentType: cached.contentType,
        cacheControl: ASSET_CACHE_CONTROL,
        etag: cached.etag,
      },
    };
  }

  // 只读回落：内置本地样片 WebP 即使在 LRU 驱逐后仍可直接命中
  const sample = findPreviewMediaByPath(`assets/${hash}`);
  if (sample !== undefined) {
    return {
      ok: true,
      value: {
        bytes: Buffer.from(sample.bytes),
        contentType: sample.mime,
        cacheControl: ASSET_CACHE_CONTROL,
        etag: `"${sample.sha256}"`,
      },
    };
  }

  return {
    ok: false,
    status: 404,
    failure: {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: hash },
    },
  };
}
