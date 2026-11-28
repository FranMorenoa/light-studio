import { DIAGNOSTIC_CODES } from '@psb/core-schema';
import type { Diagnostic, DiagnosticCategory, ResolvedPageBlocks } from '@psb/core-schema';

export function checkBlockContent(
  pages: readonly ResolvedPageBlocks[],
  stage: DiagnosticCategory,
  external: readonly Diagnostic[] = [],
): Diagnostic[] {
  const categories = new Map(DIAGNOSTIC_CODES.map((spec) => [spec.code, spec.category]));
  return [...pages.flatMap((page) => page.diagnostics), ...external].filter(
    (item) => categories.get(item.code) === stage,
  );
}
