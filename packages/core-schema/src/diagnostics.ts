/**
 * 46 条诊断 code 的唯一镜像（docs/specs/diagnostics.md §6.1～§6.10）。
 *
 * 落点契约：docs/specs/diagnostics.md §8.1、§11 要求这张表在 packages/core-schema；
 * docs/architecture/packages.md §5.1 把 DIAGNOSTIC_CODES 列进 core-schema 的冻结公开面。
 * L0 只给形状：这里不拼文案、不做判定（D-050）。
 * 顺序与文档一致；新增 code 必须先改冻结文档并开 ADR，不允许在代码里补一条。
 */
import type {
  DiagnosticParamValue,
  DiagnosticTarget,
  DiagnosticTargetKind,
  Severity,
} from './schema-diagnostics.js';

/** 诊断归类 = 检查时机（docs/specs/checks.md §7）：保存 / 关系 / 源码 / 发布。 */
export type DiagnosticCategory = 'save' | 'relation' | 'source' | 'publish';

/** 检查时机的别名；checks 的公开面沿用 CheckStage 这个名字。 */
export type CheckStage = DiagnosticCategory;

interface CodeEntry {
  readonly code: string;
  readonly severity: Severity;
  readonly category: DiagnosticCategory;
  readonly params: readonly string[];
  readonly targets: readonly DiagnosticTargetKind[];
}

