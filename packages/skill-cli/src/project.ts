/**
 * 读盘层：把用户项目目录读成内核包要的形状（`project-layout.md` §2–§5）。
 *
 * 这一层是 P4 之前仓库里缺的那块：`compose` / `checks` / `validation` 都只吃内存里
 * 的形状，谁把磁盘读成形状没有归属。字段来源只有 `project.json`、`content/**`、
 * `assets/**`，不重述任何契约。
 *
 * **frontmatter 归 `project-io` 解析（ADR-0019 / D-093）**：`project-layout.md:58` 写的是
 * 「YAML frontmatter + 正文」，`toolchain.md` §4.2 把 `yaml@2.9.1` 分配给 `project-io`。
 * 本文件直接调 `@psb/project-io` 的 `readFrontMatter`，不自己实现 YAML 子集——手写子集
 * 遇到引号、多行折叠就要修，§4.2 已明确否掉。
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';

import {
  AssetSchema,
  CollectionSchema,
  PageSchema,
  WorkSchema,
  type Asset,
  type Collection,
  type Page,
  type PageV2,
  type ProjectV2,
  type ScopedSourceFile,
  type Work,
} from '@psb/core-schema';
import {
  ASSETS_DIR_NAME,
  LATEST_SCHEMA_VERSION,
  ORIGINALS_DIR_NAME,
  PROJECT_FILE_NAME,
  PUBLIC_DIR_NAME,
  SUPPORTED_SCHEMA_VERSION,
  assetsIndexFilePath,
  collectionsFilePath,
  isProjectRoot,
  pagesDirPath,
  projectFilePath,
  readFrontMatter,
  readPageDocument,
  readProject,
  readProjectDocument,
  readSchemaVersion,
  worksDirPath,
  type Project,
} from '@psb/project-io';
import { sha256Hex } from '@psb/media';
import type { AssetArtifactFile } from '@psb/core-schema';

import { preconditionError, schemaError, versionError, type CliFailure } from './errors.js';
import type { SchemaIssue } from './envelope.js';

/** 读盘结果：成功给值，失败给一条已经填好载荷的 CLI 失败。 */
export type LoadResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: CliFailure };

