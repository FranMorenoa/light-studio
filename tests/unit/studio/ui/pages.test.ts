/**
 * U-：五个入口页面的展示断言（renderToStaticMarkup，纯 props 驱动）。
 * 断言落在文案常量与 iframe 的 src 属性上，不依赖 ui-kit 桩的内部实现。
 */
import { afterEach, describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import {
  enMessages,
  interpolate,
  messages,
  setUiLanguage,
  zhCNMessages,
} from '../../../../apps/studio/src/ui/app/messages.js';
import { DiagnosticsPanel } from '../../../../apps/studio/src/ui/app/DiagnosticsPanel.js';
import {
  formatCommitSummary,
  ProjectOverviewPage,
} from '../../../../apps/studio/src/ui/routes/ProjectOverviewPage.js';
import { RuntimeProvider } from '../../../../apps/studio/src/ui/data/runtime-context.js';
import { WorksPage, WorksView } from '../../../../apps/studio/src/ui/routes/WorksPage.js';
import { PagesPage } from '../../../../apps/studio/src/ui/routes/PagesPage.js';
import { canOfferSetHome } from '../../../../apps/studio/src/ui/routes/pages-page-model.js';
import { SettingsPage } from '../../../../apps/studio/src/ui/routes/SettingsPage.js';
import { PreviewPage } from '../../../../apps/studio/src/ui/routes/PreviewPage.js';
import { createClientFixture } from './client-fixture.js';
import { toDiagnosisViews } from '../../../../apps/studio/src/ui/data/mapping.js';
import { ImageStoreContext } from '../../../../apps/studio/src/ui/data/image-context.js';
import { createImageStore } from '../../../../apps/studio/src/ui/data/images.js';
import type {
  AssetSummaryView,
  CountsPayload,
  PageSummaryView,
  ProjectView,
  SiteView,
  WorkSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';

const SITE: SiteView = {
  name: '临水映像',
  author: '林晚',
  sourceLocale: 'zh-CN',
  locales: ['zh-CN', 'en'],
  preset: 'editorial-black',
  favicon: null,
  footer: {},
  basePath: '/photo',
};

const PROJECT: ProjectView = {
  schemaVersion: 1,
  site: SITE,
  settings: { params: { enabled: true } },
  navigation: [],
  addresses: {},
};

const COUNTS: CountsPayload = { pages: 3, works: 2, collections: 1, assets: 12 };

function render(component: React.ReactElement): string {
  return renderToStaticMarkup(component);
}

/** 页面里的叶子组件按需取图；SSR 不跑 effect，注入一个空 store 即可。 */
function renderWithImages(component: React.ReactElement): string {
  const store = createImageStore({
    assetImage: () => Promise.resolve(null),
    importThumb: () => Promise.resolve(null),
  });
  return renderToStaticMarkup(
    createElement(ImageStoreContext.Provider, { value: store }, component),
  );
}

describe('ProjectOverviewPage', () => {
  it('展示名称、作者与双语，不在概览卡片泄露技术版本号或风格代号', () => {
    const html = render(createElement(ProjectOverviewPage, { project: PROJECT, counts: COUNTS }));
    expect(html).toContain('临水映像');
    expect(html).toContain('林晚');
    expect(html).toContain('zh-CN + en');
    expect(html).not.toContain('data-schema-version');
    expect(html).not.toContain('data-preset');
    expect(html).not.toContain('>v1<');
    expect(html).not.toContain('editorial-black');
  });

  it('四项指标卡展示内容计数，并保留「内容计数」可访问标题', () => {
    const html = render(createElement(ProjectOverviewPage, { project: PROJECT, counts: COUNTS }));
    expect(html).toContain(messages.overview.countsHeading);
    // 四项指标：页面 3 / 作品 2 / 合集 1 / 素材 12
    expect(html.split('data-psb="metric-card"').length - 1).toBe(4);
    expect(html).toContain(`${messages.overview.countsLabels.works}</span>`);
    expect(html).toContain('>2</strong>');
    expect(html).toContain('>12</strong>');
  });

  it('最近素材：11 份以内逐条显示标题；没有素材时给出导入引导', () => {
    const assets: readonly AssetSummaryView[] = [
      {
        id: '01JCQK5M7N9P2R4T6V8W0X8A',
        path: 'assets/originals/aa71f0f1.png',
        mime: 'image/png',
        width: 1200,
        height: 800,
        sha256: 'aa71f0f1',
        title: '巷口',
      },
    ];
    const withAssets = renderWithImages(
      createElement(ProjectOverviewPage, {
        project: PROJECT,
        counts: COUNTS,
        assets,
      }),
    );
    expect(withAssets).toContain(messages.overview.recentHeading);
    expect(withAssets).toContain('巷口');
    expect(withAssets).toContain('psb-overview-recent-item');

    const empty = render(createElement(ProjectOverviewPage, { project: PROJECT, counts: COUNTS }));
    expect(empty).toContain(messages.overview.recentEmptyTitle);
    expect(empty).not.toContain('psb-overview-recent-item');
  });

  it('待办卡只列有计数的作品状态，全部干净时给「没有待办」', () => {
    const works: readonly WorkSummaryView[] = [
      { id: 'w1', kind: 'single', title: '巷口', badge: 'dirty', coverAssetId: null },
      { id: 'w2', kind: 'series', title: '潮汐之间', badge: 'stale', coverAssetId: null },
      { id: 'w3', kind: 'single', title: '窗', badge: 'idle', coverAssetId: null },
    ];
    const html = render(
      createElement(ProjectOverviewPage, { project: PROJECT, counts: COUNTS, works }),
    );
    expect(html).toContain(messages.overview.todoHeading);
    expect(html).toContain(messages.overview.todoDirty);
    expect(html).toContain(messages.overview.todoStale);
    expect(html).not.toContain(messages.overview.todoFailed);
    expect(html).toContain(interpolate(messages.overview.todoCount, { count: 1 }));

    const clean = render(
      createElement(ProjectOverviewPage, {
        project: PROJECT,
        counts: COUNTS,
        works: [{ id: 'w3', kind: 'single', title: '窗', badge: 'idle', coverAssetId: null }],
      }),
    );
    expect(clean).toContain(messages.overview.todoNone);
  });

  it('四项指标卡为可点击导航链接；server 模式隐藏桌面目录打开入口并展示自托管快捷入口', () => {
    const html = render(
      createElement(
        RuntimeProvider,
        {
          value: {
            runtimeMode: 'server',
            authMode: 'server-session',
            authenticated: true,
            initialized: true,
            onLogout: () => Promise.resolve(),
          },
        },
        createElement(ProjectOverviewPage, {
          project: PROJECT,
          counts: COUNTS,
          timeline: {
            status: 'ready',
            commits: [
              {
                id: 'a1b2c3d4'.repeat(5),
                summary: 'a1b2c3d - feat(studio): 保存「潮汐之间」的封面',
                author: '林晚',
                date: '2026-10-18T21:30:00+08:00',
              },
              {
                id: 'b2c3d4e5'.repeat(5),
                summary: 'psb import --dir /tmp/photos 导入 12 张照片',
                author: '林晚',
                date: '2026-10-18T20:05:00+08:00',
              },
            ],
          },
        }),
      ),
    );
    expect(html).toContain('href="#/pages"');
    expect(html).toContain('href="#/works"');
    expect(html).toContain('href="#/collections"');
    expect(html).toContain('href="#/library"');
    expect(html).toContain('href="#/import"');
    expect(html).toContain('href="#/preview"');
    expect(html).not.toContain('data-psb="overview-reveal-folder"');
    // 提交摘要转为干净的自然语言，不粘连短哈希也不露出原始 CLI 命令
    expect(html).toContain('保存「潮汐之间」的封面');
    expect(html).toContain('导入 12 张照片');
    expect(html).not.toContain('a1b2c3d');
    expect(html).not.toContain('psb import');
    expect(formatCommitSummary('deadbeef · feat(page): 更新首页标题')).toBe('更新首页标题');
  });
});

describe('WorksPage', () => {
  it('空作品显示空态', () => {
    const html = render(
      createElement(WorksPage, { client: createClientFixture(), works: [], total: 0 }),
    );
    expect(html).toContain(messages.works.emptyTitle);
    expect(html).toContain(messages.works.emptyDescription);
  });

  it('有作品时显示标题、单图/组照与状态徽标文案（组照成员数异步补齐前先显示「组照」）', () => {
    const client = createClientFixture();
    return client.state().then((state) => {
      if (!state.ok) {
        throw new Error('mock state 不应失败');
      }
      const works = state.value.works ?? [];
      const html = renderWithImages(
        createElement(WorksPage, { client, works, total: state.value.counts.works }),
      );
      expect(html).toContain('潮汐之间');
      expect(html).toContain('巷口');
      expect(html).toContain(messages.works.kindSeries);
      expect(html).toContain(messages.works.badges.dirty);
    });
  });

  it('WorksView 纯视图：组照成员数已知时显示「组照 · N 张」，单图不受影响', () => {
    const client = createClientFixture();
    return client.state().then((state) => {
      if (!state.ok) {
        throw new Error('mock state 不应失败');
      }
      const works = state.value.works ?? [];
      const cover = works.find((work) => work.kind === 'series');
      if (cover === undefined) {
        throw new Error('mock 里应有一件组照');
      }
      const html = renderWithImages(
        createElement(WorksView, {
          works,
          total: works.length,
          assets: [],
          seriesCounts: { [cover.id]: 12 },
          usageByAssetId: {},
        }),
      );
      expect(html).toContain(interpolate(messages.works.seriesCount, { count: 12 }));
      expect(html).toContain(messages.works.kindSingle);
    });
  });
});

describe('PagesPage', () => {
  // 英文态用例中途失败时也不能污染后续用例的语言态。
  afterEach(() => {
    setUiLanguage('zh-CN');
  });

  it('空页面显示空态', () => {
    const html = render(
      createElement(PagesPage, { client: createClientFixture(), pages: [], sourceLocale: 'zh-CN' }),
    );
    expect(html).toContain(messages.pages.emptyTitle);
  });

  it('有页面时表格含标题、导航状态、撤下状态与简介摘要（ADR-0026 拍板：intro 原样投影）', () => {
    const client = createClientFixture();
    return client.state().then((state) => {
      if (!state.ok) {
        throw new Error('mock state 不应失败');
      }
      const pages = (state.value.pages ?? []).map((page, index) =>
        index === 2 ? { ...page, withdrawn: true } : page,
      );
      const html = render(createElement(PagesPage, { client, pages, sourceLocale: 'zh-CN' }));
      expect(html).toContain('作品集');
      expect(html).toContain(messages.pages.inNavigation);
      expect(html).toContain(messages.pages.withdrawn);
      // 简介摘要取源语言那条（mock 里「作品集」的 zh-CN 简介原样显示）
      expect(html).toContain('近作都在这里，按合集组织。');
      expect(html).not.toContain('Recent works, organised by collection.');
    });
  });

  it('英文态：表头等界面文案跟语言走，页面内容仍是项目数据（Wave 13 S4）', () => {
    const client = createClientFixture();
    return client.state().then((state) => {
      if (!state.ok) {
        throw new Error('mock state 不应失败');
      }
      const pages = state.value.pages ?? [];
      setUiLanguage('en');
      const html = render(createElement(PagesPage, { client, pages, sourceLocale: 'zh-CN' }));
      // 表头是模块级列常量（Wave 12 起锁死 zh 的在案偏差）：修复后必须跟语言走。
      expect(html).toContain(enMessages.pages.columns.title);
      expect(html).not.toContain(zhCNMessages.pages.columns.title);
      // 页面标题是项目数据（zh-CN 源语言内容），不随界面语言变。
      expect(html).toContain('作品集');
      setUiLanguage('zh-CN');
    });
  });

  it('每行有行菜单触发器（删除入口收进 Portal）；确认文案含 ADR-0038 §2.5 硬要求（中英同款）', () => {
    const client = createClientFixture();
    return client.state().then((state) => {
      if (!state.ok) {
        throw new Error('mock state 不应失败');
      }
      const pages = state.value.pages ?? [];
      const html = render(createElement(PagesPage, { client, pages, sourceLocale: 'zh-CN' }));
      // 初始态（未确认）：每行一个触发器；删除入口与确认句都在 Portal / 对话框
      // 里，不进 SSR（「打开菜单才见删除」的语义由 e2e 钉）。
      expect(html.match(/data-psb="page-menu"/gu)).toHaveLength(pages.length);
      expect(html).not.toContain(messages.pages.delete);
      expect(html).not.toContain(messages.pages.deleteConfirm);
      // 硬要求原句在两表里都在（ADR-0038 §2.5 / ADR-0043 §2.2 第 2 项）
      expect(zhCNMessages.pages.deleteConfirm).toContain('回收区仅在本机项目文件夹完整时有效');
      expect(enMessages.pages.deleteConfirm).toContain(
        'The trash only works while the project folder on this machine stays complete.',
      );
    });
  });

  it('行菜单触发器：每行一个；删除文案收在 Portal 里不进 SSR（首页无删除的语义由 e2e 钉，ADR-0044 / D-183）', () => {
    const client = createClientFixture();
    const pages: PageSummaryView[] = [
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
        kind: 'home',
        title: '首页',
        intro: { 'zh-CN': '站点入口。' },
        parentId: null,
        order: 0,
        inNavigation: true,
        withdrawn: false,
      },
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP003',
        kind: 'about',
        title: '关于',
        intro: {},
        parentId: null,
        order: 1,
        inNavigation: false,
        withdrawn: false,
      },
    ];
    const html = render(createElement(PagesPage, { client, pages, sourceLocale: 'zh-CN' }));
    expect(html).toContain('首页');
    expect(html.match(/data-psb="page-menu"/gu)).toHaveLength(2);
    expect(html).not.toContain(messages.pages.delete);
    expect(html).not.toContain(messages.pages.deleteConfirm);
  });

  it('只有首页时：一个触发器，删除文案与确认句都不出现在 SSR（ADR-0044 / D-183）', () => {
    const client = createClientFixture();
    const pages: PageSummaryView[] = [
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
        kind: 'home',
        title: '首页',
        intro: {},
        parentId: null,
        order: 0,
        inNavigation: true,
        withdrawn: false,
      },
    ];
    const html = render(createElement(PagesPage, { client, pages, sourceLocale: 'zh-CN' }));
    expect(html).toContain('首页');
    expect(html.match(/data-psb="page-menu"/gu)).toHaveLength(1);
    expect(html).not.toContain(messages.pages.delete);
    expect(html).not.toContain(messages.pages.deleteConfirm);
  });

  it('行菜单（W12 S2-R1 起 Base UI Menu）：SSR 每行一个触发器、可访问名带页面标题；菜单项在传送门里不进 SSR', () => {
    const client = createClientFixture();
    const gallery: PageSummaryView = {
      id: '01JD8Q2W3X4Y5Z6A7B8C9DP002',
      kind: 'gallery',
      title: '作品集',
      intro: {},
      parentId: null,
      order: 1,
      inNavigation: true,
      withdrawn: false,
    };
    const html = render(
      createElement(PagesPage, {
        client,
        pages: [
          {
            id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
            kind: 'home',
            title: '首页',
            intro: {},
            parentId: null,
            order: 0,
            inNavigation: true,
            withdrawn: false,
          },
          gallery,
          {
            id: '01JD8Q2W3X4Y5Z6A7B8C9DP004',
            kind: 'detail-preset',
            title: '详情预设',
            intro: {},
            parentId: null,
            order: 2,
            inNavigation: false,
            withdrawn: false,
          },
        ],
        sourceLocale: 'zh-CN',
      }),
    );
    // 三行三个触发器；读屏听到的是「更多操作：{标题}」而不是一排重复文案。
    expect(html.match(/data-psb="page-menu"/gu)).toHaveLength(3);
    expect(html).toContain(interpolate(messages.pages.menuAria, { title: '首页' }));
    expect(html).toContain(interpolate(messages.pages.menuAria, { title: '作品集' }));
    expect(html).toContain(interpolate(messages.pages.menuAria, { title: '详情预设' }));
    expect(html).toContain(messages.pages.menuSummary);
    // 菜单项（复制 / 撤下 / 删除）在 Portal 里，SSR 输出没有（开态内容归 e2e）。
    expect(html).not.toContain('data-psb="page-duplicate"');
    expect(html).not.toContain('data-psb="page-withdraw"');
    expect(html).not.toContain('data-psb="page-delete"');
  });

  it('页头与空态都有「新建页面」入口（data-psb 钩子一致）', () => {
    const withRows = render(
      createElement(PagesPage, {
        client: createClientFixture(),
        pages: [],
        sourceLocale: 'zh-CN',
      }),
    );
    expect(withRows).toContain('data-psb="page-create-open"');
  });

  it('状态列三态：撤下 > 当前语言未发布 > 在用（addresses 缺省时不判未发布）', () => {
    const client = createClientFixture();
    const base: Omit<PageSummaryView, 'withdrawn' | 'id'> = {
      kind: 'custom',
      title: '页',
      intro: {},
      parentId: null,
      order: 0,
      inNavigation: false,
    };
    const pages: readonly PageSummaryView[] = [
      { ...base, id: '01JD8Q2W3X4Y5Z6A7B8C9DP0A1', withdrawn: true },
      { ...base, id: '01JD8Q2W3X4Y5Z6A7B8C9DP0A2', withdrawn: false },
    ];
    const addresses = { 'zh-CN': { '01JD8Q2W3X4Y5Z6A7B8C9DP0A2': 'published-page' } };
    const html = render(
      createElement(PagesPage, {
        client,
        pages,
        sourceLocale: 'zh-CN',
        addresses,
        previewLocale: 'zh-CN',
      }),
    );
    expect(html).toContain(messages.pages.withdrawn);
    expect(html).toContain(messages.pages.active);
    expect(html).not.toContain(messages.pages.unpublished);

    // 地址表里没有该页 → 「当前语言未发布」
    const noAddress = render(
      createElement(PagesPage, {
        client,
        pages,
        sourceLocale: 'zh-CN',
        addresses: {},
        previewLocale: 'zh-CN',
      }),
    );
    expect(noAddress).toContain(messages.pages.unpublished);
  });

  it('删除失败映射：has-children 的 children id 翻成标题回显（找不到给 id）', () => {
    const childId = '01JD8Q2W3X4Y5Z6A7B8C9DP0B1';
    const unknownId = '01JD8Q2W3X4Y5Z6A7B8C9DP0B2';
    const client = {
      ...createClientFixture(),
      deletePage: (id: string) =>
        Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'has-children', path: `content/pages/${id}.md` },
          children: [childId, unknownId],
        }),
    };
    const pages: readonly PageSummaryView[] = [
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP0A3',
        kind: 'custom',
        title: '父页',
        intro: {},
        parentId: null,
        order: 0,
        inNavigation: false,
        withdrawn: false,
      },
      {
        id: childId,
        kind: 'custom',
        title: '子页甲',
        intro: {},
        parentId: '01JD8Q2W3X4Y5Z6A7B8C9DP0A3',
        order: 0,
        inNavigation: false,
        withdrawn: false,
      },
    ];
    const html = render(createElement(PagesPage, { client, pages, sourceLocale: 'zh-CN' }));
    // 两段式确认：删除入口收在行菜单（Portal 内容不进 SSR），菜单内容差异由 e2e
    // 钉；这里验失败文案的插值路径：子页标题与未知 id 都进句。
    expect(
      interpolate(messages.pages.deleteBlockedChildren, {
        titles: '子页甲、' + unknownId,
      }),
    ).toContain('子页甲');
    expect(messages.pages.deleteBlockedChildren).toContain('{titles}');
    expect(html).toContain('data-psb="page-menu"');
  });

  it('S4 视觉骨架：页头计数 + 表格列齐全；删除入口只出现在非首页行', () => {
    const pages: PageSummaryView[] = [
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
        kind: 'home',
        title: '首页',
        intro: {},
        parentId: null,
        order: 0,
        inNavigation: true,
        withdrawn: false,
      },
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP002',
        kind: 'about',
        title: '关于',
        intro: { 'zh-CN': '作者与联系方式。' },
        parentId: null,
        order: 1,
        inNavigation: true,
        withdrawn: false,
      },
      {
        id: '01JD8Q2W3X4Y5Z6A7B8C9DP003',
        kind: 'gallery',
        title: '作品集',
        intro: { 'zh-CN': '按合集组织。' },
        parentId: null,
        order: 2,
        inNavigation: false,
        withdrawn: true,
      },
    ];
    const html = render(
      createElement(PagesPage, { client: createClientFixture(), pages, sourceLocale: 'zh-CN' }),
    );
    expect(html).toContain(interpolate(messages.pages.total, { count: 3 }));
    expect(html).toContain('data-psb="pages-page"');
    expect(html).toContain('data-psb="workbench-table"');
    expect(html).toContain(messages.pages.columns.intro);
    expect(html).toContain(messages.pages.columns.actions);
    expect(html).toContain(messages.pages.withdrawn);
    // 删除入口在行菜单（Portal，不进 SSR）：三行三个触发器，内容差异归 e2e。
    expect(html.match(/data-psb="page-menu"/gu)).toHaveLength(3);
  });
});