const CODE_TABLE = [
  // §6.1 地址
  {
    code: 'address.invalid_chars',
    severity: 'error',
    category: 'save',
    params: ['locale', 'entityId', 'slug', 'char'],
    targets: ['address'],
  },
  {
    code: 'address.too_long',
    severity: 'error',
    category: 'save',
    params: ['slug', 'length', 'max'],
    targets: ['address'],
  },
  {
    code: 'address.duplicate',
    severity: 'error',
    category: 'save',
    params: ['locale', 'slug', 'count', 'ids'],
    targets: ['address'],
  },
  {
    code: 'address.reserved_word',
    severity: 'error',
    category: 'save',
    params: ['slug', 'reserved'],
    targets: ['address'],
  },
  {
    code: 'address.parent_prefix_mismatch',
    severity: 'error',
    category: 'save',
    params: ['locale', 'pageId', 'slug', 'parentSlug'],
    targets: ['page'],
  },
  // §6.2 媒体
  {
    code: 'media.missing_original',
    severity: 'error',
    category: 'relation',
    params: ['assetId', 'path', 'reason'],
    targets: ['asset'],
  },
  {
    code: 'media.sha256_mismatch',
    severity: 'error',
    category: 'relation',
    params: ['assetId', 'expected', 'actual'],
    targets: ['asset'],
  },
  {
    code: 'media.duplicate_suspected',
    severity: 'info',
    category: 'save',
    params: ['assetId', 'candidateId', 'width', 'height'],
    targets: ['asset'],
  },
  {
    code: 'media.delete_blocked_by_reference',
    severity: 'error',
    category: 'relation',
    params: ['assetId', 'count', 'ids'],
    targets: ['asset'],
  },
  // §6.3 作品
  {
    code: 'work.title_too_long',
    severity: 'error',
    category: 'save',
    params: ['entityKind', 'entityId', 'length', 'max'],
    targets: ['work', 'asset', 'collection', 'page'],
  },
  {
    code: 'work.single_asset_conflict',
    severity: 'error',
    category: 'save',
    params: ['assetId', 'count', 'workIds'],
    targets: ['asset'],
  },
  {
    code: 'work.series_single_member',
    severity: 'warning',
    category: 'relation',
    params: ['workId', 'memberCount'],
    targets: ['work'],
  },
  {
    code: 'work.cover_not_in_members',
    severity: 'error',
    category: 'save',
    params: ['workId', 'coverAssetId'],
    targets: ['work'],
  },
  {
    code: 'work.missing_asset',
    severity: 'error',
    category: 'relation',
    params: ['workId', 'assetId', 'field'],
    targets: ['work'],
  },
  // §6.4 作品集
  {
    code: 'collection.delete_blocked_by_page',
    severity: 'error',
    category: 'relation',
    params: ['collectionId', 'count', 'ids'],
    targets: ['collection'],
  },
  {
    code: 'collection.has_children',
    severity: 'error',
    category: 'relation',
    params: ['collectionId', 'count', 'ids'],
    targets: ['collection'],
  },
  // §6.5 页面
  {
    code: 'page.detail_preset_multiple',
    severity: 'error',
    category: 'save',
    params: ['count', 'ids'],
    targets: ['page'],
  },
  {
    code: 'page.module_follow_missing',
    severity: 'error',
    category: 'relation',
    params: ['pageId', 'moduleIndex', 'collectionId'],
    targets: ['module'],
  },
  {
    code: 'page.catalog_target_missing',
    severity: 'warning',
    category: 'publish',
    params: ['pageId', 'moduleIndex', 'entryIndex', 'entryTitle'],
    targets: ['module'],
  },
  {
    code: 'page.nav_missing_page',
    severity: 'error',
    category: 'save',
    params: ['navIndex', 'pageId'],
    targets: ['project'],
  },
  {
    code: 'page.nav_missing_translation',
    severity: 'warning',
    category: 'relation',
    params: ['navIndex', 'locale', 'pageId'],
    targets: ['project'],
  },
  // §6.6 项目
  {
    code: 'project.schema_too_new',
    severity: 'error',
    category: 'save',
    params: ['found', 'supported'],
    targets: ['project'],
  },
  {
    code: 'project.locale_not_declared',
    severity: 'warning',
    category: 'save',
    params: ['locale', 'declared', 'path'],
    targets: ['project'],
  },
  {
    code: 'project.preset_missing',
    severity: 'error',
    category: 'source',
    params: ['preset', 'path'],
    targets: ['project'],
  },
  // §6.7 构建
  {
    code: 'build.stale',
    severity: 'warning',
    category: 'publish',
    params: ['scopes', 'manifestPath'],
    targets: ['artifact'],
  },
  {
    code: 'build.asset_hash_mismatch',
    severity: 'error',
    category: 'publish',
    params: ['path', 'expected', 'actual'],
    targets: ['artifact'],
  },
  {
    code: 'build.link_policy_mixed',
    severity: 'error',
    category: 'publish',
    params: ['path', 'count', 'kind'],
    targets: ['artifact'],
  },
  {
    code: 'build.withdrawn_in_sitemap',
    severity: 'error',
    category: 'publish',
    params: ['pageId', 'slug', 'reason'],
    targets: ['artifact'],
  },
  // §6.8 Git
  {
    code: 'git.lock_conflict',
    severity: 'error',
    category: 'save',
    params: ['lockPath', 'pid', 'holder'],
    targets: ['repo'],
  },
  // §6.9 检查执行
  {
    code: 'check.result_stale',
    severity: 'warning',
    category: 'relation',
    params: ['checkId', 'ruleId', 'scopes'],
    targets: ['check'],
  },
  {
    code: 'check.rule_crashed',
    severity: 'error',
    category: 'relation',
    params: ['ruleId', 'stage', 'errorKind'],
    targets: ['check'],
  },
  // §6.10 模板
  {
    code: 'template.missing_manifest',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'path'],
    targets: ['artifact'],
  },
  {
    code: 'template.invalid_json',
    severity: 'error',
    category: 'source',
    params: ['path', 'line', 'reason'],
    targets: ['artifact'],
  },
  {
    code: 'template.duplicate_id',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'directoryName'],
    targets: ['artifact'],
  },
  {
    code: 'template.contract_mismatch',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'found', 'supported'],
    targets: ['artifact'],
  },
  {
    code: 'template.slot_unknown',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'slot', 'location'],
    targets: ['artifact'],
  },
  {
    code: 'template.module_not_accepted',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'slot', 'moduleType', 'pageId'],
    targets: ['page', 'artifact'],
  },
  {
    code: 'template.missing_layout',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'pageKind'],
    targets: ['artifact'],
  },
  {
    code: 'template.token_unknown',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'token'],
    targets: ['artifact'],
  },
  {
    code: 'template.style_missing',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'path'],
    targets: ['artifact'],
  },
  {
    code: 'template.important_override',
    severity: 'warning',
    category: 'source',
    params: ['templateId', 'selector', 'property'],
    targets: ['artifact'],
  },
  {
    code: 'template.style_budget',
    severity: 'warning',
    category: 'source',
    params: ['templateId', 'bytes', 'budget'],
    targets: ['artifact'],
  },
  {
    code: 'template.color_literal',
    severity: 'warning',
    category: 'source',
    params: ['templateId', 'path', 'line', 'literal'],
    targets: ['artifact'],
  },
  {
    code: 'template.breakpoint_unknown',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'path', 'breakpoint'],
    targets: ['artifact'],
  },
  {
    code: 'template.renderer_timeout',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'ms', 'scope'],
    targets: ['artifact'],
  },
  {
    code: 'template.renderer_escape',
    severity: 'error',
    category: 'source',
    params: ['templateId', 'capability'],
    targets: ['artifact'],
  },
] as const satisfies readonly CodeEntry[];
export type DiagnosticCode = (typeof CODE_TABLE)[number]['code'];

export interface DiagnosticCodeSpec {
  readonly code: DiagnosticCode;
  readonly severity: Severity;
  readonly category: DiagnosticCategory;
  readonly params: readonly string[];
  readonly targets: readonly DiagnosticTargetKind[];
}

/** 46 条 code 的只读清单，供 checks / validation / tests 查表。 */
export const DIAGNOSTIC_CODES: readonly DiagnosticCodeSpec[] = CODE_TABLE;

/**
 * 跨包统一的诊断形状（docs/architecture/packages.md §5.1、docs/ARCHITECTURE.md §11.5）。
 * `code` 收窄到 46 条业务 code；schema 级诊断另有 SchemaDiagnostic（diagnostics.md §7）。
 */
export interface Diagnostic {
  readonly code: DiagnosticCode;
  readonly severity: Severity;
  readonly params: Record<string, DiagnosticParamValue>;
  readonly target: DiagnosticTarget;
  readonly evidence?: { readonly path: string; readonly range?: readonly [number, number] };
}
