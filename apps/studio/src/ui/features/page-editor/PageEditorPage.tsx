/**
 * 页面编辑页的容器（Wave 4 S5；Wave 9 S3 模块字段编辑；Wave 12 S2 正文与导航
 * 退场）：取数（`getPageContent`）→ 交给纯展示层（PageEditorView）→ 保存
 * （`savePage`，服务端走 `.lock`）→ 成功后通知外层重拉全局状态（列表的标题/
 * 撤下标记跟着变）。
 *
 * 可编辑的 frontmatter 键：title / intro（源语言那条，其它语言键保留）/
 * withdrawn + `modules`（只编辑已有模块的字段与顺序，不新增模块类型；
 * ADR-0031 / D-164）。order、parentId 不进补丁；`body` 与 `inNavigation`
 * 自 Wave 12 S2 起不发（ADR-0057 / D-196、ADR-0058 / D-197）——正文退出界面
 * 编辑，导航状态从 `/api/state` 的派生投影只读展示。
 * 界面层不碰 fs / git（ARCHITECTURE.md §11.1）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { useStudioClient } from '../../data/context.js';
import { markPreviewStale, previewStaleSince } from '../../app/preview-staleness.js';
import {
  initialBuildView,
  isEventForBuildTask,
  reduceBuildEvent,
} from '../../data/build-events.js';
import type { BuildViewState } from '../../data/build-events.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  ErrorKind,
  PageSummaryView,
  WorkSummaryView,
} from '../../data/types.js';
import { PageEditorView } from './PageEditorView.js';
import type {
  PageEditorViewState,
  PagePreviewState,
  PageSettingsWriteResult,
} from './PageEditorView.js';
import {
  addCatalogEntry,
  addFixedWork,
  addFixedWorks,
  buildPagePatch,
  duplicateModule,
  insertModule,
  insertModuleGroup,
  isPageDirty,
  moveCatalogEntry,
  moveCatalogEntryTo,
  moveFixedWork,
  moveFixedWorkTo,
  moveModule,
  moveModuleTo,
  readPageDraft,
  removeCatalogEntry,
  removeFixedWork,
  removeModule,
  switchSourceMode,
  updateCatalogEntry,
  updateFollowSource,
  updateModuleTitle,
  updateSectionIntro,
} from './page-editor-model.js';
import type {
  CatalogEntryDraft,
  ModuleGroupKind,
  NewModuleKind,
  PageDraft,
  PageModuleDraft,
} from './page-editor-model.js';

export interface PageEditorPageProps {
  /** 页面 id（路由 `#/pages/<id>` 的第二段）。 */
  readonly pageId: string;
  /** 站点源语言（project.site.sourceLocale）：简介编辑与保存都按它取/放。 */
  readonly sourceLocale: string;
  /** 站点语言集（`site.locales`，S5 预览语言切换）。 */
  readonly locales?: readonly string[];
  /** 地址表（`project.addresses`，S5 iframe 指向当前页）。 */
  readonly addresses?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /**
   * 模块字段编辑的候选项（`/api/state` 的同一次快照）：目标页面、合集、
   * 作品与素材。缺省空数组——SSR / 旧调用方仍可渲染只读摘要。
   */
  readonly pages?: readonly PageSummaryView[];
  readonly collections?: readonly CollectionSummaryView[];
  readonly works?: readonly WorkSummaryView[];
  readonly assets?: readonly AssetSummaryView[];
  /** 保存成功后通知外层（StudioApp 重拉 /api/state，列表投影跟着变）。 */
  readonly onSaved?: () => void;
}

type ReadyState = Extract<PageEditorViewState, { status: 'ready' }>;

const NO_COLLECTIONS: readonly CollectionSummaryView[] = [];

