/**
 * `content/**` 的读写路由服务（studio-http.md §3 的 `/api/content/**` 各行）。
 *
 * 只读路由（work / page / asset）不取 `.lock`（锁拦的是写，project-layout.md §7；
 * 读盘让外部编辑器的改动当场可见）。写路由（建 work / 删 work / 建合集 / 删合集 /
 * 建页 / 复制页 / 删页面）与 save / import 同一条口径：`withWriteLock` 一次命令一把
 * 锁，锁内读盘 → 按 core-schema 校验 → project-io 原子写，**不自动提交 Git**。
 * 建页 / 复制页（ADR-0056 / D-195）：地址只写源语言、复制不复制导航、同级顺延
 * 逐页写回；首页与 `detail-preset` 不可复制（首页唯一、详情预设至多一个，I-09）。
 * 删除不是销毁：work / collection / page 走 project-io 的回收区写路径移入 `.trash/`
 * （ADR-0038 §2.2、ADR-0041 §2.3、ADR-0043 §2.2——界面与 CLI 同一条写路径，不另造
 * 第二份删除语义）；唯首页例外：`kind: 'home'` 的页面删除在路由层拒绝
 * （ADR-0044 / D-183，站点入口不提供删除出口），信封用既有 precondition 形状 +
 * `home-protected` token；有子页的删除同样拒绝（ADR-0056 / D-195，`has-children` +
 * 顶层 `children`——删父页会让子页的 I-07 地址前缀悬空）。
 *
 * 读盘一律走 `loadLayersTolerant`（ADR-0023）：坏内容文件被跳过并进 state.problems，
 * 一条坏 YAML 不许把素材引用查询或删除判定整个打挂。
 */

import { readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import {
  CollectionSchema,
  PageSchema,
  ProjectSchema,
  RESERVED_ADDRESSES,
  WorkSchema,
  checkAddressFormat,
  graphemeCount,
  type Work,
} from '@psb/core-schema';
import {
  ID_PATTERN,
  PROJECT_FILE_NAME,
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
  writeProject,
  type TrashOutcome,
  type TrashRecord,
} from '@psb/project-io';
import { loadLayersTolerant, withWriteLock } from '@psb/skill-cli';

import type { ImportDeps } from './import.js';
import {
  failureOf,
  ioFailure,
  preconditionFailure,
  schemaFailure,
  usageFailureOf,
} from './state.js';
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
 * `detached` 按契约记牵连清单——被移除的导航槽位（数字，删除前在
 * `project.navigation` 里的下标）；**子页 id 分量自 ADR-0056 / D-195 起恒空**
 * （有子页的删除被 `has-children` 守卫拒绝，`TrashRecord.references.childPageIds`
 * 字段保留只为兼容）。机器数据，翻译在界面。
 */
export interface PageDeletedPayload {
  readonly id: string;
  readonly trashPath: string;
  readonly detached: readonly number[];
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
 * —— POST /api/content/page：建页面（studio-http.md §3，ADR-0056 / D-195）——
 *
 * 服务端生成 ULID（`Page` 无 `createdAt` 字段，data-model §6.2 不增字段）；
 * `withdrawn: false`、`modules: []`、`intro` 源语言空串（不代写会印在站上的句子，
 * M09-R02）；地址只写源语言；`order` 省略 = 同级（同 `parentId`）最大值 +1。
 * 首页不是可新建的类型（路由层 `usage`）；`detail-preset` 至多一个（I-09）。
 */
export interface CreatePageInput {
  readonly kind: 'about' | 'gallery' | 'custom' | 'detail-preset';
  readonly title: string;
  readonly address: string;
  readonly parentId?: string | null;
  readonly order?: number;
  readonly inNavigation?: boolean;
}

export async function createPage(
  root: string | null,
  input: CreatePageInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  if (root === null) {
    return preconditionFailure('not-a-project');
  }
  const outcome = await withWriteLock(
    root,
    { appVersion: deps.appVersion },
    { waitSeconds: 0 },
    () => createPageInsideLock(root, input, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function createPageInsideLock(
  root: string,
  input: CreatePageInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const project = layers.layers.project;
  const pages = layers.layers.pages;
  const sourceLocale = project.site.sourceLocale;

  // —— 拒绝面（ADR-0056 §2.2-1）：标题按 trim 后校验与存储（I-03 字素上限）——
  const title = input.title.trim();
  const titleLength = graphemeCount(title);
  if (titleLength === 0 || titleLength > 20) {
    return usageFailureOf('title', 'trim 后 1–20 个字素（I-03）', `${titleLength} 个字素`);
  }
  // 地址格式与保留字复用 core-schema 的唯一权威（ADR-0010），不另写正则；
  // 保留字整串比对与 CHK-01 同口径（大小写不敏感）。
  if (!checkAddressFormat(input.address)) {
    return usageFailureOf(
      'address',
      'I-02 的地址格式（小写字母数字连字符分段、≤60 字素）',
      input.address,
    );
  }
  const reservedLower = RESERVED_ADDRESSES.map((word) => word.toLowerCase());
  if (reservedLower.includes(input.address.toLowerCase())) {
    return usageFailureOf('address', '非保留字（RESERVED_ADDRESSES，ADR-0010）', input.address);
  }
  const localeAddresses = project.addresses[sourceLocale] ?? {};
  if (Object.values(localeAddresses).includes(input.address)) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'duplicate-address', path: PROJECT_FILE_NAME },
    });
  }
  const parentId = input.parentId ?? null;
  if (parentId !== null) {
    const parent = pages.find((page) => page.id === parentId);
    if (parent === undefined) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'invalid-parent', path: `${PAGES_REL_PREFIX}/${parentId}.md` },
      });
    }
    // I-07：带父页时地址以「父页同语言地址 + /」开头；父页在该语言无地址则无从校验。
    const parentAddress = localeAddresses[parent.id];
    if (parentAddress !== undefined && !input.address.startsWith(`${parentAddress}/`)) {
      return usageFailureOf('address', `以父页地址 ${parentAddress}/ 开头（I-07）`, input.address);
    }
  }
  if (input.kind === 'detail-preset') {
    const existing = pages.find((page) => page.kind === 'detail-preset');
    if (existing !== undefined) {
      return failureOf({
        errorKind: 'precondition',
        precondition: {
          reason: 'detail-preset-exists',
          path: `${PAGES_REL_PREFIX}/${existing.id}.md`,
        },
      });
    }
  }

  // —— order：省略 = 同级最大 +1；显式给值则同级 ≥ 该值者顺延 +1（ADR-0056）——
  const siblings = pages.filter((page) => page.parentId === parentId);
  let order: number;
  let toBump: readonly { readonly id: string; readonly order: number }[] = [];
  if (input.order === undefined) {
    order = siblings.length === 0 ? 0 : Math.max(...siblings.map((page) => page.order)) + 1;
  } else {
    if (!Number.isInteger(input.order) || input.order < 0) {
      return usageFailureOf('order', '非负整数', String(input.order));
    }
    order = input.order;
    toBump = siblings.filter((page) => page.order >= order);
  }

  const id = deps.newId();
  const inNavigation = input.inNavigation === true;
  const parsedPage = PageSchema.safeParse({
    id,
    kind: input.kind,
    parentId,
    title,
    intro: { [sourceLocale]: '' },
    modules: [],
    inNavigation,
    order,
    withdrawn: false,
  });
  if (!parsedPage.success) {
    return schemaFailure(`${PAGES_REL_PREFIX}/${id}.md`, parsedPage.error);
  }
  // project.json：地址只写源语言；请求带 inNavigation: true 时同锁追加导航条目
  // （order 取末尾）——ADR-0057 §2.2 的「导航写入同步 frontmatter」在创建侧的落点。
  const addresses = {
    ...project.addresses,
    [sourceLocale]: { ...localeAddresses, [id]: input.address },
  };
  const navigation = inNavigation
    ? [
        ...project.navigation,
        {
          pageId: id,
          label: { [sourceLocale]: title },
          order:
            project.navigation.length === 0
              ? 0
              : Math.max(...project.navigation.map((entry) => entry.order)) + 1,
        },
      ]
    : project.navigation;
  const parsedProject = ProjectSchema.safeParse({ ...project, addresses, navigation });
  if (!parsedProject.success) {
    return schemaFailure(PROJECT_FILE_NAME, parsedProject.error);
  }

  try {
    await bumpPageOrders(root, toBump);
    await writeTextAtomic(
      join(pagesDirPath(root), `${id}.md`),
      writeFrontMatter(parsedPage.data, ''),
    );
    await writeProject(root, parsedProject.data);
  } catch (error) {
    return ioFailure(error);
  }
  deps.onFilesWritten([
    ...toBump.map((page) => `${PAGES_REL_PREFIX}/${page.id}.md`),
    `${PAGES_REL_PREFIX}/${id}.md`,
    PROJECT_FILE_NAME,
  ]);
  return { ok: true, value: { id } };
}

