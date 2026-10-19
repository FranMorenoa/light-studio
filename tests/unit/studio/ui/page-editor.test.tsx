/**
 * U-：页面编辑（Wave 4 S5，renderToStaticMarkup + 纯函数 + mock client 数据链路；
 * ADR-0026 §3-4 拍板后正文开放）。
 *
 * 任务书 S5 的验收主轴：
 * - **改标题 → 保存 → 再读回**：走与容器完全相同的 StudioClient 通道
 *   （`getPageContent` → 草稿 → `buildPagePatch` → `savePage` → 重拉
 *   `getPageContent` 与 `/api/state`），断言数据真的落盘又读得回来（本仓库没有
 *   DOM 测试渲染器——`@testing-library/react`/jsdom 都不在依赖白名单，交互细节
 *   归 e2e（D-112），与 work-editor / series-editor 同款分工）；
 * - 正文（body）：拍板后 page 补丁带 `body` 键随同一笔保存落盘（studio-http.md
 *   §3 注对 page 与 work 同样开放），改正文 → 保存 → 读回同链路断言；
 * - 撤下：`withdrawn` 补丁落盘后 `/api/state` 的列表投影标「已撤下」，页面文件
 *   不删（读回仍成功）；
 * - 契约口径：page 补丁发 title / intro / inNavigation / withdrawn 四键 + body；
 *   intro 整对象替换时其它语言键保留。
 */
