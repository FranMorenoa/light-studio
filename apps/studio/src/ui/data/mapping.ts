/**
 * `Diagnostic` → `DiagnosisView` 的映射（P-Q07：ui-kit 只吃自有展示形状，
 * 映射写在 apps/studio）。内核只产出 `{ code, severity, params, target }`，
 * 不拼成品句子（G3）；这里按 code 查表插值——本表是 `@psb/i18n` 目录并入
 * 前的本树过渡文案，键名即 code。
 */
import type { DiagnosisView } from '@psb/ui-kit';

import { interpolate, uiLanguage } from '../app/messages.js';
import type { AppDiagnostic, ContentProblem } from './types.js';

/** code → 句子模板（占位符集合 = 该 code 的 params 键集合，diagnostics.md §4.2）。 */
const CODE_MESSAGES: Readonly<Record<string, string>> = {
  'address.too_long': '地址 {slug} 超过上限（当前 {length} 个显示字符，上限 {max}）',
  'address.duplicate': '语言 {locale} 下地址 {slug} 被 {count} 个实体使用（{ids}）',
  'address.reserved_word': '地址 {slug} 用了保留字 {reserved}',
  'work.cover_not_in_members': '组照封面不在成员里（封面素材 {coverAssetId}）',
  'work.series_single_member': '组照只有 {memberCount} 张，建议改为单图作品',
  'work.missing_asset': '作品引用的素材 {assetId} 不存在（字段 {field}）',
  'work.title_too_long':
    '{entityKind} {entityId} 的标题共 {length} 个字符，超过上限 {max}，请缩短后再保存',
  'page.nav_missing_translation': '导航第 {navIndex} 项缺 {locale} 文案',
  'page.catalog_target_missing': '目录项没有目标页',
  'project.locale_not_declared': '语言 {locale} 未在项目里声明（声明于 {path}）',
  'block.invalid_manifest': '板块「{blockId}」的说明文件（{field}）未通过检查：{reasonText}',
  'block.resource_invalid': '板块「{blockId}」的文件「{resource}」未通过检查：{reasonText}',
  'block.version_unsupported':
    '板块「{blockId}」的版本号（{found}）不受当前程序支持（支持 {supported}）',
  'block.adaptation_unsupported': '板块「{blockId}」的资源「{resource}」无法安全隔离：{reasonText}',
  'block.incompatible': '板块「{blockId}」与当前页面或站点不兼容（{reasonText}）',
  'block.params_invalid': '板块「{blockId}」的参数「{field}」无效（{reasonText}）',
  'block.binding_missing':
    '板块「{blockId}」的输入「{inputName}」缺少对应内容（{kind} {entityId}）',
  'block.content_insufficient':
    '板块「{blockId}」的输入「{inputName}」只有 {actual} 项内容，至少需要 {min} 项',
  'block.empty': '板块「{blockId}」的输入「{inputName}」暂无内容（{mode}）',
  'block.overflow': '板块「{blockId}」的输入「{inputName}」有 {actual} 项内容，超过上限 {max} 项',
  'block.fallback_unconfirmed':
    '板块「{blockId}」的输入「{inputName}」的少图展示确认尚未完成（{reasonText}）',
};

