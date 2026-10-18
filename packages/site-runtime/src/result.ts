import type { Diagnostic } from '@psb/core-schema';

/**
 * 本包自持的结果类型（D-051：形状跨包一致，但定义各包一份，L7 不反向依赖 L3）。
 *
 * 成功带 `value`；失败带至少一条诊断——渲染器不抛异常，所有“做不到”都要能定位。
 */
export type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };

/** 成功结果。 */
export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

/** 失败结果；调用方负责保证 `diagnostics` 非空（每条失败都带原因）。 */
export function fail<T>(diagnostics: Diagnostic[]): Result<T> {
  return { ok: false, diagnostics };
}
