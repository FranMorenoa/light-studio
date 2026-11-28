/**
 * v3 板块资源测试夹具：合法声明构造器、内存 source 与临时目录族根。
 *
 * 规则沿用 ./helpers.ts 的既有约定：反例是「先拿一份合法声明，再精确破坏其中一处」；
 * 摘要一律用包里的 `computeManifestDigest` 重算，不在测试里手抄第二份真相（testing.md §11）。
 * 磁盘 source 用宿主装配的 `createNodeResourceSource`（apps/site-runtime/src），
 * 测试不引用任何真实 apps 资源目录。
 */
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createNodeResourceSource } from '../../../apps/site-runtime/src/resource-source.js';
import {
  computeManifestDigest,
  type BlockManifest,
  type FamilyManifest,
  type ResourceSource,
} from '../../../packages/templates/src/index.js';

export const FAMILY_ID = 'demo-family';
export const FAMILY_VERSION = '1.0.0';

export const encoder = new TextEncoder();
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

// ---- 内存 source ----------------------------------------------------------------

/** 内存版资源 source：路径语义与磁盘 source 一致，无符号链接。 */
export class MemoryResourceSource implements ResourceSource {
  readonly #root: string;
  readonly #files = new Map<string, Uint8Array>();

  constructor(root = 'mem://v3-root') {
    this.#root = root;
  }