export interface ProjectLayers {
  readonly root: string;
  readonly project: Project;
  readonly works: readonly Work[];
  readonly pages: readonly Page[];
  readonly assets: readonly Asset[];
  readonly collections: readonly Collection[];
  /** 五 scope 里属于「读盘」的三类：`project` / `content` / `assets`。 */
  readonly sourceFiles: readonly ScopedSourceFile[];
  /** 派生图档位（`assets/public/<sha>/<w>.webp`）；没有就空对象。 */
  readonly assetFiles: Readonly<Record<string, AssetArtifactFile[]>>;
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

function relativePosix(root: string, absolute: string): string {
  return toPosix(relative(root, absolute));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function issueOf(sourceFile: string, path: string): SchemaIssue {
  return {
    path,
    expected: '符合 docs/specs/data-model.md 的字段形状',
    received: '不符合',
    sourceFile,
  };
}

async function listMarkdown(dir: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  // 只回文件名，不回绝对路径：调用方自己拼目录，避免把绝对路径再 `join(root, …)` 一次。
  return entries.filter((name) => extname(name) === '.md').sort();
}

async function readJsonFile(file: string): Promise<unknown> {
  const text = await readFile(file, 'utf8');
  return JSON.parse(text.replace(/^\uFEFF/u, '')) as unknown;
}

export interface ContentLayers {
  readonly works: readonly Work[];
  readonly pages: readonly Page[];
  readonly assets: readonly Asset[];
  readonly collections: readonly Collection[];
  readonly sourceFiles: readonly ScopedSourceFile[];
}

/**
 * 读 `content/**` 与 `assets/originals/**`。
 *
 * 指纹口径照 `build-output.md` §4.1：文本型按 LF 规范化后的字节算，JSON 按
 * `canonicalJson` 算——这里对 `.md` 直接喂规范化后的 UTF-8，对 `*.json` 走
 * `canonicalJson(JSON.parse(...))`，二进制（原件）直接喂原始字节。
 */
export async function loadContent(root: string): Promise<LoadResult<ContentLayers>> {
  const loaded = await loadContentTolerant(root);
  if (loaded.issues.length > 0) {
    return { ok: false, failure: schemaError(loaded.issues) };
  }
  return { ok: true, value: loaded.value };
}

/**
 * 容错版读盘：坏文件跳过并记一条 issue，其余照读（Studio 总览与编辑页要用）。
 *
 * 严格版 `loadContent` 只是它在 issues 非空时回 `schemaError`——check/build 仍按
 * 契约在坏文件上失败（`skill-commands.md`），容错只服务「界面能打开并修」。
 */
export async function loadContentTolerant(
  root: string,
  options: { readonly skipPages?: boolean } = {},
): Promise<{ value: ContentLayers; issues: readonly SchemaIssue[] }> {
  const sourceFiles: ScopedSourceFile[] = [];
  const issues: SchemaIssue[] = [];

  const digestText = (bytes: Uint8Array): string => sha256Hex(bytes);
  const encoder = new TextEncoder();

  // project.json（scope: project）
  const projectFile = projectFilePath(root);
  const projectText = await readFile(projectFile, 'utf8');
  sourceFiles.push({
    path: PROJECT_FILE_NAME,
    sha256: digestText(
      encoder.encode(projectText.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n')),
    ),
    scope: 'project',
  });

  const readEntities = async <T>(
    dir: string,
    files: readonly string[],
    parse: (
      value: unknown,
    ) => { readonly ok: true; readonly value: T } | { readonly ok: false; readonly path: string },
    kindLabel: string,
  ): Promise<T[]> => {
    const out: T[] = [];
    for (const file of files) {
      const absolute = join(dir, file);
      const text = await readFile(absolute, 'utf8');
      const normalized = text.replace(/\r\n?/gu, '\n');
      sourceFiles.push({
        path: relativePosix(root, absolute),
        sha256: digestText(encoder.encode(normalized)),
        scope: 'content',
      });
      const front = readFrontMatter(normalized);
      if (front === null) {
        issues.push(
          issueOf(
            relativePosix(root, absolute),
            `${kindLabel} 的 frontmatter 不是可解析的 YAML 映射`,
          ),
        );
        continue;
      }
      const parsed = parse(front);
      if (!parsed.ok) {
        issues.push(issueOf(relativePosix(root, absolute), parsed.path));
        continue;
      }
      out.push(parsed.value);
    }
    return out;
  };

  const worksDir = worksDirPath(root);
  const works = await readEntities(
    worksDir,
    await listMarkdown(worksDir),
    (value) => {
      const parsed = WorkSchema.safeParse(value);
      return parsed.success
        ? { ok: true as const, value: parsed.data }
        : { ok: false as const, path: parsed.error.issues[0]?.path.join('.') ?? 'work' };
    },
    'work',
  );
  const pagesDir = pagesDirPath(root);
  const pages =
    options.skipPages === true
      ? []
      : await readEntities(
          pagesDir,
          await listMarkdown(pagesDir),
          (value) => {
            const parsed = PageSchema.safeParse(value);
            return parsed.success
              ? { ok: true as const, value: parsed.data }
              : { ok: false as const, path: parsed.error.issues[0]?.path.join('.') ?? 'page' };
          },
          'page',
        );

  const readJsonArray = async <T>(
    file: string,
    parse: (value: unknown) => { readonly ok: true; readonly value: T[] } | { readonly ok: false },
    label: string,
  ): Promise<T[]> => {
    let raw: unknown;
    try {
      raw = await readJsonFile(file);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') {
        return [];
      }
      throw error;
    }
    const text = await readFile(file, 'utf8');
    sourceFiles.push({
      path: relativePosix(root, file),
      sha256: digestText(encoder.encode(text.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n'))),
      scope: 'content',
    });
    const parsed = parse(raw);
    if (!parsed.ok) {
      issues.push(issueOf(relativePosix(root, file), label));
      return [];
    }
    return parsed.value;
  };

  const parseArray =
    <T>(schema: { safeParse(value: unknown): { success: boolean; data?: T } }) =>
    (value: unknown) => {
      const parsed = schema.safeParse(value);
      return parsed.success && parsed.data !== undefined
        ? { ok: true as const, value: parsed.data }
        : { ok: false as const };
    };

  const assets = await readJsonArray(
    assetsIndexFilePath(root),
    parseArray(AssetSchema.array()),
    'assets.json',
  );
  const collections = await readJsonArray(
    collectionsFilePath(root),
    parseArray(CollectionSchema.array()),
    'collections.json',
  );

  // assets/originals/** + assets/public/**（scope: assets，ADR-0002 第五 scope）
  for (const sub of [ORIGINALS_DIR_NAME, PUBLIC_DIR_NAME]) {
    const dir = join(root, ASSETS_DIR_NAME, sub);
    const files = await walkFiles(dir);
    for (const file of files) {
      let bytes: Buffer;
      try {
        bytes = await readFile(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
          continue;
        }
        throw error;
      }
      sourceFiles.push({
        path: relativePosix(root, file),
        sha256: sha256Hex(new Uint8Array(bytes)),
        scope: 'assets',
      });
    }
  }

  return {
    value: { works, pages, assets, collections, sourceFiles },
    issues,
  };
}

/** v2 内容读盘结果：项目根为 `ProjectV2`，页面为 `PageV2`（v1 `Page` 不混入）。 */
export interface BlockContentLayers {
  readonly project: ProjectV2;
  readonly works: readonly Work[];
  readonly pages: readonly PageV2[];
  readonly assets: readonly Asset[];
  readonly collections: readonly Collection[];
}

/**
 * 读合法 v2 的 `project.json`（W16 F1-02）。
 *
 * 只服务已确认是 v2 的调用点：v1 不在这里转换（`data-model.md` §11.3 禁止借读改写旧站），
 * 版本高于 `LATEST_SCHEMA_VERSION` 仍按 §4.2 退出码 6。
 */
export async function readBlockProject(root: string): Promise<LoadResult<ProjectV2>> {
  const found = await readSchemaVersion(root);
  if (found !== null && found > LATEST_SCHEMA_VERSION) {
    return { ok: false, failure: versionError({ found, supported: LATEST_SCHEMA_VERSION }) };
  }
  let document;
  try {
    document = await readProjectDocument(root);
  } catch (error) {
    return {
      ok: false,
      failure: schemaError([
        issueOf(PROJECT_FILE_NAME, `project.json 不是可解析的 v2 文档（${messageOf(error)}）`),
      ]),
    };
  }
  if (!document.ok) {
    return {
      ok: false,
      failure: schemaError([
        issueOf(PROJECT_FILE_NAME, 'project.json 的 schemaVersion 高于支持值'),
      ]),
    };
  }
  if (document.value.kind !== 'v2') {
    return {
      ok: false,
      failure: schemaError([
        issueOf(PROJECT_FILE_NAME, 'project.json 不是 v2（缺 site.styleFamily）'),
      ]),
    };
  }
  return { ok: true, value: document.value.value };
}

/**
 * 逐文件读 v2 页面：v1 页面与解析失败都记 issue，不阻断其它页面（与 v1 容错读盘同口径）。
 */
async function readBlockPagesTolerant(
  root: string,
): Promise<{ readonly pages: readonly PageV2[]; readonly issues: readonly SchemaIssue[] }> {
  const dir = pagesDirPath(root);
  const pages: PageV2[] = [];
  const issues: SchemaIssue[] = [];
  for (const name of await listMarkdown(dir)) {
    const sourceFile = `content/pages/${name}`;
    try {
      const document = await readPageDocument(root, name.slice(0, -3));
      if (document.kind === 'v1') {
        issues.push(issueOf(sourceFile, '不是 v2 页面（缺 layout）'));
        continue;
      }
      pages.push(document.value);
    } catch {
      issues.push(issueOf(sourceFile, '无法解析为 v2 页面'));
    }
  }
  return { pages, issues };
}

async function loadBlockContentInternal(root: string): Promise<
  | {
      readonly ok: true;
      readonly value: BlockContentLayers;
      readonly contentIssues: readonly SchemaIssue[];
      readonly pageIssues: readonly SchemaIssue[];
    }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  const project = await readBlockProject(root);
  if (!project.ok) {
    return project;
  }
  let content;
  try {
    content = await loadContentTolerant(root, { skipPages: true });
  } catch (error) {
    return {
      ok: false,
      failure: { errorKind: 'env', params: { reason: 'io-error', stderrTail: messageOf(error) } },
    };
  }
  const pages = await readBlockPagesTolerant(root);
  return {
    ok: true,
    value: {
      project: project.value,
      works: content.value.works,
      pages: pages.pages,
      assets: content.value.assets,
      collections: content.value.collections,
    },
    contentIssues: content.issues,
    pageIssues: pages.issues,
  };
}

/** 容错版 v2 内容读盘：坏作品/坏页面列 issue，供 `content list` / `show` 读目录。 */
export async function loadBlockContentTolerant(root: string): Promise<
  | {
      readonly ok: true;
      readonly value: BlockContentLayers;
      readonly issues: readonly SchemaIssue[];
    }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  const loaded = await loadBlockContentInternal(root);
  if (!loaded.ok) {
    return loaded;
  }
  return {
    ok: true,
    value: loaded.value,
    issues: [...loaded.contentIssues, ...loaded.pageIssues],
  };
}

/**
 * 严格版 v2 内容读盘。
 *
 * `includePages: false` 供 `work create` 使用：作品骨架与页面无关，页面坏文件不阻断创建；
 * works / collections / assets 仍严格校验。
 */
export async function loadBlockContent(
  root: string,
  options: { readonly includePages?: boolean } = {},
): Promise<LoadResult<BlockContentLayers>> {
  const loaded = await loadBlockContentInternal(root);
  if (!loaded.ok) {
    return loaded;
  }
  const issues =
    options.includePages === false
      ? loaded.contentIssues
      : [...loaded.contentIssues, ...loaded.pageIssues];
  if (issues.length > 0) {
    return { ok: false, failure: schemaError(issues) };
  }
  return {
    ok: true,
    value: options.includePages === false ? { ...loaded.value, pages: [] } : loaded.value,
  };
}

/** 递归列文件（不含隐藏目录与符号链接；`assets/**` 里没有这两类）。 */
async function walkFiles(dir: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return [];
    }
    throw error;
  }
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink() || entry.name.startsWith('.') || entry.name.endsWith('.tmp')) {
      continue;
    }
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(absolute)));
    } else if (entry.isFile()) {
      files.push(absolute);
    }
  }
  return files.sort();
}

