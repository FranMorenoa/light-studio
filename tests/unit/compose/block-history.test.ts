import { describe, expect, it } from 'vitest';
import {
  blockHistoryViews,
  createBlockPageView,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type { SiteManifestV2 } from '../../../packages/core-schema/src/index.js';
import { hash, page, snapshot, review } from './block-helpers.js';
function fixture() {
  const source = snapshot([page([])]);
  const resolved = resolvePageBlocks(source.pages[0]!, source, review);
  return { source, current: [createBlockPageView(source, resolved)] };
}
describe('S5 historical neutral views', () => {
  it('carries old aliases and new moves without duplicating an occupied path', () => {
    const { source, current } = fixture();
    const previous = {
      pages: [
        { id: 'P1', kind: 'page', address: 'before', path: 'before/index.html' },
        { id: 'P1', kind: 'moved-alias', address: 'older', path: 'older/index.html' },
      ],
    } as SiteManifestV2;
    const views = blockHistoryViews({
      snapshot: source,
      current,
      previous,
      locale: 'zh',
      sha256Hex: hash,
    });
    expect(views.map((view) => view.path)).toEqual(['before/index.html', 'older/index.html']);
    expect(views.every((view) => view.movedTo === 'index.html')).toBe(true);
    const conflict = {
      ...previous,
      pages: [...previous.pages, { ...previous.pages[0]!, path: 'index.html', address: 'index' }],
    };
    expect(
      blockHistoryViews({
        snapshot: source,
        current,
        previous: conflict,
        locale: 'zh',
        sha256Hex: hash,
      }),
    ).toHaveLength(2);
  });
  it('uses trash metadata for withdrawn landings and deleted work destinations while excluding private content', () => {
    const { source, current } = fixture();
    source.project.addresses.zh!['D1'] = 'deleted-page';
    source.project.addresses.zh!['D2'] = 'deleted-work';
    source.project.addresses.zh!['W2'] = 'series';
    const detail = {
      ...current[0]!,
      id: 'W2',
      kind: 'detail' as const,
      path: 'series/index.html',
      address: 'series',
    };
    const views = blockHistoryViews({
      snapshot: source,
      current: [...current, detail],
      history: {
        deletedPages: [{ id: 'D1', title: 'Removed' }],
        deletedWorks: [{ id: 'D2', title: 'Removed work', assetId: 'A2', collectionIds: [] }],
      },
      locale: 'zh',
      sha256Hex: hash,
    });
    expect(views.map((view) => view.kind)).toEqual(['withdrawn', 'moved-alias']);
    expect(views[1]?.movedTo).toBe('series/index.html');
    expect(views.every((view) => view.resolved.dependencies.assetIds.length === 0)).toBe(true);
    expect(JSON.stringify(views)).not.toContain('private-A2');
    expect(
      views[0]?.resolved.dependencies.entries.some((entry) => entry.path === '.trash/landings'),
    ).toBe(true);
  });
});
