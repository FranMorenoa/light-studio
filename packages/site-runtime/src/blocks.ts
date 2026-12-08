import type { BlockPageView } from '@psb/compose';
import type {
  AssetArtifactFile,
  BlockResourceView,
  ComposedImage,
  Diagnostic,
  RenderedPage,
  ResolvedBlock,
  Sha256Hex,
  SiteManifestV2,
} from '@psb/core-schema';
import { isSafeExternalUrl } from '@psb/core-schema';
import type { BlockBundle } from '@psb/templates';
import {
  prepareBlockMarkup,
  escapeBlockText,
  type BlockRenderImageVariant,
  type BlockRenderItem,
  type BlockRenderLink,
} from '@psb/templates/block-render';
import { resolveHref } from './href.js';
import { BLOCK_ENHANCEMENT_SOURCE } from './block-enhancement.js';
import { blockHref, NEUTRAL_CHROME_CSS, renderNeutralChrome } from './neutral-chrome.js';
import { neutralMessage, renderNeutralState } from './neutral-state.js';
import type { Result } from './result.js';

export interface BlockOutputFile {
  readonly path: string;
  readonly kind: 'style' | 'script' | 'font' | 'image';
  readonly bytes: Uint8Array;
  readonly sha256: string;
}
export interface BlockRenderBundle {
  readonly bundle: BlockBundle;
  readonly resource: BlockResourceView;
  readonly files?: Readonly<Record<string, BlockOutputFile>>;
  readonly enhancement?: {
    readonly source: string;
    readonly sha256: string;
    readonly admission: 'host-reviewed' | 'project-guarded' | 'test-only';
    readonly motion: boolean;
  };
}
export interface RenderedBlockPage {
  readonly rendered: RenderedPage;
  readonly resources: readonly BlockOutputFile[];
  readonly blocks: SiteManifestV2['pages'][number]['blocks'];
  readonly imagePaths: readonly string[];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function imageView(value: unknown): ComposedImage | undefined {
  const candidate = record(value);
  return candidate !== undefined &&
    typeof candidate['assetId'] === 'string' &&
    Array.isArray(candidate['files'])
    ? (value as ComposedImage)
    : undefined;
}

const BLOCK_IMAGE_SIZES = '(min-width: 767px) 50vw, 100vw';
const FORMAT_PRIORITY: Record<AssetArtifactFile['format'], number> = {
  webp: 0,
  jpeg: 1,
  avif: 2,
};

function selectResponsiveFiles(files: readonly AssetArtifactFile[]): readonly AssetArtifactFile[] {
  const byWidth = new Map<number, AssetArtifactFile>();
  for (const file of files) {
    const current = byWidth.get(file.w);
    if (current === undefined || FORMAT_PRIORITY[file.format] < FORMAT_PRIORITY[current.format]) {
      byWidth.set(file.w, file);
    }
  }
  return [...byWidth.values()].sort((left, right) => left.w - right.w);
}

function publicExif(exif: ComposedImage['exif']): ComposedImage['exif'] {
  if (exif === undefined || exif === null) {
    return exif;
  }
  return {
    capturedAt: exif.capturedAt,
    camera: exif.camera,
    lens: exif.lens,
    focalLength: exif.focalLength,
    aperture: exif.aperture,
    shutter: exif.shutter,
    iso: exif.iso,
    location: null,
    readOk: exif.readOk,
  };
}

function contentItems(
  value: unknown,
): Array<{ image: ComposedImage; title: string; href?: string; sceneNote?: string }> {
  const image = imageView(value);
  if (image !== undefined) return [{ image, title: image.alt }];
  if (Array.isArray(value)) return value.flatMap(contentItems);
  const entry = record(value);
  if (entry === undefined) return [];
  if (Array.isArray(entry['images'])) {
    const sceneNotes = record(entry['sceneNotes']);
    return entry['images'].flatMap(contentItems).map((item) => {
      const rawNote = sceneNotes?.[item.image.assetId];
      const sceneNote = typeof rawNote === 'string' ? rawNote : item.sceneNote;
      return {
        ...item,
        title: typeof entry['title'] === 'string' ? entry['title'] : item.title,
        ...(typeof entry['href'] === 'string' ? { href: entry['href'] } : {}),
        ...(sceneNote === undefined ? {} : { sceneNote }),
      };
    });
  }
  return ['members', 'cover'].flatMap((key) => contentItems(entry[key]));
}

function localBlockHref(page: BlockPageView, href: string): string {
  const root = page.basePath + '/';
  const hash = href.indexOf('#');
  const path = hash === -1 ? href : href.slice(0, hash);
  if (!path.startsWith(root) || !path.endsWith('/')) throw new Error('Invalid block link');
  const address = path.slice(root.length).replace(/\/$/u, '');
  return (
    blockHref(page, (address === '' ? '' : address + '/') + 'index.html') +
    (hash === -1 ? '' : href.slice(hash))
  );
}

function resolvedBlockHref(page: BlockPageView, href: string): string {
  if (isSafeExternalUrl(href))
    return resolveHref({ from: page.path, to: href, basePath: page.basePath });
  return localBlockHref(page, href);
}

function diagnostic(page: BlockPageView, block: ResolvedBlock, reason: string): Diagnostic {
  return {
    code: 'block.incompatible',
    severity: 'error',
    params: { blockId: block.blockId, reason },
    target: { kind: 'page', id: page.id },
  };
}

function outputFile(
  kind: BlockOutputFile['kind'],
  source: string | Uint8Array,
  extension: string,
  hash: Sha256Hex,
): BlockOutputFile {
  const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : source;
  const sha256 = hash(bytes);
  return { kind, bytes, sha256, path: 'assets/' + sha256 + '.' + extension };
}

function neutralBlock(block: ResolvedBlock, page: BlockPageView): string {
  const text = Object.entries(block.inputs)
    .flatMap(([name, input]) =>
      typeof input.value === 'string' && input.value !== ''
        ? [
            name === 'body'
              ? '<pre>' + escapeBlockText(input.value) + '</pre>'
              : '<p>' + escapeBlockText(input.value) + '</p>',
          ]
        : [],
    )
    .join('');
  const items = Object.values(block.inputs).flatMap((input) => contentItems(input.value));
  const images = items
    .map((item) => {
      const responsiveFiles = selectResponsiveFiles(item.image.files);
      const file = responsiveFiles[0];
      if (file === undefined) throw new Error('Missing resolved image');
      const srcsetAttr =
        responsiveFiles.length > 1
          ? ' srcset="' +
            escapeBlockText(
              responsiveFiles
                .map((candidate) => `${blockHref(page, candidate.path)} ${candidate.w}w`)
                .join(', '),
            ) +
            '" sizes="' +
            escapeBlockText(BLOCK_IMAGE_SIZES) +
            '"'
          : '';
      return (
        '<figure><img src="' +
        escapeBlockText(blockHref(page, file.path)) +
        '" width="' +
        item.image.width +
        '" height="' +
        item.image.height +
        '"' +
        srcsetAttr +
        ' alt="' +
        escapeBlockText(item.image.alt) +
        '"></figure>'
      );
    })
    .join('');
  const links = Object.entries(block.inputs)
    .flatMap(([name, input]) => {
      if (name.startsWith('entry-') && record(input.value) !== undefined) {
        const entry = input.value as {
          title?: string;
          href?: string | null;
          count?: number;
          intro?: string;
        };
        return [
          '<article><p>' +
            (entry.href
              ? '<a href="' +
                escapeBlockText(entry.href) +
                '">' +
                escapeBlockText(entry.title ?? '') +
                '</a>'
              : escapeBlockText(entry.title ?? '')) +
            '</p>' +
            (entry.intro ? '<p>' + escapeBlockText(entry.intro) + '</p>' : '') +
            (typeof entry.count === 'number' ? '<p>' + String(entry.count) + '</p>' : '') +
            '</article>',
        ];
      }
      if (!Array.isArray(input.value)) return [];
      return input.value.flatMap((value) => {
        const link = record(value);
        if (
          link === undefined ||
          typeof link['label'] !== 'string' ||
          typeof link['href'] !== 'string'
        )
          return [];
        const targetHref = link['href'];
        const extra = /^https?:\/\//i.test(targetHref)
          ? ' target="_blank" rel="noopener noreferrer"'
          : '';
        return [
          '<p><a href="' +
            escapeBlockText(targetHref) +
            '"' +
            extra +
            '>' +
            escapeBlockText(link['label']) +
            '</a></p>',
        ];
      });
    })
    .join('');
  return '<div class="psb-neutral-content">' + text + images + links + '</div>';
}

const IMAGE_INPUT_TYPES = new Set(['works', 'collection', 'assets', 'context']);

export function projectBlockRenderItems(
  block: ResolvedBlock,
  page: BlockPageView,
  resource: BlockResourceView,
): readonly BlockRenderItem[] {
  const selected = resource.inputs.filter(
    (contract) =>
      (contract.role === 'content' || contract.role === 'decoration') &&
      IMAGE_INPUT_TYPES.has(contract.type),
  );
  return selected
    .flatMap((contract) => contentItems(block.inputs[contract.name]?.value))
    .map((item) => {
      const responsiveFiles = selectResponsiveFiles(item.image.files);
      const primary = responsiveFiles[0];
      if (primary === undefined) throw new Error('Missing resolved image');
      const variants: BlockRenderImageVariant[] = responsiveFiles.map((file) => ({
        url: blockHref(page, file.path),
        w: file.w,
        format: file.format,
      }));
      const srcset =
        variants.length > 1
          ? variants.map((variant) => `${variant.url} ${variant.w}w`).join(', ')
          : undefined;
      const sanitizedExif = publicExif(item.image.exif);
      return {
        image: blockHref(page, primary.path),
        alt: item.image.alt,
        title: item.title,
        width: item.image.width,
        height: item.image.height,
        variants,
        ...(srcset === undefined ? {} : { srcset, sizes: BLOCK_IMAGE_SIZES }),
        ...(item.href === undefined ? {} : { href: localBlockHref(page, item.href) }),
        ...(item.image.text === undefined ? {} : { text: item.image.text }),
        ...(item.sceneNote === undefined ? {} : { sceneNote: item.sceneNote }),
        ...(sanitizedExif === undefined ? {} : { exif: sanitizedExif }),
        ...(item.image.params === undefined
          ? {}
          : { params: item.image.params.map((entry) => ({ ...entry })) }),
      };
    });
}

export function renderBlock(input: {
  readonly block: ResolvedBlock;
  readonly page: BlockPageView;
  readonly bundle: BlockRenderBundle;
  readonly sha256Hex: Sha256Hex;
}): Result<{
  html: string;
  resources: BlockOutputFile[];
  styleHashes: string[];
  imagePaths: string[];
}> {
  const { block, page, bundle, sha256Hex } = input;
  const selected = bundle.resource.inputs.filter(
    (contract) =>
      (contract.role === 'content' || contract.role === 'decoration') &&
      IMAGE_INPUT_TYPES.has(contract.type),
  );
  const items = [...projectBlockRenderItems(block, page, bundle.resource)];
  const text: Record<string, string> = Object.create(null) as Record<string, string>;
  const links: Record<string, string> = Object.create(null) as Record<string, string>;
  const linkLists: Record<string, BlockRenderLink[]> = Object.create(null) as Record<
    string,
    BlockRenderLink[]
  >;
  for (const contract of bundle.resource.inputs) {
    const value = block.inputs[contract.name]?.value;
    if (contract.type === 'text' && typeof value === 'string') text[contract.name] = value;
    if (contract.type === 'context')
      for (const [field, fieldValue] of Object.entries(record(value) ?? {}))
        if (typeof fieldValue === 'string') text[`${contract.name}.${field}`] = fieldValue;
    if (contract.type === 'links' && Array.isArray(value)) {
      const entries: BlockRenderLink[] = [];
      for (const item of value) {
        const entry = record(item);
        const rawHref = entry?.['href'];
        if (typeof rawHref !== 'string' || rawHref === '') continue;
        const resolved = resolvedBlockHref(page, rawHref);
        const rawLabel = typeof entry?.['label'] === 'string' ? entry['label'].trim() : '';
        const fallbackLabel = rawHref.replace(/^(?:mailto:|tel:)/i, '');
        entries.push({
          label: rawLabel !== '' ? rawLabel : fallbackLabel,
          href: resolved,
          ...(isSafeExternalUrl(rawHref) ? { external: true } : {}),
        });
      }
      linkLists[contract.name] = entries;
      if (entries[0] !== undefined) links[contract.name] = entries[0].href;
    }
  }
  const urls = Object.fromEntries(
    Object.entries(bundle.files ?? {}).map(([source, file]) => [
      source,
      blockHref(page, file.path),
    ]),
  );
  const prepared = prepareBlockMarkup(bundle.bundle, {
    instanceId: 'i-' + block.instanceId,
    items,
    params: block.params,
    text,
    links,
    linkLists,
    adapted: bundle.resource.adapterVersion === 'w16-s3-content-v1',
    assetUrls: urls,
  });
  if (!prepared.ok) return prepared;
  const css = outputFile('style', prepared.value.css, 'css', sha256Hex);
  const used = Object.values(bundle.files ?? {}).filter((file) =>
    prepared.value.usedUrls.includes(blockHref(page, file.path)),
  );
  const usedUrlSet = new Set(prepared.value.usedUrls);
  const seenImagePaths = new Set<string>();
  const imagePaths: string[] = [];
  for (const contract of selected) {
    for (const entry of contentItems(block.inputs[contract.name]?.value)) {
      for (const file of selectResponsiveFiles(entry.image.files)) {
        if (usedUrlSet.has(blockHref(page, file.path)) && !seenImagePaths.has(file.path)) {
          seenImagePaths.add(file.path);
          imagePaths.push(file.path);
        }
      }
    }
  }
  return {
    ok: true,
    value: {
      html: prepared.value.html,
      resources: [css, ...used],
      styleHashes: [...prepared.value.styleHashes],
      imagePaths,
    },
  };
}

export function renderBlockPage(input: {
  readonly page: BlockPageView;
  readonly bundles: readonly BlockRenderBundle[];
  readonly purpose: 'production' | 'review';
  readonly sha256Hex: Sha256Hex;
}): Result<RenderedBlockPage> {
  const { page, bundles, purpose, sha256Hex } = input;
  const resources = new Map<string, BlockOutputFile>();
  const use = (file: BlockOutputFile): void => {
    resources.set(file.path, file);
  };
  use(outputFile('style', NEUTRAL_CHROME_CSS, 'css', sha256Hex));
  const body: string[] = [];
  const hashes = new Set<string>();
  const capabilities: string[] = [];
  const blocks: RenderedBlockPage['blocks'] = [];
  const imagePaths = new Set<string>();
  const scripts: Array<{
    instanceId: string;
    module: string;
    inputs: Record<string, unknown>;
    params: ResolvedBlock['params'];
    motion: boolean;
  }> = [];
  const invalidState = (title: string): string =>
    renderNeutralState('invalid', {
      title,
      locale: page.locale,
      href: blockHref(page, 'index.html'),
      heading: false,
    });
  if (purpose === 'production' && !page.resolved.contentReady)
    return { ok: false, diagnostics: [...page.resolved.diagnostics] };
  if (page.kind === 'withdrawn' || page.kind === 'moved-alias')
    body.push(
      renderNeutralState(page.kind === 'withdrawn' ? 'withdrawn' : 'moved', {
        locale: page.locale,
        title: page.title,
        href:
          page.movedTo === undefined
            ? blockHref(page, 'index.html')
            : blockHref(page, page.movedTo),
      }),
    );
  else
    for (const block of page.resolved.blocks) {
      const prefix =
        '<section id="block-' +
        escapeBlockText(block.instanceId) +
        '" data-block-instance="' +
        escapeBlockText(block.instanceId) +
        '">';
      if (block.state !== 'ready') {
        body.push(
          prefix +
            renderNeutralState(
              block.state === 'neutral-empty'
                ? 'empty'
                : block.state === 'neutral-insufficient'
                  ? 'insufficient'
                  : 'invalid',
              {
                title: page.title,
                locale: page.locale,
                href: blockHref(page, 'index.html'),
                heading: false,
              },
            ) +
            '</section>',
        );
        continue;
      }
      if (block.source === 'system') {
        try {
          body.push(prefix + neutralBlock(block, page) + '</section>');
          for (const item of Object.values(block.inputs).flatMap((input) =>
            contentItems(input.value),
          )) {
            for (const file of selectResponsiveFiles(item.image.files)) {
              imagePaths.add(file.path);
            }
          }
        } catch {
          if (purpose === 'production')
            return { ok: false, diagnostics: [diagnostic(page, block, 'resource-missing')] };
          body.push(prefix + invalidState(page.title) + '</section>');
        }
        continue;
      }
      const bundle = bundles.find(
        (candidate) =>
          (block.source === 'project'
            ? candidate.resource.origin === 'project'
            : candidate.resource.origin !== 'project') &&
          candidate.resource.blockId === block.blockId &&
          candidate.resource.blockVersion === block.blockVersion &&
          candidate.resource.variantId === block.variantId &&
          (block.resourceDigest === undefined ||
            candidate.resource.digest === block.resourceDigest) &&
          (block.familyDigest === undefined ||
            candidate.resource.familyDigest === block.familyDigest),
      );
      if (
        bundle === undefined ||
        (purpose === 'production' &&
          (bundle.resource.admission !== 'production-approved' ||
            bundle.bundle.manifest.provenance.status !== 'approved'))
      ) {
        if (purpose === 'production')
          return { ok: false, diagnostics: [diagnostic(page, block, 'review-only')] };
        body.push(prefix + invalidState(page.title) + '</section>');
        continue;
      }
      const scriptAllowedInProduction =
        bundle.enhancement !== undefined &&
        (bundle.enhancement.admission === 'host-reviewed' ||
          (block.source === 'project' && bundle.enhancement.admission === 'project-guarded'));
      if (
        (bundle.bundle.script !== undefined || bundle.enhancement !== undefined) &&
        (bundle.enhancement === undefined ||
          bundle.enhancement.sha256 !==
            sha256Hex(new TextEncoder().encode(bundle.enhancement.source)) ||
          bundle.enhancement.source !== bundle.bundle.script ||
          (purpose === 'production' && !scriptAllowedInProduction))
      ) {
        if (purpose === 'production')
          return { ok: false, diagnostics: [diagnostic(page, block, 'script-not-admitted')] };
        body.push(prefix + invalidState(page.title) + '</section>');
        continue;
      }
      let result: ReturnType<typeof renderBlock>;
      try {
        result = renderBlock({ block, page, bundle, sha256Hex });
      } catch {
        result = { ok: false, diagnostics: [diagnostic(page, block, 'resource-missing')] };
      }
      if (!result.ok) {
        if (purpose === 'production') return result;
        body.push(prefix + invalidState(page.title) + '</section>');
        continue;
      }
      body.push(prefix + result.value.html + '</section>');
      for (const path of result.value.imagePaths) imagePaths.add(path);
      for (const file of result.value.resources) use(file);
      for (const hash of result.value.styleHashes) hashes.add(hash);
      for (const capability of bundle.bundle.variant.capabilities?.provides ?? []) {
        const mode = capability === 'site-navigation' ? page.chrome.navigation : page.chrome.footer;
        if (mode === 'neutral' || capabilities.includes(capability))
          return { ok: false, diagnostics: [diagnostic(page, block, 'chrome-conflict')] };
        capabilities.push(capability);
      }
      blocks.push({
        instanceId: block.instanceId,
        blockId: block.blockId,
        blockVersion: block.blockVersion,
        variantId: block.variantId,
        adapterVersion: bundle.resource.adapterVersion,
        digest: bundle.resource.digest,
      });
      if (bundle.enhancement !== undefined) {
        const module = outputFile('script', bundle.enhancement.source, 'mjs', sha256Hex);
        use(module);
        scripts.push({
          instanceId: block.instanceId,
          module: module.path,
          inputs: Object.fromEntries(
            Object.entries(block.inputs).map(([name, input]) => [name, input.value]),
          ),
          params: block.params,
          motion: bundle.enhancement.motion,
        });
      }
    }
  if (body.length === 0)
    body.push(
      renderNeutralState('empty', {
        locale: page.locale,
        title: page.title,
        href: blockHref(page, 'index.html'),
        heading: false,
      }),
    );
  let boot: BlockOutputFile | undefined;
  if (scripts.length > 0) {
    const runtime = outputFile('script', BLOCK_ENHANCEMENT_SOURCE, 'mjs', sha256Hex);
    use(runtime);
    const relativeToAssets = (path: string): string =>
      path.startsWith('assets/') ? `./${path.slice('assets/'.length)}` : `./${path}`;
    const imports = [...new Set(scripts.map((spec) => spec.module))]
      .map(
        (module) =>
          JSON.stringify(module) + ':()=>import(' + JSON.stringify(relativeToAssets(module)) + ')',
      )
      .join(',');
    const source =
      'import {createEnhancementController} from ' +
      JSON.stringify(relativeToAssets(runtime.path)) +
      ';const loaders={' +
      imports +
      '};const controller=createEnhancementController({load:id=>loaders[id](),reducedMotion:matchMedia("(prefers-reduced-motion: reduce)").matches,errorMessage:' +
      JSON.stringify(neutralMessage('ui.block.enhancement-failed', page.locale)) +
      '});const specs=' +
      JSON.stringify(scripts).replaceAll('<', '\\u003c') +
      ';const roots=new Map();for(const spec of specs){const root=document.getElementById("block-"+spec.instanceId);if(root){roots.set(root,spec);controller.mount({...spec,root});}}const observer=new MutationObserver(()=>{for(const root of roots.keys())if(!root.isConnected){roots.delete(root);controller.unmount(root);}});observer.observe(document.getElementById("psb-main"),{childList:true,subtree:true});addEventListener("pagehide",()=>{observer.disconnect();controller.dispose();},{once:true});';
    boot = outputFile('script', source, 'mjs', sha256Hex);
    use(boot);
  }
  const chrome = renderNeutralChrome(page, capabilities);
  const css = [...resources.values()]
    .filter((file) => file.kind === 'style')
    .map(
      (file) =>
        '<link rel="stylesheet" href="' + escapeBlockText(blockHref(page, file.path)) + '">',
    )
    .join('');
  const csp =
    "default-src 'none'; img-src 'self'; font-src 'self'; style-src-elem 'self'; style-src-attr 'unsafe-hashes' " +
    [...hashes].join(' ') +
    "; script-src 'self'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
  const alternate = page.hreflang
    .map(
      (entry) =>
        '<link rel="alternate" hreflang="' +
        escapeBlockText(entry.locale) +
        '" href="' +
        escapeBlockText(
          resolveHref({
            from: page.locale + '/' + page.path,
            to:
              entry.locale +
              '/' +
              (entry.address === 'index' ? 'index.html' : entry.address + '/index.html'),
            basePath: page.hreflangBasePath ?? page.basePath,
          }),
        ) +
        '">',
    )
    .join('');
  const title =
    '<div class="psb-page-heading"><h1>' +
    escapeBlockText(page.title) +
    '</h1>' +
    (page.intro === '' ? '' : '<p>' + escapeBlockText(page.intro) + '</p>') +
    '</div>';
  const fields = page.detailFields
    .map(
      (field) =>
        '<p>' + escapeBlockText(field.label) + ': ' + escapeBlockText(field.value) + '</p>',
    )
    .join('');
  const html =
    '<!doctype html>\n<html lang="' +
    escapeBlockText(page.locale) +
    '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="' +
    escapeBlockText(csp) +
    '"><title>' +
    escapeBlockText(page.title) +
    '</title>' +
    (page.kind === 'withdrawn' || page.kind === 'moved-alias'
      ? '<meta name="robots" content="noindex">'
      : '') +
    css +
    alternate +
    '</head><body>' +
    chrome.before +
    '<main id="psb-main">' +
    (page.kind === 'page' || page.kind === 'detail' ? title : '') +
    body.join('') +
    (fields === '' ? '' : '<section class="psb-neutral-content">' + fields + '</section>') +
    '</main>' +
    chrome.after +
    (boot === undefined
      ? ''
      : '<script type="module" src="' +
        escapeBlockText(blockHref(page, boot.path)) +
        '"></script>') +
    '</body></html>';
  return {
    ok: true,
    value: {
      rendered: { kind: page.kind, path: page.path, html },
      resources: [...resources.values()],
      blocks,
      imagePaths: [...imagePaths],
    },
  };
}
