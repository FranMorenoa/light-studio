/**
 * 设置：左列站点信息（只读事实 + 唯一可编辑字段 basePath），右列版式卡。
 *
 * basePath 的合法性是数据契约（data-model.md §6.4），判定在服务端；界面只展示
 * 失败原因（errorKind），这是 §11.1「界面不实现业务规则」。
 *
 * 「检查更新」行（ADR-0060）：手动查一次更新清单，只读提示、不下载不执行；
 * 没有壳桥（浏览器模式）整行不渲染，未配置地址时按钮置灰 + 说明。
 */
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { FieldGroup, PageHeader, SaveDock, SurfaceCard } from '@psb/ui-kit';
import type { SaveDockState } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../app/messages.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, PageSummaryView, SavePayload, SiteView } from '../data/types.js';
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
  /** 壳桥（ADR-0060）；缺省（浏览器 / SSR）时「检查更新」行不渲染。 */
  readonly updateBridge?: UpdateCheckBridge | null;
  /** 壳桥（ADR-0089）；缺省时「AI 协作」卡片不渲染。 */
  readonly aiBridge?: AiInstructionsBridge | null;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

export function SettingsPage(props: SettingsPageProps): ReactElement {
  const [editedName, setEditedName] = useState<string | null>(null);
  const [editedAuthor, setEditedAuthor] = useState<string | null>(null);
  const [editedBasePath, setEditedBasePath] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [failureKind, setFailureKind] = useState<ErrorKind | undefined>(undefined);

  const name = editedName ?? props.site.name;
  const author = editedAuthor ?? props.site.author;
  const basePath = editedBasePath ?? props.site.basePath;

  const trimmedName = name.trim();
  const trimmedAuthor = author.trim();
  const nameEmpty = trimmedName === '';
  const dirty =
    trimmedName !== props.site.name ||
    trimmedAuthor !== props.site.author ||
    basePath !== props.site.basePath;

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
            <Fact
              label={messages.settings.rows.preset}
              value={props.site.styleFamily?.id ?? props.site.preset ?? ''}
            />
          </dl>
          <p className="psb-hint">{messages.settings.readOnlyNote}</p>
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

        {props.client === undefined ? null : (
          <BlocksStyleCard
            client={props.client}
            site={props.site}
            {...(props.schemaVersion === undefined ? {} : { schemaVersion: props.schemaVersion })}
            {...(props.onMigrated === undefined ? {} : { onMigrated: props.onMigrated })}
          />
        )}

        {props.updateBridge === undefined || props.updateBridge === null ? null : (
          <CheckUpdateCard bridge={props.updateBridge} />
        )}

        {props.aiBridge === undefined || props.aiBridge === null ? null : (
          <AiInstructionsCard bridge={props.aiBridge} />
        )}
      </div>
    </div>
  );
}

/**
 * 「检查更新」行（ADR-0060）：地址输入（本地存储持久化）+ 手动检查按钮 + 行内
 * 结果。未配置地址按钮置灰并给说明；失败按形态查表给固定句子，不拼技术报错；
 * 只读提示半边——没有下载、没有安装，打开下载页也只是把清单里的地址交给壳开。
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
      <button
        type="button"
        className="psb-button psb-button--ghost"
        data-testid="settings-update-check"
        disabled={url.trim() === '' || checking}
        onClick={runCheck}
      >
        {checking ? text.updateChecking : text.updateCheck}
      </button>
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
                className="psb-button psb-button--ghost"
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
 * 「AI 协作」（ADR-0089）：主进程生成的本机说明（站点绝对目录 + 正式命令 + 冲突
 * 处置），一键复制给用户自己的 AI。绝对路径只在这份本机文本里，站点 Skill 不改。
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
        <>
          <pre className="psb-hint" data-testid="settings-ai-instructions">
            {instructions}
          </pre>
          <button
            type="button"
            className="psb-button psb-button--ghost"
            data-testid="settings-ai-copy"
            onClick={copy}
          >
            {text.aiCopy}
          </button>
          {copyState === 'idle' ? null : (
            <p
              className="psb-hint"
              role={copyState === 'failed' ? 'alert' : 'status'}
              data-testid="settings-ai-copy-result"
            >
              {copyState === 'copied' ? text.aiCopied : text.aiCopyFailed}
            </p>
          )}
        </>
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
