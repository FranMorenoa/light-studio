/**
 * `#/ai`「AI 建站助手」页面（ADR-0103 / D-304）。
 *
 * 面向普通摄影师的零门槛连接向导：
 * 1. 顶部实时站点摘要 + 三步简明指引；
 * 2. AI 客户端选择（Claude Desktop / Cursor / Windsurf / Codex CLI / 通用 JSON）、
 *    一键复制配置、及桌面端带 `.bak` 自动备份的安全一键写入；
 * 3. 6 张动态绑定当前站点数据的「点一下即复制」摄影师心愿卡片。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';

import { interpolate, useUiLanguage } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import { useRuntimeContext } from '../../data/runtime-context.js';
import type { McpApplyPayload, McpClientId, McpPresetsPayload } from '../../data/types.js';
import { getAiHubCopy, type AiHubClientTabId, type AiHubSiteContext } from './ai-hub-copy.js';

export interface AiHubPageProps {
  readonly client: StudioClient;
  readonly siteContext: AiHubSiteContext;
}

const CLIENT_TABS: readonly AiHubClientTabId[] = [
  'claude-desktop',
  'cursor',
  'windsurf',
  'codex',
  'generic',
];

type ApplyState =
  | Readonly<{ kind: 'idle' }>
  | Readonly<{ kind: 'applying'; clientId: McpClientId }>
  | Readonly<{ kind: 'success'; clientId: McpClientId; payload: McpApplyPayload }>
  | Readonly<{ kind: 'error'; clientId: McpClientId; message: string }>;

async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 回落到临时文本域复制。
    }
  }
  if (typeof document === 'undefined') {
    return false;
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'true');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    area.style.pointerEvents = 'none';
    document.body.appendChild(area);
    area.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function AiHubPage(props: AiHubPageProps): ReactElement {
  const uiLang = useUiLanguage();
  const copy = useMemo(() => getAiHubCopy(uiLang), [uiLang]);
  const runtime = useRuntimeContext();

  const [activeTab, setActiveTab] = useState<AiHubClientTabId>('claude-desktop');
  const [presetsState, setPresetsState] = useState<
    | Readonly<{ status: 'loading' }>
    | Readonly<{ status: 'error' }>
    | Readonly<{ status: 'ready'; data: McpPresetsPayload }>
  >({ status: 'loading' });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyErrorId, setCopyErrorId] = useState<string | null>(null);
  const [applyState, setApplyState] = useState<ApplyState>({ kind: 'idle' });
  const [reloadSeq, setReloadSeq] = useState(0);

  const reloadPresets = useCallback((): void => {
    setPresetsState({ status: 'loading' });
    setReloadSeq((seq) => seq + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    void props.client.mcpPresets().then((result) => {
      if (!alive) {
        return;
      }
      if (result.ok) {
        setPresetsState({ status: 'ready', data: result.value });
      } else {
        setPresetsState({ status: 'error' });
      }
    });
    return () => {
      alive = false;
    };
  }, [props.client, props.siteContext.projectRoot, reloadSeq]);

  useEffect(() => {
    if (copiedId === null && copyErrorId === null) {
      return undefined;
    }
    const timer = setTimeout(() => {
      setCopiedId(null);
      setCopyErrorId(null);
    }, 2200);
    return () => {
      clearTimeout(timer);
    };
  }, [copiedId, copyErrorId]);

  const handleCopy = useCallback(async (id: string, text: string): Promise<void> => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopyErrorId(null);
      setCopiedId(id);
    } else {
      setCopiedId(null);
      setCopyErrorId(id);
    }
  }, []);

  const handleApply = useCallback(
    async (clientId: McpClientId): Promise<void> => {
      setApplyState({ kind: 'applying', clientId });
      const result = await props.client.mcpApply(clientId);
      if (result.ok) {
        setApplyState({ kind: 'success', clientId, payload: result.value });
        setReloadSeq((seq) => seq + 1);
        return;
      }
      const reason = result.precondition?.reason ?? result.reason;
      const message =
        reason === 'invalid-config-json' || reason === 'invalid-config-toml'
          ? copy.applyInvalidFileError
          : reason === 'desktop-only'
            ? copy.applyDesktopOnlyError
            : copy.applyGenericError;
      setApplyState({ kind: 'error', clientId, message });
    },
    [copy, props.client],
  );

  const isServerMode =
    runtime.runtimeMode === 'server' ||
    (presetsState.status === 'ready' && presetsState.data.runtimeMode === 'server');

  const activeClientPreset =
    presetsState.status === 'ready' && activeTab !== 'generic'
      ? presetsState.data.clients.find((item) => item.id === activeTab)
      : undefined;

  const activeSnippet =
    presetsState.status === 'ready'
      ? activeTab === 'generic'
        ? presetsState.data.genericJson
        : (activeClientPreset?.snippet ?? presetsState.data.genericJson)
      : '';

  const wishes = useMemo(() => copy.buildWishes(props.siteContext), [copy, props.siteContext]);

  const statsText = interpolate(copy.siteStatsTemplate, {
    siteName: props.siteContext.siteName,
    assets: props.siteContext.assetCount,
    works: props.siteContext.workCount,
    pages: props.siteContext.pageCount,
  });

  return (
    <div className="psb-ai-hub" data-psb="ai-hub-page">
      <header className="psb-ai-header">
        <div className="psb-ai-header-main">
          <h1 className="psb-ai-title">{copy.pageTitle}</h1>
          <p className="psb-ai-subtitle">{copy.pageSubtitle}</p>
        </div>
        <div className="psb-ai-site-pill" data-psb="ai-hub-site-stats">
          <span className="status-dot" aria-hidden="true" />
          <span>{statsText}</span>
        </div>
      </header>

      <section aria-label={copy.stepsTitle} className="psb-ai-steps" data-psb="ai-hub-steps">
        {copy.steps.map((step) => (
          <article className="psb-ai-step-card" key={step.num}>
            <span aria-hidden="true" className="psb-ai-step-num">
              {step.num}
            </span>
            <div className="psb-ai-step-body">
              <h2 className="psb-ai-step-title">{step.title}</h2>
              <p className="psb-ai-step-desc">{step.desc}</p>
            </div>
          </article>
        ))}
      </section>

      <section className="psb-ai-section" data-psb="ai-hub-connect">
        <div className="psb-ai-section-head">
          <div>
            <h2 className="psb-ai-section-title">{copy.connectTitle}</h2>
            <p className="psb-ai-section-sub">{copy.connectSubtitle}</p>
          </div>
        </div>

        {isServerMode ? (
          <div className="psb-ai-notice" data-psb="ai-hub-server-notice" role="status">
            <strong>{copy.serverModeNoticeTitle}</strong>
            <p>{copy.serverModeNoticeBody}</p>
          </div>
        ) : null}

        <div aria-label={copy.connectTitle} className="psb-ai-tabs" role="tablist">
          {CLIENT_TABS.map((tabId) => {
            const selected = activeTab === tabId;
            return (
              <button
                aria-selected={selected}
                className={selected ? 'psb-ai-tab psb-ai-tab--active' : 'psb-ai-tab'}
                data-psb={`ai-tab-${tabId}`}
                key={tabId}
                onClick={() => {
                  setActiveTab(tabId);
                }}
                role="tab"
                type="button"
              >
                {copy.clientLabels[tabId]}
              </button>
            );
          })}
        </div>

        <div className="psb-ai-panel" data-psb="ai-hub-client-panel" role="tabpanel">
          <p className="psb-ai-client-note">{copy.clientNotes[activeTab]}</p>

          {presetsState.status === 'loading' ? (
            <p className="psb-ai-loading">{copy.loadingPresets}</p>
          ) : presetsState.status === 'error' ? (
            <div className="psb-ai-error-box" role="alert">
              <span>{copy.loadPresetsFailed}</span>
              <button className="btn btn-sm" onClick={reloadPresets} type="button">
                {copy.retryBtn}
              </button>
            </div>
          ) : (
            <>
              {activeTab !== 'generic' && activeClientPreset !== undefined ? (
                <div className="psb-ai-meta-row">
                  <div className="psb-ai-meta-path">
                    <span className="psb-ai-meta-label">{copy.configPathLabel}</span>
                    <code className="psb-ai-path-code" data-psb="ai-config-path">
                      {activeClientPreset.configPath ?? '—'}
                    </code>
                  </div>
                  <span
                    className={
                      activeClientPreset.exists === true
                        ? 'psb-ai-badge psb-ai-badge--ok'
                        : 'psb-ai-badge'
                    }
                    data-psb="ai-config-status"
                  >
                    {activeClientPreset.configPath === null
                      ? copy.configStatusServer
                      : activeClientPreset.exists === true
                        ? copy.configStatusFound
                        : copy.configStatusNew}
                  </span>
                </div>
              ) : (
                <p className="psb-ai-generic-hint">{copy.genericHint}</p>
              )}

              <div className="psb-ai-actions">
                {activeTab !== 'generic' && !isServerMode && presetsState.data.canAutoApply ? (
                  <button
                    className="btn btn-primary"
                    data-psb="ai-auto-apply-btn"
                    disabled={applyState.kind === 'applying'}
                    onClick={() => {
                      void handleApply(activeTab);
                    }}
                    type="button"
                  >
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="14"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      viewBox="0 0 16 16"
                      width="14"
                    >
                      <path d="M8 2.5v7M5 6.8 8 9.8l3-3M2.5 11.5v1.8a.7.7 0 0 0 .7.7h9.6a.7.7 0 0 0 .7-.7v-1.8" />
                    </svg>
                    <span>
                      {applyState.kind === 'applying' && applyState.clientId === activeTab
                        ? copy.autoApplyingBtn
                        : copy.autoApplyBtn}
                    </span>
                  </button>
                ) : null}

                <button
                  className="btn"
                  data-psb="ai-copy-config-btn"
                  onClick={() => {
                    void handleCopy(`config:${activeTab}`, activeSnippet);
                  }}
                  type="button"
                >
                  <svg
                    aria-hidden="true"
                    fill="none"
                    height="14"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    viewBox="0 0 16 16"
                    width="14"
                  >
                    <rect x="5" y="5" width="8.5" height="8.5" rx="1.4" />
                    <path d="M3 10.5H2.8A1.3 1.3 0 0 1 1.5 9.2V2.8A1.3 1.3 0 0 1 2.8 1.5h6.4a1.3 1.3 0 0 1 1.3 1.3V3" />
                  </svg>
                  <span>
                    {copiedId === `config:${activeTab}` ? copy.copiedBtn : copy.copyConfigBtn}
                  </span>
                </button>
              </div>

              {copyErrorId === `config:${activeTab}` ? (
                <p className="psb-ai-feedback psb-ai-feedback--warn" role="status">
                  {copy.copyFailedHint}
                </p>
              ) : null}

              {applyState.kind === 'success' && applyState.clientId === activeTab ? (
                <div
                  className="psb-ai-feedback psb-ai-feedback--ok"
                  data-psb="ai-apply-feedback"
                  role="status"
                >
                  <p className="psb-ai-feedback-title">
                    {applyState.payload.createdNew
                      ? copy.applySuccessCreated
                      : copy.applySuccessUpdated}
                  </p>
                  <p className="psb-ai-feedback-detail">{applyState.payload.configPath}</p>
                  {applyState.payload.backupPath !== null ? (
                    <p className="psb-ai-feedback-detail">
                      {copy.applyBackupLabel} <code>{applyState.payload.backupPath}</code>
                    </p>
                  ) : null}
                  <p className="psb-ai-feedback-tip">{copy.applyRestartTip}</p>
                </div>
              ) : null}

              {applyState.kind === 'error' && applyState.clientId === activeTab ? (
                <div
                  className="psb-ai-feedback psb-ai-feedback--error"
                  data-psb="ai-apply-error"
                  role="alert"
                >
                  {applyState.message}
                </div>
              ) : null}

              <pre className="psb-ai-code-block" data-psb="ai-config-snippet">
                <code>{activeSnippet}</code>
              </pre>
            </>
          )}
        </div>
      </section>

      <section className="psb-ai-section" data-psb="ai-hub-wishes">
        <div className="psb-ai-section-head">
          <div>
            <h2 className="psb-ai-section-title">{copy.wishesTitle}</h2>
            <p className="psb-ai-section-sub">{copy.wishesSubtitle}</p>
          </div>
        </div>

        <div className="psb-ai-wishes-grid">
          {wishes.map((wish) => {
            const key = `wish:${wish.id}`;
            const isCopied = copiedId === key;
            return (
              <article
                className="psb-ai-wish-card"
                data-psb={`ai-wish-card-${wish.id}`}
                key={wish.id}
              >
                <div className="psb-ai-wish-head">
                  <h3 className="psb-ai-wish-title">{wish.title}</h3>
                  <p className="psb-ai-wish-summary">{wish.summary}</p>
                </div>
                <pre className="psb-ai-wish-prompt">
                  <code>{wish.prompt}</code>
                </pre>
                <div className="psb-ai-wish-foot">
                  <button
                    className={isCopied ? 'btn btn-sm btn-primary' : 'btn btn-sm'}
                    data-psb={`ai-wish-copy-${wish.id}`}
                    onClick={() => {
                      void handleCopy(key, wish.prompt);
                    }}
                    type="button"
                  >
                    <svg
                      aria-hidden="true"
                      fill="none"
                      height="13"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      viewBox="0 0 16 16"
                      width="13"
                    >
                      <rect x="5" y="5" width="8.5" height="8.5" rx="1.4" />
                      <path d="M3 10.5H2.8A1.3 1.3 0 0 1 1.5 9.2V2.8A1.3 1.3 0 0 1 2.8 1.5h6.4a1.3 1.3 0 0 1 1.3 1.3V3" />
                    </svg>
                    <span>{isCopied ? copy.copiedBtn : copy.copyWishBtn}</span>
                  </button>
                  {copyErrorId === key ? (
                    <span className="psb-ai-wish-copy-warn" role="status">
                      {copy.copyFailedHint}
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