/**
 * —— POST /api/content/page/:id/duplicate：复制页面（studio-http.md §3，ADR-0056 / D-195）——
 *
 * 复制源页当前盘面：标题 / `intro` / `modules` / 正文原样深拷贝，**不修改任何用户
 * 文字**；`withdrawn: false`、`inNavigation: false`（不复制导航）；`parentId` 同
 * 原页；`order` 紧随原页（同级 order 大于原页者顺延 +1）。地址对每个「该语言有
 * 源页地址」的语言在最后一段追加 `-2`、`-3`……直到不冲突，自增结果超 I-02 的
 * 60 字素上限给 `precondition` / `invalid-state`（不静默截断）。首页与
 * `detail-preset` 拒绝复制（首页唯一；详情预设至多一个，I-09）。
 */
export async function duplicatePage(
  root: string | null,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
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
    () => duplicatePageInsideLock(root, rawId, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function duplicatePageInsideLock(
  root: string,
  rawId: string,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId>> {
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const project = layers.layers.project;
  const pages = layers.layers.pages;
  const sourceRelative = `${PAGES_REL_PREFIX}/${rawId}.md`;
  const source = pages.find((page) => page.id === rawId);
  if (source === undefined) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: sourceRelative },
    });
  }
  if (source.kind === 'home') {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: sourceRelative },
    });
  }
  if (source.kind === 'detail-preset') {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'detail-preset-exists', path: sourceRelative },
    });
  }

  // 地址逐语言自增：只动「存在源页地址」的语言，其余语言保持无地址。
  const id = deps.newId();
  const addresses: Record<string, Record<string, string>> = { ...project.addresses };
  for (const [locale, table] of Object.entries(project.addresses)) {
    const base = table[rawId];
    if (base === undefined) {
      continue;
    }
    const candidate = nextFreeAddress(base, new Set(Object.values(table)));
    if (candidate === null) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: sourceRelative },
      });
    }
    addresses[locale] = { ...table, [id]: candidate };
  }

  // 正文也是「当前盘面」的一部分：从源页文件读出原样带走（frontmatter 之外唯一
  // 的用户内容；ADR-0058 只让正文退出界面，不删数据）。
  let body: string;
  try {
    body = readFrontMatterBody(await readFile(join(pagesDirPath(root), `${rawId}.md`), 'utf8'));
  } catch (error) {
    return ioFailure(error);
  }
  const parsedPage = PageSchema.safeParse({
    id,
    kind: source.kind,
    parentId: source.parentId,
    title: source.title,
    intro: structuredClone(source.intro),
    modules: structuredClone(source.modules),
    inNavigation: false,
    order: source.order + 1,
    withdrawn: false,
  });
  if (!parsedPage.success) {
    return schemaFailure(`${PAGES_REL_PREFIX}/${id}.md`, parsedPage.error);
  }
  const parsedProject = ProjectSchema.safeParse({ ...project, addresses });
  if (!parsedProject.success) {
    return schemaFailure(PROJECT_FILE_NAME, parsedProject.error);
  }

  const toBump = pages
    .filter((page) => page.parentId === source.parentId && page.order > source.order)
    .map((page) => ({ id: page.id, order: page.order }));
  try {
    await bumpPageOrders(root, toBump);
    await writeTextAtomic(
      join(pagesDirPath(root), `${id}.md`),
      writeFrontMatter(parsedPage.data, body),
    );
    await writeProject(root, parsedProject.data);
  } catch (error) {
    return ioFailure(error);
  }
  deps.onFilesWritten([
    ...toBump.map((page) => `${PAGES_REL_PREFIX}/${page.id}.md`),
    `${PAGES_REL_PREFIX}/${id}.md`,
    PROJECT_FILE_NAME,
  ]);
  return { ok: true, value: { id } };
}

