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
import type {
  PageEditorViewState,
  PagePreviewState,
} from '../../../../apps/studio/src/ui/features/page-editor/PageEditorView.js';
import { PageEditorPage } from '../../../../apps/studio/src/ui/features/page-editor/PageEditorPage.js';
import {
  addCatalogEntry,
  addFixedWork,
  buildPagePatch,
  hasInvalidSectionTarget,
  isPageDirty,
  isSectionTargetValid,
  moveCatalogEntry,
  moveFixedWork,
  moveModule,
  readModules,
  readPageDraft,
  removeCatalogEntry,
  removeFixedWork,
  removeModule,
  sectionTargetOptions,
  switchSourceMode,
  updateCatalogEntry,
  updateFollowSource,
  updateModuleTitle,
  updateSectionIntro,
} from '../../../../apps/studio/src/ui/features/page-editor/page-editor-model.js';
import type { PageDraft } from '../../../../apps/studio/src/ui/features/page-editor/page-editor-model.js';
import { StudioClientContext } from '../../../../apps/studio/src/ui/data/context.js';
import { createClientFixture } from './client-fixture.js';
import { setUiLanguage, zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  PageSummaryView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';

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
    pages?: readonly PageSummaryView[];
    collections?: readonly CollectionSummaryView[];
    works?: readonly WorkSummaryView[];
    assets?: readonly AssetSummaryView[];
    onTitleChange?: (title: string) => void;
    onIntroChange?: (intro: string) => void;
    onBodyChange?: (body: string) => void;
    onNavigationChange?: (value: boolean) => void;
    onWithdrawnChange?: (value: boolean) => void;
    onModuleMove?: (index: number, delta: -1 | 1) => void;
    onRemoveConfirm?: (index: number) => void;
    onModuleTitleChange?: (index: number, title: string) => void;
    onSectionIntroChange?: (index: number, locale: string, text: string) => void;
    onSourceModeChange?: (index: number, mode: 'follow' | 'fixed') => void;
    onFollowSourceChange?: (
      index: number,
      patch: { collectionId?: string; includeDescendants?: boolean },
    ) => void;
    onFixedWorkAdd?: (index: number, workId: string) => void;
    onFixedWorkRemove?: (index: number, position: number) => void;
    onFixedWorkMove?: (index: number, position: number, delta: -1 | 1) => void;
    onCatalogEntryChange?: (
      moduleIndex: number,
      entryIndex: number,
      patch: Parameters<typeof updateCatalogEntry>[3],
    ) => void;
    onCatalogEntryAdd?: (moduleIndex: number) => void;
    onCatalogEntryRemove?: (moduleIndex: number, entryIndex: number) => void;
    onCatalogEntryMove?: (moduleIndex: number, entryIndex: number, delta: -1 | 1) => void;
    preview?: PagePreviewState;
    onRefreshPreview?: () => void;
    onSave?: () => void;
  } = {},
): string {
  return renderToStaticMarkup(
    createElement(PageEditorView, {
      state,
      sourceLocale: overrides.sourceLocale ?? 'zh-CN',
      pages: overrides.pages ?? [],
      collections: overrides.collections ?? [],
      works: overrides.works ?? [],
      assets: overrides.assets ?? [],
      onTitleChange: overrides.onTitleChange ?? (() => undefined),
      onIntroChange: overrides.onIntroChange ?? (() => undefined),
      onBodyChange: overrides.onBodyChange ?? (() => undefined),
      onNavigationChange: overrides.onNavigationChange ?? (() => undefined),
      onWithdrawnChange: overrides.onWithdrawnChange ?? (() => undefined),
      onModuleMove: overrides.onModuleMove ?? (() => undefined),
      onRemoveConfirm: overrides.onRemoveConfirm ?? (() => undefined),
      onModuleTitleChange: overrides.onModuleTitleChange ?? (() => undefined),
      onSectionIntroChange: overrides.onSectionIntroChange ?? (() => undefined),
      onSourceModeChange: overrides.onSourceModeChange ?? (() => undefined),
      onFollowSourceChange: overrides.onFollowSourceChange ?? (() => undefined),
      onFixedWorkAdd: overrides.onFixedWorkAdd ?? (() => undefined),
      onFixedWorkRemove: overrides.onFixedWorkRemove ?? (() => undefined),
      onFixedWorkMove: overrides.onFixedWorkMove ?? (() => undefined),
      onCatalogEntryChange: overrides.onCatalogEntryChange ?? (() => undefined),
      onCatalogEntryAdd: overrides.onCatalogEntryAdd ?? (() => undefined),
      onCatalogEntryRemove: overrides.onCatalogEntryRemove ?? (() => undefined),
      onCatalogEntryMove: overrides.onCatalogEntryMove ?? (() => undefined),
      ...(overrides.preview === undefined ? {} : { preview: overrides.preview }),
      ...(overrides.onRefreshPreview === undefined
        ? {}
        : { onRefreshPreview: overrides.onRefreshPreview }),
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
  const client = createClientFixture();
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
    const client = createClientFixture();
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
    const client = createClientFixture();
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
    const client = createClientFixture();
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

  it('页头面包屑：页面 → 草稿标题；读取中没有当前项', () => {
    const html = renderView(readyState());
    expect(html).toContain('data-psb="page-breadcrumbs"');
    expect(html).toContain('href="#/pages"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('>首页</span>');

    const empty = renderView(readyState({ draft: { ...CLEAN_DRAFT, title: '' } }));
    expect(empty).toContain(`>${TEXT.untitled}</span>`);

    const loading = renderView({ status: 'loading' });
    expect(loading).not.toContain('data-psb="page-breadcrumbs"');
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
        { value: createClientFixture() },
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

  /** 目录条目目标指向第 1 个模块（章节）。 */
  function withSectionTarget(): PageDraft {
    const saved = draftOf(MODULES_FRONTMATTER);
    return {
      ...saved,
      modules: updateCatalogEntry(saved.modules, 0, 0, { target: { kind: 'section', index: 1 } }),
    };
  }

  it('moveModule：section 目标随模块换位改下标（目录下移 / 章节上移都不失效）', () => {
    const saved = withSectionTarget();
    const catalogDown = moveModule(saved.modules, 0, 1);
    expect(catalogDown[1]?.content).toMatchObject({
      type: 'catalog',
      entries: [{ target: { kind: 'section', index: 0 } }],
    });
    expect(hasInvalidSectionTarget(catalogDown)).toBe(false);

    const sectionUp = moveModule(saved.modules, 1, -1);
    expect(sectionUp[1]?.content).toMatchObject({
      type: 'catalog',
      entries: [{ target: { kind: 'section', index: 0 } }],
    });
    expect(hasInvalidSectionTarget(sectionUp)).toBe(false);
  });

  it('removeModule：删除前面的模块后目标下标前移；指向被删模块则失效等重选', () => {
    const modules = readModules({
      modules: [
        { type: 'gallery', title: 'g', source: { mode: 'fixed', workIds: [] } },
        {
          type: 'catalog',
          entries: [
            {
              title: 't',
              intro: '',
              imageAssetId: null,
              target: { kind: 'section', index: 2 },
              showCount: false,
            },
          ],
        },
        { type: 'section', title: 's', intro: {} },
      ],
    });
    const shifted = removeModule(modules, 0);
    expect(shifted[0]?.content).toMatchObject({
      type: 'catalog',
      entries: [{ target: { kind: 'section', index: 1 } }],
    });
    expect(hasInvalidSectionTarget(shifted)).toBe(false);

    const dangling = removeModule(withSectionTarget().modules, 1);
    expect(hasInvalidSectionTarget(dangling)).toBe(true);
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

/* ------------------------------------------------------------------ */
/* Wave 9 S3：模块字段编辑（typed content 读 / 改，全部纯函数）          */
/* ------------------------------------------------------------------ */

const C001 = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const C002 = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
const C003 = '01JD8Q2W3X4Y5Z6A7B8C9DC003';
const W001 = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const W002 = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const W003 = '01JD8Q2W3X4Y5Z6A7B8C9DW003';
const W004 = '01JD8Q2W3X4Y5Z6A7B8C9DW004';
const P002 = '01JD8Q2W3X4Y5Z6A7B8C9DP002';

const COLLECTIONS: readonly CollectionSummaryView[] = [
  { id: C001, parentId: null, name: '山野', order: 0, memberCount: 2, workIds: [W001, W002] },
  { id: C002, parentId: C001, name: '河岸子集', order: 1, memberCount: 1, workIds: [W003] },
  { id: C003, parentId: null, name: '其它', order: 2, memberCount: 1, workIds: [W004] },
];

function moduleAt(modules: ReturnType<typeof readModules>, index: number) {
  const module = modules[index];
  if (module === undefined) {
    throw new Error(`缺少第 ${index} 个模块`);
  }
  return module;
}

function fixedIdsOf(module: ReturnType<typeof readModules>[number]): readonly string[] {
  const content = module.content;
  if (content.type !== 'gallery' && content.type !== 'section') {
    throw new Error('不是章节/展列模块');
  }
  return content.source?.mode === 'fixed' ? content.source.workIds : [];
}

describe('S3 模块字段读（typed content）', () => {
  it('readModules：三类模块解析出条目 / 标题 / 本地化 intro / 取材', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    expect(moduleAt(modules, 0).content).toEqual({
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
    });
    expect(moduleAt(modules, 1).content).toEqual({
      type: 'section',
      title: '章节一',
      intro: { 'zh-CN': '章节简介' },
      source: { mode: 'follow', collectionId: C001, includeDescendants: true },
    });
    expect(moduleAt(modules, 2).content).toEqual({
      type: 'gallery',
      title: '展列一',
      source: { mode: 'fixed', workIds: [W001, W002] },
    });
  });

  it('readModules：未知 type 归 unknown（不冒充目录，避免编辑器改坏原对象）', () => {
    const modules = readModules({ modules: [{ type: 'freeform-html', html: '<b>x</b>' }] });
    expect(moduleAt(modules, 0).display.type).toBe('unknown');
    expect(moduleAt(modules, 0).content).toEqual({ type: 'unknown' });
  });

  it('readModules：非法 source / target 降级，不抛错', () => {
    const modules = readModules({
      modules: [
        {
          type: 'gallery',
          title: '坏来源',
          source: { mode: 'nope' },
        },
        {
          type: 'catalog',
          entries: [{ title: 'x', target: { kind: 'section', index: 1.5 }, showCount: 1 }],
        },
      ],
    });
    expect(moduleAt(modules, 0).content).toEqual({
      type: 'gallery',
      title: '坏来源',
      source: null,
    });
    const content = moduleAt(modules, 1).content;
    expect(content.type).toBe('catalog');
    if (content.type === 'catalog') {
      expect(content.entries[0]?.target).toEqual({ kind: 'missing' });
      expect(content.entries[0]?.showCount).toBe(false);
      expect(content.entries[0]?.intro).toBe('');
      expect(content.entries[0]?.imageAssetId).toBeNull();
    }
  });
});

describe('S3 模块字段改（纯函数）', () => {
  it('updateModuleTitle：只改目标模块 title，顺序与其它模块引用不变，未知字段保留', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const next = updateModuleTitle(modules, 1, '章节一（改）');
    expect(moduleAt(next, 1).content).toMatchObject({ type: 'section', title: '章节一（改）' });
    expect(moduleAt(next, 1).raw['title']).toBe('章节一（改）');
    expect(next[0]).toBe(modules[0]);
    expect(next[2]).toBe(modules[2]);
    // 同值不改：返回原数组（不制造脏标记）
    expect(updateModuleTitle(modules, 1, '章节一')).toBe(modules);
    // 目录没有 title 字段；越界原样返回
    expect(updateModuleTitle(modules, 0, 'x')).toBe(modules);
    expect(updateModuleTitle(modules, 9, 'x')).toBe(modules);
  });

  it('updateSectionIntro：写当前语言与 en，保留其它语言键；gallery 没有 intro', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const withEn = updateSectionIntro(modules, 1, 'en', 'Section intro');
    expect(moduleAt(withEn, 1).content).toMatchObject({
      type: 'section',
      intro: { 'zh-CN': '章节简介', en: 'Section intro' },
    });
    const withZh = updateSectionIntro(withEn, 1, 'zh-CN', '新简介');
    expect(moduleAt(withZh, 1).content).toMatchObject({
      intro: { 'zh-CN': '新简介', en: 'Section intro' },
    });
    expect(moduleAt(withZh, 1).raw['source']).toEqual({
      mode: 'follow',
      collectionId: C001,
      includeDescendants: true,
    });
    expect(updateSectionIntro(modules, 2, 'en', 'x')).toBe(modules);
    expect(updateSectionIntro(modules, 1, 'zh-CN', '章节简介')).toBe(modules);
  });

  it('switchSourceMode：follow → fixed 保留当前作品（含后代），fixed → follow 取第一个合集', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const fixed = switchSourceMode(modules, 1, 'fixed', COLLECTIONS);
    expect(fixedIdsOf(moduleAt(fixed, 1))).toEqual([W001, W002, W003]);
    expect(moduleAt(fixed, 0)).toBe(modules[0]);
    expect(moduleAt(fixed, 2)).toBe(modules[2]);

    const follow = switchSourceMode(modules, 2, 'follow', COLLECTIONS);
    expect(moduleAt(follow, 2).content).toMatchObject({
      source: { mode: 'follow', collectionId: C001, includeDescendants: true },
    });

    // 同模式 / 没有合集 / 目录模块：都不改
    expect(switchSourceMode(modules, 2, 'fixed', COLLECTIONS)).toBe(modules);
    expect(switchSourceMode(modules, 2, 'follow', [])).toBe(modules);
    expect(switchSourceMode(modules, 0, 'fixed', COLLECTIONS)).toBe(modules);
  });

  it('updateFollowSource：改合集或 includeDescendants，其它字段原样', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const changed = updateFollowSource(modules, 1, {
      collectionId: C003,
      includeDescendants: false,
    });
    expect(moduleAt(changed, 1).content).toMatchObject({
      type: 'section',
      title: '章节一',
      intro: { 'zh-CN': '章节简介' },
      source: { mode: 'follow', collectionId: C003, includeDescendants: false },
    });
    expect(updateFollowSource(modules, 1, { collectionId: C001 })).toBe(modules);
    expect(updateFollowSource(modules, 2, { collectionId: C003 })).toBe(modules); // gallery fixed
  });

  it('fixed 作品增删移动：去重、越界与非法位置原样返回', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const added = addFixedWork(modules, 2, W003);
    expect(fixedIdsOf(moduleAt(added, 2))).toEqual([W001, W002, W003]);
    expect(addFixedWork(added, 2, W003)).toBe(added);
    expect(addFixedWork(added, 2, '')).toBe(added);
    expect(addFixedWork(modules, 1, W003)).toBe(modules); // section 是 follow

    const removed = removeFixedWork(added, 2, 1);
    expect(fixedIdsOf(moduleAt(removed, 2))).toEqual([W001, W003]);
    expect(removeFixedWork(added, 2, 9)).toBe(added);

    const moved = moveFixedWork(added, 2, 0, 1);
    expect(fixedIdsOf(moduleAt(moved, 2))).toEqual([W002, W001, W003]);
    expect(moveFixedWork(added, 2, 0, -1)).toBe(added);
  });

  it('catalog 条目增删移动：默认值、越界与目录类型守卫', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const added = addCatalogEntry(modules, 0);
    const catalog = moduleAt(added, 0).content;
    expect(catalog.type).toBe('catalog');
    if (catalog.type !== 'catalog') {
      throw new Error('应为目录');
    }
    expect(catalog.entries).toHaveLength(2);
    expect(catalog.entries[1]).toEqual({
      title: '',
      intro: '',
      imageAssetId: null,
      target: { kind: 'missing' },
      showCount: false,
    });
    expect(addCatalogEntry(modules, 1)).toBe(modules);

    const moved = moveCatalogEntry(added, 0, 0, 1);
    const movedContent = moduleAt(moved, 0).content;
    if (movedContent.type !== 'catalog') {
      throw new Error('应为目录');
    }
    expect(movedContent.entries[0]?.title).toBe('');
    expect(movedContent.entries[1]?.title).toBe('作品一');
    expect(moveCatalogEntry(added, 0, 1, 1)).toBe(added);

    const removed = removeCatalogEntry(added, 0, 0);
    const removedContent = moduleAt(removed, 0).content;
    if (removedContent.type !== 'catalog') {
      throw new Error('应为目录');
    }
    expect(removedContent.entries).toHaveLength(1);
    expect(removeCatalogEntry(added, 0, 9)).toBe(added);
  });

  it('updateCatalogEntry：字段与三种 target；未知字段不阻塞、非法章节序号只是 UI 判无效', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    const pageTarget = updateCatalogEntry(modules, 0, 0, {
      title: '作品一（改）',
      intro: '短简介',
      imageAssetId: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
      target: { kind: 'page', pageId: P002 },
      showCount: false,
    });
    const content = moduleAt(pageTarget, 0).content;
    if (content.type !== 'catalog') {
      throw new Error('应为目录');
    }
    expect(content.entries[0]).toEqual({
      title: '作品一（改）',
      intro: '短简介',
      imageAssetId: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
      target: { kind: 'page', pageId: P002 },
      showCount: false,
    });
    expect(moduleAt(pageTarget, 0).raw['entries']).toEqual([
      {
        title: '作品一（改）',
        intro: '短简介',
        imageAssetId: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
        target: { kind: 'page', pageId: P002 },
        showCount: false,
      },
    ]);

    const sectionTarget = updateCatalogEntry(modules, 0, 0, {
      target: { kind: 'section', index: 1 },
    });
    expect(isSectionTargetValid(sectionTarget, 1)).toBe(true);
    expect(isSectionTargetValid(sectionTarget, 0)).toBe(false); // 0 是目录，不是章节
    expect(isSectionTargetValid(sectionTarget, 9)).toBe(false);
    expect(updateCatalogEntry(modules, 0, 0, { target: { kind: 'missing' } })).toBe(modules); // 原本就是 missing
    expect(updateCatalogEntry(modules, 7, 0, { title: 'x' })).toBe(modules);
    expect(updateCatalogEntry(modules, 0, 7, { title: 'x' })).toBe(modules);
  });

  it('sectionTargetOptions：只列章节模块，带模块下标；越界 / 非章节不在选项里', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    expect(sectionTargetOptions(modules)).toEqual([{ index: 1, title: '章节一' }]);
    expect(sectionTargetOptions([])).toEqual([]);
    expect(isSectionTargetValid(modules, 1)).toBe(true);
    expect(isSectionTargetValid(modules, 99)).toBe(false);
  });

  it('hasInvalidSectionTarget：只有指向越界 / 非章节的目录条目才算失效', () => {
    const modules = readModules(MODULES_FRONTMATTER);
    expect(hasInvalidSectionTarget(modules)).toBe(false);
    expect(
      hasInvalidSectionTarget(
        updateCatalogEntry(modules, 0, 0, { target: { kind: 'section', index: 9 } }),
      ),
    ).toBe(true);
    expect(
      hasInvalidSectionTarget(
        updateCatalogEntry(modules, 0, 0, { target: { kind: 'section', index: 2 } }),
      ),
    ).toBe(true); // 2 是 gallery，不是章节
  });

  it('字段编辑不改变模块顺序；脏标记与补丁都随 raw 走', () => {
    const saved = draftOf(MODULES_FRONTMATTER);
    const editedModules = updateModuleTitle(saved.modules, 1, '章节一（改）');
    const edited: PageDraft = { ...saved, modules: editedModules };
    expect(editedModules.map((module) => module.display.type)).toEqual([
      'catalog',
      'section',
      'gallery',
    ]);
    expect(isPageDirty(edited, saved)).toBe(true);

    const patch = buildPagePatch(edited, {}, 'zh-CN');
    const sent = patch['modules'] as readonly Record<string, unknown>[];
    expect(sent.map((module) => module['type'])).toEqual(['catalog', 'section', 'gallery']);
    expect(sent[1]?.['title']).toBe('章节一（改）');
  });
});

