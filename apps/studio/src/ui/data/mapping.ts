/**
 * `Diagnostic` → `DiagnosisView` 的映射（P-Q07：ui-kit 只吃自有展示形状，
 * 映射写在 apps/studio）。内核只产出 `{ code, severity, params, target }`，
 * 不拼成品句子（G3）；这里按 code 查表插值——本表是 `@psb/i18n` 目录并入
 * 前的本树过渡文案，键名即 code。
 */
import type { DiagnosisView } from '@psb/ui-kit';

import { interpolate } from '../app/messages.js';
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
};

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
  const template = CODE_MESSAGES[diagnostic.code];
  if (template === undefined) {
    // 缺键回 code 本身（与 @psb/i18n 的 `[code]` 占位同一思路）：
    // 宁可给稳定标识，也不编一句可能误导的文案。
    return diagnostic.code;
  }
  return interpolate(
    template,
    Object.fromEntries(
      Object.entries(diagnostic.params).map(([key, value]) => [
        key,
        Array.isArray(value) ? value.join('、') : String(value),
      ]),
    ),
  );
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