/**
 * 地址自增候选（ADR-0056 §2.2-2）：`base` 最后一段追加 `-2`、`-3`……直到该语言
 * 不冲突。候选超 I-02 的 60 字素返回 `null`——继续加序号只会更长，调用方拒绝且
 * 不静默截断用户选的地址。
 */
function nextFreeAddress(base: string, taken: ReadonlySet<string>): string | null {
  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!checkAddressFormat(candidate)) {
      return null;
    }
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
}

/**
 * 同级顺延：把 `pages` 里的页面逐个 `order + 1` 写回（保留正文与 frontmatter 的
 * 全部原键，只改 `order`）。创建的显式 order 插入与复制紧随原页共用这一条——同级
 * 重排永远一次写完（ADR-0056 / D-195）。文件读不出来 / frontmatter 不是映射时抛出，
 * 调用方按既有 `ioFailure` / env 口径包信封（tolerant 装载过的页面实际不会走到）。
 */
async function bumpPageOrders(
  root: string,
  pages: readonly { readonly id: string; readonly order: number }[],
): Promise<void> {
  for (const page of pages) {
    const file = join(pagesDirPath(root), `${page.id}.md`);
    const text = await readFile(file, 'utf8');
    const front = readFrontMatter(text);
    if (typeof front !== 'object' || front === null || Array.isArray(front)) {
      throw new Error(`frontmatter 不是映射：${toPosix(relative(root, file))}`);
    }
    await writeTextAtomic(
      file,
      writeFrontMatter({ ...front, order: page.order + 1 }, readFrontMatterBody(text)),
    );
  }
}

/**
 * 结构改写被拦下的失败信封（studio-http.md §3 的 structure / address 行）：
 * 改父级或改地址导致（子）页地址前缀不再合法（I-07）时给 `precondition` /
 * `invalid-state` + 信封顶层 `children`（不再合法的页面 id；与删除守卫同形，
 * D-134 顶层机器字段，界面翻译成标题回显）。级联改写地址不在写路径（ADR-0056）。
 */
export interface BlockedPageStructureFailure {
  readonly ok: false;
  readonly errorKind: 'precondition';
  readonly precondition: {
    readonly reason: 'invalid-state';
    readonly path: string;
  };
  readonly children: readonly string[];
}

/**
 * —— POST /api/content/page/:id/structure：改父级 / 同级排序（studio-http.md §3，
 * ADR-0056 / D-195，12-B S7）——
 *
 * 请求至少一键（缺一键 / 未知键在路由层给 `usage`）。`parentId` 不存在 →
 * `precondition` / `invalid-parent`；指向自己或自己的后代 → `precondition` /
 * `parent-cycle`（与合集换父同款）。`order` 非整数或 `< 0` → `usage`；同级重排
 * 一次写完：页面离开原同级组时后面的兄弟顺延 -1（补位），进入目标组时 order
 * 大于等于给定值的兄弟顺延 +1（与创建 / 复制的插入同式）——同组内换位两步叠加
 * 即干净的轮转，跨组移动各走各的，全程锁内原子。
 *
 * 本路由**不改地址**；改父级导致本页（含整个子树）地址前缀不再合法（I-07）时
 * 拒绝：`precondition` / `invalid-state` + 顶层 `children`（不再合法的页面 id，
 * 子树深度优先序）。仅调 `order` 或父级原样时不动地址、不做 I-07 判定——既有的
 * 不合法状态归检查链事后报，写路径只拦「这次操作新造成的破坏」。
 */
export interface UpdatePageStructureInput {
  readonly parentId?: string | null;
  readonly order?: number;
}

