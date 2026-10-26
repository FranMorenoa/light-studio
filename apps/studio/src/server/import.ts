/**
 * 素材导入（studio-http.md §3 的 `/api/import/scan` 与 `/api/import/apply`）。
 *
 * scan 只读：列出目录里扩展名命中的图片，能读出元数据的才进候选（候选必须带
 * 尺寸与 mime，而 readImageMeta 读不出的文件——avif、损坏文件——本来就进不了
 * assets.json 的 `Asset.mime` 数据模型）；`total` 仍按扩展名命中数计，界面据此
 * 能看出「有文件被过滤掉了」。重复标记读项目现状 `content/assets.json`，是
 * 建议性的（scan 不在锁内）；apply 在锁内全部重验。
 *
 * apply 走 `.lock`（与 save 同款 `withWriteLock`，一次命令一把锁）：读现状 →
 * 逐个文件重算 sha256 / 尺寸 → 复制原件到 `assets/originals/<sha256>.<ext>` →
 * AssetSchema 校验后整份重写 `content/assets.json` → 可选每张建一个单图作品
 * （`content/works/<ULID>.md`）。文本走 project-io 的原子写，原件复制用
 * 「临时名 + rename」，避免半截文件顶着内容寻址的名字被当成有效原件。
 */

import { copyFile, mkdir, readdir, readFile, rename, stat } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import type { Dirent } from 'node:fs';

import { AssetSchema, WorkSchema, type Asset } from '@psb/core-schema';
import {
  createWorkerPool,
  planVariants,
  readImageMeta,
  renderVariants,
  sha256File,
} from '@psb/media';
import type { ImageMeta, MediaWorkerPool, VariantPlan } from '@psb/media';
import {
  assetsIndexFilePath,
  canonicalJson,
  originalsDirPath,
  publicDirPath,
  worksDirPath,
  writeFrontMatter,
  writeTextAtomic,
} from '@psb/project-io';
import { withWriteLock } from '@psb/skill-cli';

import {
  failureOf,
  ioFailure,
  preconditionFailure,
  schemaFailure,
  usageFailureOf,
} from './state.js';
import type { StudioFailure } from './types.js';

export type ImportResult<T> = { readonly ok: true; readonly value: T } | StudioFailure;

/** scan 的候选行（studio-http.md §3 的 ImportCandidate）。 */
export interface ImportCandidate {
  readonly path: string;
  readonly fileName: string;
  readonly bytes: number;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly duplicateOf: string | null;
}

export interface ImportScanValue {
  readonly directory: string;
  readonly candidates: readonly ImportCandidate[];
  readonly total: number;
}

export interface ImportedAsset {
  readonly assetId: string;
  readonly sha256: string;
  readonly originalPath: string;
  /** 装配期先置 null，`createWorks` 落盘后回填（studio-http.md §3 的语义）。 */
  workId: string | null;
}

export type ImportSkipReason = 'unsupported' | 'missing' | 'duplicate';

export interface ImportApplyValue {
  readonly imported: readonly ImportedAsset[];
  readonly skipped: readonly { readonly path: string; readonly reason: ImportSkipReason }[];
}

/** apply 需要的注入点（StudioService.importDeps 按结构提供）。 */
export interface ImportDeps {
  readonly appVersion: string;
  readonly now: () => Date;
  readonly newId: () => string;
  readonly onFilesWritten: (paths: readonly string[]) => void;
}

/** 扫描/导入只认这些扩展名（任务口径）；能否进数据模型由 readImageMeta 与 schema 再把关。 */
const IMPORTABLE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
]);

/** `Asset.mime` 的枚举值（data-model.md §4）；键是 readImageMeta 的 ImageFormat。 */
const FORMAT_MIME: Readonly<Record<ImageMeta['format'], Asset['mime']>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  tiff: 'image/tiff',
  heic: 'image/heic',
};