const EN_CODE_MESSAGES: Readonly<Record<string, string>> = {
  'address.too_long': 'Address {slug} exceeds limit ({length} chars, max {max})',
  'address.duplicate': 'Address {slug} in {locale} is used by {count} entities ({ids})',
  'address.reserved_word': 'Address {slug} uses reserved word {reserved}',
  'work.cover_not_in_members': 'Series cover is not in members (cover asset {coverAssetId})',
  'work.series_single_member':
    'Series has only {memberCount} photo; consider converting to single work',
  'work.missing_asset': 'Work references missing asset {assetId} (field {field})',
  'work.title_too_long':
    '{entityKind} {entityId} title is {length} chars (max {max}); shorten before saving',
  'page.nav_missing_translation': 'Navigation item {navIndex} is missing {locale} label',
  'page.catalog_target_missing': 'Catalog entry has no target page',
  'project.locale_not_declared': 'Locale {locale} is not declared in project ({path})',
  'block.invalid_manifest': 'Block "{blockId}" manifest ({field}) failed check: {reasonText}',
  'block.resource_invalid': 'Block "{blockId}" resource "{resource}" failed check: {reasonText}',
  'block.version_unsupported':
    'Block "{blockId}" version ({found}) is unsupported (supported {supported})',
  'block.adaptation_unsupported':
    'Block "{blockId}" resource "{resource}" cannot be adapted safely: {reasonText}',
  'block.incompatible':
    'Block "{blockId}" is incompatible with current page or site ({reasonText})',
  'block.params_invalid': 'Block "{blockId}" param "{field}" is invalid ({reasonText})',
  'block.binding_missing':
    'Block "{blockId}" input "{inputName}" is missing target content ({kind} {entityId})',
  'block.content_insufficient':
    'Block "{blockId}" input "{inputName}" has {actual} item(s), requiring at least {min}',
  'block.empty': 'Block "{blockId}" input "{inputName}" is empty ({mode})',
  'block.overflow':
    'Block "{blockId}" input "{inputName}" has {actual} item(s), exceeding max {max}',
  'block.fallback_unconfirmed':
    'Block "{blockId}" input "{inputName}" fallback acknowledgement is unconfirmed ({reasonText})',
};

const BLOCK_REASON_MESSAGES: Readonly<Record<string, string>> = {
  'official-name-conflict': '与官方板块重名，请更换一个新的板块名称',
  'fonts-not-allowed': '自定义板块不能自带字体文件，请改用系统字体',
  'provenance-rejected': '自定义板块来源状态必须为 approved',
  'block-json-missing': '缺少板块说明文件 block.json',
  'block-json-parse': '说明文件 block.json 格式不是合法的 JSON',
  'id-mismatch': 'block.json 里的板块名称与所在文件夹名称不一致',
  'version-mismatch': 'block.json 里的版本号与所在版本文件夹不一致',
  'digest-mismatch': '摘要校验不匹配（文件可能被修改但未更新摘要）',
  'case-collision': '文件夹或文件存在大小写冲突，请只保留一个命名',
  'variant-missing': '找不到声明的板块样式变体',
  'variant-ambiguous': '包含多个变体但未指定变体名称',
  schema: '字段格式不符合板块配置要求',
  missing: '文件缺失，请检查文件是否放在正确目录',
  bytes: '文件大小与 block.json 中声明的不一致',
  sha256: '文件内容指纹与 block.json 中声明的不一致',
  encoding: '文件不是有效的 UTF-8 编码文本',
  escape: '路径越界或包含非法跳转（不允许指向站点 blocks 目录之外）',
  'invalid-path': '文件名或路径格式不合法',
  'not-file': '目标路径不是普通文件或文件夹类型不匹配',
  'forbidden-html-tag': 'HTML 中包含禁止的标签（如 script、style、iframe、form 等）',
  'forbidden-html-attr': 'HTML 中包含禁止的属性（如内联事件 onclick、srcdoc、action 等）',
  'unsafe-html-url': 'HTML 中的图片或链接包含不安全协议或外网资源地址',
  'invalid-markup': 'HTML 中的内容占位标记格式不正确或未闭合',
  'css-parse': '样式文件 style.css 存在语法错误',
  'remote-import': '样式文件禁止使用 @import 引入外部样式',
  'remote-font': '样式文件禁止使用 @font-face 加载远程或自定义字体',
  'remote-url': '样式文件禁止引用外网地址或危险链接，必须保证完全离线可用',
  'selector-global': '样式中存在影响整站布局的全局规则（如固定定位或修改根字号）',
  'at-rule-unsupported': '样式中使用了不受支持的规则块',
  'html-reference': '样式引用的元素编号在 HTML 中不存在',
  'namespace-collision': 'HTML 中包含重复的编号或系统保留属性',
  'script-invalid-utf8': '脚本文件 script.mjs 不是合法的 UTF-8 文本',
  'script-too-large': '脚本文件 script.mjs 超过 32 KB 体积上限',
  'script-syntax-error': '脚本文件 script.mjs 存在语法错误',
  'script-import-forbidden': '脚本中禁止使用 import、require 或外部模块引入',
  'script-missing-init':
    '脚本必须且只能导出 init({ root, inputs, params, signal, reducedMotion }) 函数',
  'script-forbidden-network': '脚本中包含联网请求接口（如 fetch / WebSocket），自定义板块禁止联网',
  'script-forbidden-eval':
    '脚本中包含动态代码执行或原型链逃逸写法（如 eval / Function / constructor）',
  'script-forbidden-dom':
    '脚本中包含高危网页修改或跨页操作（如 innerHTML / document.write / window.open）',
  'script-forbidden-storage':
    '脚本中包含浏览器存储读写（如 cookie / localStorage / sessionStorage）',
  'script-dynamic-global-access': '脚本中存在不安全的全局对象动态读取或别名传递',
  'script-forbidden-api': '脚本中包含被禁用的语法或接口',
  'resource-missing': '找不到对应的板块文件或未通过校验',
  'page-kind': '该板块不支持当前页面类型',
  'not-authorized': '该输入不允许使用少图兜底展示',
};