describe('PagesPage 设为首页入口判据（ADR-0086 / D-242）', () => {
  const HOME_ID = '01JD8Q2W3X4Y5Z6A7B8C9DSHA1';
  const ABOUT_ID = '01JD8Q2W3X4Y5Z6A7B8C9DSHA2';
  const CHILD_ID = '01JD8Q2W3X4Y5Z6A7B8C9DSHA3';
  const PRESET_ID = '01JD8Q2W3X4Y5Z6A7B8C9DSHA4';

  function page(
    overrides: Partial<PageSummaryView> & {
      readonly id: string;
      readonly kind: PageSummaryView['kind'];
    },
  ): PageSummaryView {
    return {
      title: '页',
      intro: {},
      parentId: null,
      order: 0,
      inNavigation: false,
      withdrawn: false,
      ...overrides,
    };
  }

  it('合规行（about / gallery / custom、未撤下、根级、无子页）给入口', () => {
    const pages: PageSummaryView[] = [
      page({ id: HOME_ID, kind: 'home', title: '首页' }),
      page({ id: ABOUT_ID, kind: 'about', title: '关于' }),
      page({ id: CHILD_ID, kind: 'gallery', title: '展列' }),
    ];
    expect(canOfferSetHome(pages[1] as PageSummaryView, pages)).toBe(true);
    expect(canOfferSetHome(pages[2] as PageSummaryView, pages)).toBe(true);
    // 无原首页的老候选站同样给入口（首次立首页）。
    expect(canOfferSetHome(pages[1] as PageSummaryView, [pages[1] as PageSummaryView])).toBe(true);
  });

  it('首页行、详情预设行、撤下行、带父页行、带子页行不给入口', () => {
    const pages: PageSummaryView[] = [
      page({ id: HOME_ID, kind: 'home', title: '首页' }),
      page({ id: ABOUT_ID, kind: 'about', title: '关于' }),
      page({ id: CHILD_ID, kind: 'custom', title: '子页', parentId: ABOUT_ID }),
      page({ id: PRESET_ID, kind: 'detail-preset', title: '详情预设' }),
    ];
    // 首页行（已是首页）与详情预设行。
    expect(canOfferSetHome(pages[0] as PageSummaryView, pages)).toBe(false);
    expect(canOfferSetHome(pages[3] as PageSummaryView, pages)).toBe(false);
    // 撤下行。
    const withdrawn = page({ id: CHILD_ID, kind: 'gallery', title: '展列', withdrawn: true });
    expect(canOfferSetHome(withdrawn, [pages[0] as PageSummaryView, withdrawn])).toBe(false);
    // 带父页行（I-07 向上）与带子页行（I-07 向下）。
    expect(canOfferSetHome(pages[2] as PageSummaryView, pages)).toBe(false);
    expect(canOfferSetHome(pages[1] as PageSummaryView, pages)).toBe(false);
  });

  it('当前首页带子页时全部行都不给入口（换址会让子页地址 index/… 破前缀）', () => {
    const pages: PageSummaryView[] = [
      page({ id: HOME_ID, kind: 'home', title: '首页' }),
      page({ id: CHILD_ID, kind: 'custom', title: '子页', parentId: HOME_ID }),
      page({ id: ABOUT_ID, kind: 'about', title: '关于' }),
    ];
    expect(canOfferSetHome(pages[2] as PageSummaryView, pages)).toBe(false);
  });

  it('行菜单项在 Portal 里不进 SSR（开态交互归 e2e）；确认文案硬要求原句在两表都在（含 index-2 预告）', () => {
    const pages: PageSummaryView[] = [
      page({ id: HOME_ID, kind: 'home', title: '首页' }),
      page({ id: ABOUT_ID, kind: 'about', title: '关于' }),
    ];
    const html = render(
      createElement(PagesPage, { client: createClientFixture(), pages, sourceLocale: 'zh-CN' }),
    );
    expect(html.match(/data-psb="page-menu"/gu)).toHaveLength(2);
    expect(html).not.toContain('data-psb="page-set-home"');
    // 确认框按 ADR-0086 §3-5 列清三件事：新地址 index、原首页 index-2（被占用则
    // 自动顺延）、涉及语言；两表同款硬要求（原句断言先例同 ADR-0038 §2.5）。
    expect(zhCNMessages.pages.setHomeConfirmTarget).toContain('index');
    expect(zhCNMessages.pages.setHomeConfirmOld).toContain('index-2');
    expect(zhCNMessages.pages.setHomeConfirmOld).toContain('被占用则自动顺延');
    expect(zhCNMessages.pages.setHomeConfirmOld).toContain('{locales}');
    expect(zhCNMessages.pages.setHomeConfirmTarget).toContain('{locales}');
    expect(zhCNMessages.pages.setHomeConfirmNew).toContain('{locales}');
    expect(enMessages.pages.setHomeConfirmTarget).toContain('index');
    expect(enMessages.pages.setHomeConfirmOld).toContain('index-2');
    expect(enMessages.pages.setHomeConfirmOld).toContain('shifted automatically when taken');
    expect(enMessages.pages.setHomeConfirmOld).toContain('{locales}');
    expect(enMessages.pages.setHomeConfirmTarget).toContain('{locales}');
    expect(enMessages.pages.setHomeConfirmNew).toContain('{locales}');
  });

  it('板块不兼容与入口地址守卫的拒绝文案两表同款硬要求（ADR-0087 / D-243～D-244）', () => {
    // 板块不兼容（D-243）：成句必须点名「页面：板块」结构占位符。
    expect(zhCNMessages.pages.setHomeBlockedBlocks).toContain('{details}');
    expect(zhCNMessages.pages.setHomeBlockedBlocks).toContain('不支持接任后的页面类型');
    expect(enMessages.pages.setHomeBlockedBlocks).toContain('{details}');
    expect(enMessages.pages.setHomeBlockedBlocks).toContain('do not support the page kind');
    // 入口地址守卫（D-244）：成句必须说明「站点入口地址 + 用设为首页更换」。
    expect(zhCNMessages.pages.pageSettings.addressEntryProtected).toContain('站点入口地址');
    expect(zhCNMessages.pages.pageSettings.addressEntryProtected).toContain('设为首页');
    expect(enMessages.pages.pageSettings.addressEntryProtected).toContain('site entry address');
    expect(enMessages.pages.pageSettings.addressEntryProtected).toContain('Set as home');
  });
});

