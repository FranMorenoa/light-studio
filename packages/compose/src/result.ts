/** D-051：每个包自己定义 Result，不从别的包 import。 */
import type { Diagnostic } from '@psb/core-schema';

export type Result<T> = { ok: true; value: T } | { ok: false; diagnostics: Diagnostic[] };

/** 内部便捷构造（不声明为公开面）。 */
export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function err<T>(diagnostics: Diagnostic[]): Result<T> {
  return { ok: false, diagnostics };
}