const EN_BLOCK_REASON_MESSAGES: Readonly<Record<string, string>> = {
  'digest-mismatch': 'digest mismatch (content changed since acknowledgement)',
  'not-authorized': 'insufficient-content fallback is not permitted for this input',
  'page-kind': 'block does not support this page kind',
};

function explainBlockReason(reason: unknown, lang: 'zh-CN' | 'en'): string {
  const raw =
    typeof reason === 'string'
      ? reason
      : typeof reason === 'number' || typeof reason === 'boolean'
        ? String(reason)
        : '';
  if (lang === 'en') {
    return EN_BLOCK_REASON_MESSAGES[raw] ?? raw;
  }
  return BLOCK_REASON_MESSAGES[raw] ?? raw;
}

/** target.kind → 界面里的实体名（diagnostics.md §5 的十种 kind）。 */
const TARGET_KIND_LABELS: Readonly<Record<string, string>> = {
  project: '项目',
  asset: '素材',
  work: '作品',
  collection: '合集',
  page: '页面',
  module: '模块',
  address: '地址',
  artifact: '产物',
  repo: '仓库',
  check: '检查',
};

function targetLabelOf(target: AppDiagnostic['target']): string {
  const kindLabel = TARGET_KIND_LABELS[target.kind] ?? target.kind;
  return `${kindLabel} ${target.id}`;
}

/**
 * 读盘问题（state.problems）→ 右栏诊断条目。它们不是规则 code（diagnostics.md §7
 * 第一类：schema 级错误不进表），所以直接给文案与文件路径，不给 `[code]` 占位。
 */
export function toProblemViews(problems: readonly ContentProblem[]): readonly DiagnosisView[] {
  return problems.map((problem) => ({
    code: 'schema.invalid',
    severity: 'error' as const,
    message: `${problem.path}：${problem.expected}`,
    targetLabel: '内容文件',
    evidencePath: problem.path,
  }));
}

/** 诊断 code + params → 可读句子；缺表回 code 本身（发布面板与右栏共用）。 */
export function diagnosticMessage(diagnostic: AppDiagnostic): string {
  const lang = uiLanguage();
  const template =
    lang === 'en' ? EN_CODE_MESSAGES[diagnostic.code] : CODE_MESSAGES[diagnostic.code];
  if (template === undefined) {
    // 缺键回 code 本身（与 @psb/i18n 的 `[code]` 占位同一思路）：
    // 宁可给稳定标识，也不编一句可能误导的文案。
    return diagnostic.code;
  }
  const pairs: Array<readonly [string, string]> = Object.entries(diagnostic.params).map(
    ([key, value]) => [
      key,
      Array.isArray(value) ? value.join(lang === 'en' ? ', ' : '、') : String(value),
    ],
  );
  if (diagnostic.params['reason'] !== undefined) {
    pairs.push(['reasonText', explainBlockReason(diagnostic.params['reason'], lang)]);
  }
  return interpolate(template, Object.fromEntries(pairs));
}

export function toDiagnosisView(diagnostic: AppDiagnostic): DiagnosisView {
  const view: DiagnosisView = {
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnosticMessage(diagnostic),
    targetLabel: targetLabelOf(diagnostic.target),
  };
  const evidencePath = diagnostic.evidence?.path;
  if (evidencePath !== undefined) {
    return { ...view, evidencePath };
  }
  return view;
}

export function toDiagnosisViews(items: readonly AppDiagnostic[]): DiagnosisView[] {
  return items.map(toDiagnosisView);
}
