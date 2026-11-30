/**
 * 工作台容器：侧栏 + 主区 + 诊断抽屉（AppShell）+ hash 路由 + 数据装配。
 *
 * - 数据只经 StudioClient（本机 HTTP 一条路）；界面层不碰 fs / git（§11.1）。
 * - 诊断：界面拿 `{ code, params }`，按 code 查表渲染（§6.2 / §11.5），
 *   `Diagnostic` → `DiagnosisView` 的映射在 data/mapping.ts（P-Q07）。
 * - hash 变化由浏览器原生 `hashchange` 驱动，导航项是普通 `<a href="#/…">`。
 * - `.lock` 非空时主区顶部挂 ReadOnlyBanner（M09-R03：不自动解锁，只提示）。
 * - 抽屉开合按路由记默认值：project / preview 展开，其余收起；<1366 是带遮罩
 *   的覆盖式，默认全收起（自动展开会挡住刚进入的页面）。手动开合在本次会话
 *   内按路由保留。侧栏底部状态条是唯一入口。
 * - Node/SSR 环境（单测）没有 window，`readCurrentRoute` 回默认入口；副作用
 *   都在 effect 里，renderToStaticMarkup 只会渲染加载态与壳结构。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { AppShell, NavIcon, ReadOnlyBanner, ThemeProvider } from '@psb/ui-kit';
import type { DiagnosisView } from '@psb/ui-kit';

import { neighborIdAfterDelete } from './focus-after-delete.js';
import { interpolate, messages } from './messages.js';
import { errorKindLabels } from './messages.js';
import { BEFORE_ROUTE_CHANGE, readCurrentRoute, routeToHash, workEditorHash } from './router.js';
import type { AppRoute, RouteId } from './router.js';
import {
  DEFAULT_DRAWER_CLOSED,
  DEFAULT_DRAWER_OPEN,
  DIAGNOSTICS_DRAWER_ID,
  NAV_GROUPS,
} from './navigation.js';
import { DiagnosticsPanel, DiagnosticsTrigger } from './DiagnosticsPanel.js';
import { ProjectOverviewPage } from '../routes/ProjectOverviewPage.js';
import type { TimelineBlock } from '../routes/ProjectOverviewPage.js';
import { WorksPage } from '../routes/WorksPage.js';
import { WorkEditorPage } from '../features/work-editor/WorkEditorPage.js';
import { PagesPage } from '../routes/PagesPage.js';
import { NavigationPage } from '../routes/NavigationPage.js';
import { SettingsPage } from '../routes/SettingsPage.js';
import type { SaveOutcome } from '../routes/SettingsPage.js';
import { PreviewPage } from '../routes/PreviewPage.js';
import {
  initialBuildView,
  canStartBuild,
  isEventForBuildTask,
  reduceBuildEvent,
} from '../data/build-events.js';
import type { BuildViewState } from '../data/build-events.js';
import { StudioClientContext } from '../data/context.js';
import { ImageStoreContext } from '../data/image-context.js';
import { createImageStore } from '../data/images.js';
import type { StudioClient } from '../data/client.js';
import { toDiagnosisViews, toProblemViews } from '../data/mapping.js';
import type { AppDiagnostic, ErrorKind, PreviewProbe, StatePayload } from '../data/types.js';
import { ImportPage } from '../features/import/ImportPage.js';
import { LibraryPage } from '../features/library/LibraryPage.js';
import { SeriesEditorPage } from '../features/series-editor/SeriesEditorPage.js';
import { CollectionsPage } from '../features/collections/CollectionsPage.js';
import { PageEditorPage } from '../features/page-editor/PageEditorPage.js';

type SnapshotState =
  | Readonly<{ status: 'loading' }>
  | Readonly<{ status: 'ready'; data: StatePayload }>
  | Readonly<{ status: 'error'; errorKind: ErrorKind }>;

const DEFAULT_PREVIEW_LOCALE = 'zh-CN';

/** 推挤与覆盖的分界（visual-restoration-plan.md §3.4）。SSR 无 window 时按推挤式渲染。 */
function initialDrawerState(): Readonly<Record<RouteId, boolean>> {
  const push =
    typeof window === 'undefined' || typeof window.matchMedia !== 'function'
      ? true
      : window.matchMedia('(min-width: 1366px)').matches;
  return push ? DEFAULT_DRAWER_OPEN : DEFAULT_DRAWER_CLOSED;
}

export interface StudioAppProps {
  readonly client: StudioClient;
}

