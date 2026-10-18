import { DIAGNOSTIC_CODES } from '@psb/core-schema';
import type {
  Diagnostic,
  DiagnosticCode,
  DiagnosticParamValue,
  DiagnosticTarget,
  Severity,
} from '@psb/core-schema';

/**
 * code → severity 的查表结果。
 *
 * 严重级归 `diagnostics.md`（规则只输出 code/params/target，不自己定级），
 * 这里从 `DIAGNOSTIC_CODES` 抄一份映射，避免在渲染器里重写第二份严重级。
 */
const SEVERITIES: ReadonlyMap<string, Severity> = new Map(
  DIAGNOSTIC_CODES.map((spec) => [spec.code, spec.severity] as const),
);

/** 按 `diagnostics.md` 的 code 表构造一条诊断；未登记的 code 退化为 error。 */
export function diagnostic(input: {
  code: DiagnosticCode;
  params: Record<string, DiagnosticParamValue>;
  target: DiagnosticTarget;
}): Diagnostic {
  return {
    code: input.code,
    severity: SEVERITIES.get(input.code) ?? 'error',
    params: input.params,
    target: input.target,
  };
}
