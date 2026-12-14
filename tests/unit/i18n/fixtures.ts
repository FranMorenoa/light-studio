/**
 * 诊断 code 契约的测试期望值：逐字抄自 docs/specs/diagnostics.md §6 的 53 条 code 表。
 *
 * 61 条 code 与每条 code 的 params 键名是契约（diagnostics.md §4.2）：不增、不减、不改写。
 * 这份表是测试侧的唯一期望来源，任何一边漂移都会让 tests/unit/i18n 变红。
 */
export interface DiagnosticContract {
  readonly code: string;
  readonly params: readonly string[];
}

export const DIAGNOSTIC_CONTRACTS: readonly DiagnosticContract[] = [
  { code: 'address.invalid_chars', params: ['locale', 'entityId', 'slug', 'char'] },
  { code: 'address.too_long', params: ['slug', 'length', 'max'] },
  { code: 'address.duplicate', params: ['locale', 'slug', 'count', 'ids'] },
  { code: 'address.reserved_word', params: ['slug', 'reserved'] },
  { code: 'address.parent_prefix_mismatch', params: ['locale', 'pageId', 'slug', 'parentSlug'] },
  { code: 'media.missing_original', params: ['assetId', 'path', 'reason'] },
  { code: 'media.sha256_mismatch', params: ['assetId', 'expected', 'actual'] },
  { code: 'media.duplicate_suspected', params: ['assetId', 'candidateId', 'width', 'height'] },
  { code: 'media.delete_blocked_by_reference', params: ['assetId', 'count', 'ids'] },
  { code: 'work.title_too_long', params: ['entityKind', 'entityId', 'length', 'max'] },
  { code: 'work.single_asset_conflict', params: ['assetId', 'count', 'workIds'] },
  { code: 'work.series_single_member', params: ['workId', 'memberCount'] },
  { code: 'work.cover_not_in_members', params: ['workId', 'coverAssetId'] },
  { code: 'work.missing_asset', params: ['workId', 'assetId', 'field'] },
  { code: 'work.missing', params: ['workId', 'field'] },
  { code: 'collection.delete_blocked_by_page', params: ['collectionId', 'count', 'ids'] },
  { code: 'collection.has_children', params: ['collectionId', 'count', 'ids'] },
  { code: 'collection.cycle', params: ['collectionId', 'count', 'ids'] },
  { code: 'page.detail_preset_multiple', params: ['count', 'ids'] },
  { code: 'page.module_follow_missing', params: ['pageId', 'moduleIndex', 'collectionId'] },
  {
    code: 'page.catalog_target_missing',
    params: ['pageId', 'moduleIndex', 'entryIndex', 'entryTitle'],
  },
  { code: 'page.nav_missing_page', params: ['navIndex', 'pageId'] },
  { code: 'page.nav_missing_translation', params: ['navIndex', 'locale', 'pageId'] },
  { code: 'project.schema_too_new', params: ['found', 'supported'] },
  { code: 'project.locale_not_declared', params: ['locale', 'declared', 'path'] },
  { code: 'project.preset_missing', params: ['preset', 'path'] },
  { code: 'build.stale', params: ['scopes', 'manifestPath'] },
  { code: 'build.asset_hash_mismatch', params: ['path', 'expected', 'actual'] },
  { code: 'build.link_policy_mixed', params: ['path', 'count', 'kind'] },
  { code: 'build.withdrawn_in_sitemap', params: ['pageId', 'slug', 'reason'] },
  { code: 'git.lock_conflict', params: ['lockPath', 'pid', 'holder'] },
  { code: 'check.result_stale', params: ['checkId', 'ruleId', 'scopes'] },
  { code: 'check.rule_crashed', params: ['ruleId', 'stage', 'errorKind'] },
  { code: 'template.missing_manifest', params: ['templateId', 'path'] },
  { code: 'template.invalid_json', params: ['path', 'line', 'reason'] },
  { code: 'template.duplicate_id', params: ['templateId', 'directoryName'] },
  { code: 'template.contract_mismatch', params: ['templateId', 'found', 'supported'] },
  { code: 'template.slot_unknown', params: ['templateId', 'slot', 'location'] },
  { code: 'template.slot_duplicate', params: ['templateId', 'slot', 'location'] },
  {
    code: 'template.module_not_accepted',
    params: ['templateId', 'slot', 'moduleType', 'pageId'],
  },
  { code: 'template.missing_layout', params: ['templateId', 'pageKind'] },
  { code: 'template.token_unknown', params: ['templateId', 'token'] },
  { code: 'template.style_missing', params: ['templateId', 'path'] },
  { code: 'template.important_override', params: ['templateId', 'selector', 'property'] },
  { code: 'template.style_budget', params: ['templateId', 'bytes', 'budget'] },
  { code: 'template.color_literal', params: ['templateId', 'path', 'line', 'literal'] },
  { code: 'template.breakpoint_unknown', params: ['templateId', 'path', 'breakpoint'] },
  { code: 'template.renderer_timeout', params: ['templateId', 'ms', 'scope'] },
  { code: 'template.renderer_escape', params: ['templateId', 'capability'] },
  { code: 'template.renderer_invalid', params: ['templateId', 'reason'] },
  { code: 'block.invalid_manifest', params: ['blockId', 'field', 'reason'] },
  { code: 'block.resource_invalid', params: ['blockId', 'resource', 'reason'] },
  { code: 'block.version_unsupported', params: ['blockId', 'found', 'supported'] },
  { code: 'block.adaptation_unsupported', params: ['blockId', 'resource', 'reason'] },
  { code: 'block.incompatible', params: ['blockId', 'reason'] },
  { code: 'block.params_invalid', params: ['blockId', 'field', 'reason'] },
  { code: 'block.binding_missing', params: ['blockId', 'inputName', 'entityId', 'kind'] },
  { code: 'block.content_insufficient', params: ['blockId', 'inputName', 'actual', 'min'] },
  { code: 'block.empty', params: ['blockId', 'inputName', 'mode'] },
  { code: 'block.overflow', params: ['blockId', 'inputName', 'actual', 'max'] },
  { code: 'block.fallback_unconfirmed', params: ['blockId', 'inputName', 'reason'] },
  { code: 'migration.edit_conflict', params: ['migrationId', 'actualSha256'] },
];

/** 界面文案键（messages/<locale>/ui.json）的期望键集。 */
export const UI_MESSAGE_KEYS: readonly string[] = [
  'ui.action.save',
  'ui.action.cancel',
  'ui.action.retry',
  'ui.state.loading',
  'ui.state.empty',
  'ui.label.required',
  'ui.error.unknown',
  'ui.state.readonly',
  'ui.page.moved.title',
  'ui.page.moved.body',
  'ui.page.withdrawn.title',
  'ui.page.withdrawn.body',
  'ui.block.empty',
  'ui.block.insufficient',
  'ui.block.invalid',
  'ui.block.not-found',
  'ui.block.home',
  'ui.block.destination',
  'ui.block.skip',
  'ui.block.navigation',
  'ui.block.languageSwitcher',
  'ui.block.enhancement-failed',
];

/** 界面文案的占位符契约：未列出的键必须没有占位符。 */
export const UI_MESSAGE_PLACEHOLDERS: Readonly<Record<string, readonly string[]>> = {
  'ui.error.unknown': ['code'],
  'ui.state.readonly': ['reason'],
  'ui.page.moved.title': ['title'],
  'ui.page.moved.body': ['title', 'href'],
  'ui.page.withdrawn.title': ['title'],
  'ui.page.withdrawn.body': ['title'],
};
