/**
 * D2-A 工作台无损 90° 旋转、构图焦点准星与三画幅实时预览、组照全量拖拽排片及
 * 设置页 `defaultLightbox` 便捷开关单测（ADR-0104 / D-305）。
 */
import { afterEach, describe, expect, it } from 'vitest';

import { setUiLanguage, type Locale } from '../../../../apps/studio/src/ui/app/messages.js';
import type {
  AssetSummaryView,
  SiteView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';
import {
  FocalPointEditor,
  PhotoRotationBar,
} from '../../../../apps/studio/src/ui/features/media/MediaAdjustmentControls.js';
import {
  buildRotationAssetPatch,
  clientPointToFocalPoint,
  focalPointToObjectPosition,
  formatFocalPercent,
  isCenterFocalPoint,
  nextRotationAngle,
  nudgeFocalPoint,
  reorderMembersByDrop,
  transformFocalPointByCwDelta,
} from '../../../../apps/studio/src/ui/features/media/media-adjustments-model.js';
import { MediaInspectorPane } from '../../../../apps/studio/src/ui/features/media/MediaInspectorPane.js';
import { MediaNativeLightbox } from '../../../../apps/studio/src/ui/features/media/MediaModals.js';
import type {
  UnifiedMediaItem,
  WorkMetaCacheEntry,
} from '../../../../apps/studio/src/ui/features/media/media-unified-model.js';
import { SeriesEditorView } from '../../../../apps/studio/src/ui/features/series-editor/SeriesEditorView.js';
import { WorkEditorView } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorView.js';
import { SettingsPage } from '../../../../apps/studio/src/ui/routes/SettingsPage.js';
import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { createClientFixture } from './client-fixture.js';
import { withImageStore } from './image-store-fixture.js';

afterEach(() => {
  setUiLanguage('zh-CN');
});

describe('media-adjustments-model 纯几何变换与拖拽排序', () => {
  it('nextRotationAngle 在 0 / 90 / 180 / 270 之间顺逆循环并支持一键复位 0°', () => {
    expect(nextRotationAngle(undefined, 'cw')).toBe(90);
    expect(nextRotationAngle(0, 'cw')).toBe(90);
    expect(nextRotationAngle(90, 'cw')).toBe(180);
    expect(nextRotationAngle(180, 'cw')).toBe(270);
    expect(nextRotationAngle(270, 'cw')).toBe(0);

    expect(nextRotationAngle(0, 'ccw')).toBe(270);
    expect(nextRotationAngle(270, 'ccw')).toBe(180);
    expect(nextRotationAngle(180, 'ccw')).toBe(90);
    expect(nextRotationAngle(90, 'ccw')).toBe(0);

    expect(nextRotationAngle(270, 'reset')).toBe(0);
  });

  it('transformFocalPointByCwDelta 与 buildRotationAssetPatch 在旋转时精确钉住物理主体特征', () => {
    // 右上角主体 (0.8, 0.2)：顺旋 +90° 到右下角 (1 - 0.2, 0.8) = (0.8, 0.8)
    expect(transformFocalPointByCwDelta({ x: 0.8, y: 0.2 }, 90)).toEqual({ x: 0.8, y: 0.8 });
    // 逆旋 -90° (+270° CW) 到左上角 (0.2, 1 - 0.8) = (0.2, 0.2)
    expect(transformFocalPointByCwDelta({ x: 0.8, y: 0.2 }, 270)).toEqual({ x: 0.2, y: 0.2 });
    // 180° 到左下角 (0.2, 0.8)
    expect(transformFocalPointByCwDelta({ x: 0.8, y: 0.2 }, 180)).toEqual({ x: 0.2, y: 0.8 });

    // 四次顺旋 +90° 后回到原坐标
    let fp = { x: 0.23, y: 0.67 };
    for (let i = 0; i < 4; i += 1) {
      fp = transformFocalPointByCwDelta(fp, 90);
    }
    expect(fp).toEqual({ x: 0.23, y: 0.67 });

    // 居中焦点旋转时不附带冗余 focalPoint
    expect(buildRotationAssetPatch(0, 90, undefined)).toEqual({ rotation: 90 });
    expect(buildRotationAssetPatch(0, 90, { x: 0.5, y: 0.5 })).toEqual({ rotation: 90 });
    expect(isCenterFocalPoint({ x: 0.5, y: 0.5 })).toBe(true);
    expect(isCenterFocalPoint({ x: 0.32, y: 0.5 })).toBe(false);

    // 自定义非居中焦点随旋转写入同一补丁（含从 270° 复位至 0°，即顺旋 +90°）
    expect(buildRotationAssetPatch(0, 90, { x: 0.25, y: 0.1 })).toEqual({
      rotation: 90,
      focalPoint: { x: 0.9, y: 0.25 },
    });
    expect(buildRotationAssetPatch(90, 0, { x: 0.9, y: 0.25 })).toEqual({
      rotation: 0,
      focalPoint: { x: 0.25, y: 0.1 },
    });
    expect(buildRotationAssetPatch(180, 0, { x: 0.2, y: 0.7 })).toEqual({
      rotation: 0,
      focalPoint: { x: 0.8, y: 0.3 },
    });
  });

  it('clientPointToFocalPoint、nudgeFocalPoint 与 focalPointToObjectPosition 越界安全收敛', () => {
    expect(
      clientPointToFocalPoint(150, 75, { left: 100, top: 50, width: 200, height: 100 }),
    ).toEqual({ x: 0.25, y: 0.25 });
    expect(
      clientPointToFocalPoint(50, 260, { left: 100, top: 50, width: 200, height: 100 }),
    ).toEqual({ x: 0, y: 1 });
    expect(clientPointToFocalPoint(10, 10, { left: 0, top: 0, width: 0, height: 100 })).toBeNull();

    // 键盘 ±5% 与 Shift+方向键 ±1% 微调
    expect(nudgeFocalPoint({ x: 0.5, y: 0.5 }, 'ArrowRight', false)).toEqual({ x: 0.55, y: 0.5 });
    expect(nudgeFocalPoint({ x: 0.5, y: 0.5 }, 'ArrowUp', true)).toEqual({ x: 0.5, y: 0.49 });
    expect(nudgeFocalPoint({ x: 0.02, y: 0.98 }, 'ArrowLeft', false)).toEqual({ x: 0, y: 0.98 });
    expect(nudgeFocalPoint({ x: 0.02, y: 0.98 }, 'ArrowDown', false)).toEqual({ x: 0.02, y: 1 });
    expect(nudgeFocalPoint({ x: 0.5, y: 0.5 }, 'Enter', false)).toBeNull();

    expect(formatFocalPercent({ x: 0.324, y: 0.681 }).label).toBe('32%, 68%');
    expect(focalPointToObjectPosition({ x: 0.325, y: 0.2 })).toBe('32.5% 20%');
    expect(focalPointToObjectPosition(null)).toBe('50% 50%');
  });

  it('reorderMembersByDrop 支持前后双向插入并在顺序未变时保持原引用', () => {
    const members = ['A1', 'A2', 'A3', 'A4'] as const;
    expect(reorderMembersByDrop(members, 'A1', 'A3', 'after')).toEqual(['A2', 'A3', 'A1', 'A4']);
    expect(reorderMembersByDrop(members, 'A4', 'A2', 'before')).toEqual(['A1', 'A4', 'A2', 'A3']);
    // 拖到相邻等价位置（A1 放到 A2 前面）顺序未变，返回同一引用不发冗余保存
    expect(reorderMembersByDrop(members, 'A1', 'A2', 'before')).toBe(members);
    expect(reorderMembersByDrop(members, 'A2', 'A2', 'after')).toBe(members);
    expect(reorderMembersByDrop(members, 'UNKNOWN', 'A2', 'before')).toBe(members);
  });
});

describe('D2-A 界面组件四语覆盖、SVG 按钮轮廓与只读保护', () => {
  it('PhotoRotationBar 与 FocalPointEditor 覆盖四语，每个按钮均含 SVG 图标与 3 画幅预览', () => {
    const locales: readonly Locale[] = ['zh-CN', 'zh-TW', 'en', 'ja'];
    for (const locale of locales) {
      setUiLanguage(locale);
      const html = renderToStaticMarkup(
        withImageStore(
          createElement(
            'div',
            null,
            createElement(PhotoRotationBar, {
              rotation: 90,
              focalPoint: { x: 0.3, y: 0.25 },
              onApplyPatch: () => undefined,
              testPrefix: 'unit',
            }),
            createElement(FocalPointEditor, {
              assetId: '01JCQK5M7N9P2R4T6V8W0X2ZA1',
              alt: '样张',
              width: 1200,
              height: 1600,
              focalPoint: { x: 0.3, y: 0.25 },
              onCommitFocalPoint: () => undefined,
              testPrefix: 'unit',
            }),
          ),
        ),
      );
      expect(html).toContain('data-psb="unit-rotation-bar"');
      expect(html).toContain('data-psb="unit-rotate-ccw"');
      expect(html).toContain('data-psb="unit-rotate-cw"');
      expect(html).toContain('data-psb="unit-rotation-badge"');
      expect(html).toContain('>90°<');
      expect(html).toContain('data-psb="unit-rotate-reset"');
      expect(html).toContain('data-psb="unit-focal-stage"');
      expect(html).toContain('data-psb="unit-focal-reset"');
      expect(html).toContain('>30%, 25%<');
      expect(html).toContain('data-psb="unit-focal-crop-16x9"');
      expect(html).toContain('data-psb="unit-focal-crop-1x1"');
      expect(html).toContain('data-psb="unit-focal-crop-3x4"');
      expect(html).toContain('data-object-position="30% 25%"');

      // 严禁无区分纯文字按钮：4 个交互按钮全部必须内嵌 <svg
      const buttons = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gu)].map((m) => m[0]);
      expect(buttons).toHaveLength(4);
      for (const btn of buttons) {
        expect(btn).toContain('<svg');
      }
    }

    // 0° 且焦点居中时：隐藏 0° 复位按钮，恢复居中按钮置灰禁用
    const zeroCenterHtml = renderToStaticMarkup(
      withImageStore(
        createElement(
          'div',
          null,
          createElement(PhotoRotationBar, {
            rotation: 0,
            onApplyPatch: () => undefined,
            testPrefix: 'zero',
          }),
          createElement(FocalPointEditor, {
            assetId: '01JCQK5M7N9P2R4T6V8W0X2ZA1',
            alt: '样张',
            focalPoint: null,
            onCommitFocalPoint: () => undefined,
            testPrefix: 'zero',
          }),
        ),
      ),
    );
    expect(zeroCenterHtml).not.toContain('data-psb="zero-rotate-reset"');
    expect(zeroCenterHtml).toMatch(/data-psb="zero-focal-reset"[^>]*disabled=""/u);
  });

  it('MediaInspectorPane 组照展示全部 >8 张可拖拽成员缩略卡、一键设封面、就地单帧附注与旋转/焦点控件', () => {
    const memberIds = Array.from(
      { length: 10 },
      (_, i) => `01JCQK5M7N9P2R4T6V8W0X2Z${String(i).padStart(2, '0')}`,
    );
    const assetById = new Map<string, AssetSummaryView>(
      memberIds.map((id, i) => [
        id,
        {
          id,
          path: `assets/originals/p${String(i + 1)}.jpg`,
          mime: 'image/jpeg',
          width: 1200,
          height: 800,
          rotation: i === 0 ? 90 : 0,
          ...(i === 0 ? { focalPoint: { x: 0.4, y: 0.35 } } : {}),
          sha256: String(i).repeat(64).slice(0, 64),
          title: `海风 ${String(i + 1).padStart(2, '0')}`,
        },
      ]),
    );
    const seriesWork: WorkSummaryView = {
      id: '01JCQK5M7N9P2R4T6V8W0X2ZWS',
      kind: 'series',
      title: '海岸十帧',
      badge: 'idle',
      coverAssetId: memberIds[0]!,
    };
    const item: UnifiedMediaItem = {
      key: `work:${seriesWork.id}`,
      itemType: 'series',
      work: seriesWork,
      asset: assetById.get(memberIds[0]!)!,
      coverAssetId: memberIds[0]!,
      title: '海岸十帧',
      subtitleLeft: '未归类',
      subtitleRight: '2026-12-13',
      searchText: '海岸十帧',
      aspect: 'land',
      withdrawn: false,
      seriesCount: 10,
      usageCount: 0,
      pageRefCount: 0,
      collectionIds: [],
      rating: 0,
      pickFlag: 'unflagged',
    };
    const workMeta: WorkMetaCacheEntry = {
      id: seriesWork.id,
      kind: 'series',
      title: '海岸十帧',
      body: '',
      text: {},
      customFields: [],
      withdrawn: false,
      assetId: null,
      members: memberIds,
      coverAssetId: memberIds[2]!,
      sceneNotes: { [memberIds[2]!]: '第三帧礁石逆光' },
      createdAt: '2026-12-13T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      withImageStore(
        createElement(MediaInspectorPane, {
          item,
          assetById,
          workMeta,
          workMetaLoading: false,
          assetDetail: null,
          collections: [],
          pageTitleListByWork: {},
          sourceLocale: 'zh-CN',
          readOnly: false,
          canRevealInFolder: false,
          busyAction: false,
          onOpenLightbox: () => undefined,
          onRevealAsset: () => undefined,
          onCreateSingle: () => Promise.resolve(),
          onSaveAssetMeta: () => Promise.resolve(true),
          onSaveWorkMeta: () => Promise.resolve(true),
          onToggleWorkCollection: () => Promise.resolve(),
          onOpenSwapPhoto: () => undefined,
          onOpenWorkEditor: () => undefined,
          onSaveAssetPatch: () => Promise.resolve(true),
          onRequestDeleteWork: () => undefined,
        }),
      ),
    );

    // 10 张成员全部渲染（不再硬截断在 8 张），且均启用 draggable="true"
    expect(html.match(/data-psb="mi-series-thumb"/gu)).toHaveLength(10);
    expect(html.match(/draggable="true"/gu)).toHaveLength(10);
    expect(html).toContain('data-psb="mi-series-set-cover"');
    expect(html).toContain('data-psb="mi-series-cover-auto"');
    expect(html).toContain('data-psb="mi-series-scene-note"');
    expect(html).toContain('第三帧礁石逆光');
    expect(html).toContain('data-psb="mi-rotation-bar"');
    expect(html).toContain('data-psb="mi-focal-stage"');

    // 只读保护（.lock）下禁止拖拽与一切编辑按钮
    const readOnlyHtml = renderToStaticMarkup(
      withImageStore(
        createElement(MediaInspectorPane, {
          item,
          assetById,
          workMeta,
          workMetaLoading: false,
          assetDetail: null,
          collections: [],
          pageTitleListByWork: {},
          sourceLocale: 'zh-CN',
          readOnly: true,
          canRevealInFolder: false,
          busyAction: false,
          onOpenLightbox: () => undefined,
          onRevealAsset: () => undefined,
          onCreateSingle: () => Promise.resolve(),
          onSaveAssetMeta: () => Promise.resolve(true),
          onSaveWorkMeta: () => Promise.resolve(true),
          onToggleWorkCollection: () => Promise.resolve(),
          onOpenSwapPhoto: () => undefined,
          onOpenWorkEditor: () => undefined,
          onSaveAssetPatch: () => Promise.resolve(true),
          onRequestDeleteWork: () => undefined,
        }),
      ),
    );
    expect(readOnlyHtml).not.toContain('draggable="true"');
    expect(readOnlyHtml).toMatch(/data-psb="mi-rotate-cw"[^>]*disabled=""/u);
    expect(readOnlyHtml).toMatch(/data-psb="mi-series-cover-auto"[^>]*disabled=""/u);
    expect(readOnlyHtml).toMatch(/data-psb="mi-series-scene-note"[^>]*disabled=""/u);
  });

  it('看片灯箱、WorkEditorView 与 SeriesEditorView 均接入无损旋转与焦点/拖拽控件', () => {
    const sampleAsset: AssetSummaryView = {
      id: '01JCQK5M7N9P2R4T6V8W0X2ZA1',
      path: 'assets/originals/a1.jpg',
      mime: 'image/jpeg',
      width: 1600,
      height: 1000,
      rotation: 180,
      focalPoint: { x: 0.6, y: 0.4 },
      sha256: 'a'.repeat(64),
      title: '海角灯塔',
    };

    const lbHtml = renderToStaticMarkup(
      withImageStore(
        createElement(MediaNativeLightbox, {
          entries: [{ asset: sampleAsset }],
          index: 0,
          onChangeIndex: () => undefined,
          onClose: () => undefined,
          onSaveAssetPatch: () => undefined,
        }),
      ),
    );
    expect(lbHtml).toContain('data-psb="lightbox-rotation-bar"');
    expect(lbHtml).toContain('data-surface="darkroom"');
    expect(lbHtml).toContain('>180°<');
    expect(lbHtml).toContain('data-psb="lightbox-rotate-reset"');

    const workHtml = renderToStaticMarkup(
      withImageStore(
        createElement(WorkEditorView, {
          state: {
            status: 'ready',
            title: '海角灯塔',
            body: '',
            savedTitle: '海角灯塔',
            savedBody: '',
            saving: false,
            outcome: null,
          },
          media: {
            photo: {
              assetId: sampleAsset.id,
              width: 1600,
              height: 1000,
              rotation: 90,
              focalPoint: { x: 0.25, y: 0.75 },
              mime: 'image/jpeg',
              path: sampleAsset.path,
              sha256: sampleAsset.sha256,
            },
            strip: [],
            usages: [],
          },
          onSaveAssetPatch: () => undefined,
          onTitleChange: () => undefined,
          onBodyChange: () => undefined,
          onSave: () => undefined,
        }),
      ),
    );
    expect(workHtml).toContain('data-psb="work-rotation-bar"');
    expect(workHtml).toContain('data-psb="work-focal-stage"');
    expect(workHtml).toContain('data-psb="work-focal-crop-16x9"');
    expect(workHtml).toContain('data-object-position="25% 75%"');

    const seriesHtml = renderToStaticMarkup(
      withImageStore(
        createElement(SeriesEditorView, {
          assets: [
            { id: 'A1', title: '图一', mime: 'image/jpeg', rotation: 270 },
            { id: 'A2', title: '图二', mime: 'image/jpeg', rotation: 0 },
          ],
          state: {
            status: 'ready',
            draft: { title: '双联画', members: ['A1', 'A2'], coverAssetId: null },
            saved: { title: '双联画', members: ['A1', 'A2'], coverAssetId: null },
            saving: false,
            outcome: null,
            dissolve: { phase: 'idle' },
          },
          onTitleChange: () => undefined,
          onMoveMember: () => undefined,
          onReorderMembers: () => undefined,
          onSaveAssetPatch: () => undefined,
          onSetCover: () => undefined,
          onCoverFollowsFirst: () => undefined,
          onRemoveMember: () => undefined,
          onSave: () => undefined,
          onArmDissolve: () => undefined,
          onCancelDissolve: () => undefined,
          onDissolve: () => undefined,
        }),
      ),
    );
    expect(seriesHtml.match(/\sdraggable="true"/gu)).toHaveLength(2);
    expect(seriesHtml).toContain('data-psb="series-member-0-rotation-bar"');
    expect(seriesHtml).toContain('>270°<');
    expect(seriesHtml).toContain('data-psb="series-member-1-rotation-bar"');
  });

  it('SettingsPage 四语渲染 defaultLightbox 开关行并遵守 v1 隐藏与 readOnly 锁定', () => {
    const site: SiteView = {
      name: '临水映像',
      author: '林晚',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      styleFamily: null,
      favicon: null,
      footer: { 'zh-CN': '© 临水映像' },
      basePath: '',
    };

    const expectedLabels: Readonly<Record<Locale, string>> = {
      'zh-CN': '画廊默认开启灯箱看片',
      'zh-TW': '畫廊預設開啟燈箱看片',
      en: 'Enable gallery lightbox by default',
      ja: 'ギャラリーで既定のライトボックス拡大を有効化',
    };

    for (const locale of ['zh-CN', 'zh-TW', 'en', 'ja'] as const) {
      setUiLanguage(locale);
      const html = renderToStaticMarkup(
        createElement(SettingsPage, {
          site,
          schemaVersion: 2,
          defaultLightbox: true,
          client: createClientFixture(),
          onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
        }),
      );
      expect(html).toContain('data-psb="settings-default-lightbox-switch"');
      expect(html).toContain('aria-checked="true"');
      expect(html).toContain(expectedLabels[locale]);
    }

    setUiLanguage('zh-CN');
    const lockedHtml = renderToStaticMarkup(
      createElement(SettingsPage, {
        site,
        schemaVersion: 2,
        defaultLightbox: false,
        readOnly: true,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
      }),
    );
    expect(lockedHtml).toMatch(
      /aria-checked="false"[^>]*data-psb="settings-default-lightbox-switch"[^>]*disabled=""/u,
    );

    const v1Html = renderToStaticMarkup(
      createElement(SettingsPage, {
        site: { ...site, preset: 'editorial-black' },
        schemaVersion: 1,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
      }),
    );
    expect(v1Html).not.toContain('data-psb="settings-default-lightbox-switch"');
  });
});