/* ------------------------------------------------------------------ */
/* Wave 9 S3：模块字段编辑的视图（renderToStaticMarkup，纯 props）      */
/* ------------------------------------------------------------------ */

const ASSET_A = '01JD8Q2W3X4Y5Z6A7B8C9DA001';

const VIEW_PAGES: readonly PageSummaryView[] = [
  {
    id: P002,
    kind: 'gallery',
    title: '作品集',
    intro: {},
    parentId: null,
    order: 1,
    inNavigation: true,
    withdrawn: false,
  },
];

const VIEW_WORKS: readonly WorkSummaryView[] = [
  { id: W001, kind: 'single', title: '山径一', badge: 'idle', coverAssetId: ASSET_A },
  { id: W002, kind: 'single', title: '山径二', badge: 'idle', coverAssetId: ASSET_A },
  { id: W003, kind: 'single', title: '山径三', badge: 'idle', coverAssetId: ASSET_A },
];

const VIEW_ASSETS: readonly AssetSummaryView[] = [
  {
    id: ASSET_A,
    path: 'assets/originals/山径-01.png',
    mime: 'image/png',
    width: 1200,
    height: 800,
    sha256: 'abc',
    title: '山径 01',
  },
];

function renderModules(
  frontmatter: Readonly<Record<string, unknown>>,
  overrides: Parameters<typeof renderView>[1] = {},
): string {
  const saved = draftOf(frontmatter);
  return renderView(
    { status: 'ready', draft: saved, saved, saving: false, outcome: null },
    {
      pages: VIEW_PAGES,
      collections: COLLECTIONS,
      works: VIEW_WORKS,
      assets: VIEW_ASSETS,
      ...overrides,
    },
  );
}