describe('SettingsPage', () => {
  it('两栏：站点信息 + 可编辑 basePath + 吸底保存 + 版式卡区域', () => {
    const html = render(
      createElement(SettingsPage, {
        site: SITE,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
        client: createClientFixture(),
      }),
    );
    expect(html).toContain('data-psb="settings-page"');
    expect(html).toContain('data-psb="settings-grid"');
    expect(html).toContain(messages.settings.siteCardTitle);
    expect(html).toContain(messages.templates.heading);
    expect(html).toContain(messages.settings.basePathLabel);
    expect(html).toContain('value="/photo"');
    expect(html).toContain(messages.settings.save);
    expect(html).toContain('data-psb="save-dock"');
    expect(html).toContain('data-testid="settings-site-name"');
    expect(html).toContain('data-testid="settings-site-author"');
    expect(html).toContain('临水映像');
    expect(html).toContain(messages.settings.authorLabel);
  });

  it('空白站（schemaVersion=2 且 styleFamily=null）不弹旧版升级提示；v1 项目才显示（D-279）', () => {
    const { preset: _dropped, ...siteWithoutPreset } = SITE;
    const blankV2Html = render(
      createElement(SettingsPage, {
        site: { ...siteWithoutPreset, styleFamily: null },
        schemaVersion: 2,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
        client: createClientFixture(),
      }),
    );
    expect(blankV2Html).not.toContain('查看升级计划');
    expect(blankV2Html).toContain('未绑定默认风格族');
    expect(blankV2Html).not.toContain(`<dt>${messages.settings.rows.preset}</dt>`);
    expect(blankV2Html).toContain('data-psb="site-theme-panel"');
    expect(blankV2Html).toContain('data-psb="settings-theme-card"');

    const v1Html = render(
      createElement(SettingsPage, {
        site: { ...SITE, styleFamily: null },
        schemaVersion: 1,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
        client: createClientFixture(),
      }),
    );
    expect(v1Html).toContain('查看升级计划');
  });

  it('无壳桥（浏览器 / SSR）：不渲染「检查更新」行（ADR-0060）', () => {
    const html = render(
      createElement(SettingsPage, {
        site: SITE,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
      }),
    );
    expect(html).not.toContain(messages.settings.updateCardTitle);
    expect(html).not.toContain('data-testid="settings-update-check"');
  });

  it('有壳桥：渲染「检查更新」行；地址未配置时按钮置灰并给说明（ADR-0060）', () => {
    const html = render(
      createElement(SettingsPage, {
        site: SITE,
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
        updateBridge: {
          checkUpdate: () => Promise.reject(new Error('单测不应发起检查')),
          openUpdatePage: () => Promise.reject(new Error('单测不应开下载页')),
        },
      }),
    );
    expect(html).toContain(messages.settings.updateCardTitle);
    expect(html).toContain('data-testid="settings-update-url"');
    // 未配置地址：按钮禁用 + 置灰说明在场；检查结果区还没东西。
    expect(html).toContain('data-testid="settings-update-check"');
    expect(html).toContain('disabled=""');
    expect(html).toContain(messages.settings.updateIdleHint);
    expect(html).not.toContain('data-testid="settings-update-result"');
  });

  it('server 模式隐藏更新检查、AI 协作与升级迁移，展示完整项目备份归档卡', () => {
    const html = render(
      createElement(
        RuntimeProvider,
        {
          value: {
            runtimeMode: 'server',
            authMode: 'server-session',
            authenticated: true,
            initialized: true,
            onLogout: () => Promise.resolve(),
          },
        },
        createElement(SettingsPage, {
          site: { ...SITE, styleFamily: null },
          schemaVersion: 1,
          onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
          client: createClientFixture(),
          updateBridge: {
            checkUpdate: () => Promise.reject(new Error('server 模式不应调用')),
            openUpdatePage: () => Promise.reject(new Error('server 模式不应调用')),
          },
          aiBridge: {
            getAiInstructions: () => Promise.reject(new Error('server 模式不应调用')),
          },
        }),
      ),
    );
    expect(html).not.toContain('data-testid="settings-update-check"');
    expect(html).not.toContain('data-testid="settings-ai-instructions"');
    expect(html).not.toContain('查看升级计划');
    expect(html).toContain('data-psb="settings-backup-card"');
    expect(html).toContain('data-psb="settings-backup-btn"');
    expect(html).toContain(messages.settings.backupIncludeGit);
    expect(html).toContain(messages.settings.backupDownload);
    expect(html).not.toContain('data-psb="settings-tab-agent"');
  });

  it('U5 飞书式扁平导航：desktop 显示 5 个分节、目录、版本历史与主题切换；readOnly 锁定写操作', () => {
    const html = render(
      createElement(SettingsPage, {
        site: SITE,
        schemaVersion: 2,
        readOnly: true,
        paramsEnabled: false,
        projectRoot: 'E:/demo/site',
        theme: 'dark',
        onThemeChange: () => undefined,
        sidebarCollapsed: false,
        onToggleSidebar: () => undefined,
        counts: COUNTS,
        timeline: {
          status: 'ready',
          commits: [
            {
              id: 'abc1234000000000000000000000000000000000',
              summary: 'feat: 首版上线',
              author: 'Tester',
              date: '2026-12-09T10:00:00Z',
            },
          ],
        },
        updateBridge: {
          checkUpdate: () => Promise.reject(new Error('单测不应发起检查')),
          openUpdatePage: () => Promise.reject(new Error('单测不应开下载页')),
        },
        aiBridge: {
          getAiInstructions: () => Promise.reject(new Error('单测不应读取助手手册')),
        },
        onSave: () => Promise.resolve({ ok: true as const, value: { savedAt: '', revision: 1 } }),
      }),
    );
    expect(html).toContain('data-psb="settings-tab-app"');
    expect(html).toContain('data-psb="settings-tab-site"');
    expect(html).toContain('data-psb="settings-tab-storage"');
    expect(html).toContain('data-psb="settings-tab-agent"');
    expect(html).toContain('data-psb="settings-tab-history"');
    expect(html).toContain('data-psb="settings-facts"');
    expect(html).toContain('psb-st-dir-input');
    expect(html).toContain('E:/demo/site');
    expect(html).toContain('data-psb="settings-history-list"');
    expect(html).toContain('首版上线');
    expect(html).toMatch(/data-testid="settings-site-name"[^>]*disabled/u);
    expect(html).toMatch(/data-testid="settings-site-author"[^>]*disabled/u);
  });
});

