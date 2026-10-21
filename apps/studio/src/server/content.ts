/**
 * `content/**` 的读写路由服务（studio-http.md §3 的 `/api/content/**` 各行）。
 *
 * 只读路由（work / page / asset）不取 `.lock`（锁拦的是写，project-layout.md §7；
 * 读盘让外部编辑器的改动当场可见）。写路由（建 work / 删 work / 建合集 / 删合集 /
 * 删页面）与 save / import 同一条口径：`withWriteLock` 一次命令一把锁，锁内读盘 →
 * 按 core-schema 校验 → project-io 原子写，**不自动提交 Git**。删除不是销毁：
 * work / collection / page 走 project-io 的回收区写路径移入 `.trash/`（ADR-0038 §2.2、
 * ADR-0041 §2.3、ADR-0043 §2.2——界面与 CLI 同一条写路径，不另造第二份删除语义）；
 * 唯首页例外：`kind: 'home'` 的页面删除在路由层拒绝（ADR-0044 / D-183，站点入口不提供
 * 删除出口），信封用既有 precondition 形状 + `home-protected` token。
 *
 * 读盘一律走 `loadLayersTolerant`（ADR-0023）：坏内容文件被跳过并进 state.problems，
 * 一条坏 YAML 不许把素材引用查询或删除判定整个打挂。
 */

import { readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { CollectionSchema, WorkSchema, type Work } from '@psb/core-schema';
import {
  ID_PATTERN,
  canonicalJson,
  collectionsFilePath,
  pagesDirPath,
  readFrontMatter,
  readFrontMatterBody,
  worksDirPath,
  writeFrontMatter,
  writeTextAtomic,
  moveCollectionToTrash,
  movePageToTrash,
  moveWorkToTrash,
  type TrashOutcome,
  type TrashRecord,
} from '@psb/project-io';
import { loadLayersTolerant, withWriteLock } from '@psb/skill-cli';

import type { ImportDeps } from './import.js';
import { failureOf, ioFailure, preconditionFailure, schemaFailure } from './state.js';
import type { StudioFailure } from './types.js';

export interface WorkContent {
  readonly id: string;
  /** `Work` 去掉正文后的字段（studio-http.md §3 的 `frontmatter`，全小写）。 */
  readonly frontmatter: Record<string, unknown>;
  readonly body: string;
}

export type ContentResult<T> = { readonly ok: true; readonly value: T } | StudioFailure;

/**
 * 删除被拦下的失败信封：`precondition` 之外按 studio-http.md §3 的 delete 行
 * 附加机器字段——被页面引用回 `paths`（引用它的页面文件），有子合集回 `children`
 * （子合集 id 列表）。字段是机器数据不是文案，翻译在界面。
 */
export interface BlockedDeleteFailure {
  readonly ok: false;
  readonly errorKind: 'precondition';
  readonly precondition: {
    readonly reason: 'referenced' | 'has-children' | 'home-protected';
    readonly path: string;
  };
  readonly paths?: readonly string[];
  readonly children?: readonly string[];
}

/**
 * 删除成功载荷：`{ id }` 之外带回回收区落点与牵连清单（ADR-0041 §2.3「返回牵连清单」）。
 * `trashPath` 是文件 / 快照在 `.trash/` 里的相对路径（人工取回就从这里搬）；
 * `detached` 是删除时一并解除的引用：work 是所属合集 id，collection 是脱管成员 id。
 */
export interface DeletedEntityPayload {
  readonly id: string;
  readonly trashPath: string;
  readonly detached: readonly string[];
}

/**
 * 页面删除成功载荷（studio-http.md §3 的 page delete 行，ADR-0043 / D-182）。
 * `detached` 按契约记**牵连清单**——被移除的导航槽位（数字，删除前在
 * `project.navigation` 里的下标）与子页 id（字符串，原地保留不级联）；与 work /
 * collection 两行的「解除的引用 id」不同形，故单独成类型。机器数据，翻译在界面。
 */
export interface PageDeletedPayload {
  readonly id: string;
  readonly trashPath: string;
  readonly detached: readonly (string | number)[];
}

/** 失败半边的统一出口 `failureOf` 复用 state.ts 的导出（CLI 的 `Failure` + 信封的 `ok: false`）。 */
function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** id 直接拼进文件路径：不是 ULID 一律拒收（路径遍历在这里就死掉，save 同款）。 */
function idShapeFailure(rawId: string): StudioFailure {
  return failureOf({
    errorKind: 'usage',
    usage: { arg: 'id', expected: 'ULID', received: rawId },
  });
}

/** `content/assets.json` / `content/collections.json` 相对项目根的路径（失败载荷的 `path`）。 */
const ASSETS_INDEX_REL = 'content/assets.json';
const COLLECTIONS_INDEX_REL = 'content/collections.json';
const WORKS_REL_PREFIX = 'content/works';
const PAGES_REL_PREFIX = 'content/pages';

/** —— GET /api/content/work/:id 与 GET /api/content/page/:id 共用的读法 —— */
async function readEntityContent(
  root: string,
  rawId: string,
  dirPath: string,
  relPrefix: string,
  frontmatterExpectation: string,
): Promise<ContentResult<WorkContent>> {
  if (!ID_PATTERN.test(rawId)) {
    return idShapeFailure(rawId);
  }
  const file = join(dirPath, `${rawId}.md`);
  const relativePath = toPosix(relative(root, file));

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'not-found', path: relativePath },
      });
    }
    return failureOf({
      errorKind: 'env',
      params: { reason: 'io-error', stderrTail: describe(error) },
    });
  }

  const front = readFrontMatter(text);
  if (typeof front !== 'object' || front === null || Array.isArray(front)) {
    return failureOf({
      errorKind: 'schema',
      issues: [
        {
          path: 'frontmatter',
          expected: frontmatterExpectation,
          received: 'frontmatter 缺失或不是映射',
          sourceFile: relativePath,
        },
      ],
    });
  }
  const frontmatter = front as Record<string, unknown>;
  return {
    ok: true,
    value: { id: rawId, frontmatter, body: readFrontMatterBody(text) },
  };
}

