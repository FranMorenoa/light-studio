/**
 * U-：作品列表（renderToStaticMarkup，纯 props 驱动）。
 *
 * 覆盖画廊网格默认视图、精简表格视图、搜索与类型筛选、以及去素材库选片建作品主入口（#/library）。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { WorksView } from '../../../../apps/studio/src/ui/routes/WorksPage.js';
import type { WorksViewProps } from '../../../../apps/studio/src/ui/routes/WorksPage.js';
import { messages } from '../../../../apps/studio/src/ui/app/messages.js';
import type {
  AssetSummaryView,
  AssetUsageView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';
import { withImageStore } from './image-store-fixture.js';

const SINGLE = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const SERIES = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const ASSET_SINGLE = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const ASSET_IN_SERIES = '01JD8Q2W3X4Y5Z6A7B8C9DA001';

function asset(id: string, title: string): AssetSummaryView {
  return {
    id,
    path: `assets/originals/${id}.png`,
    mime: 'image/png',
    width: 8,
    height: 8,
    sha256: id.padEnd(64, '0').slice(0, 64),
    title,
  };
}

const WORKS: readonly WorkSummaryView[] = [
  { id: SERIES, kind: 'series', title: '山径八帧', badge: 'idle', coverAssetId: ASSET_IN_SERIES },
  { id: SINGLE, kind: 'single', title: '旷野独帧', badge: 'idle', coverAssetId: ASSET_SINGLE },
];

const ASSETS: readonly AssetSummaryView[] = [
  asset(ASSET_IN_SERIES, '山径 01'),
  asset(ASSET_SINGLE, '旷野'),
];

const USAGE: Readonly<Record<string, AssetUsageView>> = {
  [ASSET_IN_SERIES]: { singleWorkId: null, seriesWorkIds: [SERIES] },
  [ASSET_SINGLE]: { singleWorkId: SINGLE, seriesWorkIds: [] },
};

function props(overrides: Partial<WorksViewProps> = {}): WorksViewProps {
  return {
    works: WORKS,
    total: WORKS.length,
    assets: ASSETS,
    seriesCounts: { [SERIES]: 8 },
    usageByAssetId: USAGE,
    ...overrides,
  };
}

function render(next: WorksViewProps): string {
  return renderToStaticMarkup(withImageStore(createElement(WorksView, next)));
}

describe('作品列表：画廊网格与精简表格双视图', () => {
  it('默认画廊网格视图：页头导出去素材库选片入口，渲染缩略图卡片、徽章与编辑链接', () => {
    const html = render(props());
    expect(html).toContain(messages.nav.works);
    expect(html.match(/共 2 件/g)).toHaveLength(1);
    expect(html).toContain('当前显示 2 件');
    expect(html).toContain('href="#/library"');
    expect(html).not.toContain('href="#/import"');
    expect(html).toContain('去素材库选片建作品');
    expect(html).toContain('data-psb="works-gallery"');
    expect(html.match(/data-psb="works-card"/g)).toHaveLength(2);
    expect(html).toContain('href="#/works/' + SINGLE + '"');
    expect(html).toContain('旷野独帧');
    expect(html).toContain('山径八帧');
    expect(html).toContain(messages.works.kindSingle);
    expect(html).toContain('组照 · 8 张');
    expect(html).toContain(messages.works.badges.idle);
    expect(html).toContain(messages.works.editAction);
    expect(html).toContain(messages.works.editSeriesAction);
    expect(html).toContain('data-image="placeholder"');
  });

  it('精简表格视图：五列表头齐全，单图显示所属组照与破折号', () => {
    const html = render(props({ initialViewMode: 'table' }));
    expect(html).toContain('psb-workbench-table');
    for (const label of [
      messages.works.columns.title,
      messages.works.columns.kind,
      messages.works.columns.series,
      messages.works.columns.status,
      messages.works.columns.actions,
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain('山径八帧');
    expect(html).toContain(messages.works.noSeries);
  });

  it('搜索与类型筛选：按单图/组照与关键词精确过滤，无匹配给重置提示', () => {
    const singleOnly = render(props({ initialKindFilter: 'single' }));
    expect(singleOnly).toContain('旷野独帧');
    expect(singleOnly).not.toContain('山径八帧');
    expect(singleOnly).toContain('筛选结果：1 / 2 件');

    const seriesQuery = render(props({ initialQuery: '山径' }));
    expect(seriesQuery).toContain('山径八帧');
    expect(seriesQuery).not.toContain('旷野独帧');

    const emptyMatch = render(props({ initialQuery: '不存在的作品' }));
    expect(emptyMatch).toContain('没有匹配的作品');
    expect(emptyMatch).toContain('重置筛选');
  });

  it('空态主行动导向素材库选片建作品（#/library）', () => {
    const html = render(props({ works: [], total: 0, seriesCounts: {}, usageByAssetId: {} }));
    expect(html).toContain(messages.works.emptyTitle);
    expect(html).toContain(messages.works.emptyDescription);
    expect(html).toContain('href="#/library"');
    expect(html).not.toContain('href="#/import"');
    expect(html).not.toContain('psb-workbench-table');
  });
});