/** 扫描只看直接子文件：候选来源是「一个拍摄批次 / 一个导出文件夹」，不递归。 */
export async function scanDirectory(
  root: string | null,
  input: { directory: string },
): Promise<ImportResult<ImportScanValue>> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  if (input.directory.length === 0) {
    return usageFailureOf('directory', 'string', '(empty)');
  }
  const directory = resolve(input.directory);
  let entries: Dirent[];
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (isMissingEntry(error) || isWrongType(error)) {
      return usageFailureOf('directory', '存在的目录', input.directory);
    }
    return ioFailure(error);
  }

  const knownSha = await readKnownShaMap(root);
  const candidates: ImportCandidate[] = [];
  let total = 0;
  for (const entry of entries) {
    if (!entry.isFile() || !IMPORTABLE_EXTENSIONS.has(extensionOf(entry.name))) {
      continue;
    }
    total += 1;
    const absPath = join(directory, entry.name);
    const candidate = await describeCandidate(absPath, entry.name);
    if (candidate === null) {
      continue; // 元数据读不出（avif / 损坏）：计数但不进候选，apply 也进不去
    }
    candidates.push({ ...candidate, duplicateOf: knownSha.get(candidate.sha256) ?? null });
  }
  return { ok: true, value: { directory, candidates, total } };
}

async function describeCandidate(
  absPath: string,
  fileName: string,
): Promise<Omit<ImportCandidate, 'duplicateOf'> | null> {
  try {
    const [fileStat, sha256, meta] = await Promise.all([
      stat(absPath),
      sha256File(absPath),
      readImageMeta(absPath),
    ]);
    const mime = FORMAT_MIME[meta.format];
    if (mime === undefined) {
      return null;
    }
    return {
      path: absPath,
      fileName,
      bytes: fileStat.size,
      mime,
      width: meta.width,
      height: meta.height,
      sha256,
    };
  } catch {
    return null;
  }
}

/**
 * 项目的「已知指纹 → Asset id」表，供 scan 标重复。
 *
 * 读不出来（还没导入过 / 被外部改坏）就当空表：scan 是建议性的，apply 在锁内
 * 还会重判重复，这里不因为建议信息的缺失把只读扫描整个挡住。
 */
