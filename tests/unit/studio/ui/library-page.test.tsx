/**
 * U-：素材库页的三态与过滤（renderToStaticMarkup，纯 props 驱动，Wave 4 S2）。
 *
 * 覆盖任务书 S2 的三个局面：「空库」「有图」「筛选后为空」，另加过滤规则
 * （filterAssets 纯函数）、详情侧栏（尺寸 / sha256 前 8 位 / 被引用列表）与
 * 容器初渲。输入与点击的交互归 e2e（D-112），这里不引 testing-library——
 * 依赖白名单里没有它，testing.ts 的注释记了同一条规矩。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import {
  LibraryPage,
  LibraryView,
} from '../../../../apps/studio/src/ui/features/library/LibraryPage.js';
import type {
  LibraryDetailState,
  LibraryViewProps,
} from '../../../../apps/studio/src/ui/features/library/LibraryPage.js';
import {
  filterAssets,
  isUsed,
} from '../../../../apps/studio/src/ui/features/library/library-filter.js';
import {
  interpolate,
  messages,
  zhCNMessages,
} from '../../../../apps/studio/src/ui/app/messages.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';
import type {
  AssetSummaryView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';

const TEXT = zhCNMessages.library;

const ALLEY: AssetSummaryView = {
  id: '01JCQK5M7N9P2R4T6V8W0X8A',
  path: 'assets/originals/aa71f0f1e6e4a2d8c3b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0987654321fe.png',
  mime: 'image/png',
  width: 1200,
  height: 800,
  sha256: 'aa71f0f1e6e4a2d8c3b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0987654321fe',
  title: '巷口',
};
const TIDE: AssetSummaryView = {
  id: '01JCQK5M7N9P2R4T6V8W0X8B',
  path: 'assets/originals/bb82e1f2d5c3a4b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3f.png',
  mime: 'image/png',
  width: 1600,
  height: 900,
  sha256: 'bb82e1f2d5c3a4b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3f',
  title: '潮汐之间 01',
};
const CLIP: AssetSummaryView = {
  id: '01JCQK5M7N9P2R4T6V8W0X8C',
  path: 'assets/originals/cc93d2e3c4b5a6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f.mp4',
  mime: 'video/mp4',
  width: 1920,
  height: 1080,
  sha256: 'cc93d2e3c4b5a6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f',
  title: '街景短片',
};

const WORKS: readonly WorkSummaryView[] = [
  { id: '01JCQK5M7N9P2R4T6V8W0X4A', kind: 'series', title: '潮汐之间', badge: 'idle' },
  { id: '01JCQK5M7N9P2R4T6V8W0X4B', kind: 'single', title: '巷口', badge: 'idle' },
];

function baseProps(overrides: Partial<LibraryViewProps> = {}): LibraryViewProps {
  return {
    query: '',
    onQueryChange: () => undefined,
    kind: 'all',
    onKindChange: () => undefined,
    assets: [ALLEY, TIDE, CLIP],
    filtered: [ALLEY, TIDE, CLIP],
    usageById: {},
    onOpen: () => undefined,
    detail: { phase: 'idle' } satisfies LibraryDetailState,
    onCloseDetail: () => undefined,
    works: WORKS,
    selectedIds: [],
    onToggleSelect: () => undefined,
    coverAssetId: null,
    onCoverChange: () => undefined,
    onCreateSeries: () => undefined,
    creating: false,
    createError: null,
    onClearSelection: () => undefined,
    ...overrides,
  };
}

function renderView(props: LibraryViewProps): string {
  return renderToStaticMarkup(createElement(LibraryView, props));
}

describe('LibraryView 三态', () => {
  it('空库：显示空态文案，没有网格与被引用标记', () => {
    const html = renderView(baseProps({ assets: [], filtered: [] }));
    expect(html).toContain(TEXT.emptyTitle);
    expect(html).toContain(TEXT.emptyDescription);
    expect(html).not.toContain(TEXT.usageMark);
    expect(html).not.toContain(`<ul`);
    // 空库也显示「共 0 份素材」
    expect(html).toContain(interpolatedTotal(0));
  });

  it('有图：标题、尺寸在网格里，被引用的素材亮「被引用」标记', () => {
    const html = renderView(
      baseProps({
        usageById: { [ALLEY.id]: { singleWorkId: WORKS[1]?.id ?? null, seriesWorkIds: [] } },
      }),
    );
    expect(html).toContain(ALLEY.title);
    expect(html).toContain(CLIP.title);
    expect(html).toContain('1200×800');
    expect(html).toContain('1920×1080');
    // 只有一个素材被引用：标记恰好出现一次
    expect(html.split(TEXT.usageMark).length - 1).toBe(1);
    expect(html).toContain(`>${TEXT.heading}</h2>`);
    expect(html).toContain(interpolatedTotal(3));
  });

  it('筛选后为空：全量非空、过滤为空时显示「没有匹配」，不是空库文案', () => {
    const html = renderView(baseProps({ query: '不存在的文件名', filtered: [] }));
    expect(html).toContain(TEXT.noMatchTitle);
    expect(html).toContain(TEXT.noMatchDescription);
    expect(html).not.toContain(TEXT.emptyTitle);
    expect(html).not.toContain(TEXT.usageMark);
    expect(html).toContain(interpolatedTotal(0));
  });
});

describe('filterAssets 过滤规则（纯函数）', () => {
  const assets = [ALLEY, TIDE, CLIP];

  it('类型筛选按 mime 前缀：image 命中两张图，video 命中一段视频', () => {
    expect(filterAssets(assets, '', 'image').map((asset) => asset.id)).toEqual([ALLEY.id, TIDE.id]);
    expect(filterAssets(assets, '', 'video').map((asset) => asset.id)).toEqual([CLIP.id]);
    expect(filterAssets(assets, '', 'all')).toHaveLength(3);
  });

  it('关键词按标题匹配（大小写不敏感）；all 之外也能叠加类型筛选', () => {
    expect(filterAssets(assets, '巷口', 'all').map((asset) => asset.id)).toEqual([ALLEY.id]);
    expect(filterAssets(assets, '潮汐', 'image').map((asset) => asset.id)).toEqual([TIDE.id]);
    expect(filterAssets(assets, '潮汐', 'video')).toEqual([]);
  });

  it('关键词也按路径末段的文件名匹配；首尾空白先修剪', () => {
    expect(filterAssets(assets, 'cc93d2e3c4b5a6d7e8f9a0b1c2d3e4f5', 'all')).toEqual([CLIP]);
    expect(filterAssets(assets, '  街景短片  ', 'all').map((asset) => asset.id)).toEqual([CLIP.id]);
  });

  it('isUsed：单图或组照任一命中即算被引用，全空不算', () => {
    expect(isUsed({ singleWorkId: 'w', seriesWorkIds: [] })).toBe(true);
    expect(isUsed({ singleWorkId: null, seriesWorkIds: ['w'] })).toBe(true);
    expect(isUsed({ singleWorkId: null, seriesWorkIds: [] })).toBe(false);
  });
});

describe('LibraryView 详情侧栏', () => {
  it('就绪态：尺寸、sha256 前 8 位、单图与组照引用都翻成作品标题', () => {
    const detail: LibraryDetailState = {
      phase: 'ready',
      assetId: ALLEY.id,
      detail: {
        id: ALLEY.id,
        path: ALLEY.path,
        mime: ALLEY.mime,
        width: ALLEY.width,
        height: ALLEY.height,
        sha256: ALLEY.sha256,
        usage: {
          singleWorkId: '01JCQK5M7N9P2R4T6V8W0X4B',
          seriesWorkIds: ['01JCQK5M7N9P2R4T6V8W0X4A'],
        },
      },
    };
    const html = renderView(baseProps({ detail }));
    expect(html).toContain(`aria-label="${TEXT.detailHeading}"`);
    expect(html).toContain('1200×800');
    expect(html).toContain(ALLEY.sha256.slice(0, 8));
    expect(html).toContain(TEXT.usageSingleLabel);
    expect(html).toContain(TEXT.usageSeriesLabel);
    expect(html).toContain('巷口');
    expect(html).toContain('潮汐之间');
    expect(html).not.toContain(TEXT.usageNone);
  });

  it('未被引用的素材显示 usageNone；未知作品 id 回落显示 id 本身', () => {
    const detail: LibraryDetailState = {
      phase: 'ready',
      assetId: CLIP.id,
      detail: {
        id: CLIP.id,
        path: CLIP.path,
        mime: CLIP.mime,
        width: CLIP.width,
        height: CLIP.height,
        sha256: CLIP.sha256,
        usage: { singleWorkId: null, seriesWorkIds: [] },
      },
    };
    const html = renderView(baseProps({ detail }));
    expect(html).toContain(TEXT.usageNone);
    expect(html).not.toContain(TEXT.usageSingleLabel);
  });

  it('读取中与失败各有状态条；未打开时不渲染侧栏', () => {
    const loading = renderView(baseProps({ detail: { phase: 'loading', assetId: ALLEY.id } }));
    expect(loading).toContain(TEXT.detailLoading);
    expect(loading).toContain('role="status"');

    const failed = renderView(
      baseProps({ detail: { phase: 'failed', errorKind: 'precondition' } }),
    );
    expect(failed).toContain(TEXT.detailLoadFailed);
    expect(failed).toContain('role="alert"');

    expect(renderView(baseProps())).not.toContain(TEXT.detailHeading);
  });
});

describe('LibraryView 建组照（Wave 4 S3）', () => {
  it('无勾选：不出现建组照操作条，网格没有勾选框的选中态', () => {
    const html = renderView(baseProps());
    expect(html).not.toContain(TEXT.createSeries);
    expect(html).not.toContain(TEXT.selectedCount);
    expect(html).toContain(`type="checkbox"`);
  });

  it('有勾选（建组前置）：操作条给出已选计数、封面下拉（跟随首张 + 已选素材）与「建组照」', () => {
    const html = renderView(
      baseProps({
        selectedIds: [TIDE.id, ALLEY.id],
        coverAssetId: ALLEY.id,
      }),
    );
    expect(html).toContain(`aria-label="${TEXT.createSeriesBarLabel}"`);
    expect(html).toContain(interpolate(TEXT.selectedCount, { count: 2 }));
    expect(html).toContain(TEXT.createSeries);
    expect(html).toContain(TEXT.clearSelection);
    expect(html).toContain(TEXT.coverLabel);
    // 封面下拉：跟随首张 + 两个已选素材（选项集合即 cover ∈ members 的界面侧保证）
    expect(html).toContain(`<option value="">${TEXT.coverFollowFirst}</option>`);
    // 当前封面（巷口）带 selected，另一个已选素材是普通选项
    expect(html).toContain(`<option value="${ALLEY.id}" selected="">${ALLEY.title}</option>`);
    expect(html).toContain(`<option value="${TIDE.id}">${TIDE.title}</option>`);
    expect(html).not.toContain(`<option value="${CLIP.id}"`);
    // 勾选框选中态跟 selectedIds 走
    expect(html).toContain(`checked`);
  });

  it('建组照进行中按钮禁用并显示「正在建组照…」；失败显示 errorKind 提示', () => {
    const creating = renderView(baseProps({ selectedIds: [ALLEY.id], creating: true }));
    expect(creating).toContain(TEXT.creating);
    expect(creating).toContain('disabled');

    const failed = renderView(baseProps({ selectedIds: [ALLEY.id], createError: 'precondition' }));
    expect(failed).toContain(TEXT.createFailed);
    expect(failed).toContain('role="alert"');
  });
});

describe('LibraryPage 容器（mock client）', () => {
  it('初渲直接显示传入素材（usage 标记等异步回包后才有），空列表显示空态', () => {
    const withAssets = renderToStaticMarkup(
      createElement(LibraryPage, {
        client: createMockClient(),
        assets: [ALLEY, TIDE, CLIP],
        works: WORKS,
      }),
    );
    expect(withAssets).toContain(TEXT.heading);
    expect(withAssets).toContain(ALLEY.title);
    expect(withAssets).not.toContain(TEXT.usageMark);

    const empty = renderToStaticMarkup(
      createElement(LibraryPage, { client: createMockClient(), assets: [], works: [] }),
    );
    expect(empty).toContain(TEXT.emptyTitle);
  });
});

/** 「共 {count} 份素材」的插值结果（走生产入口 messages，防键漏传）。 */
function interpolatedTotal(count: number): string {
  return interpolate(messages.library.total, { count });
}
