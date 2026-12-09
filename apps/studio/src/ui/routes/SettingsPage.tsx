/**
 * 设置：站点基础信息 + 全站视觉外观（SiteThemePanel）+ 板块与风格卡 +
 * 桌面端专属（检查更新 / AI 协作）或自托管专属（完整项目备份归档 .tar.gz）。
 *
 * 依据 `useRuntimeContext().runtimeMode` 自动裁剪：
 * - `desktop`：保留 Electron 更新检查、AI 协作指令与迁移卡片；
 * - `server`：隐藏桌面专属控件，开放「完整项目备份与迁移 (.tar.gz)」下载。
 */
import { useEffect, useId, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { Checkbox, FieldGroup, InlineAlert, PageHeader, SaveDock, SurfaceCard } from '@psb/ui-kit';
import type { SaveDockState } from '@psb/ui-kit';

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
  ErrorKind,
  PageSummaryView,
  SavePayload,
  SiteThemeView,
  SiteView,
} from '../data/types.js';
import { formatBytes } from '../features/import/ImportPage.js';
import { BlocksStyleCard } from '../features/templates/BlocksStyleCard.js';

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
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

function settingsExtras() {
  return uiLanguage() === 'en'
    ? {
        themeSave: 'Save appearance',
        themeSaving: 'Saving…',
        themeSaved: 'Appearance saved.',
        themeV1Hint: 'Site theme customization requires a v2 project.',
        readOnlyNoteV2:
          'Site locales stay read-only here; site name, author, and basePath can be edited and saved.',
        backupSizeLabel: 'Archive size',
        backupTimeLabel: 'Created at',
        backupLockedHint: 'Another write task is active; try downloading again shortly.',
      }
    : {
        themeSave: '保存外观',
        themeSaving: '保存中…',
        themeSaved: '全站外观已保存。',
        themeV1Hint: '旧版 v1 项目暂不支持全站外观保存，请先升级为 v2。',
        readOnlyNoteV2: '站点语言不可在此处修改，网站名称、作者署名与部署子路径可直接编辑保存。',
        backupSizeLabel: '归档大小',
        backupTimeLabel: '生成时间',
        backupLockedHint: '项目正在写入（锁定中），请稍后再试下载备份。',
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

export function SettingsPage(props: SettingsPageProps): ReactElement {
  const { runtimeMode } = useRuntimeContext();
  const isServer = runtimeMode === 'server';
  const extras = settingsExtras();

  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedAuthor, setEditedAuthor] = useState<string | null>(null);
  const [editedBasePath, setEditedBasePath] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [failureKind, setFailureKind] = useState<ErrorKind | undefined>(undefined);

  const [editedTheme, setEditedTheme] = useState<SiteThemeView | null>(null);
  const [themeStatus, setThemeStatus] = useState<SaveStatus>('idle');
  const [themeFailureKind, setThemeFailureKind] = useState<ErrorKind | undefined>(undefined);

  const name = editedName ?? props.site.name;
  const author = editedAuthor ?? props.site.author;
  const basePath = editedBasePath ?? props.site.basePath;
  const activeTheme = editedTheme ?? props.site.theme;

  const trimmedName = name.trim();
  const trimmedAuthor = author.trim();
  const nameEmpty = trimmedName === '';
  const dirty =
    trimmedName !== props.site.name ||
    trimmedAuthor !== props.site.author ||
    basePath !== props.site.basePath;
  const themeDirty = editedTheme !== null && !sameTheme(editedTheme, props.site.theme);

  const presetValue = props.site.styleFamily?.id ?? props.site.preset ?? '';
  const showPresetRow = props.schemaVersion !== 2 && presetValue.length > 0;

  const clearFeedback = (): void => {
    if (status !== 'idle') {
      setStatus('idle');
      setFailureKind(undefined);
    }
  };

  const handleSave = (): void => {
    if (nameEmpty) {
      setStatus('failed');
      setFailureKind('schema');
      return;
    }
    setStatus('saving');
    void props
      .onSave({ site: { name: trimmedName, author: trimmedAuthor, basePath } })
      .then((outcome) => {
        if (outcome.ok) {
          setEditedName(null);
          setEditedAuthor(null);
          setEditedBasePath(null);
          setStatus('saved');
          setFailureKind(undefined);
        } else {
          setStatus('failed');
          setFailureKind(outcome.errorKind);
        }
      });
  };

  const handleSaveTheme = (): void => {
    if (props.schemaVersion === 1 || !themeDirty || editedTheme === null) {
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

  return (
    <div className="psb-settings-page" data-psb="settings-page">
      <PageHeader title={messages.nav.settings} description={messages.settings.description} />
      <div className="psb-settings-grid" data-psb="settings-grid">
        <SurfaceCard
          title={messages.settings.siteCardTitle}
          description={messages.settings.siteCardDescription}
        >
          <FieldGroup
            htmlFor="settings-site-name"
            label={messages.settings.nameLabel}
            hint={messages.settings.nameHint}
            {...(nameEmpty ? { error: messages.settings.nameRequired } : {})}
          >
            <input
              className="psb-input"
              id="settings-site-name"
              data-testid="settings-site-name"
              value={name}
              onChange={(event) => {
                clearFeedback();
                setEditedName(event.target.value);
              }}
            />
          </FieldGroup>
          <FieldGroup
            htmlFor="settings-site-author"
            label={messages.settings.authorLabel}
            hint={messages.settings.authorHint}
          >
            <input
              className="psb-input"
              id="settings-site-author"
              data-testid="settings-site-author"
              value={author}
              onChange={(event) => {
                clearFeedback();
                setEditedAuthor(event.target.value);
              }}
            />
          </FieldGroup>
          <dl className="psb-fact-list" data-psb="settings-facts">
            <Fact label={messages.settings.rows.sourceLocale} value={props.site.sourceLocale} />
            <Fact label={messages.settings.rows.locales} value={props.site.locales.join(' + ')} />
            {showPresetRow ? (
              <Fact label={messages.settings.rows.preset} value={presetValue} />
            ) : null}
          </dl>
          <p className="psb-hint">
            {props.schemaVersion === 2 ? extras.readOnlyNoteV2 : messages.settings.readOnlyNote}
          </p>
          <FieldGroup
            htmlFor="settings-base-path"
            label={messages.settings.basePathLabel}
            hint={messages.settings.basePathHint}
            {...(failureKind === undefined || nameEmpty
              ? {}
              : { error: `${messages.settings.saveFailed}：${errorKindLabels[failureKind]}` })}
          >
            <input
              className="psb-input"
              id="settings-base-path"
              value={basePath}
              onChange={(event) => {
                clearFeedback();
                setEditedBasePath(event.target.value);
              }}
            />
          </FieldGroup>
          <SaveDock
            message={dockMessage}
            onSave={handleSave}
            saveDisabled={!dirty || nameEmpty}
            saveLabel={status === 'saving' ? messages.settings.saving : messages.settings.save}
            saveTestId="settings-save"
            state={dockState}
          />
        </SurfaceCard>

        <div className="psb-settings-column">
          <SurfaceCard
            title={messages.settings.themeCardTitle}
            description={messages.settings.themeCardDescription}
          >
            <div className="psb-settings-theme-card" data-psb="settings-theme-card">
              <SiteThemePanel
                disabled={props.schemaVersion === 1 || themeStatus === 'saving'}
                onChange={(next) => {
                  setEditedTheme(next);
                  if (themeStatus !== 'idle') {
                    setThemeStatus('idle');
                    setThemeFailureKind(undefined);
                  }
                }}
                value={activeTheme}
              />
              {props.schemaVersion === 1 ? <p className="psb-hint">{extras.themeV1Hint}</p> : null}
              <div className="psb-settings-theme-actions">
                <button
                  className="psb-button psb-button--primary"
                  data-psb="settings-theme-save"
                  disabled={props.schemaVersion === 1 || !themeDirty || themeStatus === 'saving'}
                  onClick={handleSaveTheme}
                  type="button"
                >
                  {themeStatus === 'saving' ? extras.themeSaving : extras.themeSave}
                </button>
                {themeStatus === 'saved' ? (
                  <span className="psb-inline-ok" role="status">
                    {extras.themeSaved}
                  </span>
                ) : null}
                {themeStatus === 'failed' && themeFailureKind !== undefined ? (
                  <span className="psb-field-error" role="alert">
                    {messages.settings.saveFailed}：{errorKindLabels[themeFailureKind]}
                  </span>
                ) : null}
              </div>
            </div>
          </SurfaceCard>

          {props.client === undefined ? null : (
            <BlocksStyleCard
              client={props.client}
              site={props.site}
              {...(props.schemaVersion === undefined ? {} : { schemaVersion: props.schemaVersion })}
              {...(props.onMigrated === undefined ? {} : { onMigrated: props.onMigrated })}
            />
          )}

          {isServer && props.client !== undefined ? (
            <BackupArchiveCard
              client={props.client}
              {...(props.onRestored === undefined ? {} : { onRestored: props.onRestored })}
            />
          ) : null}

          {!isServer && props.updateBridge !== undefined && props.updateBridge !== null ? (
            <CheckUpdateCard bridge={props.updateBridge} />
          ) : null}

          {!isServer && props.aiBridge !== undefined && props.aiBridge !== null ? (
            <AiInstructionsCard bridge={props.aiBridge} />
          ) : null}
        </div>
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
 * 自托管模式专属：「完整项目备份与迁移」下载卡（POST /api/backup/archive）。
 */
function BackupArchiveCard(props: {
  readonly client: StudioClient;
  readonly onRestored?: () => void;
}): ReactElement {
  const text = messages.settings;
  const extras = settingsExtras();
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
    if (restoring || downloading || restoreFile === null || !confirmReplace) {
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
    <SurfaceCard title={text.backupCardTitle} description={text.backupCardDescription}>
      <div className="psb-backup-card" data-psb="settings-backup-card">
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
            {errorKind === 'locked' ? extras.backupLockedHint : errorKindLabels[errorKind]}
          </InlineAlert>
        )}
        {receipt === null ? null : (
          <div className="psb-backup-receipt" data-psb="settings-backup-result" role="status">
            <p className="psb-inline-ok">
              {interpolate(text.backupDone, { file: receipt.fileName })}
            </p>
            <dl className="psb-fact-list">
              <Fact label={extras.backupSizeLabel} value={formatBytes(receipt.bytes)} />
              <Fact label={extras.backupTimeLabel} value={receipt.createdAt} />
            </dl>
          </div>
        )}

        <div className="psb-restore-section" data-psb="settings-restore-section">
          <h3 className="psb-restore-heading">{text.restoreSectionTitle}</h3>
          <div className="psb-restore-picker-row">
            <label
              className="psb-button psb-button--secondary psb-file-trigger"
              htmlFor={restoreInputId}
            >
              <input
                accept=".tar.gz,.tgz,application/gzip,application/x-gzip"
                className="psb-sr-file-input"
                data-psb="settings-restore-file"
                disabled={restoring || downloading}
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
            disabled={restoring || downloading || restoreFile === null}
            label={text.restoreConfirmLabel}
            onCheckedChange={setConfirmReplace}
          />
          <div className="psb-backup-actions">
            <button
              className="psb-button psb-button--danger"
              data-psb="settings-restore-btn"
              disabled={restoring || downloading || restoreFile === null || !confirmReplace}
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
    </SurfaceCard>
  );
}

/**
 * 「检查更新」行（ADR-0060，仅桌面端）。
 */
function CheckUpdateCard(props: { readonly bridge: UpdateCheckBridge }): ReactElement {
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
    <SurfaceCard title={text.updateCardTitle} description={text.updateCardDescription}>
      <FieldGroup
        htmlFor="settings-update-url"
        label={text.updateUrlLabel}
        hint={text.updateUrlHint}
      >
        <input
          className="psb-input"
          id="settings-update-url"
          data-testid="settings-update-url"
          value={url}
          onChange={(event) => {
            setUrl(event.target.value);
            localStorage.setItem(UPDATE_URL_STORAGE_KEY, event.target.value);
          }}
          spellCheck={false}
        />
      </FieldGroup>
      <div className="psb-settings-card-actions">
        <button
          type="button"
          className="psb-button psb-button--secondary"
          data-testid="settings-update-check"
          disabled={url.trim() === '' || checking}
          onClick={runCheck}
        >
          {checking ? text.updateChecking : text.updateCheck}
        </button>
      </div>
      {url.trim() === '' ? <p className="psb-hint">{text.updateIdleHint}</p> : null}
      {result === null ? null : result.kind === 'latest' ? (
        <p className="psb-hint" role="status" data-testid="settings-update-result">
          {text.updateLatest}
        </p>
      ) : result.kind === 'available' ? (
        <p className="psb-hint" role="status" data-testid="settings-update-result">
          {interpolate(text.updateAvailable, { version: result.version })}
          {result.downloadUrl === null ? null : (
            <>
              {' '}
              <button
                type="button"
                className="psb-button psb-button--secondary psb-button--sm"
                data-testid="settings-update-open"
                onClick={() => {
                  void props.bridge.openUpdatePage(result.downloadUrl ?? '');
                }}
              >
                {text.updateOpenPage}
              </button>
            </>
          )}
        </p>
      ) : (
        <p className="psb-hint" role="alert" data-testid="settings-update-result">
          {text.updateFail[result.reason]}
        </p>
      )}
    </SurfaceCard>
  );
}

/**
 * 「AI 协作」（ADR-0089，仅桌面端）：自动折行，彻底消除横向滚动条。
 */
function AiInstructionsCard(props: { readonly bridge: AiInstructionsBridge }): ReactElement {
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
    <SurfaceCard title={text.aiCardTitle} description={text.aiCardDescription}>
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
              type="button"
              className="psb-button psb-button--secondary"
              data-testid="settings-ai-copy"
              onClick={copy}
            >
              {text.aiCopy}
            </button>
          </div>
          {copyState === 'idle' ? null : (
            <p
              className="psb-hint"
              role={copyState === 'failed' ? 'alert' : 'status'}
              data-testid="settings-ai-copy-result"
            >
              {copyState === 'copied' ? text.aiCopied : text.aiCopyFailed}
            </p>
          )}
        </div>
      )}
    </SurfaceCard>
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