async function readKnownShaMap(root: string): Promise<ReadonlyMap<string, string>> {
  try {
    const parsed: unknown = JSON.parse(await readFile(assetsIndexFilePath(root), 'utf8'));
    if (!Array.isArray(parsed)) {
      return new Map();
    }
    const map = new Map<string, string>();
    for (const entry of parsed) {
      const result = AssetSchema.safeParse(entry);
      if (result.success) {
        map.set(result.data.sha256, result.data.id);
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

/**
 * apply：一次命令一把锁。锁内失败（schema / env / precondition）与锁本身失败
 * （locked / version）都原样进信封——与 state.ts 的 save 同一条口径。
 */
export async function applyImport(
  root: string | null,
  input: { directory: string; files: readonly string[]; createWorks: boolean },
  deps: ImportDeps,
): Promise<ImportResult<ImportApplyValue>> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => applyInsideLock(root, input, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function applyInsideLock(
  root: string,
  input: { directory: string; files: readonly string[]; createWorks: boolean },
  deps: ImportDeps,
): Promise<ImportResult<ImportApplyValue>> {
  const assetsFile = assetsIndexFilePath(root);
  const assetsRel = toPosix(relative(root, assetsFile));
  const existing = await readAssetsIndex(assetsFile, assetsRel);
  if (!existing.ok) {
    return existing;
  }
  const assets = existing.value;
  const knownSha = new Set(assets.map((asset) => asset.sha256));

  const imported: { readonly asset: Asset; readonly sourcePath: string }[] = [];
  const skipped: { path: string; reason: ImportSkipReason }[] = [];
  const originalsDir = originalsDirPath(root);

  for (const file of input.files) {
    const absPath = resolve(input.directory, file);
    const statOutcome = await statOrSkip(absPath, skipped);
    if (!statOutcome.ok) {
      return statOutcome;
    }
    const fileStat = statOutcome.value;
    if (fileStat === null) {
      continue;
    }
    const extension = extensionOf(absPath);
    if (!IMPORTABLE_EXTENSIONS.has(extension)) {
      skipped.push({ path: absPath, reason: 'unsupported' });
      continue;
    }
    let sha256: string;
    try {
      sha256 = await sha256File(absPath);
    } catch {
      skipped.push({ path: absPath, reason: 'unsupported' });
      continue;
    }
    // 重复只认指纹（M02-R05）：本批已导入过、或 assets.json 里已有，都跳过。
    if (knownSha.has(sha256)) {
      skipped.push({ path: absPath, reason: 'duplicate' });
      continue;
    }
    let meta: ImageMeta;
    try {
      meta = await readImageMeta(absPath);
    } catch {
      skipped.push({ path: absPath, reason: 'unsupported' });
      continue;
    }
    const mime = FORMAT_MIME[meta.format];
    if (mime === undefined) {
      skipped.push({ path: absPath, reason: 'unsupported' });
      continue;
    }

    const copyOutcome = await copyOriginal(originalsDir, sha256, extension, absPath);
    if (!copyOutcome.ok) {
      return copyOutcome;
    }
    // S5 / D-094（assetFiles 接线）：原图落地后生成派生图，落到 assets/public/<sha>/<w>.webp|avif。
    // 构建侧 `loadAssetFiles` 只扫这个目录，于是 manifest 的 `assets[].files` 才有值；
    // 派生目录可重建（project-layout.md §5），失败按 env 报，已复制的原件留着不脏。
    // 性能批（站长 2026-10-26 拍板，w11 手记 §9）：导入期**只出最小档缩略图**（B-01
    // 口径：用户等的是「条目进列表、缩略图可显示」）；完整派生档由路由层锁外后台
    // 补全（completePublicVariants）——补齐前构建可开站（只带低档），补齐后下次构建
    // 自然齐全，最终档位与 D-094 原语义一致。
    const variantsOutcome = await writePublicVariants(root, absPath, sha256, meta);
    if (!variantsOutcome.ok) {
      return variantsOutcome;
    }
    const asset: Asset = {
      id: deps.newId(),
      sha256,
      bytes: fileStat.size,
      mime,
      width: meta.width,
      height: meta.height,
      originalPath: toPosix(relative(root, copyOutcome.value)),
      importedAt: deps.now().toISOString(),
      title: titleFromFileName(absPath),
      text: {},
      exif: null,
      params: [],
    };
    const parsed = AssetSchema.safeParse(asset);
    if (!parsed.success) {
      return schemaFailure(assetsRel, parsed.error);
    }
    assets.push(parsed.data);
    knownSha.add(sha256);
    imported.push({ asset: parsed.data, sourcePath: absPath });
  }

  if (imported.length > 0) {
    try {
      await writeTextAtomic(assetsFile, canonicalJson(assets));
    } catch (error) {
      return ioFailure(error);
    }
  }

  const writtenPaths: string[] = imported.map((entry) => entry.asset.originalPath);
  const results: ImportedAsset[] = imported.map((entry) => ({
    assetId: entry.asset.id,
    sha256: entry.asset.sha256,
    originalPath: entry.asset.originalPath,
    workId: null,
  }));

  if (input.createWorks && imported.length > 0) {
    const worksOutcome = await createSingleWorks(root, imported, results, deps);
    if (!worksOutcome.ok) {
      return worksOutcome;
    }
    writtenPaths.push(...worksOutcome.value);
  }

  if (writtenPaths.length > 0) {
    writtenPaths.push(assetsRel);
    deps.onFilesWritten(writtenPaths);
  }
  return { ok: true, value: { imported: results, skipped } };
}

/** `content/assets.json` 读入并整份按 AssetSchema 校验：现状坏了就不写（不静默续写坏数据）。
 *
 * 文件**缺失**（ENOENT）按空表处理：`psb init` 不落这个文件（project-layout.md 标
 * optional），空项目首次导入是主路径——此前按 invalid-state 拒掉是缺陷（站长 2026-10-26
 * 拍板修复，与 scan 侧 `readKnownShaMap` 的容忍口径对齐）；读得出但内容坏（语法 /
 * 形状）仍然整批拒绝。 */
async function readAssetsIndex(
  assetsFile: string,
  relPath: string,
): Promise<ImportResult<Asset[]>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(assetsFile, 'utf8'));
  } catch (error) {
    if (isMissingEntry(error)) {
      return { ok: true, value: [] };
    }
    if (error instanceof SyntaxError) {
      return schemaFailure(relPath, { issues: [{ code: 'schema.invalid', path: [] }] });
    }
    return ioFailure(error);
  }
  if (!Array.isArray(parsed)) {
    return schemaFailure(relPath, { issues: [{ code: 'schema.invalid', path: [] }] });
  }
  const assets: Asset[] = [];
  for (const entry of parsed) {
    const result = AssetSchema.safeParse(entry);
    if (!result.success) {
      return schemaFailure(relPath, result.error);
    }
    assets.push(result.data);
  }
  return { ok: true, value: assets };
}

/** stat 失败进 skipped：文件不在（或不是文件）按 `missing`（value: null），其他 I/O 错误按 `env` 挡住整批。 */
async function statOrSkip(
  absPath: string,
  skipped: { path: string; reason: ImportSkipReason }[],
): Promise<ImportResult<{ size: number } | null>> {
  try {
    const fileStat = await stat(absPath);
    if (!fileStat.isFile()) {
      skipped.push({ path: absPath, reason: 'missing' });
      return { ok: true, value: null };
    }
    return { ok: true, value: fileStat };
  } catch (error) {
    if (isMissingEntry(error)) {
      skipped.push({ path: absPath, reason: 'missing' });
      return { ok: true, value: null };
    }
    return ioFailure(error);
  }
}

/**
 * 派生编码的进程内并发闸门（media pool：min(4, 核数-1)）。`renderVariants` 不传池是
 * 逐档串行编码——一张 24MP 全量档（≤4 宽 × webp+avif ≈ 8 次编码）串行 ≈ 3.9s 是
 * B-02 超预算的主因；接池后同张图多档并行（performance.md §3.2「并发度按实现默认值」）。
 */
const DERIVE_POOL = createWorkerPool();

/** 只保留最小宽度档的派生计划（导入期缩略图）：planVariants 恒有至少一档（cap 档）。 */
function thumbnailPlan(plan: VariantPlan): VariantPlan {
  const [smallest] = plan.widths;
  return smallest === undefined ? plan : { ...plan, widths: [smallest] };
}

/** 派生图写入（导入期）：只出最小档缩略图，`assets/public/<sha>/<w>.webp|avif`。 */
async function writePublicVariants(
  root: string,
  absPath: string,
  sha256: string,
  meta: ImageMeta,
): Promise<{ readonly ok: true } | StudioFailure> {
  try {
    await renderVariants(
      { absPath, sha256, outDir: join(publicDirPath(root), sha256), naming: 'public' },
      thumbnailPlan(planVariants(meta)),
      DERIVE_POOL,
    );
    return { ok: true };
  } catch (error) {
    return ioFailure(error);
  }
}

/** 后台补全的结局：completed = 成功补齐的素材数；failed 只计数不打断（可重跑自愈）。 */
export interface VariantCompletionSummary {
  readonly completed: number;
  readonly failed: number;
}

/**
 * 后台补全：为已导入素材补齐导入期未生成的完整派生档。已存在的档走缓存复用
 * （renderVariants 的 fresh 检查），只编码缺档；逐张串行、张内多档走池。
 *
 * 在**锁外**跑：派生目录可重建（project-layout.md §5）、media 写文件是临时名 +
 * rename，不碰任何内容文件，所以不需要 `.lock`；与下一次 applyImport 并发写同一
 * sha 目录时两端都是「算出同内容再原子换名」，最坏重复编码一次，无撕裂。
 * 失败按张计数、不抛——派生目录可重建，下次导入或重跑本函数即自愈（登记：暂无
 * 独立重试触发点，补齐前的低档中间态可正常开站）。
 */
export async function completePublicVariants(
  root: string,
  imported: readonly ImportedAsset[],
  pool: MediaWorkerPool = DERIVE_POOL,
): Promise<VariantCompletionSummary> {
  let completed = 0;
  let failed = 0;
  for (const entry of imported) {
    try {
      const absPath = join(root, entry.originalPath);
      const meta = await readImageMeta(absPath);
      await renderVariants(
        {
          absPath,
          sha256: entry.sha256,
          outDir: join(publicDirPath(root), entry.sha256),
          naming: 'public',
        },
        planVariants(meta),
        pool,
      );
      completed += 1;
    } catch {
      failed += 1;
    }
  }
  return { completed, failed };
}

/** 路由层的触发口：导入成功后 fire-and-forget 补全，错误不进信封、不打断服务。 */
export function scheduleVariantCompletion(root: string, imported: readonly ImportedAsset[]): void {
  if (imported.length === 0) {
    return;
  }
  void completePublicVariants(root, imported).catch(() => undefined);
}

/** 原件复制：临时名 + rename，保证 `assets/originals/<sha256>.<ext>` 要么完整要么不存在。 */
async function copyOriginal(
  originalsDir: string,
  sha256: string,
  extension: string,
  sourcePath: string,
): Promise<ImportResult<string>> {
  const target = join(originalsDir, `${sha256}${extension}`);
  try {
    await mkdir(originalsDir, { recursive: true });
    let targetExists = false;
    try {
      await stat(target);
      targetExists = true;
    } catch {
      targetExists = false;
    }
    if (!targetExists) {
      const temp = join(originalsDir, `.${sha256}.importing`);
      await copyFile(sourcePath, temp);
      await rename(temp, target);
    }
    return { ok: true, value: target };
  } catch (error) {
    return ioFailure(error);
  }
}

/** 每张导入的素材建一个单图作品（`content/works/<ULID>.md`，正文为空）。 */
async function createSingleWorks(
  root: string,
  imported: readonly { readonly asset: Asset; readonly sourcePath: string }[],
  results: ImportedAsset[],
  deps: ImportDeps,
): Promise<ImportResult<readonly string[]>> {
  const worksDir = worksDirPath(root);
  const written: string[] = [];
  try {
    await mkdir(worksDir, { recursive: true });
  } catch (error) {
    return ioFailure(error);
  }
  for (const [index, entry] of imported.entries()) {
    const work = {
      id: deps.newId(),
      kind: 'single',
      title: entry.asset.title,
      text: {},
      customFields: [],
      createdAt: deps.now().toISOString(),
      assetId: entry.asset.id,
    } as const;
    const result = results[index];
    if (result === undefined) {
      return failureOf({ errorKind: 'internal', params: { stage: 'import' } });
    }
    const parsed = WorkSchema.safeParse(work);
    if (!parsed.success) {
      return schemaFailure(`${WORKS_REL_PREFIX}/${work.id}.md`, parsed.error);
    }
    const file = join(worksDir, `${work.id}.md`);
    try {
      await writeTextAtomic(file, writeFrontMatter(parsed.data, ''));
    } catch (error) {
      return ioFailure(error);
    }
    result.workId = work.id;
    written.push(toPosix(relative(root, file)));
  }
  return { ok: true, value: written };
}

const WORKS_REL_PREFIX = 'content/works';

function titleFromFileName(absPath: string): string {
  const base = absPath.split(/[\\/]/).pop() ?? absPath;
  const withoutExtension = base.replace(/\.[^.]+$/, '');
  // schema 的 200 字符上限在这里兜住；显示字符 ≤20 是检查器（I-03）的事，不在 schema。
  return withoutExtension.slice(0, 200);
}

function extensionOf(name: string): string {
  return extname(name).toLowerCase();
}

function isMissingEntry(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
}

function isWrongType(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === 'ENOTDIR' || code === 'EINVAL';
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}
