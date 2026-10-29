/**
 * U-：作品列表（B1 S3，renderToStaticMarkup，纯 props 驱动）。
 *
 * 断言对象视图的语义骨架：页头与导入入口、五列表头、缩略图占位、类型 /
 * 所属组照 / 状态、编辑链接与空态。缩略图 URL 由图片 store 提供，SSR 下
 * 不跑 effect，因此这里只验占位结构；真实取图归 e2e / 视觉基线。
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
  // coverAssetId 派生口径（ADR-0057 / D-196）：组照首成员即封面兜底、单图 = 其素材。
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

describe('作品列表：对象视图', () => {
  it('页头给出总数与导入入口，表格五列齐全', () => {
    const html = render(props());
    expect(html).toContain(messages.nav.works);
    expect(html).toContain('共 2 件');
    expect(html).toContain(`href="#/import"`);
    expect(html).toContain(messages.works.importAction);
    for (const label of [
      messages.works.columns.title,
      messages.works.columns.kind,
      messages.works.columns.series,
      messages.works.columns.status,
      messages.works.columns.actions,
    ]) {
      expect(html).toContain(label);
    }
  });

  it('行内给出缩略图位、标题链接、类型与状态徽章', () => {
    const html = render(props());
    expect(html).toContain('href="#/works/' + SINGLE + '"');
    expect(html).toContain('旷野独帧');
    expect(html).toContain('山径八帧');
    expect(html).toContain(messages.works.kindSingle);
    expect(html).toContain('组照 · 8 张');
    expect(html).toContain(messages.works.badges.idle);
    expect(html).toContain(messages.works.editAction);
    expect(html).toContain(messages.works.editSeriesAction);
    // SSR 不取图：媒体位落在占位态，不出现假图。
    expect(html).toContain('data-image="placeholder"');
  });

  it('所属组照：单图显示引用它的组照标题，无引用给破折号', () => {
    const html = render(props());
    expect(html).toContain('山径八帧');
    expect(html).toContain(messages.works.noSeries);
  });

  it('空态给导入照片的主行动', () => {
    const html = render(props({ works: [], total: 0, seriesCounts: {}, usageByAssetId: {} }));
    expect(html).toContain(messages.works.emptyTitle);
    expect(html).toContain(messages.works.emptyDescription);
    expect(html).toContain(`href="#/import"`);
    expect(html).not.toContain('psb-workbench-table');
  });
});