/** GET /api/content/work/:id：编辑页要能打开「有病」的文件去修它，这里不做 schema 校验（见 readEntityContent）。 */
export async function readWorkContent(
  root: string,
  rawId: string,
): Promise<ContentResult<WorkContent>> {
  return readEntityContent(
    root,
    rawId,
    worksDirPath(root),
    WORKS_REL_PREFIX,
    'docs/specs/data-model.md §5 的 Work frontmatter 映射',
  );
}

/** GET /api/content/page/:id（studio-http.md §3）：形状同 work 那条。 */
export async function readPageContent(
  root: string,
  rawId: string,
): Promise<ContentResult<WorkContent>> {
  return readEntityContent(
    root,
    rawId,
    pagesDirPath(root),
    PAGES_REL_PREFIX,
    'docs/specs/data-model.md §6.2 的 Page frontmatter 映射',
  );
}

/**
 * GET /api/content/asset/:id：素材详情 + works 反向引用（studio-http.md §3）。
 *
 * `path` 是 Asset 的 `originalPath`（相对项目根）；素材库只读，不动 `assets.json`。
 */
export interface AssetUsage {
  readonly singleWorkId: string | null;
  readonly seriesWorkIds: readonly string[];
}

/**
 * works 反向引用的唯一实现（studio-http.md §3 的 `usage`）：单图看 `assetId`、
 * 组照看 `members` 含该 id。`GET /api/content/asset/:id` 与 `GET /api/library`
 * 共用这一个函数，不造第二套（红线 2）。
 */
export function assetUsageFromWorks(works: readonly Work[], assetId: string): AssetUsage {
  let singleWorkId: string | null = null;
  const seriesWorkIds: string[] = [];
  for (const work of works) {
    if (work.kind === 'single') {
      if (singleWorkId === null && work.assetId === assetId) {
        singleWorkId = work.id;
      }
    } else if (work.members.includes(assetId)) {
      seriesWorkIds.push(work.id);
    }
  }
  return { singleWorkId, seriesWorkIds };
}

export interface AssetDetail {
  readonly id: string;
  readonly path: string;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly usage: AssetUsage;
}