describe('PreviewPage', () => {
  it('未就绪时显示占位与状态，不渲染 iframe', () => {
    const html = render(
      createElement(PreviewPage, {
        locale: 'zh-CN',
        probe: { state: 'missing' },
        build: { status: 'idle' },
        siteName: '临水映像',
        onBuild: () => undefined,
        onRefresh: () => undefined,
      }),
    );
    expect(html).toContain(messages.preview.pendingTitle);
    expect(html).toContain(messages.preview.statusMissing);
    expect(html).not.toContain('<iframe');
    expect(html).toContain(messages.preview.build);
  });

  it('就绪时 PreviewFrame 指向 /api/preview/zh-CN/', () => {
    const html = render(
      createElement(PreviewPage, {
        locale: 'zh-CN',
        probe: { state: 'ready' },
        build: { status: 'idle' },
        siteName: '临水映像',
        onBuild: () => undefined,
        onRefresh: () => undefined,
      }),
    );
    expect(html).toContain('src="/api/preview/zh-CN/"');
    expect(html).not.toContain(messages.preview.pendingTitle);
  });

  it('构建完成后 iframe 带上 buildId 做版本，避免旧缓存', () => {
    const html = render(
      createElement(PreviewPage, {
        locale: 'zh-CN',
        probe: { state: 'ready' },
        build: { status: 'done', buildId: 'b-42' },
        siteName: '临水映像',
        onBuild: () => undefined,
        onRefresh: () => undefined,
      }),
    );
    expect(html).toContain('src="/api/preview/zh-CN/?v=b-42"');
    expect(html).toContain(messages.preview.buildReady);
  });

  it('构建失败时状态行给出 errorKind，按钮仍可重试', () => {
    const html = render(
      createElement(PreviewPage, {
        locale: 'zh-CN',
        probe: { state: 'missing' },
        build: { status: 'failed', errorKind: 'internal' },
        siteName: '临水映像',
        onBuild: () => undefined,
        onRefresh: () => undefined,
      }),
    );
    expect(html).toContain('internal');
    expect(html).not.toContain('disabled');
  });

  it('U5 紧凑子工具条：渲染页面切换、桌面/平板/手机宽度按钮、构建进度插值与收起右栏开关', () => {
    const html = render(
      createElement(PreviewPage, {
        locale: 'zh-CN',
        probe: { state: 'ready' },
        build: { status: 'running', phase: 'write', done: 2, total: 5 },
        siteName: '临水映像',
        client: createClientFixture(),
        pages: [
          {
            id: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
            kind: 'home',
            title: '首页',
            intro: {},
            withdrawn: false,
            inNavigation: true,
            parentId: null,
            order: 0,
          },
        ],
        addresses: {
          'zh-CN': { '01JD8Q2W3X4Y5Z6A7B8C9DP001': '/' },
        },
        onBuild: () => undefined,
        onRefresh: () => undefined,
      }),
    );
    expect(html).toContain('data-psb="preview-subbar"');
    expect(html).toContain('data-psb="preview-page-select"');
    expect(html).toContain('data-psb="preview-device-desktop"');
    expect(html).toContain('data-psb="preview-device-tablet"');
    expect(html).toContain('data-psb="preview-device-mobile"');
    expect(html).toContain('data-psb="preview-toggle-rail"');
    expect(html).toContain(messages.preview.phaseLabels.write);
    expect(html).toContain('2/5');
    expect(html).not.toContain('{phase}');
    expect(html).toContain('data-psb="publish-panel"');
  });
});

describe('DiagnosticsPanel', () => {
  it('空时显示引导文案；有诊断时列出 message 与 target 标签', () => {
    const empty = render(
      createElement(DiagnosticsPanel, { items: [], checking: false, onRunCheck: () => undefined }),
    );
    expect(empty).toContain(messages.aside.empty);
    expect(empty).toContain(messages.aside.runCheck);

    const client = createClientFixture();
    return client.runCheck('save').then((result) => {
      if (!result.ok) {
        throw new Error('mock check 不应失败');
      }
      const views = toDiagnosisViews(result.value.report.diagnostics ?? []);
      const html = render(
        createElement(DiagnosticsPanel, {
          items: views,
          checking: false,
          onRunCheck: () => undefined,
        }),
      );
      expect(html).toContain('组照封面不在成员里');
      expect(html).toContain('作品 01');
    });
  });
});