export function PageEditorPage(props: PageEditorPageProps): ReactElement {
  const client = useStudioClient();
  const [state, setState] = useState<PageEditorViewState>({ status: 'loading' });
  // 读盘时的 intro 完整映射：保存补丁要整对象替换，其它语言键从这里带回。
  const [introAll, setIntroAll] = useState<Readonly<Record<string, unknown>>>({});
  // 预览是旁路信息：探测失败/没有构建不影响编辑；undefined = 还没探过。
  const [preview, setPreview] = useState<PagePreviewState | undefined>(undefined);
  // S5 预览深化：预览语言（只影响预览地址）与自动构建的进行态。
  const [previewLocale, setPreviewLocale] = useState(props.sourceLocale);
  const [building, setBuilding] = useState<BuildViewState>(initialBuildView);
  // 自动构建任务的认领 id：发布任务走同一条事件流，只认领自己发起的构建。
  const buildTaskId = useRef<string | null>(null);

  const refreshPreview = useCallback(
    (locale: string): void => {
      void Promise.all([client.probePreview(locale), client.previewBuild(locale)]).then(
        ([probe, build]) => {
          const buildId = build?.buildId ?? null;
          const builtAt = build?.builtAt ?? null;
          setPreview({
            probe,
            buildId,
            builtAt,
            // 保存 / 换版留下的时间戳跨页面共享；构建比它新时自然恢复最新。
            stale: build === null ? false : previewStaleSince(builtAt),
          });
        },
      );
    },
    [client],
  );

  useEffect(() => {
    refreshPreview(previewLocale);
  }, [previewLocale, refreshPreview]);

  // S5 自动构建：进度走既有 SSE（/api/events 三帧事件）；preview.ready 落地后
  // 重新探测（buildId 变化 → iframe src 变 → 自动刷新）。失败只停状态，不回滚
  // 保存、不阻塞编辑。
  useEffect(
    () =>
      client.subscribe((event) => {
        if (event.type === 'preview.ready') {
          // 完成才探测：precheck/write 之间探测只会拿到旧的清单。
          refreshPreview(previewLocale);
          buildTaskId.current = null;
        }
        if (!isEventForBuildTask(event, buildTaskId.current)) {
          return;
        }
        setBuilding((previous) => reduceBuildEvent(previous, event));
      }),
    [client, previewLocale, refreshPreview],
  );

  const startAutoBuild = useCallback((): void => {
    // 副作用不进 state updater（StrictMode 会双跑 updater）；用 ref 占位防重入，
    // POST 响应落地前事件先到也会因 taskId 不符被忽略。
    if (buildTaskId.current !== null) {
      return;
    }
    buildTaskId.current = 'pending';
    setBuilding({ status: 'running', phase: 'queued', done: 0, total: 1 });
    void client.buildPreview().then((result) => {
      if (!result.ok) {
        buildTaskId.current = null;
        setBuilding({ status: 'failed', errorKind: result.errorKind });
        return;
      }
      buildTaskId.current = result.value.taskId;
    });
  }, [client]);

  useEffect(() => {
    let alive = true;
    // 复位到读取中不在这里同步做（react-hooks/set-state-in-effect）：
    // StudioApp 用 key=<pageId> 渲染本组件，换页面就是重挂载，初始态自然是 loading。
    void client.getPageContent(props.pageId).then((result) => {
      if (!alive) {
        return; // 路由已切走 / 换了页面：过期响应不落地
      }
      if (!result.ok) {
        setState({
          status: 'loadFailed',
          errorKind: result.errorKind,
          ...(result.precondition?.path === undefined ? {} : { path: result.precondition.path }),
        });
        return;
      }
      const saved = readPageDraft(result.value.frontmatter, props.sourceLocale);
      setIntroAll(readIntroAll(result.value.frontmatter));
      setState({
        status: 'ready',
        draft: saved,
        saved,
        saving: false,
        outcome: null,
      });
    });
    return () => {
      alive = false;
    };
  }, [client, props.pageId, props.sourceLocale]);

  // 新建向导跳转带 ?focus=title（pageCreateTargetHash）：装载完成后焦点落标题
  // 输入框，用户直接开写（只动 DOM 不动 state；hash 里的 query 不参与路由解析）。
  useEffect(() => {
    if (state.status !== 'ready' || typeof window === 'undefined') {
      return;
    }
    if (!window.location.hash.includes('focus=title')) {
      return;
    }
    document.getElementById('page-editor-title')?.focus();
  }, [state.status]);

  const patchReady = useCallback((patch: (current: ReadyState) => ReadyState): void => {
    setState((current) => (current.status === 'ready' ? patch(current) : current));
  }, []);

  const patchModules = useCallback(
    (update: (modules: readonly PageModuleDraft[]) => readonly PageModuleDraft[]): void =>
      patchReady((current) => ({
        ...current,
        draft: { ...current.draft, modules: update(current.draft.modules) },
      })),
    [patchReady],
  );

  const onTitleChange = useCallback(
    (title: string): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, title } })),
    [patchReady],
  );
  const onIntroChange = useCallback(
    (intro: string): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, intro } })),
    [patchReady],
  );
  // S9 多语言填充：非源语言的 intro 键逐语言改（源语言那条走 onIntroChange）。
  const onIntroLocaleChange = useCallback(
    (locale: string, text: string): void =>
      patchReady((current) => ({
        ...current,
        draft: {
          ...current.draft,
          introLocales: { ...current.draft.introLocales, [locale]: text },
        },
      })),
    [patchReady],
  );
  const onWithdrawnChange = useCallback(
    (withdrawn: boolean): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, withdrawn } })),
    [patchReady],
  );

  // 模块编排（Wave 5 S5）：上移/下移/删除只动数组的顺序与成员，raw 原样保留。
  const onModuleMove = useCallback(
    (index: number, delta: -1 | 1): void =>
      patchModules((modules) => moveModule(modules, index, delta)),
    [patchModules],
  );
  const onRemoveConfirm = useCallback(
    (index: number): void => patchModules((modules) => removeModule(modules, index)),
    [patchModules],
  );
  // 模块编排（Wave 12 S3）：任意位移（拖拽落点）、新建与复制——目标重映射都在
  // 模型层。画布 / 结构栏共用的选中态与编辑/预览双模式也归容器（SSR 单测可
  // 直接注入初值；预览模式的语言/地址深化在 S5）。
  const [selectedModule, setSelectedModule] = useState<number | null>(null);
  const [builderMode, setBuilderMode] = useState<'edit' | 'preview'>('edit');
  const onModuleSelect = useCallback((index: number | null): void => setSelectedModule(index), []);
  const onModuleMoveTo = useCallback(
    (from: number, to: number): void => patchModules((modules) => moveModuleTo(modules, from, to)),
    [patchModules],
  );
  const onModuleInsert = useCallback(
    (afterIndex: number | null, kind: NewModuleKind): void =>
      patchModules((modules) => insertModule(modules, afterIndex, kind)),
    [patchModules],
  );
  // 「加一组」组合块（S8）：一次插两个空模块，section 目标重映射在模型层。
  const onModuleInsertGroup = useCallback(
    (afterIndex: number | null, kind: ModuleGroupKind): void =>
      patchModules((modules) => insertModuleGroup(modules, afterIndex, kind)),
    [patchModules],
  );
  const onModuleDuplicate = useCallback(
    (index: number): void => patchModules((modules) => duplicateModule(modules, index)),
    [patchModules],
  );

  // 模块字段（Wave 9 S3）：模型函数保证「未改动的模块保持引用、无操作返回原数组」，
  // 脏标记仍按引用比对；未知模块类型由模型层忽略。
  const collections = useMemo(() => props.collections ?? NO_COLLECTIONS, [props.collections]);
  const onModuleTitleChange = useCallback(
    (index: number, title: string): void =>
      patchModules((modules) => updateModuleTitle(modules, index, title)),
    [patchModules],
  );
  const onSectionIntroChange = useCallback(
    (index: number, locale: string, text: string): void =>
      patchModules((modules) => updateSectionIntro(modules, index, locale, text)),
    [patchModules],
  );
  const onSourceModeChange = useCallback(
    (index: number, mode: 'follow' | 'fixed'): void =>
      patchModules((modules) => switchSourceMode(modules, index, mode, collections)),
    [collections, patchModules],
  );
  const onFollowSourceChange = useCallback(
    (
      index: number,
      patch: Readonly<{ collectionId?: string; includeDescendants?: boolean }>,
    ): void => patchModules((modules) => updateFollowSource(modules, index, patch)),
    [patchModules],
  );
  const onFixedWorkAdd = useCallback(
    (index: number, workId: string): void =>
      patchModules((modules) => addFixedWork(modules, index, workId)),
    [patchModules],
  );
  // S4 取材器：Drawer 批量追加与条目拖拽落点。
  const onFixedWorksAdd = useCallback(
    (index: number, workIds: readonly string[]): void =>
      patchModules((modules) => addFixedWorks(modules, index, workIds)),
    [patchModules],
  );
  const onFixedWorkMoveTo = useCallback(
    (index: number, from: number, to: number): void =>
      patchModules((modules) => moveFixedWorkTo(modules, index, from, to)),
    [patchModules],
  );
  const onFixedWorkRemove = useCallback(
    (index: number, position: number): void =>
      patchModules((modules) => removeFixedWork(modules, index, position)),
    [patchModules],
  );
  const onFixedWorkMove = useCallback(
    (index: number, position: number, delta: -1 | 1): void =>
      patchModules((modules) => moveFixedWork(modules, index, position, delta)),
    [patchModules],
  );
  const onCatalogEntryChange = useCallback(
    (moduleIndex: number, entryIndex: number, patch: Partial<CatalogEntryDraft>): void =>
      patchModules((modules) => updateCatalogEntry(modules, moduleIndex, entryIndex, patch)),
    [patchModules],
  );
  const onCatalogEntryAdd = useCallback(
    (moduleIndex: number): void => patchModules((modules) => addCatalogEntry(modules, moduleIndex)),
    [patchModules],
  );
  const onCatalogEntryRemove = useCallback(
    (moduleIndex: number, entryIndex: number): void =>
      patchModules((modules) => removeCatalogEntry(modules, moduleIndex, entryIndex)),
    [patchModules],
  );
  const onCatalogEntryMove = useCallback(
    (moduleIndex: number, entryIndex: number, delta: -1 | 1): void =>
      patchModules((modules) => moveCatalogEntry(modules, moduleIndex, entryIndex, delta)),
    [patchModules],
  );
  const onCatalogEntryMoveTo = useCallback(
    (moduleIndex: number, from: number, to: number): void =>
      patchModules((modules) => moveCatalogEntryTo(modules, moduleIndex, from, to)),
    [patchModules],
  );

  // S7 页面设置直发路由（结构 / 地址，ADR-0056 / D-195）：立即写服务端，不走
  // 草稿 / 保存循环；成功后重拉全局 state（列表 / 地址投影跟着变）并标预览过期。
  const onSaved = props.onSaved;
  const onPageStructureChange = useCallback(
    async (
      input: Readonly<{ parentId?: string | null; order?: number }>,
    ): Promise<PageSettingsWriteResult> => {
      const result = await client.updatePageStructure(props.pageId, input);
      if (result.ok) {
        markPreviewStale();
        setPreview((current) => (current === undefined ? current : { ...current, stale: true }));
        onSaved?.();
        return { ok: true };
      }
      return settingsFailureOf(result);
    },
    [client, onSaved, props.pageId],
  );
  const onPageAddressSave = useCallback(
    async (locale: string, address: string): Promise<PageSettingsWriteResult> => {
      const result = await client.updatePageAddress(props.pageId, { locale, address });
      if (result.ok) {
        markPreviewStale();
        setPreview((current) => (current === undefined ? current : { ...current, stale: true }));
        onSaved?.();
        return { ok: true };
      }
      return settingsFailureOf(result);
    },
    [client, onSaved, props.pageId],
  );

  const onSave = useCallback((): void => {
    if (state.status !== 'ready' || state.saving) {
      return;
    }
    if (!isPageDirty(state.draft, state.saved)) {
      return; // 与视图的禁用同口径：不脏不发请求
    }
    const draft: PageDraft = state.draft;
    patchReady((current) => ({ ...current, saving: true }));
    void client
      .savePage(props.pageId, buildPagePatch(draft, introAll, props.sourceLocale))
      .then((result) => {
        if (result.ok) {
          patchReady((current) => ({
            ...current,
            saving: false,
            saved: draft,
            outcome: { kind: 'saved' },
          }));
          // 落盘了但 .preview/ 还是旧的：标过期，构建完成后再探测会清掉。
          markPreviewStale();
          setPreview((current) => (current === undefined ? current : { ...current, stale: true }));
          props.onSaved?.();
          // S5 保存后自动构建：只要当前有可看的预览产物就补一次——保存必然使
          // 产物过期（上面的 markPreviewStale）；probe missing（从未构建）保持
          // 「去构建」引导。进度走 SSE；失败不回滚保存。
          if (preview?.probe.state === 'ready') {
            startAutoBuild();
          }
        } else {
          patchReady((current) => ({
            ...current,
            saving: false,
            outcome: {
              kind: 'failed',
              errorKind: result.errorKind,
              ...(result.precondition?.path === undefined
                ? {}
                : { path: result.precondition.path }),
              ...(result.issues === undefined ? {} : { issues: result.issues }),
            },
          }));
        }
      });
  }, [client, introAll, patchReady, preview, props, startAutoBuild, state]);

  return (
    <PageEditorView
      state={state}
      pageId={props.pageId}
      sourceLocale={props.sourceLocale}
      mode={builderMode}
      onModeChange={setBuilderMode}
      pages={props.pages ?? []}
      collections={collections}
      works={props.works ?? []}
      assets={props.assets ?? []}
      onTitleChange={onTitleChange}
      onIntroChange={onIntroChange}
      onIntroLocaleChange={onIntroLocaleChange}
      onWithdrawnChange={onWithdrawnChange}
      selectedModule={selectedModule}
      onModuleSelect={onModuleSelect}
      onModuleMove={onModuleMove}
      onModuleMoveTo={onModuleMoveTo}
      onModuleInsert={onModuleInsert}
      onModuleInsertGroup={onModuleInsertGroup}
      onModuleDuplicate={onModuleDuplicate}
      onRemoveConfirm={onRemoveConfirm}
      onModuleTitleChange={onModuleTitleChange}
      onSectionIntroChange={onSectionIntroChange}
      onSourceModeChange={onSourceModeChange}
      onFollowSourceChange={onFollowSourceChange}
      onFixedWorkAdd={onFixedWorkAdd}
      onFixedWorksAdd={onFixedWorksAdd}
      onFixedWorkRemove={onFixedWorkRemove}
      onFixedWorkMove={onFixedWorkMove}
      onFixedWorkMoveTo={onFixedWorkMoveTo}
      onCatalogEntryChange={onCatalogEntryChange}
      onCatalogEntryAdd={onCatalogEntryAdd}
      onCatalogEntryRemove={onCatalogEntryRemove}
      onCatalogEntryMove={onCatalogEntryMove}
      onCatalogEntryMoveTo={onCatalogEntryMoveTo}
      onSave={onSave}
      locales={props.locales ?? [props.sourceLocale]}
      previewLocale={previewLocale}
      onPreviewLocaleChange={setPreviewLocale}
      previewAddress={props.addresses?.[previewLocale]?.[props.pageId] ?? ''}
      pageAddresses={props.addresses?.[props.pageId] ?? {}}
      onPageStructureChange={onPageStructureChange}
      onPageAddressSave={onPageAddressSave}
      building={building.status === 'running'}
      {...(building.status === 'failed' ? { buildFailed: true } : {})}
      onOpenPreviewWindow={(url) => {
        if (typeof window !== 'undefined') {
          window.open(url, '_blank', 'noopener');
        }
      }}
      {...(preview === undefined ? {} : { preview })}
      onRefreshPreview={() => {
        refreshPreview(previewLocale);
      }}
    />
  );
}

/** 只留字符串值的 intro 映射（非映射/非字符串值原样丢弃，编辑器不背坏数据）。 */
function readIntroAll(frontmatter: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const intro = frontmatter['intro'];
  if (typeof intro !== 'object' || intro === null) {
    return {};
  }
  return { ...(intro as Record<string, unknown>) };
}

/** 失败信封 → 页面设置区的结果摘要（视图只渲染，不碰信封原形）。 */
function settingsFailureOf(result: {
  readonly errorKind: ErrorKind;
  readonly precondition?: Readonly<{ reason: string; path?: string }>;
  readonly usage?: Readonly<{ arg: string }>;
  readonly children?: readonly string[];
}): PageSettingsWriteResult {
  return {
    ok: false,
    errorKind: result.errorKind,
    ...(result.precondition?.reason === undefined ? {} : { reason: result.precondition.reason }),
    ...(result.usage?.arg === undefined ? {} : { arg: result.usage.arg }),
    ...(result.children === undefined ? {} : { children: result.children }),
  };
}