/**
 * 派生图档位：`assets/public/<sha256>/<w>.webp|avif|jpeg`（`project-layout.md` §5）。
 *
 * 目录不存在就是空——`public/` 可重建，缺了不算 missing（§5）。
 */
export async function loadAssetFiles(
  root: string,
  assets: readonly Asset[],
): Promise<Readonly<Record<string, AssetArtifactFile[]>>> {
  const bySha = new Map<string, Asset>();
  for (const asset of assets) {
    bySha.set(asset.sha256, asset);
  }
  const publicRoot = join(root, ASSETS_DIR_NAME, PUBLIC_DIR_NAME);
  const result: Record<string, AssetArtifactFile[]> = {};
  for (const file of await walkFiles(publicRoot)) {
    const name = basename(file);
    const ext = extname(name).slice(1);
    if (ext !== 'webp' && ext !== 'avif' && ext !== 'jpeg' && ext !== 'jpg') {
      continue;
    }
    const format = ext === 'jpg' ? 'jpeg' : ext;
    const width = Number.parseInt(basename(name, extname(name)), 10);
    if (!Number.isFinite(width) || width <= 0) {
      continue;
    }
    const rel = relativePosix(join(root, ASSETS_DIR_NAME), file);
    const sha = rel.split('/')[1] ?? '';
    const asset = bySha.get(sha);
    if (asset === undefined) {
      continue;
    }
    let bytes;
    let content;
    try {
      bytes = await stat(file);
      content = await readFile(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        continue;
      }
      throw error;
    }
    const bucket = result[asset.id] ?? [];
    bucket.push({
      path: `${ASSETS_DIR_NAME}/${rel}`,
      w: width,
      format,
      bytes: bytes.size,
      sha256: sha256Hex(new Uint8Array(content)),
    });
    result[asset.id] = bucket;
  }
  for (const bucket of Object.values(result)) {
    bucket.sort((left, right) => left.w - right.w);
  }
  return result;
}