export async function readAssetDetail(
  root: string,
  rawId: string,
): Promise<ContentResult<AssetDetail>> {
  if (!ID_PATTERN.test(rawId)) {
    return idShapeFailure(rawId);
  }
  // 容错读：某件作品的 YAML 坏了，只少一条引用，素材详情照常回。
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const asset = layers.layers.assets.find((entry) => entry.id === rawId);
  if (asset === undefined) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: ASSETS_INDEX_REL },
    });
  }
  return {
    ok: true,
    value: {
      id: asset.id,
      path: asset.originalPath,
      mime: asset.mime,
      width: asset.width,
      height: asset.height,
      sha256: asset.sha256,
      usage: assetUsageFromWorks(layers.layers.works, rawId),
    },
  };
}

/**
 * —— GET /api/library：素材库与作品列表的一次性聚合（studio-http.md §3）——
 *
 * `assets` 是 `AssetSummary` 加 `usage`（与 asset/:id 同一处实现，见上），
 * `series` 是组照作品的 `{ id, memberCount }`（`memberCount` = `members.length`），
 * 消掉素材网格「被引用」与作品列表「组照 · N 张」的逐条 N 次轻量 GET
 * （ADR-0026 §3 第 5 项拍板，2026-10-19）。`kind` / `q` 是服务端过滤：
 * kind 按 mime 前缀，q 按标题与路径末段文件名大小写不敏感匹配。
 */
export interface LibraryAsset {
  readonly id: string;
  readonly path: string;
  readonly mime: string;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly title: string;
  readonly usage: AssetUsage;
}

export interface SeriesSummary {
  readonly id: string;
  readonly memberCount: number;
}

export interface LibraryPayload {
  readonly assets: readonly LibraryAsset[];
  readonly series: readonly SeriesSummary[];
}

export type LibraryKindQuery = 'image' | 'video';

export interface LibraryQuery {
  readonly kind?: LibraryKindQuery;
  readonly q?: string;
}

function fileNameOf(assetPath: string): string {
  return assetPath.split(/[\\/]/).pop() ?? assetPath;
}

export async function readLibrary(
  root: string | null,
  query: LibraryQuery,
): Promise<ContentResult<LibraryPayload>> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  // 容错读：坏内容文件只少一条引用/一件作品，聚合照常回。
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const kindPrefix = query.kind === undefined ? null : `${query.kind}/`;
  const needle = (query.q ?? '').trim().toLowerCase();
  const assets = layers.layers.assets
    .filter((asset) => kindPrefix === null || asset.mime.startsWith(kindPrefix))
    .filter(
      (asset) =>
        needle.length === 0 ||
        asset.title.toLowerCase().includes(needle) ||
        fileNameOf(asset.originalPath).toLowerCase().includes(needle),
    )
    .map((asset) => ({
      id: asset.id,
      path: asset.originalPath,
      mime: asset.mime,
      width: asset.width,
      height: asset.height,
      sha256: asset.sha256,
      title: asset.title,
      usage: assetUsageFromWorks(layers.layers.works, asset.id),
    }));
  const series = layers.layers.works
    .filter((work) => work.kind === 'series')
    .map((work) => ({ id: work.id, memberCount: work.members.length }));
  return { ok: true, value: { assets, series } };
}

/**
 * —— POST /api/content/work：建单图作品或组照（studio-http.md §3）——
 *
 * 服务端生成 ULID 与 createdAt；`title` 取素材的文件名（导入时落在 `Asset.title`
 * 里的那份）或「未命名组照」；`text` 空、`customFields: []`；组照的 `sceneNotes`
 * 是 schema 必填字段，初始为空表。coverAssetId 缺省按 null 落盘（跟随首张，M04-R02）。
 */
export type CreateWorkInput =
  | { readonly kind: 'single'; readonly assetId: string }
  | {
      readonly kind: 'series';
      readonly members: readonly string[];
      readonly coverAssetId?: string | null;
    };

export type CreatedId = { readonly id: string };

const SERIES_UNTITLED_TITLE = '未命名组照';

