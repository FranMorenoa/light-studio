/**
 * U-：页面编辑（Wave 4 S5，renderToStaticMarkup + 纯函数 + mock client 数据链路）。
 *
 * 任务书 S5 的验收主轴：
 * - **改标题 → 保存 → 再读回**：走与容器完全相同的 StudioClient 通道
 *   （`getPageContent` → 草稿 → `buildPagePatch` → `savePage` → 重拉
 *   `getPageContent` 与 `/api/state`），断言数据真的落盘又读得回来（本仓库没有
 *   DOM 测试渲染器——`@testing-library/react`/jsdom 都不在依赖白名单，交互细节
 *   归 e2e（D-112），与 work-editor / series-editor 同款分工）；
 * - 撤下：`withdrawn` 补丁落盘后 `/api/state` 的列表投影标「已撤下」，页面文件
 *   不删（读回仍成功）；
 * - 契约口径：page 补丁只发 title / intro / inNavigation / withdrawn 四键
 *   （studio-http.md §3 注：body 键只对 kind='work' 开放）；intro 整对象替换时
 *   其它语言键保留。
 */
import { afterEach, describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { PageEditorView } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorView.js';
import type { PageEditorViewState } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorView.js';
import { PageEditorPage } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorPage.js';
import {
  buildPagePatch,
  isPageDirty,
  readPageDraft,
} from '../../../../apps/studio/src/ui/features/page-editor/page-editor-model.js';
import type { PageDraft } from '../../../../apps/studio/src/ui/features/page-editor/page-editor-model.js';
import { StudioClientContext } from '../../../../apps/studio/src/ui/data/context.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';
import { setUiLanguage, zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';
import type { PageSummaryView } from '../../../../apps/studio/src/ui/data/types.js';

const TEXT = zhCNMessages.pages;

const FRONTMATTER = {
  id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
  kind: 'home',
  parentId: null,
  title: '首页',
  intro: { 'zh-CN': '临水映像的门面。', en: 'The front page.' },
  modules: [],
  inNavigation: true,
  order: 0,
  withdrawn: false,
};

const CLEAN_DRAFT: PageDraft = {
  title: '首页',
  intro: '临水映像的门面。',
  inNavigation: true,
  withdrawn: false,
};

function readyState(overrides: Partial<Extract<PageEditorViewState, { status: 'ready' }>> = {}) {
  return {
    status: 'ready' as const,
    draft: CLEAN_DRAFT,
    saved: CLEAN_DRAFT,
    saving: false,
    outcome: null,
    ...overrides,
  };
}

function renderView(
  state: PageEditorViewState,
  overrides: {
    sourceLocale?: string;
    onTitleChange?: (title: string) => void;
    onIntroChange?: (intro: string) => void;
    onNavigationChange?: (value: boolean) => void;
    onWithdrawnChange?: (value: boolean) => void;
    onSave?: () => void;
  } = {},
): string {
  return renderToStaticMarkup(
    createElement(PageEditorView, {
      state,
      sourceLocale: overrides.sourceLocale ?? 'zh-CN',
      onTitleChange: overrides.onTitleChange ?? (() => undefined),
      onIntroChange: overrides.onIntroChange ?? (() => undefined),
      onNavigationChange: overrides.onNavigationChange ?? (() => undefined),
      onWithdrawnChange: overrides.onWithdrawnChange ?? (() => undefined),
      onSave: overrides.onSave ?? (() => undefined),
    }),
  );
}

/** 测试用 frontmatter 的 intro 取出来当「读盘映射」（不带类型断言）。 */
function introAllOf(frontmatter: typeof FRONTMATTER): Readonly<Record<string, unknown>> {
  const intro = frontmatter['intro'];
  return typeof intro === 'object' && intro !== null ? intro : {};
}

/** mock 首页的 id（从 state 投影取，不复制 mock 内部常量）。 */
async function homePageId(): Promise<string> {
  const client = createMockClient();
  const state = await client.state();
  if (!state.ok) {
    throw new Error('mock state 不应失败');
  }
  const home = (state.value.pages ?? []).find((page: PageSummaryView) => page.kind === 'home');
  if (home === undefined) {
    throw new Error('mock 里应有首页');
  }
  return home.id;
}

describe('页面编辑 · 数据链路（mock client，任务书 S5 验收主轴）', () => {
  it('改标题 → 保存 → 再读回：内容与列表投影都是新标题', async () => {
    const client = createMockClient();
    const pageId = await homePageId();

    const loaded = await client.getPageContent(pageId);
    if (!loaded.ok) {
      throw new Error('mock 读取页面不应失败');
    }
    const saved = readPageDraft(loaded.value.frontmatter, 'zh-CN');
    expect(saved.title).toBe('首页');
    const introBefore = saved.intro;
    expect(introBefore.length).toBeGreaterThan(0);

    // 改标题（与容器 onSave 同一条补丁构造路径）
    const draft = { ...saved, title: '山门' };
    const save = await client.savePage(pageId, buildPagePatch(draft, {}, 'zh-CN'));
    if (!save.ok) {
      throw new Error('mock 保存页面不应失败');
    }

    // 再读回：frontmatter 是新标题，intro 原样
    const again = await client.getPageContent(pageId);
    if (!again.ok) {
      throw new Error('mock 重读页面不应失败');
    }
    const readBack = readPageDraft(again.value.frontmatter, 'zh-CN');
    expect(readBack.title).toBe('山门');
    expect(readBack.intro).toBe(introBefore);
    expect(readBack.inNavigation).toBe(true);

    // /api/state 的列表投影同步
    const state = await client.state();
    if (!state.ok) {
      throw new Error('mock state 不应失败');
    }
    const row = (state.value.pages ?? []).find((page: PageSummaryView) => page.id === pageId);
    expect(row?.title).toBe('山门');
  });

  it('撤下 → 保存 → 列表标「已撤下」，页面文件不删（读回仍成功）', async () => {
    const client = createMockClient();
    const pageId = await homePageId();
    const loaded = await client.getPageContent(pageId);
    if (!loaded.ok) {
      throw new Error('mock 读取页面不应失败');
    }
    const draft = { ...readPageDraft(loaded.value.frontmatter, 'zh-CN'), withdrawn: true };
    const save = await client.savePage(pageId, buildPagePatch(draft, {}, 'zh-CN'));
    expect(save.ok).toBe(true);

    const state = await client.state();
    if (!state.ok) {
      throw new Error('mock state 不应失败');
    }
    const row = (state.value.pages ?? []).find((page: PageSummaryView) => page.id === pageId);
    expect(row?.withdrawn).toBe(true);
    // 不删文件：withdrawn 只是标记，内容照读得到
    const again = await client.getPageContent(pageId);
    expect(again.ok).toBe(true);
  });

  it('保存不存在的页面给 precondition / invalid-state（与服务端同一信封）', async () => {
    const client = createMockClient();
    const result = await client.savePage('01JD8Q2W3X4Y5Z6A7B8C9DPZZZ', { title: 'x' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorKind).toBe('precondition');
      expect(result.precondition?.reason).toBe('invalid-state');
      expect(result.precondition?.path).toBe('content/pages/01JD8Q2W3X4Y5Z6A7B8C9DPZZZ.md');
    }
  });
});

describe('page-editor-model（纯函数）', () => {
  it('readPageDraft：宽容缺省——intro 非映射给空串，布尔缺失给 false', () => {
    expect(readPageDraft({}, 'zh-CN')).toEqual({
      title: '',
      intro: '',
      inNavigation: false,
      withdrawn: false,
    });
  });

  it('readPageDraft：intro 缺源语言键时回退第一条字符串值', () => {
    expect(readPageDraft({ ...FRONTMATTER, intro: { en: 'Only English.' } }, 'zh-CN').intro).toBe(
      'Only English.',
    );
  });

  it('buildPagePatch：只发四个可编辑键，intro 整对象替换时保留其它语言键', () => {
    const patch = buildPagePatch(
      { title: '新标题', intro: '新简介', inNavigation: false, withdrawn: true },
      introAllOf(FRONTMATTER),
      'zh-CN',
    );
    expect(Object.keys(patch).sort()).toEqual(['inNavigation', 'intro', 'title', 'withdrawn']);
    expect(patch['intro']).toEqual({ 'zh-CN': '新简介', en: 'The front page.' });
    expect(patch['title']).toBe('新标题');
    expect(patch['inNavigation']).toBe(false);
    expect(patch['withdrawn']).toBe(true);
  });

  it('isPageDirty：四字段任一不同即为脏', () => {
    expect(isPageDirty(CLEAN_DRAFT, CLEAN_DRAFT)).toBe(false);
    expect(isPageDirty({ ...CLEAN_DRAFT, title: '改' }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, intro: '改' }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, inNavigation: false }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, withdrawn: true }, CLEAN_DRAFT)).toBe(true);
  });
});

