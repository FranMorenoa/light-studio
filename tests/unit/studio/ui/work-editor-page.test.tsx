/**
 * U-：作品编辑页的展示断言（renderToStaticMarkup，纯 props 驱动）。
 *
 * 覆盖三局面（loading / 读取失败 / 就绪）与就绪态下的媒体台、缩略图条、
 * 照片信息、所属组照、标题字素计数、脏标记、保存中、成功时间、失败信封；
 * 输入与点击的交互（含未保存离开）归 e2e（D-112），这里不引 testing-library。
 * 用 createElement 而非 JSX：JSX 运行时（react/jsx-runtime）要从 tests 目录向上
 * 解析，落不到 apps/studio 的依赖里（testing.ts 注释记了同一条教训）。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { WorkEditorView } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorView.js';
import type {
  WorkEditorMedia,
  WorkEditorViewState,
} from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorView.js';
import { WorkEditorPage } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorPage.js';
import { interpolate, workEditorMessages } from '../../../../apps/studio/src/ui/app/messages.js';
import { StudioClientContext } from '../../../../apps/studio/src/ui/data/context.js';
import { createClientFixture } from './client-fixture.js';
import { withImageStore } from './image-store-fixture.js';

const TEXT = workEditorMessages['zh-CN'];
const BODY = '山脊上的八帧，按拍摄顺序排列。';
const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const ASSET_ID = '01JD8Q2W3X4Y5Z6A7B8C9DA001';
const SERIES_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW009';

const CLEAN: WorkEditorViewState = {
  status: 'ready',
  title: '山径八帧',
  body: BODY,
  textValue: '清晨山脊上的微光。',
  customFields: [{ key: 'year', label: '年份', value: '2026' }],
  savedTitle: '山径八帧',
  savedBody: BODY,
  savedTextValue: '清晨山脊上的微光。',
  savedCustomFields: [{ key: 'year', label: '年份', value: '2026' }],
  saving: false,
  outcome: null,
};

const MEDIA: WorkEditorMedia = {
  photo: {
    assetId: ASSET_ID,
    width: 6000,
    height: 4000,
    mime: 'image/jpeg',
    path: 'photos/2026/ridge-08.jpg',
    sha256: 'a'.repeat(64),
    exif: {
      capturedAt: '2026-05-01T08:15:00Z',
      camera: 'Nikon Z8',
      lens: 'NIKKOR Z 50mm f/1.2',
      focalLength: '50mm',
      aperture: 'f/2.8',
      shutter: '1/500s',
      iso: 100,
      location: { lat: 30.2741, lon: 120.1551 },
      readOk: true,
    },
    params: [{ key: 'film', label: '胶片模拟', value: '标准', source: 'manual' }],
    locationName: { 'zh-CN': '杭州西湖' },
    assetText: { 'zh-CN': '素材原始附注' },
  },
  strip: [
    { workId: WORK_ID, title: '山径八帧', assetId: ASSET_ID, current: true },
    { workId: '01JD8Q2W3X4Y5Z6A7B8C9DW002', title: '巷口', assetId: null, current: false },
  ],
  usages: [{ workId: SERIES_ID, title: '山与雾' }],
};

function renderView(
  state: WorkEditorViewState,
  lang: 'zh-CN' | 'en' = 'zh-CN',
  media: WorkEditorMedia | undefined = MEDIA,
): string {
  return renderToStaticMarkup(
    withImageStore(
      createElement(WorkEditorView, {
        lang,
        state,
        ...(media === undefined ? {} : { media }),
        onTitleChange: () => undefined,
        onBodyChange: () => undefined,
        onTextChange: () => undefined,
        onCustomFieldsChange: () => undefined,
        onSave: () => undefined,
      }),
    ),
  );
}

describe('WorkEditorView 就绪态', () => {
  it('统一骨架：页头返回、标题/正文表单、吸底保存条都在', () => {
    const html = renderView(CLEAN);
    expect(html).toContain(TEXT.heading);
    expect(html).toContain('href="#/works"');
    expect(html).toContain(TEXT.backToList);
    expect(html).toContain('data-psb="save-dock"');
    expect(html).toContain(`value="山径八帧"`);
    expect(html).toContain(BODY);
    expect(html).toContain(TEXT.titleLabel);
    expect(html).toContain(TEXT.bodyLabel);
    expect(html).toContain(`>${TEXT.save}</button>`);
  });

  it('页头面包屑：作品 → 当前标题；空标题用「未命名作品」，读取中没有当前项', () => {
    const html = renderView(CLEAN);
    expect(html).toContain('data-psb="page-breadcrumbs"');
    expect(html).toContain('href="#/works"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('>山径八帧</span>');

    const empty = renderView({ ...CLEAN, title: '', savedTitle: '' });
    expect(empty).toContain(`>${TEXT.untitled}</span>`);

    const loading = renderView({ status: 'loading' });
    expect(loading).not.toContain('data-psb="page-breadcrumbs"');
  });

  it('媒体台 960 档占位、6 列缩略图条标出当前作品、使用位置给出组照链接', () => {
    const html = renderView(CLEAN);
    expect(html).toContain('data-psb="work-editor-media"');
    expect(html).toContain('data-psb="work-editor-stage"');
    expect(html).toContain('data-image="placeholder"');
    expect(html).toContain(TEXT.photoPreview);
    expect(html).toContain(TEXT.originalRatio);
    expect(html).toContain('data-psb="work-editor-strip"');
    expect(html).toContain(`href="#/works/${WORK_ID}"`);
    expect(html).toContain('data-current="true"');
    expect(html).toContain(TEXT.stripLabel);
    expect(html).toContain(TEXT.usageTitle);
    expect(html).toContain(`href="#/works/${SERIES_ID}"`);
    expect(html).toContain('山与雾');
  });

  it('照片信息只读展示尺寸、格式、文件、校验和与拍摄参数（不含内部接口术语）', () => {
    const html = renderView(CLEAN);
    expect(html).toContain(TEXT.photoInfoTitle);
    expect(html).toContain(TEXT.metaSize);
    expect(html).toContain('6000 × 4000');
    expect(html).toContain(TEXT.metaFormat);
    expect(html).toContain('JPEG');
    expect(html).toContain(TEXT.metaPath);
    expect(html).toContain('photos/2026/ridge-08.jpg');
    expect(html).toContain(TEXT.metaChecksum);
    expect(html).toContain('aaaaaaaaaaaaaaaa…');
    expect(html).not.toContain('素材接口');
    expect(html).not.toContain('asset API');
    if (!TEXT.photoInfoHint.includes('素材接口')) {
      expect(html).toContain(TEXT.photoInfoHint);
    } else {
      expect(html).toContain('只读');
    }
  });

  it('找不到素材时照片台与照片信息都给出占位说明，而不是伪造字段', () => {
    const html = renderView(CLEAN, 'zh-CN', {
      photo: null,
      strip: [{ workId: WORK_ID, title: '山径八帧', assetId: null, current: true }],
      usages: [],
    });
    expect(html).toContain('data-image="missing"');
    expect(html).toContain(TEXT.photoInfoUnavailable);
    expect(html).toContain(TEXT.usageEmpty);
  });

  it('标题实时字素计数 n/20，emoji 组合序列算 1', () => {
    const html = renderView({ ...CLEAN, title: '👨‍👩‍👧‍👦' });
    expect(html).toContain('1 / 20');
  });

  it('超过 20 个字素时字段报错、保存按钮禁用（不自动截断）', () => {
    const html = renderView({ ...CLEAN, title: '一二三四五六七八九十一二三四五六七八九十多' });
    expect(html).toContain('21 / 20');
    expect(html).toContain(interpolate(TEXT.titleLimit, { limit: 20 }));
    expect(html).toMatch(/data-psb="save-dock-save"[^>]*disabled/);
  });

  it('未落盘的改动让保存条变「未保存」，干净时显示已保存状态', () => {
    const dirty = renderView({ ...CLEAN, title: '山径八帧（改）' });
    expect(dirty).toContain('data-state="dirty"');
    expect(dirty).toContain(TEXT.dirty);

    const clean = renderView(CLEAN);
    expect(clean).toContain('data-state="saved"');
    expect(clean).toContain(TEXT.clean);
    expect(clean).not.toContain(TEXT.dirty);
    expect(clean).toMatch(/data-psb="save-dock-save"[^>]*disabled/);
  });

  it('保存中：按钮换文案并禁用，状态条 aria-busy', () => {
    const html = renderView({ ...CLEAN, saving: true });
    expect(html).toContain('data-state="saving"');
    expect(html).toContain(TEXT.saving);
    expect(html).not.toContain(`>${TEXT.save}</button>`);
    expect(html).toContain('aria-busy="true"');
    expect(html).toMatch(/data-psb="save-dock-save"[^>]*disabled/);
  });

  it('保存成功显示「已保存 HH:mm」', () => {
    const html = renderView({ ...CLEAN, outcome: { kind: 'saved' }, savedAt: '09:41' });
    expect(html).toContain(interpolate(TEXT.savedAt, { time: '09:41' }));
    expect(html).toContain('role="status"');
  });

  it('保存失败按信封 errorKind 显示摘要，带 invalid-state 路径', () => {
    const locked = renderView({ ...CLEAN, outcome: { kind: 'failed', errorKind: 'locked' } });
    expect(locked).toContain('data-state="failed"');
    expect(locked).toContain(TEXT.errorKinds.locked);
    expect(locked).toContain('role="alert"');

    const schema = renderView({
      ...CLEAN,
      outcome: {
        kind: 'failed',
        errorKind: 'precondition',
        path: 'content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md',
      },
    });
    expect(schema).toContain(TEXT.errorKinds.precondition);
    expect(schema).toContain('content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md');
  });

  it('支持 Work.text、Work.customFields、灯箱放大按钮、只读 EXIF/地点与默认折叠「文件信息」', () => {
    const html = renderView(CLEAN);
    expect(html).toContain('data-psb="work-editor-zoom"');
    expect(html).toContain('id="work-editor-text"');
    expect(html).toContain('清晨山脊上的微光。');
    expect(html).toContain('data-psb="work-custom-fields"');
    expect(html).toContain('data-psb="work-custom-field-add"');
    expect(html).toContain('value="year"');
    expect(html).toContain('value="年份"');
    expect(html).toContain('value="2026"');
    // 只读 EXIF 与只读地点/附注，绝不输出 GPS 经纬度
    expect(html).toContain('data-psb="work-editor-exif"');
    expect(html).toContain('Nikon Z8');
    expect(html).toContain('杭州西湖');
    expect(html).toContain('素材原始附注');
    expect(html).not.toContain('30.2741');
    expect(html).not.toContain('120.1551');
    // 文件信息默认折叠（<details> 不带 open 属性）
    expect(html).toMatch(/<details[^>]*data-psb="work-file-info"[^>]*>/);
    expect(html).not.toMatch(/<details[^>]*data-psb="work-file-info"[^>]*open/);
    expect(html).toContain('文件信息');

    // 修改 textValue 或 customFields 应触发脏标记
    const dirtyText = renderView({ ...CLEAN, textValue: '改后的说明' });
    expect(dirtyText).toContain('data-state="dirty"');

    const dirtyFields = renderView({
      ...CLEAN,
      customFields: [{ key: 'year', label: '年份', value: '2027' }],
    });
    expect(dirtyFields).toContain('data-state="dirty"');
  });

  it('照片信息友好展示 TIFF / HEIC 及全部 8 种相机 RAW 格式名', () => {
    const cases: ReadonlyArray<readonly [string, string]> = [
      ['image/tiff', 'TIFF'],
      ['image/heic', 'HEIC'],
      ['image/x-adobe-dng', 'DNG (RAW)'],
      ['image/x-canon-cr2', 'Canon CR2'],
      ['image/x-canon-cr3', 'Canon CR3'],
      ['image/x-nikon-nef', 'Nikon NEF'],
      ['image/x-sony-arw', 'Sony ARW'],
      ['image/x-fuji-raf', 'Fujifilm RAF'],
      ['image/x-olympus-orf', 'Olympus ORF'],
      ['image/x-panasonic-rw2', 'Panasonic RW2'],
    ];
    for (const [mime, expectedLabel] of cases) {
      const html = renderView(CLEAN, 'zh-CN', {
        ...MEDIA,
        photo: { ...MEDIA.photo!, mime },
      });
      expect(html, mime).toContain(expectedLabel);
      expect(html, mime).not.toContain(`>${mime}<`);
    }
  });
});

describe('WorkEditorView 读取失败与语言', () => {
  it('loading：页头骨架 + 读取中，不出现输入框与媒体台', () => {
    const html = renderView({ status: 'loading' }, 'zh-CN', undefined);
    expect(html).toContain(TEXT.heading);
    expect(html).toContain(TEXT.loading);
    expect(html).toContain('data-psb="skeleton"');
    expect(html).toContain('href="#/works"');
    expect(html).not.toContain('<input');
    expect(html).not.toContain('data-psb="work-editor-stage"');
  });

  it('loadFailed：errorKind 文案 + 文件路径提示', () => {
    const html = renderView(
      {
        status: 'loadFailed',
        errorKind: 'precondition',
        path: 'content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md',
      },
      'zh-CN',
      undefined,
    );
    expect(html).toContain(TEXT.loadFailed);
    expect(html).toContain(TEXT.errorKinds.precondition);
    expect(html).toContain('content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md');
  });

  it('en 表：标题、按钮、脏标记与照片信息都是英文', () => {
    const text = workEditorMessages.en;
    const html = renderView({ ...CLEAN, title: '山径八帧（改）' }, 'en');
    expect(html).toContain(text.heading);
    expect(html).toContain(text.dirty);
    expect(html).toContain(`>${text.save}</button>`);
    expect(html).toContain(text.photoInfoTitle);
    expect(html).not.toContain('asset API');
    expect(html).not.toContain(TEXT.dirty);
  });
});

describe('WorkEditorPage 容器（mock client）', () => {
  it('初渲是读取中；SSR 不等 promise，不出现输入框', () => {
    const html = renderToStaticMarkup(
      withImageStore(
        createElement(
          StudioClientContext.Provider,
          { value: createClientFixture() },
          createElement(WorkEditorPage, { workId: WORK_ID }),
        ),
      ),
    );
    expect(html).toContain(TEXT.heading);
    expect(html).toContain(TEXT.loading);
    expect(html).not.toContain('<input');
  });
});