export async function updatePageStructure(
  root: string | null,
  rawId: string,
  input: UpdatePageStructureInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId> | BlockedPageStructureFailure> {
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
    () => updatePageStructureInsideLock(root, rawId, input, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function updatePageStructureInsideLock(
  root: string,
  rawId: string,
  input: UpdatePageStructureInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId> | BlockedPageStructureFailure> {
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const pages = layers.layers.pages;
  const addresses = layers.layers.project.addresses;
  const sourceRelative = `${PAGES_REL_PREFIX}/${rawId}.md`;
  const page = pages.find((entry) => entry.id === rawId);
  if (page === undefined) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: sourceRelative },
    });
  }

  const nextParentId = input.parentId !== undefined ? input.parentId : page.parentId;
  if (input.parentId !== undefined && input.parentId !== null) {
    const parent = pages.find((entry) => entry.id === input.parentId);
    if (parent === undefined) {
      return failureOf({
        errorKind: 'precondition',
        precondition: {
          reason: 'invalid-parent',
          path: `${PAGES_REL_PREFIX}/${String(input.parentId)}.md`,
        },
      });
    }
    // 换到自己的后代下面成环：沿新父级一路向上，碰到自己即拒（合集换父同式）。
    let cursor: string | null = input.parentId;
    while (cursor !== null) {
      if (cursor === rawId) {
        return failureOf({
          errorKind: 'precondition',
          precondition: { reason: 'parent-cycle', path: sourceRelative },
        });
      }
      cursor = pages.find((entry) => entry.id === cursor)?.parentId ?? null;
    }
  }

  let nextOrder = page.order;
  if (input.order !== undefined) {
    if (!Number.isInteger(input.order) || input.order < 0) {
      return usageFailureOf('order', '非负整数', String(input.order));
    }
    nextOrder = input.order;
  }

  // 改父级才动 I-07：子树（本页 + 全部后代）逐语言核对「父页地址 + /」前缀。
  if (nextParentId !== page.parentId) {
    const broken = brokenSubtreeAddresses(pages, addresses, rawId, nextParentId);
    if (broken.length > 0) {
      return {
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: sourceRelative },
        children: broken,
      };
    }
  }

  // —— 同级顺延（一次写完，锁内原子）——
  // 跨组移动：旧组补位（order > 原 order 者 -1），新组让位（order ≥ 目标者 +1），
  // 两组不相交、各算各的；组内换位：先补位（离开原槽位，后面的人 -1）再让位
  //（按补位后的临时 order ≥ 目标者 +1），两步叠加即干净的轮转（0←3 与 0→2 都验证
  // 过相对序不变）。shifts 存的是**最终** order 绝对值，写入用 writePageOrders。
  const others = pages.filter((entry) => entry.id !== rawId);
  const shifts: readonly { readonly id: string; readonly order: number }[] =
    page.parentId !== nextParentId
      ? [
          ...others
            .filter((entry) => entry.parentId === page.parentId && entry.order > page.order)
            .map((entry) => ({ id: entry.id, order: entry.order - 1 })),
          ...others
            .filter((entry) => entry.parentId === nextParentId && entry.order >= nextOrder)
            .map((entry) => ({ id: entry.id, order: entry.order + 1 })),
        ]
      : others
          .filter((entry) => entry.parentId === page.parentId)
          .map((entry) => {
            // 先补位（离开原槽位）得到临时位次，再按临时位次判是否让位（+1）——
            // 让位落在临时值上，不是原值上（否则组内上移会把后面的兄弟多推一格）。
            const temporary = entry.order - (entry.order > page.order ? 1 : 0);
            return {
              id: entry.id,
              original: entry.order,
              order: temporary >= nextOrder ? temporary + 1 : temporary,
            };
          })
          .filter((shift) => shift.order !== shift.original)
          .map(({ id, order }) => ({ id, order }));

  try {
    await writePageOrders(root, shifts);
  } catch (error) {
    return ioFailure(error);
  }

  const file = join(pagesDirPath(root), `${rawId}.md`);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    return ioFailure(error);
  }
  const front = readFrontMatter(text);
  if (typeof front !== 'object' || front === null || Array.isArray(front)) {
    return ioFailure(new Error(`frontmatter 不是映射：${sourceRelative}`));
  }
  try {
    await writeTextAtomic(
      file,
      writeFrontMatter(
        { ...front, parentId: nextParentId, order: nextOrder },
        readFrontMatterBody(text),
      ),
    );
  } catch (error) {
    return ioFailure(error);
  }
  deps.onFilesWritten([sourceRelative]);
  return { ok: true, value: { id: rawId } };
}