export async function createWork(
  root: string | null,
  input: CreateWorkInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => createWorkInsideLock(root, input, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function createWorkInsideLock(
  root: string,
  input: CreateWorkInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const knownAssets = new Set(layers.layers.assets.map((asset) => asset.id));

  // 被引用的 asset 不存在 → precondition（studio-http.md §3）：单图看 assetId，
  // 组照看 members 与 coverAssetId。
  const referencedIds =
    input.kind === 'single'
      ? [input.assetId]
      : [
          ...input.members,
          ...(input.coverAssetId === null || input.coverAssetId === undefined
            ? []
            : [input.coverAssetId]),
        ];
  if (referencedIds.some((assetId) => !knownAssets.has(assetId))) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: ASSETS_INDEX_REL },
    });
  }
  if (
    input.kind === 'series' &&
    input.coverAssetId !== undefined &&
    input.coverAssetId !== null &&
    !input.members.includes(input.coverAssetId)
  ) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'cover-not-in-members' },
    });
  }

  const workId = deps.newId();
  const base = {
    id: workId,
    text: {},
    customFields: [],
    createdAt: deps.now().toISOString(),
  };
  const work =
    input.kind === 'single'
      ? {
          ...base,
          kind: 'single' as const,
          // 「素材文件名」= 导入时按文件名落进 Asset.title 的那份（原件已是内容寻址名，
          // 原始文件名无处可查；I-03 的 20 字显示上限是检查器的事，不在 schema）。
          title: layers.layers.assets.find((asset) => asset.id === input.assetId)?.title ?? '',
          assetId: input.assetId,
        }
      : {
          ...base,
          kind: 'series' as const,
          title: SERIES_UNTITLED_TITLE,
          members: [...input.members],
          coverAssetId: input.coverAssetId ?? null,
          sceneNotes: {},
        };
  const workFile = join(worksDirPath(root), `${workId}.md`);
  const relativePath = toPosix(relative(root, workFile));
  const parsed = WorkSchema.safeParse(work);
  if (!parsed.success) {
    return schemaFailure(relativePath, parsed.error);
  }
  try {
    await writeTextAtomic(workFile, writeFrontMatter(parsed.data, ''));
  } catch (error) {
    return ioFailure(error);
  }
  deps.onFilesWritten([relativePath]);
  return { ok: true, value: { id: workId } };
}

/**
 * —— POST /api/content/work/:id/delete：移入回收区，不是销毁 ——
 *
 * 走 project-io 的 `moveWorkToTrash`（与 CLI 同一条写路径，ADR-0041 §2.3）：文件按
 * 原相对路径移入 `.trash/content/works/<id>.md`，从所属合集 `workIds` 移除并在返回值
 * 里记 `detached`，`project.addresses` 条目保留（ADR-0038 §2.4）。仍被页面 `fixed`
 * 引用时**拒绝删除**并回 `paths`（引用它的页面文件，studio-http.md §3）；页面引用
 * 作品只有这一条通道（模块 `source.mode === 'fixed'` 的 `workIds`，data-model.md §6.3）。
 * 锁语义不变：仍是一次删除一把 `.lock`，写路径自身不查锁。
 */
export async function deleteWork(
  root: string | null,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<DeletedEntityPayload> | BlockedDeleteFailure> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  if (!ID_PATTERN.test(rawId)) {
    return idShapeFailure(rawId);
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => deleteWorkInsideLock(root, rawId, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

/**
 * 回收区失败 → studio-http.md 信封：删除被拦复用既有 precondition 形状（被页面引用
 * 回 `paths`、有子合集回 `children`——失败载荷里的引用清单就是牵连清单），不新增
 * 诊断 code（ADR-0041 §2.3 影响下游；红线 4）。
 */
function trashFailureToEnvelope(
  outcome: Extract<TrashOutcome, { ok: false }>,
): BlockedDeleteFailure | StudioFailure {
  if (outcome.reason === 'referenced-by-page') {
    return {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'referenced', path: outcome.path },
      paths: (outcome.references?.pageIds ?? []).map(
        (pageId) => `${PAGES_REL_PREFIX}/${pageId}.md`,
      ),
    };
  }
  if (outcome.reason === 'has-children') {
    return {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'has-children', path: outcome.path },
      children: [...(outcome.references?.childCollectionIds ?? [])],
    };
  }
  if (outcome.reason === 'not-found') {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: outcome.path },
    });
  }
  // unreadable：盘上的东西读不了或写不动（索引损坏、rename 失败等），按 env 报。
  return failureOf({
    errorKind: 'env',
    params: { reason: 'io-error', stderrTail: outcome.detail ?? `unreadable: ${outcome.path}` },
  });
}

