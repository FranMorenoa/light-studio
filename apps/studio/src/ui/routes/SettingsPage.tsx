/**
 * 设置页（阶段 U5 飞书风无卡片连续长页重构）：
 * - 左侧固定目录（工作台：外观与偏好；当前站点：公开网站 / 目录与备份 / 外部助手与更新 / 版本历史）
 * - 右侧吸顶面包屑头部 + 连续滚动正文（按细线分割章节，禁止嵌套 SurfaceCard 大框）
 * - 按 `useRuntimeContext().runtimeMode` 自动裁剪桌面端与浏览器自托管端条目
 * - 接入 `.lock` 只读保护，锁定期间禁用全部写动作与备份覆盖恢复
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import {
  Checkbox,
  FieldGroup,
  InlineAlert,
  SaveDock,
  Select,
  Switch,
  readStoredTheme,
  syncPortalThemes,
  writeStoredTheme,
} from '@psb/ui-kit';
import type { SaveDockState, ThemeName } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages, uiLanguage } from '../app/messages.js';
import {
  formatRestoreProgressLabel,
  resolveBackupRestoreFailureText,
} from '../app/onboarding-helpers.js';
import { SiteThemePanel } from '../components/SiteThemePanel.js';
import { uploadAndRestoreBackup } from '../data/client.js';
import type { StudioClient } from '../data/client.js';
import { useRuntimeContext } from '../data/runtime-context.js';
import type {
  BackupRestoreCommitPayload,
  BackupRestoreProgress,
  CountsPayload,
  ErrorKind,
  PageSummaryView,
  SavePayload,
  SiteThemeView,
  SiteView,
} from '../data/types.js';
import { formatBytes } from '../features/import/ImportPage.js';
import { IconFolder, IconPanelRight } from '../features/library/u3-icons.js';
import { BlocksStyleCard } from '../features/templates/BlocksStyleCard.js';
import { formatCommitSummary } from './ProjectOverviewPage.js';
import type { TimelineBlock } from './ProjectOverviewPage.js';

export type SaveOutcome =
  Readonly<{ ok: true; value: SavePayload }> | Readonly<{ ok: false; errorKind: ErrorKind }>;

/** 「检查更新」行需要的壳桥窄面（PsbDesktopBridge 结构上是它的超集）。 */
export interface UpdateCheckBridge {
  readonly checkUpdate: (url: string) => Promise<UpdateCheckResult>;
  readonly openUpdatePage: (url: string) => Promise<boolean>;
}

/** 清单地址的本地存储键（ADR-0060 §2.1：界面私有，不进项目数据）。 */
const UPDATE_URL_STORAGE_KEY = 'psb.settings.updateManifestUrl';

/** 「AI 协作」卡片需要的壳桥窄面（PsbDesktopBridge 结构上是它的超集）。 */
export interface AiInstructionsBridge {
  readonly getAiInstructions: () => Promise<string>;
}

/** 检查结果在界面上的四种呈现：已最新 / 有新版（带清单）/ 失败形态 / 还没查。 */
type UpdateView =
  | Readonly<{ kind: 'latest' }>
  | Readonly<{ kind: 'available'; version: string; downloadUrl: string | null }>
  | Readonly<{ kind: 'failed'; reason: UpdateCheckFailure }>
  | null;