/**
 * 假设 `rootId` 的父级改为 `newParentId` 之后，子树（含本页）里逐语言核对
 * 「父页地址 + /」前缀（I-07）不再成立的页面 id（深度优先序，本页最先）。
 * 父页在该语言无地址则无从校验（与创建 / 地址路由同口径）；只报**本次换父
 * 新造成**的不合法——既有不合法状态归检查链事后报。
 */
function brokenSubtreeAddresses(
  pages: readonly { readonly id: string; readonly parentId: string | null }[],
  addresses: Readonly<Record<string, Readonly<Record<string, string>>>>,
  rootId: string,
  newParentId: string | null,
): readonly string[] {
  const parentOf = new Map<string, string | null>();
  for (const page of pages) {
    parentOf.set(page.id, page.id === rootId ? newParentId : page.parentId);
  }
  const childrenOf = new Map<string, string[]>();
  for (const page of pages) {
    const parent = parentOf.get(page.id) ?? null;
    if (parent === null) {
      continue;
    }
    const list = childrenOf.get(parent) ?? [];
    list.push(page.id);
    childrenOf.set(parent, list);
  }
  const broken: string[] = [];
  const visit = (id: string): void => {
    const parent = parentOf.get(id) ?? null;
    if (parent !== null) {
      for (const table of Object.values(addresses)) {
        const parentAddress = table[parent];
        const own = table[id];
        if (
          parentAddress !== undefined &&
          own !== undefined &&
          !own.startsWith(`${parentAddress}/`)
        ) {
          broken.push(id);
          break;
        }
      }
    }
    for (const child of childrenOf.get(id) ?? []) {
      visit(child);
    }
  };
  visit(rootId);
  return broken;
}

/** 把若干页面的 order 写成**绝对值**（结构与地址批的同级顺延用；保留正文与全部原键）。 */
async function writePageOrders(
  root: string,
  shifts: readonly { readonly id: string; readonly order: number }[],
): Promise<void> {
  for (const shift of shifts) {
    const file = join(pagesDirPath(root), `${shift.id}.md`);
    const text = await readFile(file, 'utf8');
    const front = readFrontMatter(text);
    if (typeof front !== 'object' || front === null || Array.isArray(front)) {
      throw new Error(`frontmatter 不是映射：${toPosix(relative(root, file))}`);
    }
    await writeTextAtomic(
      file,
      writeFrontMatter({ ...front, order: shift.order }, readFrontMatterBody(text)),
    );
  }
}

/**
 * —— POST /api/content/page/:id/address：按语言改地址（studio-http.md §3，
 * ADR-0056 / D-195，12-B S7）——
 *
 * 锁内只改 `project.addresses[locale][id]`，页面文件不动。`locale` 不在
 * `site.locales` → `usage`；格式 / 保留字同创建路由口径（`checkAddressFormat` /
 * `RESERVED_ADDRESSES`，ADR-0010，不另写正则）→ `usage`；同语言已被其他实体
 * 占用（I-01，比对时排除自己）→ `precondition` / `duplicate-address`。I-07 两个
 * 方向都在锁内判：**向上**——父页在同语言有地址而新地址不以「父页地址 + /」开头
 * → `usage`（与创建路由同口径）；**向下**——改后本页直接子页在该语言的地址前缀
 * 不再合法 → `precondition` / `invalid-state` + 顶层 `children`（不再合法的子页
 * id；级联改写不在本路由，ADR-0056）。旧地址的 `moved-alias` 跳转存根页语义不变
 *（ADR-0048 已接线：上一版产物清单里有旧地址时重建自动生成），本路由不做额外动作。
 */
export interface UpdatePageAddressInput {
  readonly locale: string;
  readonly address: string;
}