/** 删除成功载荷：id + 回收区落点 + 一并解除的引用（ADR-0041 §2.3）。 */
function trashedValue(record: TrashRecord): DeletedEntityPayload {
  return { id: record.id, trashPath: record.trashPath, detached: record.detached };
}

/**
 * 本次删除动过的盘面（监听抑制用）：原位置（文件没了）、回收区（文件进了）与
 * Git 面上的连带改动（`.gitignore` / `collections.json` / `project.json`）。
 */
function suppressPathsOf(record: TrashRecord): readonly string[] {
  return [...record.changedPaths, record.originalPath, record.trashPath];
}

async function deleteWorkInsideLock(
  root: string,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<DeletedEntityPayload> | BlockedDeleteFailure> {
  let outcome: TrashOutcome;
  try {
    outcome = await moveWorkToTrash(root, { id: rawId, deletedAt: deps.now().toISOString() });
  } catch (error) {
    // `.trash/manifest.json` 损坏时写路径抛出：没有清单就没有取回依据，按 env 报，不伪造成功。
    return ioFailure(error);
  }
  if (!outcome.ok) {
    return trashFailureToEnvelope(outcome);
  }
  deps.onFilesWritten(suppressPathsOf(outcome.record));
  return { ok: true, value: trashedValue(outcome.record) };
}

/**
 * —— POST /api/content/collection：建合集（studio-http.md §3）——
 *
 * 服务端生成 ULID；`order` 取同级（同 parentId，含根级）最大值 +1，空同级为 0；
 * `workIds: []`。parentId 给了但不存在 → precondition。
 */
export interface CreateCollectionInput {
  readonly name: string;
  readonly parentId?: string | null;
}

export async function createCollection(
  root: string | null,
  input: CreateCollectionInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => createCollectionInsideLock(root, input, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function createCollectionInsideLock(
  root: string,
  input: CreateCollectionInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const collections = [...layers.layers.collections];
  const parentId = input.parentId ?? null;
  if (parentId !== null && !collections.some((collection) => collection.id === parentId)) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: COLLECTIONS_INDEX_REL },
    });
  }
  const siblingOrders = collections
    .filter((collection) => collection.parentId === parentId)
    .map((collection) => collection.order);
  const order = siblingOrders.length === 0 ? 0 : Math.max(...siblingOrders) + 1;

  const collectionId = deps.newId();
  const parsed = CollectionSchema.safeParse({
    id: collectionId,
    parentId,
    name: input.name,
    order,
    workIds: [],
  });
  if (!parsed.success) {
    return schemaFailure(COLLECTIONS_INDEX_REL, parsed.error);
  }
  collections.push(parsed.data);
  const file = collectionsFilePath(root);
  try {
    await writeTextAtomic(file, canonicalJson(collections));
  } catch (error) {
    return ioFailure(error);
  }
  deps.onFilesWritten([toPosix(relative(root, file))]);
  return { ok: true, value: { id: collectionId } };
}

/**
 * —— POST /api/content/collection/:id/delete：移入回收区 ——
 *
 * 走 project-io 的 `moveCollectionToTrash`（ADR-0041 §2.3）：条目从 `collections.json`
 * 移除、单实体快照落 `.trash/content/collections/<id>.json`（原条目含 order 等全部
 * 字段原样保留），成员作品原地保留并在返回值里记 `detached`（脱管清单，D-131 不级联）。
 * 有子合集**或仍被页面 `follow` 引用**时拒绝删除（ADR-0037 §2.3 ⑥）：前者回 `children`、
 * 后者回 `paths`（引用它的页面文件）——follow 拦截是接回收区写路径带来的收紧，此前
 * 硬删不查页面引用。锁语义不变。
 */