  addFile(relativePath: string, content: string | Uint8Array): void {
    this.#files.set(
      normalizeRel(relativePath),
      typeof content === 'string' ? encoder.encode(content) : content,
    );
  }

  readFile(relativePath: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.#files.get(normalizeRel(relativePath)) ?? null);
  }

  statFile(relativePath: string): Promise<'file' | 'directory' | 'other' | null> {
    const key = normalizeRel(relativePath);
    if (this.#files.has(key)) return Promise.resolve('file');
    const prefix = `${key}/`;
    for (const existing of this.#files.keys()) {
      if (existing.startsWith(prefix)) return Promise.resolve('directory');
    }
    return Promise.resolve(null);
  }

  listDir(relativePath: string): Promise<string[] | null> {
    const key = normalizeRel(relativePath);
    const prefix = key === '' ? '' : `${key}/`;
    const names = new Set<string>();
    for (const existing of this.#files.keys()) {
      if (!existing.startsWith(prefix) || existing === key) continue;
      const rest = existing.slice(prefix.length);
      const segment = rest.split('/')[0];
      if (segment) names.add(segment);
    }
    return Promise.resolve(
      [...names].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0)),
    );
  }

  realpath(relativePath: string): Promise<string> {
    const key = normalizeRel(relativePath);
    return Promise.resolve(key === '' ? this.#root : `${this.#root}/${key}`);
  }

  rootPath(): Promise<string> {
    return Promise.resolve(this.#root);
  }
}

function normalizeRel(value: string): string {
  return value.split('\\').join('/').replace(/^\.\//, '').replace(/\/+$/, '');
}

// ---- 清单构造器 ------------------------------------------------------------------

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
export type MutableFamilyManifest = Mutable<FamilyManifest>;
export type MutableBlockManifest = Mutable<BlockManifest>;

export function validFamilyManifest(): MutableFamilyManifest {
  return {
    manifestVersion: 1,
    renderContractVersion: 3,
    id: FAMILY_ID,
    version: FAMILY_VERSION,
    name: { 'zh-CN': '夹具风格族', 'en-US': 'Fixture Family' },
    digest: '',
    blocks: [],
    compositions: [],
    tokens: { definitions: {}, defaults: {} },
    fonts: [],
    // 证据字段缺席是合法状态（S2 无适配与评审记录）；准入归族清单本身。
    provenance: { status: 'quarantined', archiveBatch: 'w14-2026-10' },
  };
}

/** 声明一个文件：路径 + 按内容算出的摘要与字节。 */
export function declaredFile(
  relativePath: string,
  content: string,
): { path: string; sha256: string; bytes: number } {
  const bytes = encoder.encode(content);
  return { path: relativePath, sha256: sha256Hex(bytes), bytes: bytes.byteLength };
}

export interface BuiltBlock {
  manifest: MutableBlockManifest;
  files: Record<string, string>;
}

/** 一份结构合法、文件自洽的块（清单 digest 留待 finalize 填）。 */
export function buildBlock(spec?: {
  id?: string;
  version?: string;
  script?: string;
  html?: string;
  css?: string;
}): BuiltBlock {
  const id = spec?.id ?? 'fixture-block-1';
  const html = spec?.html ?? '<section class="demo-plain">夹具正文</section>';
  const css = spec?.css ?? '.demo-plain { color: inherit; }';
  const files: Record<string, string> = { 'index.html': html, 'style.css': css };
  if (spec?.script !== undefined) files['script.mjs'] = spec.script;

  const manifest: MutableBlockManifest = {
    manifestVersion: 1,
    renderContractVersion: 3,
    id,
    version: spec?.version ?? '1.0.0',
    styleFamilyId: FAMILY_ID,
    familyVersion: FAMILY_VERSION,
    name: { 'zh-CN': `夹具板块 ${id}`, 'en-US': `Fixture Block ${id}` },
    category: 'transit',
    provenance: {
      status: 'approved',
      archiveBatch: 'w14-2026-10',
      archiveKey: `design-exports/${id}`,
      sourceSha256: { 'index.html': sha256Hex(encoder.encode(html)) },
      license: { status: 'confirmed' },
    },
    preview: { sourceViewport: 'desktop-1600' },
    pageKinds: ['home'],
    inputs: [],
    fonts: [],
    variants: [
      {
        id: 'default',
        name: { 'zh-CN': '默认', 'en-US': 'Default' },
        files: {
          html: declaredFile('index.html', html),
          css: declaredFile('style.css', css),
          ...(spec?.script !== undefined
            ? { script: declaredFile('script.mjs', spec.script) }
            : {}),
        },
        paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
        capabilities: { provides: [] },
      },
    ],
    digest: '',
  };
  return { manifest, files };
}

export function addBlockVariant(
  block: BuiltBlock,
  spec: {
    id: string;
    css?: string;
    paramsSchema?: MutableBlockManifest['variants'][number]['paramsSchema'];
  },
): void {
  const base = block.manifest.variants[0];
  if (base === undefined) {
    throw new Error('夹具块至少要有一个变体');
  }
  const cssPath = 'variants/' + spec.id + '.css';
  const css = spec.css ?? '.demo-plain { display: grid; }';
  const variant = {
    ...base,
    id: spec.id,
    name: { 'zh-CN': '夹具变体 ' + spec.id, 'en-US': 'Fixture Variant ' + spec.id },
    files: { ...base.files, css: declaredFile(cssPath, css) },
    ...(spec.paramsSchema === undefined ? {} : { paramsSchema: spec.paramsSchema }),
  };
  block.manifest.variants.push(variant);
  block.files[cssPath] = css;
}

/** 计算 digest 并写回清单；此后内容再变就会触发 digest-mismatch。 */
export function finalizeDigest<T extends { digest: string }>(manifest: T): T {
  manifest.digest = computeManifestDigest(manifest);
  return manifest;
}

/** 夹具块的首个变体（noUncheckedIndexedAccess 下集中收窄）。 */
export function firstVariant(
  manifest: MutableBlockManifest,
): MutableBlockManifest['variants'][number] {
  const variant = manifest.variants[0];
  if (variant === undefined) {
    throw new Error('夹具块至少要有一个变体');
  }
  return variant;
}

// ---- 落盘与 source ---------------------------------------------------------------

export interface TempRoot {
  root: string;
  cleanup(): Promise<void>;
}

export async function makeTempRoot(prefix = 'v3-family-'): Promise<TempRoot> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  return { root, cleanup: () => rm(root, { recursive: true, force: true }) };
}

/** 把相对路径 → 内容 的映射写进目录（自动建父目录）。 */
export async function writeTree(
  root: string,
  files: Record<string, string | Uint8Array>,
): Promise<void> {
  for (const [relativePath, content] of Object.entries(files)) {
    const target = join(root, ...relativePath.split('/'));
    await mkdir(join(target, '..'), { recursive: true });
    await writeFile(target, content);
  }
}

export interface FamilySetup {
  source: ResourceSource;
  root: string;
  family: MutableFamilyManifest;
  cleanup(): Promise<void>;
}

export interface FamilySetupSpec {
  /** 精确修改族清单（在 digest 计算与写盘之前调用）。 */
  family?: (manifest: MutableFamilyManifest) => void;
  /** 族登记 digest 改写为错误值（测 digest-mismatch；默认按内容计算）。 */
  familyDigest?: string;
  /** family.json 的原文替换（测坏 JSON / 缺失用 undefined+rawFamily）。 */
  rawFamily?: string | null;
  blocks?: Array<{
    build: BuiltBlock;
    /** 精确修改块清单（在 digest 计算之前调用）。 */
    mutate?: (manifest: MutableBlockManifest) => void;
    /** 不把该块登记进族清单（测未准入样本）。 */
    omitFromFamily?: boolean;
    /** 族登记 digest 改写为错误值（测 digest-mismatch）。 */
    familyDigest?: string;
    /** 磁盘目录名与 manifest.id 解耦（默认用 mutate 后的 manifest.id）。 */
    directoryName?: string;
    /** 磁盘版本目录与 manifest.version 解耦（默认用 mutate 后的 manifest.version）。 */
    directoryVersion?: string;
  }>;
  /** 追加原始文件（组合、字体等），相对族根。 */
  extraFiles?: Record<string, string | Uint8Array>;
  /** 用磁盘 source 还是内存 source（默认磁盘）。 */
  memory?: boolean;
}

/** 搭一棵完整的临时族根：family.json + blocks/<id>/<version>/ + 附加文件。 */
export async function setupFamily(spec?: FamilySetupSpec): Promise<FamilySetup> {
  const temp = await makeTempRoot();
  const family = validFamilyManifest();
  const files: Record<string, string | Uint8Array> = {};

  for (const block of spec?.blocks ?? []) {
    const manifest = block.build.manifest;
    block.mutate?.(manifest);
    finalizeDigest(manifest);
    const dirName = block.directoryName ?? manifest.id;
    const dirVersion = block.directoryVersion ?? manifest.version;
    const versionDir = `blocks/${dirName}/${dirVersion}`;
    for (const [relativePath, content] of Object.entries(block.build.files)) {
      files[`${versionDir}/${relativePath}`] = content;
    }
    files[`${versionDir}/block.json`] = JSON.stringify(manifest, null, 2);
    if (!block.omitFromFamily) {
      family.blocks.push({
        id: dirName,
        version: dirVersion,
        digest: block.familyDigest ?? manifest.digest,
      });
    }
  }

  spec?.family?.(family);
  // 族清单 digest 同样按 §16.4 计算（块清单已逐个 finalize）。
  family.digest = spec?.familyDigest ?? computeManifestDigest(family);
  // rawFamily: undefined = 正常写入；string = 原文替换；null = 整个文件缺失。
  if (spec?.rawFamily !== null) {
    files['family.json'] =
      spec?.rawFamily === undefined ? JSON.stringify(family, null, 2) : spec.rawFamily;
  }
  Object.assign(files, spec?.extraFiles ?? {});

  const source = spec?.memory ? new MemoryResourceSource() : createNodeResourceSource(temp.root);
  if (spec?.memory) {
    for (const [relativePath, content] of Object.entries(files)) {
      (source as MemoryResourceSource).addFile(relativePath, content);
    }
  } else {
    await writeTree(temp.root, files);
  }

  return {
    source,
    root: temp.root,
    family,
    cleanup: async () => {
      await temp.cleanup();
    },
  };
}

/** 读一块夹具原文（tests/fixtures/blocks/<name>/<file>），供构造有真实字节的样本。 */
export async function fixtureText(name: string, file: string): Promise<string> {
  const { readFile } = await import('node:fs/promises');
  return readFile(join(process.cwd(), 'tests', 'fixtures', 'blocks', name, file), 'utf8');
}