export async function updatePageAddress(
  root: string | null,
  rawId: string,
  input: UpdatePageAddressInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId> | BlockedPageStructureFailure> {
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
    () => updatePageAddressInsideLock(root, rawId, input, deps),
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

async function updatePageAddressInsideLock(
  root: string,
  rawId: string,
  input: UpdatePageAddressInput,
  deps: ImportDeps,
): Promise<ContentResult<CreatedId> | BlockedPageStructureFailure> {
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const project = layers.layers.project;
  const pages = layers.layers.pages;
  const sourceRelative = `${PAGES_REL_PREFIX}/${rawId}.md`;
  const page = pages.find((entry) => entry.id === rawId);
  if (page === undefined) {
    return failureOf({
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: sourceRelative },
    });
  }

  if (!project.site.locales.includes(input.locale)) {
    return usageFailureOf(
      'locale',
      `site.locales 之一（${project.site.locales.join(' | ')}）`,
      input.locale,
    );
  }
  if (!checkAddressFormat(input.address)) {
    return usageFailureOf(
      'address',
      'I-02 的地址格式（小写字母数字连字符分段、≤60 字素）',
      input.address,
    );
  }
  const reservedLower = RESERVED_ADDRESSES.map((word) => word.toLowerCase());
  if (reservedLower.includes(input.address.toLowerCase())) {
    return usageFailureOf('address', '非保留字（RESERVED_ADDRESSES，ADR-0010）', input.address);
  }
  const table = project.addresses[input.locale] ?? {};
  for (const [entityId, existing] of Object.entries(table)) {
    if (entityId !== rawId && existing === input.address) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'duplicate-address', path: PROJECT_FILE_NAME },
      });
    }
  }
  // 向上：父页在该语言有地址时，新地址必须以「父页地址 + /」开头。
  if (page.parentId !== null) {
    const parentAddress = table[page.parentId];
    if (parentAddress !== undefined && !input.address.startsWith(`${parentAddress}/`)) {
      return usageFailureOf('address', `以父页地址 ${parentAddress}/ 开头（I-07）`, input.address);
    }
  }
  // 向下：改后直接子页在该语言的地址前缀不再合法 → 拒绝并列出子页 id。
  const brokenChildren = pages
    .filter((entry) => entry.parentId === rawId)
    .filter((entry) => {
      const childAddress = table[entry.id];
      return childAddress !== undefined && !childAddress.startsWith(`${input.address}/`);
    })
    .map((entry) => entry.id);
  if (brokenChildren.length > 0) {
    return {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: sourceRelative },
      children: brokenChildren,
    };
  }

  const addresses = {
    ...project.addresses,
    [input.locale]: { ...table, [rawId]: input.address },
  };
  const parsedProject = ProjectSchema.safeParse({ ...project, addresses });
  if (!parsedProject.success) {
    return schemaFailure(PROJECT_FILE_NAME, parsedProject.error);
  }
  try {
    await writeProject(root, parsedProject.data);
  } catch (error) {
    return ioFailure(error);
  }
  deps.onFilesWritten([PROJECT_FILE_NAME]);
  return { ok: true, value: { id: rawId } };
}

/**
 * 页面删除成功载荷：写路径的 `TrashRecord.detached` 对页面恒为空（trash.ts 的字段
 * 语义是「解除的引用 id」），牵连清单在 `record.references` 里——按 studio-http.md
 * §3 本行契约把导航槽位装进载荷的 `detached`；**子页 id 分量自 ADR-0056 / D-195
 * 起恒空**（有子页的删除被守卫拒绝，不再有非空来源）。
 */
function pageTrashedValue(record: TrashRecord): PageDeletedPayload {
  return {
    id: record.id,
    trashPath: record.trashPath,
    detached: [...record.references.navigationSlots],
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
 * `home-protected`，零新增诊断 code（红线 4）。**有子页同样拒绝**（ADR-0056 /
 * D-195）：存在 `parentId` 指向该页的页面时给 `has-children` + 信封顶层 `children`
 * （子页 id，与合集删除同形）——删父页会让子页的 I-07 地址前缀悬空，「父先删光
 * 子」配回显比检查链事后报友好；守卫在锁内、移入回收区之前，`project-io` 零改动。
 * 锁语义不变：仍是一次删除一把 `.lock`。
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

  // —— 有子页拒绝（ADR-0056 / D-195）：锁内、移入回收区之前 ——
  // 判定读 pages 层（loadLayersTolerant 的容错口径），不动 `movePageToTrash` 的
  // 「是否拒绝属产品判断」边界（packages/project-io 零改动）；`children` 回显子页
  // id（与合集删除同形，D-134 顶层机器字段），界面翻译成标题显示。
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const childPageIds = layers.layers.pages
    .filter((page) => page.parentId === rawId)
    .map((page) => page.id);
  if (childPageIds.length > 0) {
    return {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'has-children', path: sourceRelative },
      children: childPageIds,
    };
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
