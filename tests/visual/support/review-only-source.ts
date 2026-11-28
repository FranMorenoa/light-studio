/**
 * W16 S3 review-only 原稿读取器。
 *
 * 只读 `apps/site-runtime/design-exports` 与对应的 draft 清单，不调用生产 loader、registry
 * 或 source 装配。script.mjs 只计算摘要，不返回脚本文本，也不通过 Playwright 注入执行。
 */
import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

import { loadReviewRuntime, type ReviewManifest } from './adapter-runtime.js';

interface ReviewSourceBundle {
  readonly manifest: ReviewManifest;
  readonly variant: ReviewManifest['variants'][number];
  readonly html: string;
  readonly css: string;
  readonly files: readonly {
    readonly path: string;
    readonly bytes: number;
    readonly sha256: string;
  }[];
}

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const REVIEW_ROOT = path.join(REPO_ROOT, 'apps', 'site-runtime', 'design-exports');
const DRAFT_ROOT = path.join(REPO_ROOT, 'apps', 'site-runtime', 'block-drafts');
const REVIEW_IDS = new Set(['fp-new-25', 'wf-old-03']);

export interface ReviewOnlySource {
  readonly id: string;
  readonly root: string;
  readonly manifest: ReviewManifest;
  readonly html: string;
  readonly css: string;
  readonly sourceSha256: {
    readonly html: string;
    readonly css: string;
    readonly script: string;
  };
  readonly scriptLoaded: false;
  readonly bundle: ReviewSourceBundle;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function assertReviewId(id: string): void {
  if (!REVIEW_IDS.has(id)) throw new Error(`unsupported review-only sample: ${id}`);
}

function expectedSourceKey(file: string): 'html' | 'css' | 'script' | undefined {
  if (file === 'index.html') return 'html';
  if (file === 'style.css') return 'css';
  if (file === 'script.mjs') return 'script';
  return undefined;
}

function containsPath(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

async function readContainedFile(root: string, id: string, file: string): Promise<Uint8Array> {
  const realRoot = await realpath(root);
  const realSample = await realpath(path.join(root, id));
  const realFile = await realpath(path.join(realSample, file));
  if (!containsPath(realRoot, realSample) || !containsPath(realSample, realFile)) {
    throw new Error(`review path escaped: ${id}/${file}`);
  }
  if (!(await stat(realFile)).isFile())
    throw new Error(`review source is not a file: ${id}/${file}`);
  return new Uint8Array(await readFile(realFile));
}

async function parseManifest(id: string, input: unknown): Promise<ReviewManifest> {
  const runtime = await loadReviewRuntime();
  const parsed = runtime.BlockManifestSchema.safeParse(input);
  if (!parsed.success) throw new Error(`invalid review manifest: ${id}`);
  const manifest = parsed.data;
  if (manifest.id !== id || manifest.provenance.status !== 'quarantined') {
    throw new Error(`review manifest is not quarantined sample: ${id}`);
  }
  if (manifest.provenance.archiveKey !== `design-exports/${id}`) {
    throw new Error(`review manifest archive mismatch: ${id}`);
  }
  if (manifest.digest !== runtime.computeManifestDigest(manifest)) {
    throw new Error(`review manifest digest mismatch: ${id}`);
  }
  if (runtime.validateBlockManifestStructure(manifest).length > 0) {
    throw new Error(`review manifest structure invalid: ${id}`);
  }
  return manifest;
}

export function verifyReviewOnlyFiles(
  id: string,
  manifestInput: unknown,
  files: ReadonlyMap<string, Uint8Array>,
): Promise<ReviewOnlySource> {
  return verifyReviewOnlyFilesAsync(id, manifestInput, files);
}

async function verifyReviewOnlyFilesAsync(
  id: string,
  manifestInput: unknown,
  files: ReadonlyMap<string, Uint8Array>,
): Promise<ReviewOnlySource> {
  assertReviewId(id);
  const runtime = await loadReviewRuntime();
  const manifest = await parseManifest(id, manifestInput);
  const variant =
    manifest.variants.find((candidate) => candidate.id === 'default') ?? manifest.variants[0];
  if (variant === undefined) throw new Error(`review manifest has no variant: ${id}`);
  if (
    variant.files.html.path !== 'index.html' ||
    variant.files.css.path !== 'style.css' ||
    variant.files.script?.path !== 'script.mjs'
  ) {
    throw new Error(`review manifest paths unsupported: ${id}`);
  }

  const checkedFiles = new Map<string, { bytes: number; sha256: string }>();
  for (const declared of Object.values(variant.files)) {
    if (declared === undefined) continue;
    const content = files.get(declared.path);
    if (content === undefined) throw new Error(`review file missing: ${id}/${declared.path}`);
    const digest = runtime.computeFileSha256(content);
    if (content.byteLength !== declared.bytes || digest !== declared.sha256) {
      throw new Error(`review file digest mismatch: ${id}/${declared.path}`);
    }
    const sourceKey = expectedSourceKey(declared.path);
    if (sourceKey !== undefined && manifest.provenance.sourceSha256?.[sourceKey] !== digest) {
      throw new Error(`review source digest mismatch: ${id}/${declared.path}`);
    }
    checkedFiles.set(declared.path, { bytes: content.byteLength, sha256: digest });
  }

  const htmlBytes = files.get(variant.files.html.path);
  const cssBytes = files.get(variant.files.css.path);
  const scriptBytes =
    variant.files.script === undefined ? undefined : files.get(variant.files.script.path);
  if (
    htmlBytes === undefined ||
    cssBytes === undefined ||
    (variant.files.script !== undefined && scriptBytes === undefined)
  ) {
    throw new Error(`review variant files incomplete: ${id}`);
  }

  return {
    id,
    root: path.join(REVIEW_ROOT, id),
    manifest,
    html: Buffer.from(htmlBytes).toString('utf8'),
    css: Buffer.from(cssBytes).toString('utf8'),
    sourceSha256: {
      html: sha256(htmlBytes),
      css: sha256(cssBytes),
      script: scriptBytes === undefined ? '' : sha256(scriptBytes),
    },
    scriptLoaded: false,
    bundle: {
      manifest,
      variant,
      html: Buffer.from(htmlBytes).toString('utf8'),
      css: Buffer.from(cssBytes).toString('utf8'),
      files: [...checkedFiles.entries()]
        .filter(([file]) => file !== 'script.mjs')
        .map(([file, info]) => ({ path: file, ...info })),
    },
  };
}

export async function readReviewOnlySource(id: string): Promise<ReviewOnlySource> {
  assertReviewId(id);
  const manifest = JSON.parse(
    Buffer.from(await readContainedFile(DRAFT_ROOT, id, 'block.json')).toString('utf8'),
  ) as unknown;
  const runtime = await loadReviewRuntime();
  const parsedResult = runtime.BlockManifestSchema.safeParse(manifest);
  if (!parsedResult.success) throw new Error(`invalid review manifest: ${id}`);
  const parsed = parsedResult.data;
  const variant =
    parsed.variants.find((candidate) => candidate.id === 'default') ?? parsed.variants[0];
  if (variant === undefined) throw new Error(`review manifest has no variant: ${id}`);
  const files = new Map<string, Uint8Array>();
  for (const file of ['index.html', 'style.css', 'script.mjs']) {
    files.set(file, await readContainedFile(REVIEW_ROOT, id, file));
  }
  return verifyReviewOnlyFiles(id, parsed, files);
}
