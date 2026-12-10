/**
 * U3 照片与作品统一策展工作台 + 精编页扩展单测：
 * - 双档分段栏（作品 / 素材库 + 数量）、双下拉筛选（引用状态 / 类型）与搜索
 * - 作品列表新建组照按钮、素材库补扫相机参数 / 批量模式与按需弹出的右侧细节栏
 * - 单图/组照精编页新增公开显示切换、整组文案、追加成员模型与只读保护
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { MediaHostPage } from '../../../../apps/studio/src/ui/routes/MediaHostPage.js';
import {
  appendMembers,
  buildPatch,
  draftFromFrontmatter,
  isDirty,
  setSeriesText,
} from '../../../../apps/studio/src/ui/features/series-editor/series-editor-model.js';
import { SeriesEditorView } from '../../../../apps/studio/src/ui/features/series-editor/SeriesEditorView.js';
import { WorkEditorView } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorView.js';
import { ImageStoreContext } from '../../../../apps/studio/src/ui/data/image-context.js';
import { createImageStore } from '../../../../apps/studio/src/ui/data/images.js';
import type {
  AssetSummaryView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';
import { createClientFixture } from './client-fixture.js';

const ASSETS: readonly AssetSummaryView[] = [
  {
    id: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
    path: 'assets/originals/a1.jpg',
    mime: 'image/jpeg',
    width: 1600,
    height: 1000,
    sha256: 'a'.repeat(64),
    title: '港湾晨光',
  },
  {
    id: '01JD8Q2W3X4Y5Z6A7B8C9DA002',
    path: 'assets/originals/a2.jpg',
    mime: 'image/jpeg',
    width: 1000,
    height: 1500,
    sha256: 'b'.repeat(64),
    title: '雪夜街灯',
  },
  {
    id: '01JD8Q2W3X4Y5Z6A7B8C9DA003',
    path: 'assets/originals/a3.jpg',
    mime: 'image/jpeg',
    width: 1200,
    height: 1200,
    sha256: 'c'.repeat(64),
    title: '未入作品的原图',
  },
];

const WORKS: readonly WorkSummaryView[] = [
  {
    id: '01JD8Q2W3X4Y5Z6A7B8C9DW001',
    kind: 'single',
    title: '港湾晨光',
    badge: 'idle',
    coverAssetId: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
  },
  {
    id: '01JD8Q2W3X4Y5Z6A7B8C9DW002',
    kind: 'series',
    title: '冬日组曲',
    badge: 'idle',
    coverAssetId: '01JD8Q2W3X4Y5Z6A7B8C9DA002',
  },
];

function renderWithImages(node: React.ReactElement): string {
  const store = createImageStore({
    assetImage: () => Promise.resolve(null),
    importThumb: () => Promise.resolve(null),
  });
  return renderToStaticMarkup(createElement(ImageStoreContext.Provider, { value: store }, node));
}

describe('MediaHostPage 双档统一工作台（1:1 原型）', () => {
  it('作品档与素材库档展示双分段栏、双下拉筛选、补扫相机参数与按需详情栏', () => {
    const client = createClientFixture();
    const worksHtml = renderWithImages(
      createElement(MediaHostPage, {
        activeTab: 'all',
        assets: ASSETS,
        client,
        onImported: () => undefined,
        onOpenWork: () => undefined,
        onTabChange: () => undefined,
        totalWorks: WORKS.length,
        works: WORKS,
      }),
    );
    expect(worksHtml).toContain('data-psb="media-tab-works"');
    expect(worksHtml).toContain('data-psb="media-tab-library"');
    expect(worksHtml).toContain('data-psb="media-filter-usage"');
    expect(worksHtml).toContain('data-psb="media-filter-kind"');
    expect(worksHtml).toContain('data-psb="media-search"');
    expect(worksHtml).toContain('data-psb="new-series-btn"');
    expect(worksHtml).toContain('data-psb="works-gallery"');
    expect(worksHtml).toContain('港湾晨光');
    expect(worksHtml).toContain('冬日组曲');
    expect(worksHtml).not.toContain('exif.location');

    const libraryHtml = renderWithImages(
      createElement(MediaHostPage, {
        activeTab: 'library',
        assets: ASSETS,
        client,
        onImported: () => undefined,
        onOpenWork: () => undefined,
        onTabChange: () => undefined,
        totalWorks: WORKS.length,
        works: WORKS,
      }),
    );
    expect(libraryHtml).toContain('data-psb="library-rescan-exif"');
    expect(libraryHtml).toContain('data-psb="library-batch-toggle"');
    expect(libraryHtml).toContain('data-psb="media-import-link"');
    expect(libraryHtml).toContain('data-psb="library-grid"');
    expect(libraryHtml).toContain('未入作品的原图');
    expect(libraryHtml).not.toContain('data-psb="media-inspector"');
    expect(libraryHtml).not.toContain('exif.location');
  });
});

describe('WorkEditor & SeriesEditor U3 增强与只读保护', () => {
  it('series-editor-model 支持 appendMembers、整组文字、正文与 withdrawn 增量补丁', () => {
    const base = draftFromFrontmatter(
      {
        kind: 'series',
        title: '海岸线',
        members: ['A1', 'A2'],
        coverAssetId: null,
        text: { 'zh-CN': '旧说明' },
        withdrawn: false,
      },
      '旧长文',
    );
    if (base === null) {
      throw new Error('应能解析组照草稿');
    }
    const appended = appendMembers(base, ['A2', 'A3']);
    expect(appended.members).toEqual(['A1', 'A2', 'A3']);

    const edited = {
      ...setSeriesText(appended, 'zh-CN', '新说明'),
      body: '新长文',
      withdrawn: true,
    };
    expect(isDirty(edited, base)).toBe(true);
    expect(buildPatch(edited, base)).toEqual({
      members: ['A1', 'A2', 'A3'],
      text: { 'zh-CN': '新说明' },
      body: '新长文',
      withdrawn: true,
    });
  });

  it('WorkEditorView 与 SeriesEditorView 在 readOnly 时显示保护横幅并渲染公开状态开关', () => {
    const workHtml = renderWithImages(
      createElement(WorkEditorView, {
        lang: 'zh-CN',
        readOnly: true,
        state: {
          status: 'ready',
          title: '巷口',
          body: '',
          withdrawn: false,
          savedTitle: '巷口',
          savedBody: '',
          savedWithdrawn: false,
          saving: false,
          outcome: null,
        },
        onTitleChange: () => undefined,
        onBodyChange: () => undefined,
        onWithdrawnChange: () => undefined,
        onSave: () => undefined,
      }),
    );
    expect(workHtml).toContain('data-psb="work-readonly-banner"');
    expect(workHtml).toContain('网站公开状态');

    const seriesHtml = renderWithImages(
      createElement(SeriesEditorView, {
        assets: [{ id: 'A1', title: '图一' }],
        readOnly: true,
        state: {
          status: 'ready',
          draft: { title: '冬夜', members: ['A1'], coverAssetId: null, withdrawn: true },
          saved: { title: '冬夜', members: ['A1'], coverAssetId: null, withdrawn: true },
          saving: false,
          outcome: null,
          dissolve: { phase: 'idle' },
        },
        onTitleChange: () => undefined,
        onMoveMember: () => undefined,
        onSetCover: () => undefined,
        onCoverFollowsFirst: () => undefined,
        onRemoveMember: () => undefined,
        onWithdrawnChange: () => undefined,
        onSave: () => undefined,
        onArmDissolve: () => undefined,
        onCancelDissolve: () => undefined,
        onDissolve: () => undefined,
      }),
    );
    expect(seriesHtml).toContain('data-psb="series-readonly-banner"');
    expect(seriesHtml).toContain('网站公开状态');
  });
});