describe('PageEditorView（renderToStaticMarkup）', () => {
  it('就绪态：标题输入框、简介文本域、两个复选框、保存按钮与返回链接', () => {
    const html = renderView(readyState());
    expect(html).toContain(TEXT.editorHeading);
    expect(html).toContain(`value="首页"`);
    expect(html).toContain('临水映像的门面。');
    expect(html).toContain(TEXT.titleLabel);
    expect(html).toContain(TEXT.introLabel);
    expect(html).toContain('（zh-CN）');
    expect(html).toContain('checked');
    expect(html).toContain(`>${TEXT.save}</button>`);
    expect(html).toContain('href="#/pages"');
    expect(html).toContain(TEXT.backToList);
    expect(html).toContain(TEXT.withdrawnHint);
  });

  it('撤下页面的草稿：撤下复选框勾选；干净时保存禁用、无脏标记', () => {
    const withdrawn = readyState({
      draft: { ...CLEAN_DRAFT, withdrawn: true },
      saved: { ...CLEAN_DRAFT, withdrawn: true },
    });
    const html = renderView(withdrawn);
    expect(html).toContain(TEXT.withdrawnLabel);
    expect(html).not.toContain(TEXT.dirty);

    const clean = renderView(readyState());
    expect(clean).toContain('disabled');
    expect(clean).not.toContain(TEXT.dirty);
  });

  it('脏标记：任一字段与落盘值不同就显示', () => {
    expect(renderView(readyState({ draft: { ...CLEAN_DRAFT, title: '改' } }))).toContain(
      TEXT.dirty,
    );
    expect(renderView(readyState({ draft: { ...CLEAN_DRAFT, inNavigation: false } }))).toContain(
      TEXT.dirty,
    );
  });

  it('保存中显示状态条并禁用按钮；成功显示已保存', () => {
    const saving = renderView(readyState({ saving: true }));
    expect(saving).toContain(TEXT.saving);
    expect(saving).not.toContain(`>${TEXT.save}</button>`);

    const done = renderView(readyState({ outcome: { kind: 'saved' } }));
    expect(done).toContain(TEXT.saved);
    expect(done).toContain('role="status"');
  });

  it('保存失败按信封 errorKind 显示；带路径时插值', () => {
    const failed = renderView(readyState({ outcome: { kind: 'failed', errorKind: 'locked' } }));
    expect(failed).toContain(TEXT.errorKinds.locked);
    expect(failed).toContain('role="alert"');

    const withPath = renderView(
      readyState({
        outcome: {
          kind: 'failed',
          errorKind: 'precondition',
          path: 'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP001.md',
        },
      }),
    );
    expect(withPath).toContain('content/pages/01JD8Q2W3X4Y5Z6A7B8C9DP001.md');
  });

  it('读取失败：errorKind 文案 + 文件路径；读取中不出现输入框', () => {
    const failed = renderView({
      status: 'loadFailed',
      errorKind: 'precondition',
      path: 'content/pages/01JD8Q2W3X4Y5Z6A7B8C9DPZZZ.md',
    });
    expect(failed).toContain(TEXT.loadFailed);
    expect(failed).toContain('content/pages/01JD8Q2W3X4Y5Z6A7B8C9DPZZZ.md');

    const loading = renderView({ status: 'loading' });
    expect(loading).toContain(TEXT.loading);
    expect(loading).not.toContain('<input');
  });

  it('en 表：标题、按钮、简介语言标注都是英文（语言经 setUiLanguage）', () => {
    setUiLanguage('en');
    const html = renderView(readyState({ draft: { ...CLEAN_DRAFT, title: '改' } }));
    expect(html).toContain('Edit page');
    expect(html).toContain('(zh-CN)');
    expect(html).not.toContain(TEXT.editorHeading);
    setUiLanguage('zh-CN');
  });
});

describe('PageEditorPage 容器（mock client）', () => {
  afterEach(() => {
    setUiLanguage('zh-CN');
  });

  it('初渲是读取中；SSR 不等 promise，不出现输入框', () => {
    const html = renderToStaticMarkup(
      createElement(
        StudioClientContext.Provider,
        { value: createMockClient() },
        createElement(PageEditorPage, {
          pageId: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
          sourceLocale: 'zh-CN',
        }),
      ),
    );
    expect(html).toContain(TEXT.editorHeading);
    expect(html).toContain(TEXT.loading);
    expect(html).not.toContain('<input');
  });
});