/** 版本门（§4.2 第 1 步）：`project.json` 的 `schemaVersion` 高于支持值 ⇒ 退出码 6。 */
export async function versionGate(root: string): Promise<CliFailure | null> {
  const found = await readSchemaVersion(root);
  if (found === null) {
    return null;
  }
  if (found > SUPPORTED_SCHEMA_VERSION) {
    return versionError({ found, supported: SUPPORTED_SCHEMA_VERSION });
  }
  return null;
}

/** 读一个完整项目（不含模板）：非项目 ⇒ `precondition: 'not-a-project'`。 */
export async function loadLayers(root: string): Promise<LoadResult<ProjectLayers>> {
  // 先判「这里是不是项目根」：`readProject` 读不到文件时抛 `ProjectFileError`
  // （不是 ENOENT），只靠 catch 分不出来，会把「不是项目」误报成内部错误（退出码 5）。
  if (!(await isProjectRoot(root))) {
    return { ok: false, failure: preconditionError('not-a-project', root) };
  }

  const gate = await versionGate(root);
  if (gate !== null) {
    return { ok: false, failure: gate };
  }

  let project: Project;
  try {
    const result = await readProject(root);
    if (!result.ok) {
      return {
        ok: false,
        failure: schemaError([
          issueOf(PROJECT_FILE_NAME, 'project.json 不符合 docs/specs/data-model.md §4'),
        ]),
      };
    }
    project = result.value;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { ok: false, failure: preconditionError('not-a-project', root) };
    }
    throw error;
  }

  let content: ContentLayers;
  try {
    const loaded = await loadContent(root);
    if (!loaded.ok) {
      return { ok: false, failure: loaded.failure };
    }
    content = loaded.value;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { ok: false, failure: preconditionError('not-a-project', root) };
    }
    return {
      ok: false,
      failure: { errorKind: 'env', params: { reason: 'io-error', stderrTail: messageOf(error) } },
    };
  }

  const assetFiles = await loadAssetFiles(root, content.assets);

  return {
    ok: true,
    value: {
      root,
      project,
      works: content.works,
      pages: content.pages,
      assets: content.assets,
      collections: content.collections,
      sourceFiles: content.sourceFiles,
      assetFiles,
    },
  };
}

