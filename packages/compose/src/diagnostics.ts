/**
 * 诊断构造：只产出 `{ code, severity, params, target }`，不拼文案（AGENTS.md §3 红线 3）。
 *
 * `severity` 从 `DIAGNOSTIC_CODES` 查表，调用方不再手写，避免同一 code 在不同位置
 * 出现两种严重级（diagnostics.md §6 是唯一权威）。
 */
import { DIAGNOSTIC_CODES } from '@psb/core-schema';
import type {
  Diagnostic,
  DiagnosticCode,
  DiagnosticParamValue,
  DiagnosticTarget,
} from '@psb/core-schema';

const SEVERITY_BY_CODE = new Map<DiagnosticCode, Diagnostic['severity']>(
  DIAGNOSTIC_CODES.map((spec): [DiagnosticCode, Diagnostic['severity']] => [
    spec.code,
    spec.severity,
  ]),
);

/** 按 code 构造一条诊断；严重级查表，params 只放机器值。 */
export function diagnostic(
  code: DiagnosticCode,
  target: DiagnosticTarget,
  params: Record<string, DiagnosticParamValue>,
): Diagnostic {
  return { code, severity: SEVERITY_BY_CODE.get(code) ?? 'error', params, target };
}

/** 模块级诊断的 target id 口径：`<pageId>#<moduleIndex>`（diagnostics.md §4）。 */
export function moduleTarget(pageId: string, moduleIndex: number): DiagnosticTarget {
  return { kind: 'module', id: `${pageId}#${String(moduleIndex)}` };
}