export function StudioApp(props: StudioAppProps): ReactElement {
  const client = props.client;
  const imageStore = useMemo(() => createImageStore(client), [client]);

  useEffect(
    () => () => {
      imageStore.clear();
    },
    [imageStore],
  );

  const [route, setRoute] = useState<AppRoute>(readCurrentRoute);
  const [snapshot, setSnapshot] = useState<SnapshotState>({ status: 'loading' });
  const [timeline, setTimeline] = useState<TimelineBlock>({ status: 'loading' });
  const [diagnosisViews, setDiagnosisViews] = useState<readonly DiagnosisView[]>([]);
  const [checkError, setCheckError] = useState<ErrorKind | null>(null);
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<PreviewProbe>({ state: 'unknown' });
  const [build, setBuild] = useState<BuildViewState>(initialBuildView);
  // 本次构建任务的 id：发布任务走同一条事件流，只有认领自己发起的构建才更新预览态。
  const buildTaskId = useRef<string | null>(null);
  const [drawerByRoute, setDrawerByRoute] =
    useState<Readonly<Record<RouteId, boolean>>>(initialDrawerState);
  const drawerOpen = drawerByRoute[route.page];

  // S11：记住最近编辑的页面（发布面板「本页待处理」的过滤范围）。在 hashchange
  // 事件回调里记录（事件驱动，不在 effect 体内同步 setState）；初始路由直接加载
  // 到页面编辑时按初始值取。
  const [lastPageId, setLastPageId] = useState<string | null>(() => {
    const initial = readCurrentRoute();
    return initial.page === 'pages' ? initial.pageId : null;
  });
  useEffect(() => {
    const onHashChange = (event: HashChangeEvent): void => {
      if (!window.dispatchEvent(new Event(BEFORE_ROUTE_CHANGE, { cancelable: true }))) {
        window.history.replaceState(window.history.state, '', event.oldURL);
        return;
      }
      const next = readCurrentRoute();
      setRoute(next);
      if (next.page === 'pages' && next.pageId !== null) {
        setLastPageId(next.pageId);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  const fetchSnapshot = useCallback((): void => {
    void client.state().then((result) => {
      setSnapshot(
        result.ok
          ? { status: 'ready', data: result.value }
          : { status: 'error', errorKind: result.errorKind },
      );
    });
    // 最近提交与总览同源刷新：只读时间线，失败不影响其它区块（概览页按三态展示）。
    void client.timeline().then((result) => {
      setTimeline(
        result.ok ? { status: 'ready', commits: result.value.commits } : { status: 'error' },
      );
    });
  }, [client]);

  useEffect(() => {
    // 开发期没有 Electron 壳，没人替界面调 `POST /api/open`；vite.config.mjs 把
    // `--project` 的根注入进 `VITE_STUDIO_PROJECT`，这里先打开再读状态。
    // 生产壳会自己 open，注入的键为空，走原路径。
    // 类型上 env 恒存在（vite-env.d.ts），单测里 vitest 也给空对象；直接取键。
    const autoOpenRoot: string = import.meta.env.VITE_STUDIO_PROJECT ?? '';
    if (autoOpenRoot.length === 0) {
      fetchSnapshot();
      return;
    }
    void client.open(autoOpenRoot).then((result) => {
      if (result.ok) {
        fetchSnapshot();
      } else {
        setSnapshot({ status: 'error', errorKind: result.errorKind });
      }
    });
  }, [client, fetchSnapshot]);

  const previewLocale =
    snapshot.status === 'ready' ? snapshot.data.project.site.sourceLocale : DEFAULT_PREVIEW_LOCALE;

  const refreshPreview = useCallback((): void => {
    void client.probePreview(previewLocale).then(setPreview);
  }, [client, previewLocale]);

  useEffect(() => {
    if (route.page === 'preview') {
      refreshPreview();
    }
  }, [route, refreshPreview]);

  // 最近编辑页的标题从快照投影派生（快照刷新自动跟新）。
  const lastPageView = useMemo(() => {
    if (lastPageId === null) {
      return null;
    }
    const title =
      snapshot.status === 'ready'
        ? ((snapshot.data.pages ?? []).find((page) => page.id === lastPageId)?.title ?? '')
        : '';
    return { id: lastPageId, title };
  }, [lastPageId, snapshot]);

  const buildPreview = useCallback(() => {
    if (!canStartBuild(build)) {
      return;
    }
    // 先落「排队」：服务端是异步任务，三帧进度由 /api/events 推进，
    // 完成信号只来自事件流（iframe 带 taskId 当版本号）。
    buildTaskId.current = null;
    setBuild({ status: 'running', phase: 'queued', done: 0, total: 1 });
    void client.buildPreview().then((result) => {
      if (!result.ok) {
        setBuild({ status: 'failed', errorKind: result.errorKind });
        return;
      }
      buildTaskId.current = result.value.taskId;
      refreshPreview();
    });
  }, [build, client, refreshPreview]);

  useEffect(
    () =>
      client.subscribe((event) => {
        if (event.type === 'task.done' && event.ok) {
          // 预览与发布走同一条成功收尾；壳只在窗口不可见时发通知，失败不打扰。
          void window.psbDesktop?.notifyBuildDone().catch(() => undefined);
        }
        if (event.type === 'preview.ready') {
          // 构建完成才探测：任务队列里 precheck/write 之间探测只会拿到旧的 missing。
          refreshPreview();
        }
        if (!isEventForBuildTask(event, buildTaskId.current)) {
          return;
        }
        setBuild((previous) => reduceBuildEvent(previous, event));
      }),
    [client, refreshPreview],
  );

  const runCheck = useCallback(() => {
    setChecking(true);
    void client.runCheck('save').then((result) => {
      setChecking(false);
      if (result.ok) {
        setCheckError(null);
        const diagnostics: readonly AppDiagnostic[] = result.value.report.diagnostics ?? [];
        setDiagnosisViews(toDiagnosisViews(diagnostics));
      } else {
        setCheckError(result.errorKind);
      }
    });
  }, [client]);

  const saveProject = useCallback(
    (patch: Readonly<Record<string, unknown>>): Promise<SaveOutcome> =>
      client.save({ kind: 'project', id: 'project.json', patch }).then((result) => {
        if (!result.ok) {
          return { ok: false, errorKind: result.errorKind };
        }
        // 保存成功后拉一遍最新状态，概览与设置读到的就是同一份。
        fetchSnapshot();
        return { ok: true, value: result.value };
      }),
    [client, fetchSnapshot],
  );

  // 程序化跳转只有两处（建组照成功 → 组照编辑；解散成功 → 作品列表）：
  // 导航本身是 hashchange 驱动，这里只改 hash。SSR/单测没有 window，跳过即可。
  const openWork = useCallback((workId: string): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = workEditorHash(workId);
    }
  }, []);
  const openWorksList = useCallback((): void => {
    if (typeof window !== 'undefined') {
      window.location.hash = routeToHash('works');
    }
  }, []);

  // 组照解散 → 回作品列表的焦点迁移（visual-restoration-plan.md:354）：按解散前的
  // 列表算相邻作品（下一条 → 上一条 → 空态），重拉快照后由 WorksPage 落焦。
  const [worksFocusId, setWorksFocusId] = useState<string | null | undefined>(undefined);
  const handleDissolved = useCallback(
    (workId: string): void => {
      const ids =
        snapshot.status === 'ready' ? (snapshot.data.works ?? []).map((work) => work.id) : [];
      setWorksFocusId(neighborIdAfterDelete(ids, workId) ?? '');
      fetchSnapshot();
      openWorksList();
    },
    [fetchSnapshot, openWorksList, snapshot],
  );

  const toggleDrawer = useCallback((): void => {
    setDrawerByRoute((previous) => ({ ...previous, [route.page]: !previous[route.page] }));
  }, [route.page]);
  const closeDrawer = useCallback((): void => {
    setDrawerByRoute((previous) => ({ ...previous, [route.page]: false }));
  }, [route.page]);

  const diagnosisItems = [
    ...toProblemViews(snapshot.status === 'ready' ? (snapshot.data.problems ?? []) : []),
    ...diagnosisViews,
  ];

  return (
    <ImageStoreContext.Provider value={imageStore}>
      <StudioClientContext.Provider value={client}>
        <ThemeProvider>
          <AppShell
            skipLabel={messages.app.skipToMain}
            brand={
              <div className="psb-brand-block">
                <span aria-hidden="true" className="psb-brand-mark">
                  PS
                </span>
                <span className="psb-brand-text">
                  <span className="psb-brand-title">{messages.brand.title}</span>
                  <span className="psb-brand-subtitle">{messages.brand.subtitle}</span>
                </span>
              </div>
            }
            nav={<NavList route={route.page} />}
            status={
              <DiagnosticsTrigger
                items={diagnosisItems}
                onToggle={toggleDrawer}
                open={drawerOpen}
              />
            }
            main={
              <MainArea
                route={route}
                client={client}
                snapshot={snapshot}
                lastPageView={lastPageView}
                timeline={timeline}
                saveProject={saveProject}
                onImported={fetchSnapshot}
                onWorkSaved={fetchSnapshot}
                onOpenWork={openWork}
                onDissolved={handleDissolved}
                worksFocusId={worksFocusId}
                onWorksFocused={() => {
                  setWorksFocusId(undefined);
                }}
                previewLocale={previewLocale}
                preview={preview}
                build={build}
                onBuild={buildPreview}
                onRefresh={refreshPreview}
              />
            }
            drawerOpen={drawerOpen}
            drawerTitle={messages.drawer.title}
            drawerCloseLabel={messages.drawer.close}
            drawerId={DIAGNOSTICS_DRAWER_ID}
            onDrawerClose={closeDrawer}
            aside={
              <>
                {checkError === null ? null : (
                  <p className="psb-drawer-error" role="alert">
                    {messages.app.loadFailed}：{errorKindLabels[checkError]}
                  </p>
                )}
                <DiagnosticsPanel
                  items={diagnosisItems}
                  checking={checking}
                  onRunCheck={runCheck}
                />
              </>
            }
          />
        </ThemeProvider>
      </StudioClientContext.Provider>
    </ImageStoreContext.Provider>
  );
}

function NavList(props: { route: RouteId }): ReactElement {
  return (
    <ul aria-label={messages.app.navLabel} className="psb-nav">
      {NAV_GROUPS.map((group) => (
        <li className="psb-nav-group" key={group.id}>
          <span className="psb-nav-caption">{messages.navGroups[group.id]}</span>
          <ul className="psb-nav-group-list">
            {group.items.map((item) => (
              <li key={item.id}>
                <a
                  aria-current={props.route === item.id ? 'page' : undefined}
                  className="psb-nav-item"
                  href={routeToHash(item.id)}
                >
                  <NavIcon name={item.icon} />
                  <span className="psb-nav-label">{messages.nav[item.id]}</span>
                </a>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function MainArea(props: {
  route: AppRoute;
  client: StudioClient;
  snapshot: SnapshotState;
  /** 最近编辑的页面（S11「本页待处理」过滤范围；null = 没有页面语境）。 */
  lastPageView: Readonly<{ id: string; title: string }> | null;
  /** 最近提交（GET /api/timeline）的三态，随快照一起刷新。 */
  timeline: TimelineBlock;
  saveProject: (patch: Readonly<Record<string, unknown>>) => Promise<SaveOutcome>;
  /** 导入完成后重拉全局状态（作品/素材计数与列表）。 */
  onImported: () => void;
  /** 作品编辑保存成功后重拉全局状态（列表标题、计数）。 */
  onWorkSaved: () => void;
  /** 建组照成功后跳到组照编辑（改 hash）。 */
  onOpenWork: (workId: string) => void;
  /** 解散整组成功：重拉状态 + 回作品列表 + 相邻作品落焦（visual-restoration-plan:354）。 */
  onDissolved: (workId: string) => void;
  /** 组照解散后的焦点迁移目标（null = 空态主按钮；undefined = 无待落焦请求）。 */
  worksFocusId: string | null | undefined;
  /** WorksPage 落焦完成后的清账回调。 */
  onWorksFocused: () => void;
  previewLocale: string;
  preview: PreviewProbe;
  build: BuildViewState;
  onBuild: () => void;
  onRefresh: () => void;
}): ReactElement {
  if (props.snapshot.status === 'loading') {
    return <p>{messages.app.loading}</p>;
  }
  if (props.snapshot.status === 'error') {
    return (
      <p role="alert">
        {messages.app.loadFailed}：{errorKindLabels[props.snapshot.errorKind]}
      </p>
    );
  }
  const data = props.snapshot.data;
  const banner = data.lock === null ? null : <ReadOnlyBanner reason={messages.app.readonly} />;
  const problems = data.problems ?? [];
  // 坏文件不让整页失败：列表照常渲染，顶部提示一句、明细在右栏（S3）。
  const problemsBanner =
    problems.length === 0 ? null : (
      <p className="psb-problems-banner" role="alert">
        {interpolate(messages.app.problemsBanner, { count: problems.length })}
      </p>
    );
  switch (props.route.page) {
    case 'project':
      return (
        <>
          {banner}
          <ProjectOverviewPage
            project={data.project}
            counts={data.counts}
            timeline={props.timeline}
            assets={data.assets ?? []}
            works={data.works ?? []}
            pages={data.pages ?? []}
          />
        </>
      );
    case 'works': {
      // kind=series 的作品进组照编辑（S3）；works 明细拿不到（B 树缺席）或单图
      // 走原单图编辑页——路由分发只认列表投影，内容读不出由编辑页自己兜底。
      const workSummary =
        props.route.workId === null
          ? undefined
          : (data.works ?? []).find((work) => work.id === props.route.workId);
      return (
        <>
          {banner}
          {problemsBanner}
          {props.route.workId === null ? (
            <WorksPage
              client={props.client}
              works={data.works ?? []}
              total={data.counts.works}
              assets={data.assets ?? []}
              focusWorkId={props.worksFocusId}
              onFocused={props.onWorksFocused}
            />
          ) : workSummary?.kind === 'series' ? (
            <SeriesEditorPage
              key={props.route.workId}
              workId={props.route.workId}
              assets={data.assets ?? []}
              onSaved={props.onWorkSaved}
              onDissolved={props.onDissolved}
            />
          ) : (
            <WorkEditorPage
              key={props.route.workId}
              workId={props.route.workId}
              assets={data.assets ?? []}
              works={data.works ?? []}
              onSaved={props.onWorkSaved}
            />
          )}
        </>
      );
    }
    case 'import':
      return (
        <>
          {banner}
          <ImportPage client={props.client} onImported={props.onImported} />
        </>
      );
    case 'library':
      return (
        <>
          {banner}
          <LibraryPage
            client={props.client}
            assets={data.assets ?? []}
            works={data.works ?? []}
            onOpenWork={props.onOpenWork}
            onImported={props.onImported}
          />
        </>
      );
    case 'collections':
      return (
        <>
          {banner}
          <CollectionsPage
            collections={data.collections ?? []}
            works={data.works ?? []}
            assets={data.assets ?? []}
            onSaved={props.onWorkSaved}
          />
        </>
      );
    case 'pages':
      return (
        <>
          {banner}
          {problemsBanner}
          {/* `#/pages/<id>` 进页面编辑（S5）；编辑保存成功重拉 state，列表投影跟着变。 */}
          {props.route.pageId === null ? (
            <PagesPage
              schemaVersion={data.project.schemaVersion}
              client={props.client}
              pages={data.pages ?? []}
              sourceLocale={data.project.site.sourceLocale}
              addresses={data.project.addresses}
              previewLocale={props.previewLocale}
              onSaved={props.onWorkSaved}
            />
          ) : (
            <PageEditorPage
              key={props.route.pageId}
              pageId={props.route.pageId}
              {...(data.project.site.styleFamily == null
                ? {}
                : { styleFamily: data.project.site.styleFamily })}
              sourceLocale={data.project.site.sourceLocale}
              locales={data.project.site.locales}
              addresses={data.project.addresses}
              pages={data.pages ?? []}
              collections={data.collections ?? []}
              works={data.works ?? []}
              assets={data.assets ?? []}
              onSaved={props.onWorkSaved}
            />
          )}
        </>
      );
    case 'navigation':
      return (
        <>
          {banner}
          <NavigationPage
            client={props.client}
            navigation={data.project.navigation}
            pages={data.pages ?? []}
            addresses={data.project.addresses}
            locales={data.project.site.locales}
            sourceLocale={data.project.site.sourceLocale}
            locale={props.previewLocale}
            onSaved={props.onWorkSaved}
          />
        </>
      );
    case 'settings':
      return (
        <>
          {banner}
          <SettingsPage
            onMigrated={props.onWorkSaved}
            site={data.project.site}
            schemaVersion={data.project.schemaVersion}
            onSave={props.saveProject}
            client={props.client}
            lang={data.project.site.sourceLocale}
            pages={data.pages ?? []}
            onBuildPreview={props.onBuild}
            updateBridge={window.psbDesktop ?? null}
            aiBridge={window.psbDesktop ?? null}
          />
        </>
      );
    case 'preview':
      return (
        <PreviewPage
          locale={props.previewLocale}
          probe={props.preview}
          build={props.build}
          onBuild={props.onBuild}
          onRefresh={props.onRefresh}
          siteName={data.project.site.name}
          client={props.client}
          {...(props.lastPageView === null ? {} : { currentPage: props.lastPageView })}
        />
      );
  }
}