export interface SettingsPageProps {
  readonly onMigrated?: () => void;
  readonly onRestored?: () => void;
  readonly site: SiteView;
  readonly schemaVersion?: number;
  readonly onSave: (patch: Readonly<Record<string, unknown>>) => Promise<SaveOutcome>;
  /** 版式卡片的数据入口（Wave 5 S4；SSR/单测不传就不渲染卡片）。 */
  readonly client?: StudioClient;
  /** 站点语言（版式卡片的 name 挑键用；缺省 zh-CN）。 */
  readonly lang?: string;
  /** 换版预检用的页面清单（kind + 标题）。 */
  readonly pages?: readonly PageSummaryView[];
  /** 换版成功后「重建预览」的宿主入口。 */
  readonly onBuildPreview?: () => void;
  /** 壳桥（ADR-0060）；缺省（浏览器 / SSR）或 server 模式时不渲染。 */
  readonly updateBridge?: UpdateCheckBridge | null;
  /** 壳桥（ADR-0089）；缺省或 server 模式时不渲染。 */
  readonly aiBridge?: AiInstructionsBridge | null;
  /** 只读锁定状态（存在他人或会话 .lock 时禁写保存/换主题/恢复/迁移）。 */
  readonly readOnly?: boolean;
  /** 全站拍摄参数显示总开关（project.settings.params.enabled）。 */
  readonly paramsEnabled?: boolean;
  /** 站点统计计数（用于「目录与备份」摘要）。 */
  readonly counts?: CountsPayload;
  /** 项目最近版本记录（GET /api/timeline）。 */
  readonly timeline?: TimelineBlock | undefined;
  /** 当前项目文件夹路径（桌面端「目录与备份」只读展示与打开入口）。 */
  readonly projectRoot?: string;
  /** 工作台深浅双主题受控值。 */
  readonly theme?: ThemeName;
  /** 切换工作台深浅双主题的回调。 */
  readonly onThemeChange?: (next: ThemeName) => void;
  /** 主侧栏是否已收起。 */
  readonly sidebarCollapsed?: boolean;
  /** 切换主侧栏折叠状态回调。 */
  readonly onToggleSidebar?: () => void;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';
type SettingsTabKey = 'app' | 'site' | 'storage' | 'agent' | 'history';

function settingsCopy() {
  return uiLanguage() === 'en'
    ? {
        navTitle: 'Settings',
        scopeApp: 'Workspace',
        scopeSite: 'Current Site',
        tabs: {
          app: 'Appearance & Preferences',
          site: 'Public Site',
          storage: 'Directory & Backup',
          agent: 'External Assistant & Updates',
          history: 'Version History',
        },
        foldNavOpen: 'Expand settings navigation',
        foldNavClose: 'Collapse settings navigation',
        readonlyBadge: 'Read-only lock active',
        themeLabel: 'Workbench theme',
        themeSub: 'Only changes the Studio workbench palette; public site theme stays separate.',
        themeDark: 'Dark (tool blue)',
        themeLight: 'Light (clean)',
        sidebarLabel: 'Main sidebar state',
        sidebarSub: 'Keep main navigation compact or expanded while editing.',
        sidebarCollapsedText: 'Collapsed',
        sidebarExpandedText: 'Expanded',
        sidebarToggleCollapse: 'Collapse sidebar',
        sidebarToggleExpand: 'Expand sidebar',
        runtimeLabel: 'Runtime mode',
        runtimeDesktopTitle: 'Local offline mode · photos and pages remain in your folder',
        runtimeDesktopSub: 'No cloud account, no cloud upload, full local control.',
        runtimeServerTitle: 'Self-hosted server mode · single-owner admin console',
        runtimeServerSub: 'Static releases and backups are persisted in your server volume.',
        paramsLabel: 'Show camera parameters',
        paramsSub: 'Master toggle for photo detail pages; GPS coordinates are always excluded.',
        navAndBoardLabel: 'Navigation & flow board',
        navAndBoardSub: 'Visual link mapping, top navigation entries, and footer links.',
        openBoard: 'Flow whiteboard',
        openPages: 'Pages & layout',
        themeSave: 'Save appearance',
        themeSaving: 'Saving…',
        themeSaved: 'Appearance saved.',
        themeV1Hint: 'Site theme customization requires a v2 project.',
        readOnlyNoteV2:
          'Site locales stay read-only here; site name, author, and basePath can be edited and saved.',
        backupSizeLabel: 'Archive size',
        backupTimeLabel: 'Created at',
        backupLockedHint: 'Another write task is active; try downloading again shortly.',
        dirHeading: 'Project directory',
        dirPathLabel: 'Root folder',
        dirPathSub: 'Photos, stories, drafts, and version history live here.',
        copyDirPath: 'Copy path',
        copiedDirPath: 'Copied',
        openDir: 'Open in folder',
        countsHeading: 'Content summary',
        historyEmpty: 'No version commits recorded yet.',
        historyLoading: 'Loading version history…',
        historyError: 'Failed to load version history.',
        historyShowMore: 'Show earlier commits ({count} more)',
        historyDefaultTitle: 'Updated project files',
      }
    : {
        navTitle: '设置',
        scopeApp: '工作台',
        scopeSite: '当前站点',
        tabs: {
          app: '外观与偏好',
          site: '公开网站',
          storage: '目录与备份',
          agent: '外部助手与更新',
          history: '版本历史',
        },
        foldNavOpen: '展开设置目录',
        foldNavClose: '收起设置目录',
        readonlyBadge: '只读保护中',
        themeLabel: '工作台配色',
        themeSub: '只改变工作台自身深浅界面颜色，不影响生成出去的公开网站风格。',
        themeDark: '深色模式',
        themeLight: '浅色模式',
        sidebarLabel: '主侧边栏状态',
        sidebarSub: '可随时收起左侧导航条，给画布和照片腾出更多桌面空间。',
        sidebarCollapsedText: '当前已收起',
        sidebarExpandedText: '当前已展开',
        sidebarToggleCollapse: '收起侧边栏',
        sidebarToggleExpand: '展开侧边栏',
        runtimeLabel: '运行方式',
        runtimeDesktopTitle: '本地离线运行 · 照片与网页保留在本机',
        runtimeDesktopSub: '不经过任何第三方云端账号或云盘。',
        runtimeServerTitle: '个人自托管服务器模式 · 站长专属后台',
        runtimeServerSub: '原图、草稿与成品网页保存在你的服务器磁盘目录。',
        paramsLabel: '显示拍摄参数',
        paramsSub: '全站总开关；隐藏经纬度坐标，读取不到相机信息时显示未知。',
        navAndBoardLabel: '导航与动线编排',
        navAndBoardSub: '在页面板块编辑器与连线动线白板中调整顶栏和跳转关系。',
        openBoard: '动线白板',
        openPages: '页面与板块',
        themeSave: '保存外观',
        themeSaving: '保存中…',
        themeSaved: '全站外观已保存。',
        themeV1Hint: '旧版 v1 项目暂不支持全站外观保存，请先升级为 v2。',
        readOnlyNoteV2: '站点语言不可在此处修改，网站名称、作者署名与部署子路径可直接编辑保存。',
        backupSizeLabel: '归档大小',
        backupTimeLabel: '生成时间',
        backupLockedHint: '项目正在写入（锁定中），请稍后再试下载备份。',
        dirHeading: '项目目录',
        dirPathLabel: '站点根目录',
        dirPathSub: '原片照片、文字内容与修改历史全部保存在这个本机文件夹里。',
        copyDirPath: '复制路径',
        copiedDirPath: '已复制',
        openDir: '打开文件夹',
        countsHeading: '内容统计',
        historyEmpty: '当前还没有版本提交记录。',
        historyLoading: '正在读取版本历史…',
        historyError: '暂时无法读取版本历史。',
        historyShowMore: '展开更早记录（余 {count} 条）',
        historyDefaultTitle: '更新了项目内容',
      };
}

function sameTheme(left: SiteThemeView | undefined, right: SiteThemeView | undefined): boolean {
  return (
    (left?.palette ?? 'darkroom') === (right?.palette ?? 'darkroom') &&
    (left?.fontPair ?? 'sans-modern') === (right?.fontPair ?? 'sans-modern') &&
    (left?.radiusTier ?? 'soft') === (right?.radiusTier ?? 'soft') &&
    (left?.buttonKit ?? 'minimal-rail') === (right?.buttonKit ?? 'minimal-rail') &&
    (left?.scalePreset ?? 'standard') === (right?.scalePreset ?? 'standard')
  );
}

function chapterScope(key: SettingsTabKey, copy: ReturnType<typeof settingsCopy>): string {
  return key === 'app' ? copy.scopeApp : copy.scopeSite;
}

export function SettingsPage(props: SettingsPageProps): ReactElement {
  const { runtimeMode } = useRuntimeContext();
  const isServer = runtimeMode === 'server';
  const copy = settingsCopy();
  const readOnly = props.readOnly === true;

  const hasUpdateBridge =
    !isServer && props.updateBridge !== undefined && props.updateBridge !== null;
  const hasAiBridge = !isServer && props.aiBridge !== undefined && props.aiBridge !== null;
  const showAgentChapter = hasUpdateBridge || hasAiBridge;
  const desktopBridgeAvailable =
    !isServer && typeof window !== 'undefined' && window.psbDesktop !== undefined;

  const [navCollapsed, setNavCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTabKey>('app');
  const [localTheme, setLocalTheme] = useState<ThemeName>(readStoredTheme);
  const effectiveTheme = props.theme ?? localTheme;

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollLockUntilRef = useRef(0);

  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedAuthor, setEditedAuthor] = useState<string | null>(null);
  const [editedBasePath, setEditedBasePath] = useState<string | null>(null);
  const [editedParamsEnabled, setEditedParamsEnabled] = useState<boolean | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [failureKind, setFailureKind] = useState<ErrorKind | undefined>(undefined);

  const [editedTheme, setEditedTheme] = useState<SiteThemeView | null>(null);
  const [themeStatus, setThemeStatus] = useState<SaveStatus>('idle');
  const [themeFailureKind, setThemeFailureKind] = useState<ErrorKind | undefined>(undefined);

  const [dirCopied, setDirCopied] = useState(false);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  const name = editedName ?? props.site.name;
  const author = editedAuthor ?? props.site.author;
  const basePath = editedBasePath ?? props.site.basePath;
  const activeTheme = editedTheme ?? props.site.theme;
  const baselineParams = props.paramsEnabled ?? true;
  const currentParamsEnabled = editedParamsEnabled ?? baselineParams;

  const trimmedName = name.trim();
  const trimmedAuthor = author.trim();
  const nameEmpty = trimmedName === '';
  const siteDirty =
    trimmedName !== props.site.name ||
    trimmedAuthor !== props.site.author ||
    basePath !== props.site.basePath;
  const paramsDirty =
    props.paramsEnabled !== undefined &&
    props.schemaVersion !== 1 &&
    editedParamsEnabled !== null &&
    editedParamsEnabled !== props.paramsEnabled;
  const dirty = siteDirty || paramsDirty;
  const themeDirty = editedTheme !== null && !sameTheme(editedTheme, props.site.theme);

  const presetValue = props.site.styleFamily?.id ?? props.site.preset ?? '';
  const showPresetRow = props.schemaVersion !== 2 && presetValue.length > 0;

  const clearFeedback = (): void => {
    if (status !== 'idle') {
      setStatus('idle');
      setFailureKind(undefined);
    }
  };

  const handleThemeChange = (next: string): void => {
    const normalized: ThemeName = next === 'light' ? 'light' : 'dark';
    if (props.onThemeChange !== undefined) {
      props.onThemeChange(normalized);
      return;
    }
    setLocalTheme(normalized);
    writeStoredTheme(normalized);
    syncPortalThemes(normalized);
  };

  const handleSave = (): void => {
    if (readOnly) {
      return;
    }
    if (nameEmpty) {
      setStatus('failed');
      setFailureKind('schema');
      return;
    }
    setStatus('saving');
    const patch: Record<string, unknown> = {
      site: { name: trimmedName, author: trimmedAuthor, basePath },
    };
    if (paramsDirty) {
      patch['settings'] = { params: { enabled: currentParamsEnabled } };
    }
    void props.onSave(patch).then((outcome) => {
      if (outcome.ok) {
        setEditedName(null);
        setEditedAuthor(null);
        setEditedBasePath(null);
        setEditedParamsEnabled(null);
        setStatus('saved');
        setFailureKind(undefined);
      } else {
        setStatus('failed');
        setFailureKind(outcome.errorKind);
      }
    });
  };

  const handleSaveTheme = (): void => {
    if (readOnly || props.schemaVersion === 1 || !themeDirty || editedTheme === null) {
      return;
    }
    setThemeStatus('saving');
    setThemeFailureKind(undefined);
    void props.onSave({ site: { theme: editedTheme } }).then((outcome) => {
      if (outcome.ok) {
        setEditedTheme(null);
        setThemeStatus('saved');
        setThemeFailureKind(undefined);
      } else {
        setThemeStatus('failed');
        setThemeFailureKind(outcome.errorKind);
      }
    });
  };

  const jumpToChapter = (key: SettingsTabKey): void => {
    setActiveTab(key);
    const container = scrollRef.current;
    if (container === null) {
      return;
    }
    const target = container.querySelector<HTMLElement>(`#set-sec-${key}`);
    if (target === null) {
      return;
    }
    scrollLockUntilRef.current = performance.now() + 450;
    container.scrollTo({ top: Math.max(0, target.offsetTop - 16), behavior: 'smooth' });
  };

  const handleScrollSpy = (): void => {
    if (performance.now() < scrollLockUntilRef.current) {
      return;
    }
    const container = scrollRef.current;
    if (container === null) {
      return;
    }
    const chapters = Array.from(container.querySelectorAll<HTMLElement>('[data-sec-key]'));
    if (chapters.length === 0) {
      return;
    }
    let nextActive: SettingsTabKey = (chapters[0]?.dataset['secKey'] as SettingsTabKey) ?? 'app';
    const atBottom =
      container.scrollHeight > container.clientHeight + 24 &&
      container.scrollTop + container.clientHeight >= container.scrollHeight - 18;
    if (atBottom) {
      nextActive =
        (chapters[chapters.length - 1]?.dataset['secKey'] as SettingsTabKey) ?? 'history';
    } else {
      const containerTop = container.getBoundingClientRect().top;
      for (const sec of chapters) {
        if (sec.getBoundingClientRect().top - containerTop <= 88) {
          const k = sec.dataset['secKey'] as SettingsTabKey | undefined;
          if (k !== undefined) {
            nextActive = k;
          }
        }
      }
    }
    if (nextActive !== activeTab) {
      setActiveTab(nextActive);
    }
  };

  const dockState: SaveDockState =
    status === 'saving' ? 'saving' : status === 'failed' ? 'failed' : dirty ? 'dirty' : 'saved';
  const dockMessage =
    status === 'saving'
      ? messages.settings.saving
      : status === 'failed'
        ? messages.settings.saveFailed
        : status === 'saved'
          ? messages.settings.saved
          : dirty
            ? messages.settings.dirty
            : messages.settings.unchanged;

  const siteTabs: readonly SettingsTabKey[] = showAgentChapter
    ? ['site', 'storage', 'agent', 'history']
    : ['site', 'storage', 'history'];

  const timeline = props.timeline;
  const allCommits = timeline?.status === 'ready' ? timeline.commits : [];
  const visibleCommits = historyExpanded ? allCommits : allCommits.slice(0, 10);

  return (
    <div className="psb-settings-page" data-psb="settings-page">
      <div
        className="psb-settings-layout"
        data-nav-collapsed={navCollapsed ? 'true' : 'false'}
        data-psb="settings-grid"
      >
        {navCollapsed ? null : (
          <aside aria-label={copy.navTitle} className="psb-settings-nav">
            <div className="psb-settings-nav-head">{copy.navTitle}</div>
            <div aria-orientation="vertical" className="psb-settings-nav-list" role="tablist">
              <div className="psb-settings-nav-group" role="presentation">
                {copy.scopeApp}
              </div>
              <button
                aria-selected={activeTab === 'app'}
                className="psb-settings-nav-btn"
                data-psb="settings-tab-app"
                onClick={() => {
                  jumpToChapter('app');
                }}
                role="tab"
                type="button"
              >
                <span className="psb-settings-nav-label">{copy.tabs.app}</span>
              </button>

              <div className="psb-settings-nav-divider" role="separator" />

              <div className="psb-settings-nav-group" role="presentation">
                {copy.scopeSite}
              </div>
              {siteTabs.map((key) => (
                <button
                  aria-selected={activeTab === key}
                  className="psb-settings-nav-btn"
                  data-psb={`settings-tab-${key}`}
                  key={key}
                  onClick={() => {
                    jumpToChapter(key);
                  }}
                  role="tab"
                  type="button"
                >
                  <span className="psb-settings-nav-label">{copy.tabs[key]}</span>
                  {key === 'history' && allCommits.length > 0 ? (
                    <span className="psb-settings-nav-cnt">{allCommits.length}</span>
                  ) : null}
                </button>
              ))}
            </div>
          </aside>
        )}

        <section aria-label={copy.navTitle} className="psb-settings-pane">
          <header className="psb-settings-pane-head">
            <div className="psb-settings-pane-crumb">
              <button
                aria-expanded={!navCollapsed}
                aria-label={navCollapsed ? copy.foldNavOpen : copy.foldNavClose}
                className="psb-settings-fold-btn"
                data-psb="settings-toggle-nav"
                onClick={() => {
                  setNavCollapsed((prev) => !prev);
                }}
                title={navCollapsed ? copy.foldNavOpen : copy.foldNavClose}
                type="button"
              >
                <IconPanelRight size={15} />
              </button>
              <span className="psb-settings-crumb-root">{chapterScope(activeTab, copy)}</span>
              <span aria-hidden="true" className="psb-settings-crumb-sep">
                /
              </span>
              <h1 className="psb-settings-crumb-title">{copy.tabs[activeTab]}</h1>
            </div>
            {readOnly ? <span className="psb-settings-ro-chip">{copy.readonlyBadge}</span> : null}
          </header>

          <div className="psb-settings-scroll" onScroll={handleScrollSpy} ref={scrollRef}>
            <div className="psb-settings-content">
              {/* 01 工作台：外观与偏好 */}
              <section className="psb-st-chapter" data-sec-key="app" id="set-sec-app">
                <header className="psb-st-chapter-head">
                  <h2 className="psb-st-chapter-title">
                    <span className="psb-st-chapter-num">01</span>
                    <span>{copy.tabs.app}</span>
                  </h2>
                </header>

                <div className="psb-st-row">
                  <div className="psb-st-row-info">
                    <label className="psb-st-row-label" htmlFor="settings-workbench-theme">
                      {copy.themeLabel}
                    </label>
                    <p className="psb-st-row-sub">{copy.themeSub}</p>
                  </div>
                  <div className="psb-st-row-ctrl">
                    <Select
                      dataPsb="settings-workbench-theme"
                      id="settings-workbench-theme"
                      label={copy.themeLabel}
                      onValueChange={handleThemeChange}
                      options={[
                        { value: 'dark', label: copy.themeDark },
                        { value: 'light', label: copy.themeLight },
                      ]}
                      size="sm"
                      value={effectiveTheme}
                    />
                  </div>
                </div>

                {props.onToggleSidebar !== undefined && props.sidebarCollapsed !== undefined ? (
                  <div className="psb-st-row-spread">
                    <div className="psb-st-row-info">
                      <span className="psb-st-row-label">{copy.sidebarLabel}</span>
                      <p className="psb-st-row-sub">
                        {copy.sidebarSub}（
                        {props.sidebarCollapsed
                          ? copy.sidebarCollapsedText
                          : copy.sidebarExpandedText}
                        ）
                      </p>
                    </div>
                    <div className="psb-st-row-actions">
                      <button
                        className="psb-button psb-button--secondary psb-button--sm"
                        data-psb="settings-toggle-sidebar"
                        onClick={props.onToggleSidebar}
                        type="button"
                      >
                        {props.sidebarCollapsed
                          ? copy.sidebarToggleExpand
                          : copy.sidebarToggleCollapse}
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="psb-st-row">
                  <div className="psb-st-row-info">
                    <span className="psb-st-row-label">{copy.runtimeLabel}</span>
                    <p className="psb-st-row-sub">
                      {isServer ? copy.runtimeServerSub : copy.runtimeDesktopSub}
                    </p>
                  </div>
                  <div className="psb-st-row-ctrl">
                    <span className="psb-st-ro-value">
                      {isServer ? copy.runtimeServerTitle : copy.runtimeDesktopTitle}
                    </span>
                  </div>
                </div>
              </section>

              {/* 02 当前站点：公开网站 */}
              <section className="psb-st-chapter" data-sec-key="site" id="set-sec-site">
                <header className="psb-st-chapter-head">
                  <h2 className="psb-st-chapter-title">
                    <span className="psb-st-chapter-num">02</span>
                    <span>{copy.tabs.site}</span>
                  </h2>
                  <p className="psb-st-chapter-desc">{messages.settings.siteCardDescription}</p>
                </header>

                <div className="psb-st-subhead">
                  <h3 className="psb-st-subhead-label">{messages.settings.siteCardTitle}</h3>
                </div>

                <div className="psb-st-row">
                  <div className="psb-st-row-info">
                    <label className="psb-st-row-label" htmlFor="settings-site-name">
                      {messages.settings.nameLabel}
                    </label>
                    <p className="psb-st-row-sub">{messages.settings.nameHint}</p>
                  </div>
                  <div className="psb-st-row-ctrl">
                    <FieldGroup
                      htmlFor="settings-site-name"
                      label={messages.settings.nameLabel}
                      {...(nameEmpty ? { error: messages.settings.nameRequired } : {})}
                    >
                      <input
                        className="psb-input"
                        data-testid="settings-site-name"
                        disabled={readOnly || status === 'saving'}
                        id="settings-site-name"
                        onChange={(event) => {
                          clearFeedback();
                          setEditedName(event.target.value);
                        }}
                        value={name}
                      />
                    </FieldGroup>
                  </div>
                </div>

                <div className="psb-st-row">
                  <div className="psb-st-row-info">
                    <label className="psb-st-row-label" htmlFor="settings-site-author">
                      {messages.settings.authorLabel}
                    </label>
                    <p className="psb-st-row-sub">{messages.settings.authorHint}</p>
                  </div>
                  <div className="psb-st-row-ctrl">
                    <input
                      className="psb-input"
                      data-testid="settings-site-author"
                      disabled={readOnly || status === 'saving'}
                      id="settings-site-author"
                      onChange={(event) => {
                        clearFeedback();
                        setEditedAuthor(event.target.value);
                      }}
                      value={author}
                    />
                  </div>
                </div>

                <div className="psb-st-row">
                  <div className="psb-st-row-info">
                    <label className="psb-st-row-label" htmlFor="settings-base-path">
                      {messages.settings.basePathLabel}
                    </label>
                    <p className="psb-st-row-sub">{messages.settings.basePathHint}</p>
                  </div>
                  <div className="psb-st-row-ctrl">
                    <FieldGroup
                      htmlFor="settings-base-path"
                      label={messages.settings.basePathLabel}
                      {...(failureKind === undefined || nameEmpty
                        ? {}
                        : {
                            error: `${messages.settings.saveFailed}：${errorKindLabels[failureKind]}`,
                          })}
                    >
                      <input
                        className="psb-input"
                        disabled={readOnly || status === 'saving'}
                        id="settings-base-path"
                        onChange={(event) => {
                          clearFeedback();
                          setEditedBasePath(event.target.value);
                        }}
                        value={basePath}
                      />
                    </FieldGroup>
                  </div>
                </div>

                {props.paramsEnabled !== undefined && props.schemaVersion !== 1 ? (
                  <div className="psb-st-row-spread">
                    <div className="psb-st-row-info">
                      <span className="psb-st-row-label">{copy.paramsLabel}</span>
                      <p className="psb-st-row-sub">{copy.paramsSub}</p>
                    </div>
                    <div className="psb-st-row-actions">
                      <Switch
                        ariaLabel={copy.paramsLabel}
                        checked={currentParamsEnabled}
                        dataPsb="settings-params-switch"
                        disabled={readOnly || status === 'saving'}
                        onCheckedChange={(checked) => {
                          clearFeedback();
                          setEditedParamsEnabled(checked);
                        }}
                      />
                    </div>
                  </div>
                ) : null}

                <dl className="psb-fact-list" data-psb="settings-facts">
                  <Fact
                    label={messages.settings.rows.sourceLocale}
                    value={props.site.sourceLocale}
                  />
                  <Fact
                    label={messages.settings.rows.locales}
                    value={props.site.locales.join(' + ')}
                  />
                  {showPresetRow ? (
                    <Fact label={messages.settings.rows.preset} value={presetValue} />
                  ) : null}
                </dl>
                <p className="psb-hint">
                  {props.schemaVersion === 2 ? copy.readOnlyNoteV2 : messages.settings.readOnlyNote}
                </p>

                <SaveDock
                  message={dockMessage}
                  onSave={handleSave}
                  saveDisabled={readOnly || !dirty || nameEmpty}
                  saveLabel={
                    status === 'saving' ? messages.settings.saving : messages.settings.save
                  }
                  saveTestId="settings-save"
                  state={dockState}
                />

                <div className="psb-st-row-spread">
                  <div className="psb-st-row-info">
                    <span className="psb-st-row-label">{copy.navAndBoardLabel}</span>
                    <p className="psb-st-row-sub">{copy.navAndBoardSub}</p>
                  </div>
                  <div className="psb-st-row-actions">
                    <a
                      className="psb-button psb-button--secondary psb-button--sm"
                      href="#/pages?view=board"
                    >
                      {copy.openBoard}
                    </a>
                    <a className="psb-button psb-button--ghost psb-button--sm" href="#/pages">
                      {copy.openPages}
                    </a>
                  </div>
                </div>

                {/* 全站视觉外观五维 */}
                <section className="psb-st-subsection" data-psb="settings-theme-card">
                  <div className="psb-st-subhead">
                    <h3 className="psb-st-subhead-label">{messages.settings.themeCardTitle}</h3>
                  </div>
                  <p className="psb-st-row-sub">{messages.settings.themeCardDescription}</p>
                  <div className="psb-settings-theme-card">
                    <SiteThemePanel
                      disabled={readOnly || props.schemaVersion === 1 || themeStatus === 'saving'}
                      onChange={(next) => {
                        setEditedTheme(next);
                        if (themeStatus !== 'idle') {
                          setThemeStatus('idle');
                          setThemeFailureKind(undefined);
                        }
                      }}
                      value={activeTheme}
                    />
                    {props.schemaVersion === 1 ? (
                      <p className="psb-hint">{copy.themeV1Hint}</p>
                    ) : null}
                    <div className="psb-settings-theme-actions">
                      <button
                        className="psb-button psb-button--primary"
                        data-psb="settings-theme-save"
                        disabled={
                          readOnly ||
                          props.schemaVersion === 1 ||
                          !themeDirty ||
                          themeStatus === 'saving'
                        }
                        onClick={handleSaveTheme}
                        type="button"
                      >
                        {themeStatus === 'saving' ? copy.themeSaving : copy.themeSave}
                      </button>
                      {themeStatus === 'saved' ? (
                        <span className="psb-inline-ok" role="status">
                          {copy.themeSaved}
                        </span>
                      ) : null}
                      {themeStatus === 'failed' && themeFailureKind !== undefined ? (
                        <span className="psb-field-error" role="alert">
                          {messages.settings.saveFailed}：{errorKindLabels[themeFailureKind]}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </section>

                {/* 板块与风格 */}
                {props.client === undefined ? null : (
                  <BlocksStyleCard
                    client={props.client}
                    flat
                    readOnly={readOnly}
                    site={props.site}
                    {...(props.schemaVersion === undefined
                      ? {}
                      : { schemaVersion: props.schemaVersion })}
                    {...(props.onMigrated === undefined ? {} : { onMigrated: props.onMigrated })}
                  />
                )}
              </section>

              {/* 03 当前站点：目录与备份 */}
              <section className="psb-st-chapter" data-sec-key="storage" id="set-sec-storage">
                <header className="psb-st-chapter-head">
                  <h2 className="psb-st-chapter-title">
                    <span className="psb-st-chapter-num">03</span>
                    <span>{copy.tabs.storage}</span>
                  </h2>
                </header>

                {props.counts === undefined ? null : (
                  <div aria-label={copy.countsHeading} className="psb-st-flat-metrics">
                    <div className="psb-st-metric-col">
                      <span className="psb-st-metric-k">
                        {messages.overview.countsLabels.pages}
                      </span>
                      <span className="psb-st-metric-v">{props.counts.pages}</span>
                    </div>
                    <div className="psb-st-metric-col">
                      <span className="psb-st-metric-k">
                        {messages.overview.countsLabels.works}
                      </span>
                      <span className="psb-st-metric-v">{props.counts.works}</span>
                    </div>
                    <div className="psb-st-metric-col">
                      <span className="psb-st-metric-k">
                        {messages.overview.countsLabels.collections}
                      </span>
                      <span className="psb-st-metric-v">{props.counts.collections}</span>
                    </div>
                    <div className="psb-st-metric-col">
                      <span className="psb-st-metric-k">
                        {messages.overview.countsLabels.assets}
                      </span>
                      <span className="psb-st-metric-v">{props.counts.assets}</span>
                    </div>
                  </div>
                )}

                {!isServer ? (
                  <>
                    <div className="psb-st-subhead">
                      <h3 className="psb-st-subhead-label">{copy.dirHeading}</h3>
                    </div>
                    <div className="psb-st-row">
                      <div className="psb-st-row-info">
                        <span className="psb-st-row-label">{copy.dirPathLabel}</span>
                        <p className="psb-st-row-sub">{copy.dirPathSub}</p>
                      </div>
                      <div className="psb-st-row-ctrl">
                        <div className="psb-st-dir-actions">
                          {props.projectRoot !== undefined && props.projectRoot.length > 0 ? (
                            <input
                              aria-label={copy.dirPathLabel}
                              className="psb-input psb-st-dir-input"
                              readOnly
                              value={props.projectRoot}
                            />
                          ) : null}
                          {props.projectRoot !== undefined && props.projectRoot.length > 0 ? (
                            <button
                              className="psb-button psb-button--secondary psb-button--sm"
                              onClick={() => {
                                const clipboard =
                                  typeof navigator === 'undefined'
                                    ? undefined
                                    : navigator.clipboard;
                                if (clipboard !== undefined && props.projectRoot !== undefined) {
                                  void clipboard.writeText(props.projectRoot).then(() => {
                                    setDirCopied(true);
                                    window.setTimeout(() => {
                                      setDirCopied(false);
                                    }, 2000);
                                  });
                                }
                              }}
                              type="button"
                            >
                              {dirCopied ? copy.copiedDirPath : copy.copyDirPath}
                            </button>
                          ) : null}
                          {desktopBridgeAvailable ? (
                            <button
                              className="psb-button psb-button--secondary psb-button--sm"
                              data-psb="settings-open-dir"
                              onClick={() => {
                                void window.psbDesktop?.revealInFolder('.').catch(() => undefined);
                              }}
                              type="button"
                            >
                              <IconFolder size={14} />
                              <span>{copy.openDir}</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </>
                ) : null}

                {isServer && props.client !== undefined ? (
                  <BackupArchiveSection
                    client={props.client}
                    readOnly={readOnly}
                    {...(props.onRestored === undefined ? {} : { onRestored: props.onRestored })}
                  />
                ) : null}
              </section>

              {/* 04 桌面端专属：外部助手与检查更新 */}
              {showAgentChapter ? (
                <section className="psb-st-chapter" data-sec-key="agent" id="set-sec-agent">
                  <header className="psb-st-chapter-head">
                    <h2 className="psb-st-chapter-title">
                      <span className="psb-st-chapter-num">04</span>
                      <span>{copy.tabs.agent}</span>
                    </h2>
                  </header>

                  {hasAiBridge && props.aiBridge != null ? (
                    <AiInstructionsSection bridge={props.aiBridge} />
                  ) : null}

                  {hasUpdateBridge && props.updateBridge != null ? (
                    <CheckUpdateSection bridge={props.updateBridge} />
                  ) : null}
                </section>
              ) : null}

              {/* 05 当前站点：版本历史 */}
              <section className="psb-st-chapter" data-sec-key="history" id="set-sec-history">
                <header className="psb-st-chapter-head">
                  <h2 className="psb-st-chapter-title">
                    <span className="psb-st-chapter-num">{showAgentChapter ? '05' : '04'}</span>
                    <span>{copy.tabs.history}</span>
                  </h2>
                </header>

                {timeline === undefined || timeline.status === 'loading' ? (
                  <p className="psb-hint">{copy.historyLoading}</p>
                ) : timeline.status === 'error' ? (
                  <p className="psb-hint" role="alert">
                    {copy.historyError}
                  </p>
                ) : visibleCommits.length === 0 ? (
                  <p className="psb-hint">{copy.historyEmpty}</p>
                ) : (
                  <>
                    <ul className="psb-st-hist-list" data-psb="settings-history-list">
                      {visibleCommits.map((commit, index) => (
                        <li
                          className="psb-st-hist-item"
                          data-current={index === 0 ? 'true' : 'false'}
                          key={commit.id}
                        >
                          <span className="psb-st-hist-title">
                            {formatCommitSummary(commit.summary, copy.historyDefaultTitle)}
                          </span>
                          <span className="psb-st-hist-meta">
                            <span>{commit.date.slice(0, 16).replace('T', ' ')}</span>
                            {commit.author.trim().length > 0 ? (
                              <span>· {commit.author}</span>
                            ) : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {allCommits.length > 10 && !historyExpanded ? (
                      <div className="psb-st-hist-more">
                        <button
                          className="psb-button psb-button--subtle psb-button--sm"
                          onClick={() => {
                            setHistoryExpanded(true);
                          }}
                          type="button"
                        >
                          {interpolate(copy.historyShowMore, {
                            count: allCommits.length - 10,
                          })}
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </section>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

interface BackupDownloadReceipt {
  readonly fileName: string;
  readonly bytes: number;
  readonly createdAt: string;
}

/**
 * 自托管模式专属：「完整项目备份与迁移」无卡片细线区（POST /api/backup/archive）。
 */
function BackupArchiveSection(props: {
  readonly client: StudioClient;
  readonly readOnly: boolean;
  readonly onRestored?: () => void;
}): ReactElement {
  const text = messages.settings;
  const copy = settingsCopy();
  const restoreInputId = useId();
  const [includeGit, setIncludeGit] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [receipt, setReceipt] = useState<BackupDownloadReceipt | null>(null);
  const [errorKind, setErrorKind] = useState<ErrorKind | null>(null);

  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<BackupRestoreProgress | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoreReceipt, setRestoreReceipt] = useState<BackupRestoreCommitPayload | null>(null);

  const handleDownload = (): void => {
    if (downloading || restoring) {
      return;
    }
    setDownloading(true);
    setErrorKind(null);
    void props.client
      .downloadBackupArchive({ includeGit })
      .then((result) => {
        if (!result.ok) {
          setErrorKind(result.errorKind);
          return;
        }
        const { fileName, bytes, createdAt, blob } = result.value;
        if (
          blob !== undefined &&
          typeof document !== 'undefined' &&
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function'
        ) {
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = fileName;
          document.body.appendChild(link);
          link.click();
          link.remove();
          if (typeof URL.revokeObjectURL === 'function') {
            URL.revokeObjectURL(objectUrl);
          }
        }
        setReceipt({ fileName, bytes, createdAt });
      })
      .catch(() => {
        setErrorKind('env');
      })
      .finally(() => {
        setDownloading(false);
      });
  };

  const handleRestoreFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const picked = event.target.files?.item(0) ?? null;
    setRestoreFile(picked);
    setConfirmReplace(false);
    setRestoreError(null);
    setRestoreProgress(null);
  };

  const handleRestore = (): void => {
    if (props.readOnly || restoring || downloading || restoreFile === null || !confirmReplace) {
      return;
    }
    setRestoring(true);
    setRestoreError(null);
    setRestoreReceipt(null);
    setRestoreProgress(null);
    void uploadAndRestoreBackup(props.client, restoreFile, {
      confirmReplace: true,
      onProgress: (next) => {
        setRestoreProgress(next);
      },
    })
      .then((result) => {
        if (!result.ok) {
          setRestoreError(
            resolveBackupRestoreFailureText(result, text.restoreErrors, text.restoreFailed),
          );
          return;
        }
        setRestoreReceipt(result.value);
        setConfirmReplace(false);
        props.onRestored?.();
      })
      .catch(() => {
        setRestoreError(text.restoreFailed);
      })
      .finally(() => {
        setRestoring(false);
      });
  };

  const progressText =
    restoreProgress === null ? null : formatRestoreProgressLabel(restoreProgress, text);

  return (
    <section className="psb-st-subsection" data-psb="settings-backup-card">
      <div className="psb-st-subhead">
        <h3 className="psb-st-subhead-label">{text.backupCardTitle}</h3>
      </div>
      <p className="psb-st-row-sub">{text.backupCardDescription}</p>

      <div className="psb-backup-card">
        <Checkbox
          checked={includeGit}
          dataPsb="settings-backup-include-git"
          disabled={downloading || restoring}
          label={text.backupIncludeGit}
          onCheckedChange={setIncludeGit}
        />
        <div className="psb-backup-actions">
          <button
            className="psb-button psb-button--primary"
            data-psb="settings-backup-btn"
            disabled={downloading || restoring}
            onClick={handleDownload}
            type="button"
          >
            {downloading ? text.backupDownloading : text.backupDownload}
          </button>
        </div>
        {errorKind === null ? null : (
          <InlineAlert title={text.backupFailed} tone="danger">
            {errorKind === 'locked' ? copy.backupLockedHint : errorKindLabels[errorKind]}
          </InlineAlert>
        )}
        {receipt === null ? null : (
          <div className="psb-backup-receipt" data-psb="settings-backup-result" role="status">
            <p className="psb-inline-ok">
              {interpolate(text.backupDone, { file: receipt.fileName })}
            </p>
            <dl className="psb-fact-list">
              <Fact label={copy.backupSizeLabel} value={formatBytes(receipt.bytes)} />
              <Fact label={copy.backupTimeLabel} value={receipt.createdAt} />
            </dl>
          </div>
        )}

        <div className="psb-restore-section" data-psb="settings-restore-section">
          <h4 className="psb-restore-heading">{text.restoreSectionTitle}</h4>
          <div className="psb-restore-picker-row">
            <label
              className="psb-button psb-button--secondary psb-file-trigger"
              htmlFor={restoreInputId}
            >
              <input
                accept=".tar.gz,.tgz,application/gzip,application/x-gzip"
                className="psb-sr-file-input"
                data-psb="settings-restore-file"
                disabled={props.readOnly || restoring || downloading}
                id={restoreInputId}
                onChange={handleRestoreFileChange}
                type="file"
              />
              <span>{text.restorePickFile}</span>
            </label>
            <span className="psb-restore-filename" data-psb="settings-restore-filename">
              {restoreFile === null
                ? text.restoreNoFile
                : `${restoreFile.name} (${formatBytes(restoreFile.size)})`}
            </span>
          </div>
          <Checkbox
            checked={confirmReplace}
            dataPsb="settings-restore-confirm"
            disabled={props.readOnly || restoring || downloading || restoreFile === null}
            label={text.restoreConfirmLabel}
            onCheckedChange={setConfirmReplace}
          />
          <div className="psb-backup-actions">
            <button
              className="psb-button psb-button--danger"
              data-psb="settings-restore-btn"
              disabled={
                props.readOnly ||
                restoring ||
                downloading ||
                restoreFile === null ||
                !confirmReplace
              }
              onClick={handleRestore}
              type="button"
            >
              {restoring ? text.restoreRunning : text.restoreSubmit}
            </button>
          </div>
          {progressText === null ? null : (
            <p className="psb-hint" data-psb="settings-restore-progress" role="status">
              {progressText}
            </p>
          )}
          {restoreError === null ? null : (
            <InlineAlert title={text.restoreFailed} tone="danger">
              {restoreError}
            </InlineAlert>
          )}
          {restoreReceipt === null ? null : (
            <div className="psb-backup-receipt" data-psb="settings-restore-result" role="status">
              <p className="psb-inline-ok">
                {interpolate(text.restoreDone, { site: restoreReceipt.siteName })}
              </p>
              <dl className="psb-fact-list">
                <Fact label={text.restoreSiteLabel} value={restoreReceipt.siteName} />
                <Fact
                  label={text.restoreFilesLabel}
                  value={interpolate(text.restoreFilesValue, {
                    count: restoreReceipt.restoredFiles,
                  })}
                />
                <Fact
                  label={text.restoreGitLabel}
                  value={
                    restoreReceipt.gitRestored
                      ? text.restoreGitRestored
                      : restoreReceipt.initializedGit
                        ? text.restoreGitInitialized
                        : text.restoreGitNone
                  }
                />
                <Fact label={text.restoreTimeLabel} value={restoreReceipt.restoredAt} />
              </dl>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * 「检查更新」（ADR-0060，仅桌面端，无卡片扁平排版）。
 */
function CheckUpdateSection(props: { readonly bridge: UpdateCheckBridge }): ReactElement {
  const text = messages.settings;
  const [url, setUrl] = useState(() => {
    if (typeof localStorage === 'undefined') {
      return '';
    }
    return localStorage.getItem(UPDATE_URL_STORAGE_KEY) ?? '';
  });
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<UpdateView>(null);

  const runCheck = (): void => {
    const target = url.trim();
    if (target === '' || checking) {
      return;
    }
    setChecking(true);
    void props.bridge
      .checkUpdate(target)
      .then((outcome) => {
        setResult(
          outcome.ok
            ? outcome.updateAvailable
              ? {
                  kind: 'available',
                  version: outcome.manifest.latest,
                  downloadUrl: outcome.manifest.url,
                }
              : { kind: 'latest' }
            : { kind: 'failed', reason: outcome.reason },
        );
      })
      .finally(() => {
        setChecking(false);
      });
  };

  return (
    <section className="psb-st-subsection" data-psb="settings-update-section">
      <div className="psb-st-subhead">
        <h3 className="psb-st-subhead-label">{text.updateCardTitle}</h3>
      </div>
      <p className="psb-st-row-sub">{text.updateCardDescription}</p>

      <div className="psb-st-row">
        <div className="psb-st-row-info">
          <label className="psb-st-row-label" htmlFor="settings-update-url">
            {text.updateUrlLabel}
          </label>
          <p className="psb-st-row-sub">{text.updateUrlHint}</p>
        </div>
        <div className="psb-st-row-ctrl">
          <input
            className="psb-input"
            data-testid="settings-update-url"
            id="settings-update-url"
            onChange={(event) => {
              setUrl(event.target.value);
              localStorage.setItem(UPDATE_URL_STORAGE_KEY, event.target.value);
            }}
            spellCheck={false}
            value={url}
          />
          <div className="psb-settings-card-actions">
            <button
              className="psb-button psb-button--secondary"
              data-testid="settings-update-check"
              disabled={url.trim() === '' || checking}
              onClick={runCheck}
              type="button"
            >
              {checking ? text.updateChecking : text.updateCheck}
            </button>
          </div>
          {url.trim() === '' ? <p className="psb-hint">{text.updateIdleHint}</p> : null}
          {result === null ? null : result.kind === 'latest' ? (
            <p className="psb-hint" data-testid="settings-update-result" role="status">
              {text.updateLatest}
            </p>
          ) : result.kind === 'available' ? (
            <p className="psb-hint" data-testid="settings-update-result" role="status">
              {interpolate(text.updateAvailable, { version: result.version })}
              {result.downloadUrl === null ? null : (
                <>
                  {' '}
                  <button
                    className="psb-button psb-button--secondary psb-button--sm"
                    data-testid="settings-update-open"
                    onClick={() => {
                      void props.bridge.openUpdatePage(result.downloadUrl ?? '');
                    }}
                    type="button"
                  >
                    {text.updateOpenPage}
                  </button>
                </>
              )}
            </p>
          ) : (
            <p className="psb-hint" data-testid="settings-update-result" role="alert">
              {text.updateFail[result.reason]}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * 「AI 协作」（ADR-0089，仅桌面端）：自动折行，彻底消除横向滚动条。
 */
function AiInstructionsSection(props: { readonly bridge: AiInstructionsBridge }): ReactElement {
  const text = messages.settings;
  const [instructions, setInstructions] = useState<string | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    let alive = true;
    void props.bridge
      .getAiInstructions()
      .then((value) => {
        if (alive) {
          setInstructions(value);
        }
      })
      .catch(() => {
        if (alive) {
          setInstructions('');
        }
      });
    return () => {
      alive = false;
    };
  }, [props.bridge]);

  const copy = (): void => {
    if (instructions === null || instructions === '') {
      return;
    }
    void navigator.clipboard
      .writeText(instructions)
      .then(() => {
        setCopyState('copied');
      })
      .catch(() => {
        setCopyState('failed');
      });
  };

  return (
    <section className="psb-st-subsection" data-psb="settings-ai-section">
      <div className="psb-st-subhead">
        <h3 className="psb-st-subhead-label">{text.aiCardTitle}</h3>
      </div>
      <p className="psb-st-row-sub">{text.aiCardDescription}</p>

      {instructions === null ? (
        <p className="psb-hint" role="status">
          {text.aiLoading}
        </p>
      ) : instructions === '' ? (
        <p className="psb-hint" role="status">
          {text.aiUnavailable}
        </p>
      ) : (
        <div className="psb-settings-ai-wrap">
          <pre className="psb-settings-ai-pre" data-testid="settings-ai-instructions">
            {instructions}
          </pre>
          <div className="psb-settings-card-actions">
            <button
              className="psb-button psb-button--secondary"
              data-testid="settings-ai-copy"
              onClick={copy}
              type="button"
            >
              {text.aiCopy}
            </button>
          </div>
          {copyState === 'idle' ? null : (
            <p
              className="psb-hint"
              data-testid="settings-ai-copy-result"
              role={copyState === 'failed' ? 'alert' : 'status'}
            >
              {copyState === 'copied' ? text.aiCopied : text.aiCopyFailed}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Fact(props: { readonly label: string; readonly value: string }): ReactElement {
  return (
    <div className="psb-fact">
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}
