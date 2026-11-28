import { DIAGNOSTIC_CODES, type Diagnostic, type PageV2 } from '@psb/core-schema';
import { resolvePageBlocks } from '@psb/compose';
import { sha256Hex } from '@psb/media';
import { loadBlockSource } from './block-source.js';
import type { CliFailure } from './errors.js';

export async function validateBlockPageDraft(
  root: string,
  page: PageV2,
  options: {
    readonly toolVersion: string;
    readonly productionStyleFamilyRoots?: readonly string[];
  },
): Promise<
  | { readonly ok: true; readonly diagnostics: readonly Diagnostic[] }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  const loaded = await loadBlockSource(root, { ...options, pageOverride: page });
  if (!loaded.ok) return loaded;
  const diagnostics = [
    ...loaded.diagnostics,
    ...resolvePageBlocks(page, loaded.snapshot, {
      locale: loaded.snapshot.project.site.sourceLocale,
      purpose: 'production',
      sha256Hex,
    }).diagnostics,
  ];
  const categories = new Map(DIAGNOSTIC_CODES.map((entry) => [entry.code, entry.category]));
  const blocking = diagnostics.filter(
    (entry) =>
      entry.severity === 'error' && ['save', 'source'].includes(categories.get(entry.code) ?? ''),
  );
  return blocking.length > 0
    ? { ok: false, failure: { errorKind: 'diagnostics', diagnostics: blocking } }
    : { ok: true, diagnostics };
}