import { afterEach, describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { PageEditorView } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorView.js';
import type { PageEditorViewState } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorView.js';
import { PageEditorPage } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorPage.js';
import {
  buildPagePatch,
  isPageDirty,
  moveModule,
  readModules,
  readPageDraft,
  removeModule,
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
  body: '首页正文。',
  modules: [],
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
    onBodyChange?: (body: string) => void;
    onNavigationChange?: (value: boolean) => void;
    onWithdrawnChange?: (value: boolean) => void;
    onModuleMove?: (index: number, delta: -1 | 1) => void;
    onRemoveConfirm?: (index: number) => void;
    onSave?: () => void;
  } = {},
): string {
  return renderToStaticMarkup(
    createElement(PageEditorView, {
      state,
      sourceLocale: overrides.sourceLocale ?? 'zh-CN',
      onTitleChange: overrides.onTitleChange ?? (() => undefined),
      onIntroChange: overrides.onIntroChange ?? (() => undefined),
      onBodyChange: overrides.onBodyChange ?? (() => undefined),
      onNavigationChange: overrides.onNavigationChange ?? (() => undefined),
      onWithdrawnChange: overrides.onWithdrawnChange ?? (() => undefined),
      onModuleMove: overrides.onModuleMove ?? (() => undefined),
      onRemoveConfirm: overrides.onRemoveConfirm ?? (() => undefined),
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
  it('改标题与正文 → 保存 → 再读回：内容与列表投影都是新值（ADR-0026 拍板后正文开放）', async () => {
    const client = createMockClient();
    const pageId = await homePageId();

    const loaded = await client.getPageContent(pageId);
    if (!loaded.ok) {
      throw new Error('mock 读取页面不应失败');
    }
    const saved = readPageDraft(loaded.value.frontmatter, 'zh-CN', loaded.value.body);
    expect(saved.title).toBe('首页');
    const introBefore = saved.intro;
    expect(introBefore.length).toBeGreaterThan(0);
    expect(saved.body.length).toBeGreaterThan(0);

    // 改标题 + 改正文（与容器 onSave 同一条补丁构造路径）
    const draft = { ...saved, title: '山门', body: '新的正文。\n\n第二段。' };
    const save = await client.savePage(pageId, buildPagePatch(draft, {}, 'zh-CN'));
    if (!save.ok) {
      throw new Error('mock 保存页面不应失败');
    }

    // 再读回：frontmatter 与正文都是新值，intro 原样
    const again = await client.getPageContent(pageId);
    if (!again.ok) {
      throw new Error('mock 重读页面不应失败');
    }
    const readBack = readPageDraft(again.value.frontmatter, 'zh-CN', again.value.body);
    expect(readBack.title).toBe('山门');
    expect(readBack.body).toBe('新的正文。\n\n第二段。');
    expect(readBack.intro).toBe(introBefore);
    expect(readBack.inNavigation).toBe(true);

    // /api/state 的列表投影同步：标题跟新，intro 按 Localized 原样带出（拍板第 7 项）
    const state = await client.state();
    if (!state.ok) {
      throw new Error('mock state 不应失败');
    }
    const row = (state.value.pages ?? []).find((page: PageSummaryView) => page.id === pageId);
    expect(row?.title).toBe('山门');
    expect(row?.intro).toMatchObject({ 'zh-CN': introBefore });
  });

  it('撤下 → 保存 → 列表标「已撤下」，页面文件不删（读回仍成功）', async () => {
    const client = createMockClient();
    const pageId = await homePageId();
    const loaded = await client.getPageContent(pageId);
    if (!loaded.ok) {
      throw new Error('mock 读取页面不应失败');
    }
    const draft = {
      ...readPageDraft(loaded.value.frontmatter, 'zh-CN', loaded.value.body),
      withdrawn: true,
    };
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
  it('readPageDraft：宽容缺省——intro/body 缺失给空串，布尔缺失给 false', () => {
    expect(readPageDraft({}, 'zh-CN', '')).toEqual({
      title: '',
      intro: '',
      inNavigation: false,
      withdrawn: false,
      body: '',
      modules: [],
    });
  });

  it('readPageDraft：intro 缺源语言键时回退第一条字符串值；正文原样进草稿', () => {
    const draft = readPageDraft(
      { ...FRONTMATTER, intro: { en: 'Only English.' } },
      'zh-CN',
      '正文。',
    );
    expect(draft.intro).toBe('Only English.');
    expect(draft.body).toBe('正文。');
  });

  it('buildPagePatch：发四个可编辑键 + body，intro 整对象替换时保留其它语言键', () => {
    const patch = buildPagePatch(
      {
        title: '新标题',
        intro: '新简介',
        inNavigation: false,
        withdrawn: true,
        body: '新正文',
        modules: [],
      },
      introAllOf(FRONTMATTER),
      'zh-CN',
    );
    // Wave 5 S5 起补丁带 modules（顶层字段替换；此处草稿无模块，发空数组）。
    expect(Object.keys(patch).sort()).toEqual([
      'body',
      'inNavigation',
      'intro',
      'modules',
      'title',
      'withdrawn',
    ]);
    expect(patch['intro']).toEqual({ 'zh-CN': '新简介', en: 'The front page.' });
    expect(patch['title']).toBe('新标题');
    expect(patch['inNavigation']).toBe(false);
    expect(patch['withdrawn']).toBe(true);
    expect(patch['body']).toBe('新正文');
  });

  it('isPageDirty：四键 + 正文任一不同即为脏', () => {
    expect(isPageDirty(CLEAN_DRAFT, CLEAN_DRAFT)).toBe(false);
    expect(isPageDirty({ ...CLEAN_DRAFT, title: '改' }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, intro: '改' }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, inNavigation: false }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, withdrawn: true }, CLEAN_DRAFT)).toBe(true);
    expect(isPageDirty({ ...CLEAN_DRAFT, body: '改' }, CLEAN_DRAFT)).toBe(true);
  });
});

describe('PageEditorView（renderToStaticMarkup）', () => {
  it('就绪态：标题输入框、简介文本域、正文 Markdown 编辑区、两个复选框、保存按钮与返回链接', () => {
    const html = renderView(readyState());
    expect(html).toContain(TEXT.editorHeading);
    expect(html).toContain(`value="首页"`);
    expect(html).toContain('临水映像的门面。');
    expect(html).toContain(TEXT.titleLabel);
    expect(html).toContain(TEXT.introLabel);
    expect(html).toContain('（zh-CN）');
    expect(html).toContain(TEXT.bodyLabel);
    expect(html).toContain('>首页正文。</textarea>');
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

  it('脏标记：任一字段（含正文）与落盘值不同就显示', () => {
    expect(renderView(readyState({ draft: { ...CLEAN_DRAFT, title: '改' } }))).toContain(
      TEXT.dirty,
    );
    expect(renderView(readyState({ draft: { ...CLEAN_DRAFT, inNavigation: false } }))).toContain(
      TEXT.dirty,
    );
    expect(renderView(readyState({ draft: { ...CLEAN_DRAFT, body: '改正文' } }))).toContain(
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

/* ------------------------------------------------------------------ */
/* Wave 5 S5：模块编排（读 / 上移 / 下移 / 删除 / 脏标记 / 补丁原样发回） */
/* ------------------------------------------------------------------ */

const MODULES_FRONTMATTER: Readonly<Record<string, unknown>> = {
  id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
  kind: 'home',
  parentId: null,
  title: '首页',
  intro: { 'zh-CN': '门面。' },
  inNavigation: true,
  order: 0,
  withdrawn: false,
  modules: [
    {
      type: 'catalog',
      entries: [
        {
          title: '作品一',
          intro: '',
          imageAssetId: null,
          target: { kind: 'missing' },
          showCount: true,
        },
      ],
    },
    {
      type: 'section',
      title: '章节一',
      intro: { 'zh-CN': '章节简介' },
      source: {
        mode: 'follow',
        collectionId: '01JD8Q2W3X4Y5Z6A7B8C9DC001',
        includeDescendants: true,
      },
    },
    {
      type: 'gallery',
      title: '展列一',
      source: {
        mode: 'fixed',
        workIds: ['01JD8Q2W3X4Y5Z6A7B8C9DW001', '01JD8Q2W3X4Y5Z6A7B8C9DW002'],
      },
    },
  ],
};

function draftOf(frontmatter: Readonly<Record<string, unknown>>): PageDraft {
  return readPageDraft(frontmatter, 'zh-CN', '正文');
}

describe('S5 模块编排（page-editor-model）', () => {
  it('readModules：读出三类模块的关键字段摘要，raw 保持原对象', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    expect(modules).toHaveLength(3);
    expect(modules[0]?.display).toEqual({
      type: 'catalog',
      title: null,
      entryCount: 1,
      sourceKind: null,
    });
    expect(modules[1]?.display).toEqual({
      type: 'section',
      title: '章节一',
      entryCount: null,
      sourceKind: 'follow',
    });
    expect(modules[2]?.display).toEqual({
      type: 'gallery',
      title: '展列一',
      entryCount: 2,
      sourceKind: 'fixed',
    });
    // raw 就是 frontmatter 里的原对象（引用相等）：编排不改模块内部字段的锚点。
    const source = MODULES_FRONTMATTER['modules'] as readonly unknown[];
    expect(modules[1]?.raw).toBe(source[1]);
  });

  it('moveModule：上移换位置、raw 引用不变；越界原样返回', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const moved = moveModule(modules, 1, -1);
    expect(moved[0]?.display.type).toBe('section');
    expect(moved[1]?.display.type).toBe('catalog');
    expect(moved[0]?.raw).toBe(modules[1]?.raw);
    expect(moveModule(modules, 0, -1)).toBe(modules);
    expect(moveModule(modules, 2, 1)).toBe(modules);
  });

  it('removeModule：按位置移除，其余 raw 原样；越界原样返回', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const removed = removeModule(modules, 1);
    expect(removed).toHaveLength(2);
    expect(removed[0]?.raw).toBe(modules[0]?.raw);
    expect(removed[1]?.raw).toBe(modules[2]?.raw);
    expect(removeModule(modules, 3)).toBe(modules);
  });

  it('isPageDirty：只动顺序/成员即为脏；未动模块不脏', () => {
    const saved = draftOf(MODULES_FRONTMATTER);
    expect(isPageDirty(saved, saved)).toBe(false);
    const moved = { ...saved, modules: moveModule(saved.modules, 0, 1) };
    expect(isPageDirty(moved, saved)).toBe(true);
    const removed = { ...saved, modules: removeModule(saved.modules, 2) };
    expect(isPageDirty(removed, saved)).toBe(true);
    // 内容相同但引用不同（例如重读盘）也算脏——保守方向，宁可多提示一次。
    const reloaded = draftOf(MODULES_FRONTMATTER);
    expect(isPageDirty(reloaded, saved)).toBe(false);
  });

  it('buildPagePatch：modules 数组原样发回（排序只改顺序、不改内部字段）', () => {
    const saved = draftOf(MODULES_FRONTMATTER);
    const moved: PageDraft = { ...saved, modules: moveModule(saved.modules, 0, 1) };
    const patch = buildPagePatch(moved, {}, 'zh-CN');
    const sent = patch['modules'] as readonly unknown[];
    const original = MODULES_FRONTMATTER['modules'] as readonly unknown[];
    expect(sent).toHaveLength(3);
    expect(sent[0]).toBe(original[1]);
    expect(sent[1]).toBe(original[0]);
    expect(sent[2]).toBe(original[2]);
    // 删除后的补丁：数组短一截，且成员是原对象。
    const removed: PageDraft = { ...saved, modules: removeModule(saved.modules, 0) };
    const removedPatch = buildPagePatch(removed, {}, 'zh-CN');
    expect(removedPatch['modules']).toEqual([original[1], original[2]]);
  });

  it('readModules：非数组/非对象成员丢弃（编辑器不背坏数据）', () => {
    expect(readModules({ modules: 'nope' })).toEqual([]);
    expect(readModules({})).toEqual([]);
    const modules = readModules({ modules: [{ type: 'gallery', title: 'x' }, 'junk', 42] });
    expect(modules).toHaveLength(1);
  });
});

describe('S5 模块编排（PageEditorView 渲染）', () => {
  const saved = draftOf(MODULES_FRONTMATTER);

  it('就绪态列出模块摘要（类型 · 标题 · 条目数 · 取材方式）与三个操作按钮', () => {
    const out = renderView({ status: 'ready', draft: saved, saved, saving: false, outcome: null });
    expect(out).toContain('page-modules-list');
    expect(out).toContain('目录');
    expect(out).toContain('章节一');
    expect(out).toContain('展列一');
    expect(out).toContain('固定作品');
    expect(out).toContain('跟随合集');
    expect(out).toContain('上移');
    expect(out).toContain('下移');
    expect(out).toContain('删除');
  });

  it('首项的上移与末项的下移禁用；空模块列表显示空态', () => {
    const out = renderView({ status: 'ready', draft: saved, saved, saving: false, outcome: null });
    // renderToStaticMarkup 里 disabled 输出为 disabled=""，且属性序在 aria-label 之前：
    // 首项只有「上移」带 disabled，末项只有「下移」带 disabled。
    expect(out).toContain('disabled="" aria-label="上移"');
    expect(out).toContain('disabled="" aria-label="下移"');
    const emptyDraft: PageDraft = { ...saved, modules: [] };
    const empty = renderView({
      status: 'ready',
      draft: emptyDraft,
      saved: emptyDraft,
      saving: false,
      outcome: null,
    });
    expect(empty).toContain('page-modules-empty');
  });

  it('模块动了即为脏：保存按钮可用，状态行出现「有未保存修改」', () => {
    const moved: PageDraft = { ...saved, modules: moveModule(saved.modules, 0, 1) };
    const out = renderView({
      status: 'ready',
      draft: moved,
      saved,
      saving: false,
      outcome: null,
    });
    expect(out).toContain(TEXT.dirty);
  });
});