function buttonTag(html: string, testId: string): string {
  return new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>`).exec(html)?.[0] ?? '';
}

describe('S3 模块字段编辑（PageEditorView 渲染）', () => {
  it('section：标题、当前语言与 en 的简介、follow 合集与含后代都可编辑', () => {
    const out = renderModules(MODULES_FRONTMATTER);
    expect(out).toContain('data-testid="module-1-title"');
    expect(out).toContain('value="章节一"');
    expect(out).toContain('data-testid="module-1-intro-zh-CN"');
    expect(out).toContain('章节简介');
    expect(out).toContain('data-testid="module-1-intro-en"');
    expect(out).toContain('data-testid="module-1-source-mode"');
    expect(out).toContain('data-testid="module-1-follow-collection"');
    expect(out).toContain('山野');
    expect(out).toContain('data-testid="module-1-follow-descendants"');
  });

  it('gallery：只有标题与 source，不出现 intro 编辑（data-model.md §6.3）', () => {
    const out = renderModules(MODULES_FRONTMATTER);
    expect(out).toContain('data-testid="module-2-title"');
    expect(out).toContain('value="展列一"');
    expect(out).not.toContain('data-testid="module-2-intro-');
    expect(out).toContain('data-testid="module-2-fixed-list"');
    expect(out).toContain('山径一');
    expect(out).toContain('data-testid="module-2-fixed-picker"');
  });

  it('catalog：条目字段、代表图、目标与增删移动控件齐全；missing 不显示页面/章节选择', () => {
    const out = renderModules(MODULES_FRONTMATTER);
    expect(out).toContain('data-testid="module-0-entry-0-title"');
    expect(out).toContain('data-testid="module-0-entry-0-intro"');
    expect(out).toContain('data-testid="module-0-entry-0-image"');
    expect(out).toContain('不设代表图');
    expect(out).toContain('山径 01');
    expect(out).toContain('data-testid="module-0-entry-0-target-kind"');
    expect(out).toContain('data-testid="module-0-entry-0-show-count"');
    expect(out).toContain('data-testid="module-0-entry-add"');
    expect(out).not.toContain('data-testid="module-0-entry-0-target-page"');
    expect(out).not.toContain('data-testid="module-0-entry-0-target-section"');
  });

  it('catalog 的 section 目标：只列本页章节下标；越界值标红并带警告', () => {
    const frontmatter = {
      modules: [
        {
          type: 'catalog',
          entries: [
            {
              title: '去章节',
              intro: '',
              imageAssetId: null,
              target: { kind: 'section', index: 1 },
              showCount: false,
            },
            {
              title: '去越界',
              intro: '',
              imageAssetId: null,
              target: { kind: 'section', index: 9 },
              showCount: false,
            },
          ],
        },
        {
          type: 'section',
          title: '章节一',
          intro: { 'zh-CN': '' },
          source: { mode: 'follow', collectionId: C001, includeDescendants: true },
        },
      ],
    };
    const out = renderModules(frontmatter);
    expect(out).toContain('data-testid="module-0-entry-0-target-section"');
    expect(out).toContain('data-testid="module-0-entry-0-section-option-1"');
    expect(out).not.toContain('data-testid="module-0-entry-0-section-option-9"');
    expect(out).toContain('data-testid="module-0-entry-1-section-invalid"');
    expect(out).toContain('data-testid="module-0-entry-1-section-warning"');
  });

  it('非法 section 目标阻断保存：按钮禁用并显示重选原因', () => {
    const saved = draftOf(MODULES_FRONTMATTER);
    const draft: PageDraft = {
      ...saved,
      title: '改标题',
      modules: updateCatalogEntry(saved.modules, 0, 0, { target: { kind: 'section', index: 9 } }),
    };
    const html = renderView(
      { status: 'ready', draft, saved, saving: false, outcome: null },
      { pages: VIEW_PAGES, collections: COLLECTIONS, works: VIEW_WORKS, assets: VIEW_ASSETS },
    );
    expect(html).toContain('data-testid="page-save-blocked"');
    expect(buttonTag(html, 'page-save')).toContain('disabled');

    const valid = renderView(readyState({ draft: { ...CLEAN_DRAFT, title: '改标题' } }));
    expect(valid).not.toContain('data-testid="page-save-blocked"');
    expect(buttonTag(valid, 'page-save')).not.toContain('disabled');
  });

  it('catalog 的 page 目标：页面选择器带页面标题', () => {
    const frontmatter = {
      modules: [
        {
          type: 'catalog',
          entries: [
            {
              title: '去作品集',
              intro: '',
              imageAssetId: null,
              target: { kind: 'page', pageId: P002 },
              showCount: true,
            },
          ],
        },
      ],
    };
    const out = renderModules(frontmatter);
    expect(out).toContain('data-testid="module-0-entry-0-target-page"');
    expect(out).toContain('作品集');
    expect(out).toContain('data-testid="module-0-entry-0-show-count"');
    expect(out).toContain('checked');
  });

  it('未知模块只读：给提示，不渲染任何字段输入', () => {
    const frontmatter = { modules: [{ type: 'freeform-html', html: '<b>x</b>' }] };
    const out = renderModules(frontmatter);
    expect(out).toContain('data-testid="module-0-unknown"');
    expect(out).not.toContain('data-testid="module-0-title"');
    expect(out).not.toContain('data-testid="module-0-entry-add"');
  });

  it('保存失败带 schema issues：路径与期望值可定位', () => {
    const out = renderView(
      readyState({
        outcome: {
          kind: 'failed',
          errorKind: 'schema',
          issues: [
            {
              path: 'modules.0.entries.0.target',
              expected: 'object',
            },
          ],
        },
      }),
    );
    expect(out).toContain('data-testid="page-save-issues"');
    expect(out).toContain('modules.0.entries.0.target');
    expect(out).toContain('object');
  });

  it('字段改了即为脏：状态行提示，输入框回显新值', () => {
    const saved = draftOf(MODULES_FRONTMATTER);
    const edited: PageDraft = {
      ...saved,
      modules: updateModuleTitle(saved.modules, 1, '章节一（改）'),
    };
    const out = renderView(
      { status: 'ready', draft: edited, saved, saving: false, outcome: null },
      {
        pages: VIEW_PAGES,
        collections: COLLECTIONS,
        works: VIEW_WORKS,
        assets: VIEW_ASSETS,
      },
    );
    expect(out).toContain(TEXT.dirty);
    expect(out).toContain('value="章节一（改）"');
  });
});

/* ------------------------------------------------------------------ */
/* B1 S4：三栏搭建器（模块列表 / 预览 / 设置）与预览状态                  */
/* ------------------------------------------------------------------ */

describe('S4 三栏搭建器（PageEditorView 渲染）', () => {
  const saved = draftOf(MODULES_FRONTMATTER);
  const ready = { status: 'ready' as const, draft: saved, saved, saving: false, outcome: null };

  it('三栏骨架齐全：模块列表 / 预览 / 设置，模块编辑仍在设置栏内', () => {
    const out = renderView(ready, {
      pages: VIEW_PAGES,
      collections: COLLECTIONS,
      works: VIEW_WORKS,
      assets: VIEW_ASSETS,
    });
    expect(out).toContain('data-psb="builder-grid"');
    expect(out).toContain('data-psb="builder-modules"');
    expect(out).toContain('data-psb="builder-preview"');
    expect(out).toContain('data-psb="builder-settings"');
    expect(out).toContain('data-psb="segmented-control"');
    // 模块摘要仍在列表里，字段编辑不丢（折叠在设置栏的 details 中）。
    expect(out).toContain('page-modules-list');
    expect(out).toContain('module-1-title');
  });

  it('选中模块落在 data-selected，首个模块默认选中', () => {
    const out = renderView(ready);
    expect(out).toMatch(
      /data-selected="true"[^>]*data-testid="module-0-select"|data-testid="module-0-select"[^>]*data-selected="true"/,
    );
    expect((out.match(/data-testid="module-\d-select"/g) ?? []).length).toBe(3);
  });

  it('无预览构建：显示待构建占位与去预览页入口，不渲染 iframe', () => {
    const out = renderView(ready);
    expect(out).toContain(TEXT.preview.pendingTitle);
    expect(out).toContain('href="#/preview"');
    expect(out).not.toContain('data-psb="preview-frame"');
  });

  it('预览就绪：iframe 带构建版本，上次构建时间与过期标记可见', () => {
    const out = renderView(ready, {
      preview: {
        probe: { state: 'ready' },
        buildId: '01JCQK5M7N9P2R4T6V8W0X2Z4F',
        builtAt: '2026-10-15T10:40:00.000Z',
        stale: true,
      },
    });
    expect(out).toContain('data-psb="preview-frame"');
    expect(out).toContain('?v=01JCQK5M7N9P2R4T6V8W0X2Z4F');
    expect(out).toContain(TEXT.preview.builtAtPrefix);
    expect(out).toContain(TEXT.preview.stale);
    // 基线的数据设备默认桌面；切换按钮是分段控件的两段。
    expect(out).toContain('data-device="desktop"');
    expect(out).toContain(TEXT.preview.deviceDesktop);
    expect(out).toContain(TEXT.preview.deviceMobile);
  });
});