/**
 * 容错版 `loadLayers`：坏内容文件跳过并在 `issues` 里报出来，供 Studio 的
 * `open` / `state` 使用（S3）。项目根、版本门与 `project.json` 仍严格——
 * 那三样坏了没有「修一修还能用」的中间态。
 */
export async function loadLayersTolerant(
  root: string,
): Promise<
  | { readonly ok: true; readonly layers: ProjectLayers; readonly issues: readonly SchemaIssue[] }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  if (!(await isProjectRoot(root))) {
    return { ok: false, failure: preconditionError('not-a-project', root) };
  }
  const gate = await versionGate(root);
  if (gate !== null) {
    return { ok: false, failure: gate };
  }
  const projectResult = await readProject(root);
  if (!projectResult.ok) {
    return {
      ok: false,
      failure: schemaError([
        issueOf(PROJECT_FILE_NAME, 'project.json 不符合 docs/specs/data-model.md §4'),
      ]),
    };
  }
  const loaded = await loadContentTolerant(root);
  return {
    ok: true,
    layers: {
      root,
      project: projectResult.value,
      works: loaded.value.works,
      pages: loaded.value.pages,
      assets: loaded.value.assets,
      collections: loaded.value.collections,
      sourceFiles: loaded.value.sourceFiles,
      assetFiles: await loadAssetFiles(root, loaded.value.assets),
    },
    issues: loaded.issues,
  };
}