export async function deleteCollection(
  root: string | null,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<DeletedEntityPayload> | BlockedDeleteFailure> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  if (!ID_PATTERN.test(rawId)) {
    return idShapeFailure(rawId);
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => deleteCollectionInsideLock(root, rawId, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function deleteCollectionInsideLock(
  root: string,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<DeletedEntityPayload> | BlockedDeleteFailure> {
  let outcome: TrashOutcome;
  try {
    outcome = await moveCollectionToTrash(root, { id: rawId, deletedAt: deps.now().toISOString() });
  } catch (error) {
    // `.trash/manifest.json` 损坏时写路径抛出：没有清单就没有取回依据，按 env 报，不伪造成功。
    return ioFailure(error);
  }
  if (!outcome.ok) {
    return trashFailureToEnvelope(outcome);
  }
  deps.onFilesWritten(suppressPathsOf(outcome.record));
  return { ok: true, value: trashedValue(outcome.record) };
}

/**
 * 页面删除成功载荷：写路径的 `TrashRecord.detached` 对页面恒为空（trash.ts 的字段
 * 语义是「解除的引用 id」），牵连清单在 `record.references` 里——按 studio-http.md
 * §3 本行契约把导航槽位与子页 id 装进载荷的 `detached`。
 */
function pageTrashedValue(record: TrashRecord): PageDeletedPayload {
  return {
    id: record.id,
    trashPath: record.trashPath,
    detached: [...record.references.navigationSlots, ...record.references.childPageIds],
  };
}

/**
 * —— POST /api/content/page/:id/delete：移入回收区（studio-http.md §3，ADR-0043 / D-182）——
 *
 * 走 project-io 的 `movePageToTrash`（与 CLI / 既有两条 delete 同一写路径，不另造
 * 第二份删除语义）：文件按原相对路径移入 `.trash/content/pages/<id>.md`，`project.json`
 * 里指向它的导航条目同步移除（I-10），`project.addresses` 条目保留（ADR-0038 §2.4）。
 * 页面删除**没有「被引用先拒绝」前置**（ADR-0043 §2.2）——其它页面 catalog 指向它的
 * 失效目标交既有检查在下次 `check` 报告（ADR-0037 §6.5 同款），写路径只拦「不存在 /
 * 读不了」。首页（`kind: 'home'`）**在路由层拒绝**（ADR-0044 / D-183）：锁内先判定再
 * 调写路径，给既有 precondition 信封形状 + 既有 kebab 风格 reason token
 * `home-protected`，零新增诊断 code（红线 4）。锁语义不变：仍是一次删除一把 `.lock`。
 */
export async function deletePage(
  root: string | null,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<PageDeletedPayload> | BlockedDeleteFailure> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  if (!ID_PATTERN.test(rawId)) {
    return idShapeFailure(rawId);
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => deletePageInsideLock(root, rawId, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function deletePageInsideLock(
  root: string,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<PageDeletedPayload> | BlockedDeleteFailure> {
  // —— 首页禁止删除（ADR-0044 / D-183）：锁内先判定，再动盘 ——
  // 判定直接读 frontmatter 的 `kind`（仓库对首页的既有定义：Page.kind === 'home'，
  // core-schema 的 PageKindSchema / data-model.md §6.2），不整页 schema 校验——有
  // 「病」的页面也能认出首页身份，修好之前更不许删站点入口。文件不存在或读不了时
  // 落到下面写路径的既有 not-found / unreadable 分支，信封形状不变。
  const sourceFile = join(pagesDirPath(root), `${rawId}.md`);
  const sourceRelative = toPosix(relative(root, sourceFile));
  let text: string | null = null;
  try {
    text = await readFile(sourceFile, 'utf8');
  } catch {
    // 读不了（不存在 / 无权限）：落到下面写路径的既有 not-found / unreadable 分支。
  }
  if (text !== null) {
    const front = readFrontMatter(text);
    if (
      typeof front === 'object' &&
      front !== null &&
      !Array.isArray(front) &&
      (front as Record<string, unknown>)['kind'] === 'home'
    ) {
      return {
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'home-protected', path: sourceRelative },
      };
    }
  }

  let outcome: TrashOutcome;
  try {
    outcome = await movePageToTrash(root, { id: rawId, deletedAt: deps.now().toISOString() });
  } catch (error) {
    // `.trash/manifest.json` 损坏时写路径抛出：没有清单就没有取回依据，按 env 报，不伪造成功。
    return ioFailure(error);
  }
  if (!outcome.ok) {
    // 页面删除实际只会得到 not-found / unreadable；referenced / has-children 两个
    // 分支对页面不可达，但函数是三类删除共用的映射，形状保持一致（红线 2）。
    return trashFailureToEnvelope(outcome);
  }
  deps.onFilesWritten(suppressPathsOf(outcome.record));
  return { ok: true, value: pageTrashedValue(outcome.record) };
}
