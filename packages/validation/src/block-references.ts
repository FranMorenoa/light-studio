import type { Diagnostic, ResolvedPageBlocks } from '@psb/core-schema';

export function blockReferenceDiagnostics(pages: readonly ResolvedPageBlocks[]): Diagnostic[] {
  return pages.flatMap((page) =>
    page.diagnostics.filter(
      (item) => item.code === 'block.binding_missing' || item.code === 'collection.cycle',
    ),
  );
}
