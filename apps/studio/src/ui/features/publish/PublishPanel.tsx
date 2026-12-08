/**
 * 发布面板（B1 S5 + 阶段 6 自托管回切）：
 * 三步清晰层次：「1 检查 → 2 正式发布 → 3 检查并导出 ZIP」。
 *
 * 结构分两层：
 * - `PublishPanel`（容器）：持有 client 副作用与 RuntimeContext 判断（`server` 模式
 *   隐藏桌面文件夹显示按钮并挂载线上版本回切卡）；
 * - `PublishPanelView`（纯展示）：全部状态走 props，单测用 renderToStaticMarkup 直接驱动。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Badge, ConfirmDialog, InlineAlert, SurfaceCard, Toast } from '@psb/ui-kit';

import { interpolate, messages, uiLanguage } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import type { BuildEvent } from '../../data/build-events.js';
import { useRuntimeContext } from '../../data/runtime-context.js';
import type { PublishRecordPayload } from '../../data/types.js';
import {
  canPublish,
  diagnosticsForPage,
  failureText,
  filePathForTarget,
  initialPrecheck,
  initialPublishAction,
  initialRecord,
  initialRollbackState,
  precheckFromPayload,
  recordFromResult,
  reducePublishEvent,
  rollbackFailureText,
  rollbackStateFromResult,
  targetHash,
} from './publish-state.js';
import type {
  BlockingItem,
  PrecheckState,
  PublishActionState,
  RecordState,
  RollbackState,
} from './publish-state.js';
import {
  checkExportStateFromResult,
  exportStateFromResult,
  initialCheckExportState,
  initialExportState,
} from './export-state.js';
import type { CheckExportState, ExportState } from './export-state.js';

export interface PublishPanelProps {
  readonly client: StudioClient;
  /** 最近一次预览构建的 buildId（发布前状态；null = 还没构建过）。 */
  readonly buildId: string | null;
  /** 确认框里的站点名（来自 project.json）。 */
  readonly siteName: string;
  /** 输出语言，拼正式目录 `dist/<locale>/`。 */
  readonly locale: string;
  /** 预览构建入口（`dist-missing` 的行内提示用它给「先构建再导出」一条出路）。 */
  readonly onBuild: () => void;
  /** 最近编辑的页面（S11「本页待处理」范围；undefined = 没有页面语境）。 */
  readonly pageScope?: Readonly<{ readonly id: string; readonly title: string }>;
}

function publishStepText() {
  return uiLanguage() === 'en'
    ? {
        step1: '1. Pre-check',
        step2: '2. Publish Release',
        step3: '3. Verify & Export ZIP',
        rollbackActionLabel: messages.publish.rollbackButton,
        rollbackTargetLabel: 'Target release',
        rollbackPreviousDefault: 'Previous retained release',
        rollbackCurrentTag: 'Live',
      }
    : {
        step1: '1 检查',
        step2: '2 正式发布',
        step3: '3 检查并导出 ZIP',
        rollbackActionLabel: '切回上一发布版本',
        rollbackTargetLabel: '目标版本',
        rollbackPreviousDefault: '上一保留版本',
        rollbackCurrentTag: '当前线上',
      };
}

export function PublishPanel(props: PublishPanelProps): ReactElement {
  const client = props.client;
  const { runtimeMode } = useRuntimeContext();
  const isServer = runtimeMode === 'server';

  const [precheck, setPrecheck] = useState<PrecheckState>(initialPrecheck);
  const [action, setAction] = useState<PublishActionState>(initialPublishAction);
  const [record, setRecord] = useState<RecordState>(initialRecord);
  const task = useRef<{
    id: string | null;
    events: Exclude<BuildEvent, { type: 'preview.ready' }>[];
  } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [exportState, setExportState] = useState<ExportState>(initialExportState);
  const [exportToast, setExportToast] = useState<string | null>(null);
  const [checkExport, setCheckExport] = useState<CheckExportState>(initialCheckExportState);
  const [rollbackState, setRollbackState] = useState<RollbackState>(initialRollbackState);
  const [rollbackConfirmOpen, setRollbackConfirmOpen] = useState(false);
  const [selectedRollbackTarget, setSelectedRollbackTarget] = useState<string | undefined>(
    undefined,
  );

  const canReveal = !isServer && typeof window !== 'undefined' && window.psbDesktop !== undefined;

  const refreshRecord = useCallback((): void => {
    void client.publishRecord().then((result) => {
      setRecord(
        recordFromResult(
          result.ok
            ? { ok: true, value: result.value }
            : {
                ok: false,
                errorKind: result.errorKind,
                ...(result.precondition === undefined ? {} : { precondition: result.precondition }),
              },
        ),
      );
    });
  }, [client]);

  const refreshPrecheck = useCallback((): void => {
    void client.runCheck('publish').then((result) => {
      if (result.ok) {
        setPrecheck(precheckFromPayload(result.value));
      } else {
        setPrecheck({
          status: 'failed',
          errorKind: result.errorKind,
        });
      }
    });
  }, [client]);

  useEffect(() => {
    refreshPrecheck();
    refreshRecord();
  }, [refreshPrecheck, refreshRecord]);

  useEffect(() => {
    if (action.status !== 'done') {
      return;
    }
    refreshRecord();
    refreshPrecheck();
  }, [action.status, refreshPrecheck, refreshRecord]);

  const recheck = useCallback((): void => {
    if (precheck.status === 'loading' || action.status === 'running') {
      return;
    }
    setPrecheck({ status: 'loading' });
    setCopiedPath(null);
    refreshPrecheck();
  }, [action.status, precheck.status, refreshPrecheck]);

  const openConfirm = useCallback((): void => {
    if (!canPublish(precheck, action)) {
      return;
    }
    setConfirmOpen(true);
  }, [action, precheck]);

  const publish = useCallback((): void => {
    if (!canPublish(precheck, action)) {
      return;
    }
    setConfirmOpen(false);
    const started: NonNullable<typeof task.current> = { id: null, events: [] };
    task.current = started;
    const queued: PublishActionState = { status: 'running', phase: 'queued', done: 0, total: 1 };
    setAction(queued);
    void client
      .publish()
      .then((result) => {
        if (!result.ok) {
          task.current = null;
          setAction({
            status: 'failed',
            errorKind: result.errorKind,
            ...(result.precondition === undefined ? {} : { reason: result.precondition.reason }),
          });
          return;
        }
        const id = result.value.taskId;
        started.id = id;
        const buffered = started.events.splice(0);
        setAction(
          buffered.reduce<PublishActionState>(
            (state, event) => reducePublishEvent(state, id, event),
            queued,
          ),
        );
      })
      .catch(() => {
        task.current = null;
        setAction({ status: 'failed', errorKind: 'env' });
      });
  }, [action, client, precheck]);

  useEffect(
    () =>
      client.subscribe((event) => {
        if (event.type !== 'task.progress' && event.type !== 'task.done') {
          return;
        }
        const current = task.current;
        if (current === null) return;
        const id = current.id;
        if (id === null) current.events.push(event);
        else setAction((previous) => reducePublishEvent(previous, id, event));
      }),
    [client],
  );

  const openTarget = useCallback((kind: string, id: string): void => {
    const hash = targetHash(kind, id);
    if (hash !== null) {
      window.location.hash = hash;
    }
  }, []);

  const copyPath = useCallback((path: string): void => {
    const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (clipboard === undefined) {
      return;
    }
    void clipboard.writeText(path).then(
      () => {
        setCopiedPath(path);
      },
      () => undefined,
    );
  }, []);

  useEffect(() => {
    if (copiedPath === null) {
      return;
    }
    const timer = window.setTimeout(() => {
      setCopiedPath(null);
    }, 3000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [copiedPath]);

  const runExport = useCallback((): void => {
    if (exportState.status === 'running') {
      return;
    }
    setExportState({ status: 'running' });
    void client.exportZip().then((result) => {
      const next = exportStateFromResult(result);
      setExportState(next);
      if (next.status === 'done') {
        setExportToast(next.fileName);
      }
    });
  }, [client, exportState.status]);

  const runCheckExport = useCallback((): void => {
    if (checkExport.status === 'running') return;
    setCheckExport({ status: 'running' });
    void client.checkExportedSite().then((result) => {
      setCheckExport(checkExportStateFromResult(result));
    });
  }, [checkExport.status, client]);

  useEffect(() => {
    if (exportToast === null) {
      return;
    }
    const timer = window.setTimeout(() => {
      setExportToast(null);
    }, 3000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [exportToast]);

  const revealPath = useCallback((path: string): void => {
    void window.psbDesktop?.revealInFolder(path).catch(() => undefined);
  }, []);

  const openRollbackConfirm = useCallback(
    (targetPublishId?: string): void => {
      if (action.status === 'running' || rollbackState.status === 'running') {
        return;
      }
      setSelectedRollbackTarget(targetPublishId);
      setRollbackConfirmOpen(true);
    },
    [action.status, rollbackState.status],
  );

  const confirmRollback = useCallback((): void => {
    if (action.status === 'running' || rollbackState.status === 'running') {
      return;
    }
    setRollbackConfirmOpen(false);
    setRollbackState({ status: 'running' });
    const req =
      selectedRollbackTarget !== undefined ? { targetPublishId: selectedRollbackTarget } : {};
    void client
      .publishRollback(req)
      .then((result) => {
        const next = rollbackStateFromResult(result);
        setRollbackState(next);
        setSelectedRollbackTarget(undefined);
        if (next.status === 'done') {
          refreshRecord();
        }
      })
      .catch(() => {
        setRollbackState({ status: 'failed', errorKind: 'env' });
      });
  }, [action.status, client, refreshRecord, rollbackState.status, selectedRollbackTarget]);

  return (
    <PublishPanelView
      {...(props.pageScope === undefined ? {} : { pageScope: props.pageScope })}
      buildId={props.buildId}
      siteName={props.siteName}
      locale={props.locale}
      precheck={precheck}
      action={action}
      record={record}
      confirmOpen={confirmOpen}
      canReveal={canReveal}
      copiedPath={copiedPath}
      exportState={exportState}
      exportToast={exportToast}
      checkExport={checkExport}
      isServerMode={isServer}
      rollbackState={rollbackState}
      rollbackConfirmOpen={rollbackConfirmOpen}
      onCheckExport={runCheckExport}
      onOpenConfirm={openConfirm}
      onCancelConfirm={() => {
        setConfirmOpen(false);
      }}
      onConfirmPublish={publish}
      onRecheck={recheck}
      onExport={runExport}
      onBuild={props.onBuild}
      onOpenTarget={openTarget}
      onCopyPath={copyPath}
      onRevealPath={revealPath}
      onOpenRollbackConfirm={openRollbackConfirm}
      onCancelRollbackConfirm={() => {
        setRollbackConfirmOpen(false);
        setSelectedRollbackTarget(undefined);
      }}
      onConfirmRollback={confirmRollback}
    />
  );
}

export interface PublishPanelViewProps {
  /** 最近编辑的页面（S11「本页待处理」；undefined = 无页面语境不渲染该区）。 */
  readonly pageScope?: Readonly<{ readonly id: string; readonly title: string }>;
  readonly buildId: string | null;
  readonly siteName: string;
  readonly locale: string;
  readonly precheck: PrecheckState;
  readonly action: PublishActionState;
  readonly record: RecordState;
  readonly confirmOpen: boolean;
  readonly canReveal: boolean;
  readonly copiedPath: string | null;
  /** 「导出 zip」动作的状态（export-state.ts 五帧）。 */
  readonly exportState: ExportState;
  /** 导出成功的 toast 文件名；null = 不显示（3 秒自动消失，容器管理计时）。 */
  readonly exportToast: string | null;
  /** 「检查导出网站」的状态（与 zip 导出分开）。 */
  readonly checkExport: CheckExportState;
  /** 自托管服务端模式：隐藏桌面目录动作并渲染版本回切区。 */
  readonly isServerMode?: boolean;
  readonly rollbackState?: RollbackState;
  readonly rollbackConfirmOpen?: boolean;
  readonly onCheckExport: () => void;
  readonly onOpenConfirm: () => void;
  readonly onCancelConfirm: () => void;
  readonly onConfirmPublish: () => void;
  readonly onRecheck: () => void;
  readonly onExport: () => void;
  readonly onBuild: () => void;
  readonly onOpenTarget: (kind: string, id: string) => void;
  readonly onCopyPath: (path: string) => void;
  readonly onRevealPath: (path: string) => void;
  readonly onOpenRollbackConfirm?: (targetPublishId?: string) => void;
  readonly onCancelRollbackConfirm?: () => void;
  readonly onConfirmRollback?: () => void;
}

export function PublishPanelView(props: PublishPanelViewProps): ReactElement {
  const text = messages.publish;
  const exportText = messages.preview;
  const stepText = publishStepText();
  const running = props.action.status === 'running';
  const publishable = canPublish(props.precheck, props.action);
  const rollbackState = props.rollbackState ?? initialRollbackState;
  const rollbackRunning = rollbackState.status === 'running';

  return (
    <>
      <SurfaceCard title={text.heading} description={text.intro}>
        <div className="psb-publish-panel" data-psb="publish-panel">
          <div className="psb-publish-meta">
            <span>
              {text.latestBuild}：<code>{props.buildId ?? text.noBuild}</code>
            </span>
          </div>

          <section className="psb-publish-step" data-psb="publish-step-check">
            <div className="psb-publish-step-head">
              <h3 className="psb-publish-step-title">{stepText.step1}</h3>
              {running ? null : (
                <button
                  className="psb-button psb-button--subtle psb-button--sm"
                  data-testid="publish-recheck"
                  disabled={props.precheck.status === 'loading'}
                  onClick={props.onRecheck}
                  type="button"
                >
                  {text.recheck}
                </button>
              )}
            </div>

            <PrecheckBlock state={props.precheck} />

            {props.precheck.status === 'ready' && props.pageScope !== undefined
              ? (() => {
                  const scope = props.pageScope;
                  const pageItems = diagnosticsForPage(props.precheck.pending, scope.id);
                  if (pageItems.length === 0) {
                    return null;
                  }
                  return (
                    <div
                      className="psb-publish-page-pending"
                      data-testid="publish-page-pending"
                      role="status"
                    >
                      <p>
                        {interpolate(text.pagePendingHeading, {
                          title: scope.title,
                          count: pageItems.length,
                        })}
                      </p>
                      <ul className="psb-issue-list">
                        {pageItems.map((item, index) => (
                          <li key={`${item.code}:${String(index)}`}>
                            <code>{item.code}</code> <span>{item.message}</span>
                          </li>
                        ))}
                      </ul>
                      <a
                        className="psb-button psb-button--secondary psb-button--sm"
                        href={`#/pages/${scope.id}`}
                      >
                        {text.goCheckPage}
                      </a>
                    </div>
                  );
                })()
              : null}

            {props.precheck.status === 'ready' && props.precheck.blocking.length > 0 ? (
              <BlockingList
                items={props.precheck.blocking}
                canReveal={props.canReveal}
                onOpenTarget={props.onOpenTarget}
                onCopyPath={props.onCopyPath}
                onRevealPath={props.onRevealPath}
              />
            ) : null}
          </section>

          <section className="psb-publish-step" data-psb="publish-step-release">
            <div className="psb-publish-step-head">
              <h3 className="psb-publish-step-title">{stepText.step2}</h3>
            </div>

            <div className="psb-publish-actions">
              <button
                className="psb-button psb-button--primary"
                data-testid="publish-button"
                disabled={!publishable}
                onClick={props.onOpenConfirm}
                type="button"
              >
                {running ? text.publishing : text.publish}
              </button>
            </div>

            {running ? <PublishProgress action={props.action} /> : null}
            {props.action.status === 'done' ? <SuccessCard {...props} /> : null}
            {props.action.status === 'failed' ? (
              <div data-testid="publish-failure">
                <InlineAlert
                  tone="danger"
                  title={failureText(props.action.errorKind, props.action.reason)}
                />
              </div>
            ) : null}

            <RecordBlock state={props.record} hideFacts={props.action.status === 'done'} />

            {props.isServerMode === true ? (
              <RollbackPanel
                actionLabel={stepText.rollbackActionLabel}
                currentTag={stepText.rollbackCurrentTag}
                onOpenRollback={(targetId) => {
                  props.onOpenRollbackConfirm?.(targetId);
                }}
                publishRunning={running}
                record={props.record}
                rollback={rollbackState}
              />
            ) : null}
          </section>

          <section className="psb-publish-step" data-psb="publish-step-export">
            <div className="psb-publish-step-head">
              <h3 className="psb-publish-step-title">{stepText.step3}</h3>
            </div>

            <div className="psb-publish-actions">
              <button
                className="psb-button psb-button--secondary"
                data-testid="check-export-site"
                disabled={running || props.checkExport.status === 'running'}
                onClick={props.onCheckExport}
                type="button"
              >
                {props.checkExport.status === 'running' ? text.checkingExport : text.checkExport}
              </button>
              <button
                className="psb-button psb-button--secondary"
                data-psb="export-zip"
                data-testid="export-zip"
                disabled={running || props.exportState.status === 'running'}
                onClick={props.onExport}
                type="button"
              >
                {props.exportState.status === 'running'
                  ? exportText.exporting
                  : exportText.exportZip}
              </button>
            </div>

            <ExportResult
              state={props.exportState}
              canReveal={props.canReveal}
              onBuild={props.onBuild}
              onRevealPath={props.onRevealPath}
            />

            <CheckExportResult state={props.checkExport} onBuild={props.onBuild} />

            <section aria-label={text.nextHeading} className="psb-publish-next">
              <h3>{text.nextHeading}</h3>
              <ol>
                {text.nextItems.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </section>
          </section>
        </div>
      </SurfaceCard>

      <Toast
        message={
          props.copiedPath === null
            ? null
            : interpolate(text.copiedPath, { path: props.copiedPath })
        }
      />

      <Toast
        message={
          props.exportToast === null
            ? null
            : interpolate(exportText.exportDone, { file: props.exportToast })
        }
      />

      <ConfirmDialog
        open={props.confirmOpen}
        title={text.confirmTitle}
        message={text.confirmIntro}
        confirmLabel={text.confirmPublish}
        cancelLabel={text.confirmCancel}
        confirmDisabled={!publishable}
        onCancel={props.onCancelConfirm}
        onConfirm={props.onConfirmPublish}
      >
        <PublishConfirmContent
          siteName={props.siteName}
          locale={props.locale}
          record={props.record}
        />
      </ConfirmDialog>

      {props.isServerMode === true ? (
        <ConfirmDialog
          open={props.rollbackConfirmOpen === true}
          title={text.rollbackConfirmTitle}
          message={text.rollbackConfirmMessage}
          confirmLabel={text.rollbackConfirmYes}
          cancelLabel={text.rollbackCancel}
          pending={rollbackRunning}
          pendingLabel={text.rollbackRunning}
          onCancel={() => {
            props.onCancelRollbackConfirm?.();
          }}
          onConfirm={() => {
            props.onConfirmRollback?.();
          }}
        />
      ) : null}
    </>
  );
}

function RollbackPanel(props: {
  readonly record: RecordState;
  readonly rollback: RollbackState;
  readonly publishRunning: boolean;
  readonly actionLabel: string;
  readonly currentTag: string;
  readonly onOpenRollback: (targetPublishId?: string) => void;
}): ReactElement {
  const text = messages.publish;
  const rollbackRunning = props.rollback.status === 'running';
  const rollbackResult = props.rollback.status === 'done' ? props.rollback.result : null;
  const livePublishId =
    rollbackResult !== null
      ? rollbackResult.publishId
      : props.record.status === 'ready'
        ? props.record.record.publishId
        : null;
  const previousPublishId =
    rollbackResult !== null
      ? rollbackResult.previousPublishId
      : props.record.status === 'ready'
        ? props.record.record.previousPublishId
        : null;
  const publishedAt =
    rollbackResult !== null
      ? rollbackResult.rolledBackAt
      : props.record.status === 'ready'
        ? props.record.record.publishedAt
        : null;

  return (
    <div className="psb-publish-rollback" data-psb="publish-rollback-panel">
      <div className="psb-publish-rollback-head">
        <div>
          <h4 className="psb-publish-rollback-title">{text.rollbackHeading}</h4>
          <p className="psb-publish-note">{text.rollbackDescription}</p>
        </div>
        <button
          className="psb-button psb-button--secondary psb-button--sm"
          data-psb="publish-rollback-btn"
          data-testid="publish-rollback-btn"
          disabled={props.publishRunning || rollbackRunning}
          onClick={() => {
            props.onOpenRollback();
          }}
          type="button"
        >
          {rollbackRunning ? text.rollbackRunning : props.actionLabel}
        </button>
      </div>

      {livePublishId === null ? null : (
        <dl className="psb-publish-facts">
          <dt>{text.publishIdLabel}</dt>
          <dd>
            <code>{livePublishId}</code>
          </dd>
          {publishedAt === null ? null : (
            <>
              <dt>{text.publishedAtLabel}</dt>
              <dd>{publishedAt}</dd>
            </>
          )}
          <dt>{text.previousLabel}</dt>
          <dd>{previousPublishId ?? text.previousNone}</dd>
        </dl>
      )}

      {rollbackResult !== null ? (
        <div className="psb-publish-rollback-done" data-psb="publish-rollback-result" role="status">
          <InlineAlert tone="success">
            {interpolate(text.rollbackSuccess, { publishId: rollbackResult.publishId })}
          </InlineAlert>
          <p className="psb-publish-note" data-psb="publish-retained-releases">
            {interpolate(text.retainedReleases, {
              count: rollbackResult.retainedReleases.length,
            })}
          </p>
          {rollbackResult.retainedReleases.length > 0 ? (
            <ul className="psb-rollback-releases">
              {rollbackResult.retainedReleases.map((releaseId) => {
                const isLive = releaseId === rollbackResult.publishId;
                return (
                  <li className="psb-rollback-release-item" key={releaseId}>
                    <code>{releaseId}</code>
                    {isLive ? (
                      <Badge tone="gold">{props.currentTag}</Badge>
                    ) : (
                      <button
                        className="psb-button psb-button--subtle psb-button--sm"
                        data-psb="publish-rollback-target"
                        disabled={props.publishRunning || rollbackRunning}
                        onClick={() => {
                          props.onOpenRollback(releaseId);
                        }}
                        type="button"
                      >
                        {props.actionLabel}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

      {props.rollback.status === 'failed' ? (
        <div data-psb="publish-rollback-failure">
          <InlineAlert title={text.rollbackFailed} tone="danger">
            {rollbackFailureText(props.rollback.errorKind, props.rollback.reason)}
          </InlineAlert>
        </div>
      ) : null}
    </div>
  );
}

function ExportResult(props: {
  state: ExportState;
  canReveal: boolean;
  onBuild: () => void;
  onRevealPath: (path: string) => void;
}): ReactElement | null {
  const text = messages.preview;
  switch (props.state.status) {
    case 'idle':
    case 'running':
      return null;
    case 'dist-missing':
      return (
        <div className="psb-publish-export-issue" data-testid="export-dist-missing">
          <InlineAlert tone="warning">{text.exportNeedBuild}</InlineAlert>
          <button
            className="psb-button psb-button--secondary"
            onClick={props.onBuild}
            type="button"
          >
            {text.build}
          </button>
        </div>
      );
    case 'failed':
      return (
        <div data-testid="export-failure">
          <InlineAlert tone="danger">
            {failureText(props.state.errorKind, props.state.reason)}
          </InlineAlert>
        </div>
      );
    case 'done': {
      if (!props.canReveal) {
        return null;
      }
      const { outPath } = props.state;
      return (
        <div className="psb-publish-export" data-testid="export-success">
          <button
            className="psb-button psb-button--secondary"
            data-psb="export-reveal"
            onClick={() => {
              props.onRevealPath(outPath);
            }}
            type="button"
          >
            {messages.publish.revealFolder}
          </button>
        </div>
      );
    }
  }
}

/** 成品检查报告：哪份产物、哪些页面、哪页的哪个目标（ADR-0090）。 */
function CheckExportResult(props: {
  state: CheckExportState;
  onBuild: () => void;
}): ReactElement | null {
  const text = messages.publish;
  switch (props.state.status) {
    case 'idle':
    case 'running':
      return null;
    case 'dist-missing':
      return (
        <div className="psb-publish-export-issue" data-testid="check-export-need-build">
          <InlineAlert tone="warning">{text.checkExportNeedBuild}</InlineAlert>
          <button
            className="psb-button psb-button--secondary"
            onClick={props.onBuild}
            type="button"
          >
            {messages.preview.build}
          </button>
        </div>
      );
    case 'failed':
      return (
        <div data-testid="check-export-failure">
          <InlineAlert tone="danger">
            {failureText(props.state.errorKind, props.state.reason)}
          </InlineAlert>
        </div>
      );
    case 'done': {
      const { value } = props.state;
      return (
        <section className="psb-publish-export-check" data-testid="check-export-result">
          <h3>
            {value.status === 'ok'
              ? text.checkExportOk
              : value.status === 'stale' || value.status === 'incomplete'
                ? text.checkExportStale
                : interpolate(text.checkExportIssues, { count: String(value.counts.problems) })}
          </h3>
          {value.artifacts.map((artifact) => (
            <p key={artifact.dir}>
              {interpolate(text.checkExportArtifact, {
                dir: artifact.dir,
                build: artifact.buildId ?? text.noBuild,
              })}
            </p>
          ))}
          <p>
            {interpolate(text.checkExportPages, {
              count: String(value.counts.pages),
              refs: String(value.counts.checkedReferences),
              external: String(value.counts.externalSkipped),
              anchor: String(value.counts.anchorSkipped),
            })}
          </p>
          {value.findings.length === 0 ? null : (
            <ul>
              {value.findings.map((finding, index) => (
                <li key={`${finding.kind}-${finding.from}-${finding.target}-${index}`}>
                  {interpolate(text.checkExportFinding, {
                    kind: finding.kind,
                    from: finding.from,
                    target: finding.target,
                  })}
                  {finding.detail === undefined ? null : ` — ${finding.detail}`}
                </li>
              ))}
            </ul>
          )}
          {value.hint === undefined ? null : (
            <p>{interpolate(text.checkExportHint, { hint: value.hint })}</p>
          )}
        </section>
      );
    }
  }
}

function PrecheckBlock(props: { state: PrecheckState }): ReactElement {
  const text = messages.publish;
  switch (props.state.status) {
    case 'idle':
    case 'loading':
      return <InlineAlert tone="info">{text.precheckRunning}</InlineAlert>;
    case 'failed':
      return (
        <InlineAlert tone="danger">
          {interpolate(text.precheckFailed, { kind: props.state.errorKind })}
        </InlineAlert>
      );
    case 'ready':
      return (
        <div data-testid="publish-precheck">
          <InlineAlert tone={props.state.blocking.length > 0 ? 'danger' : 'success'}>
            {props.state.blocking.length > 0
              ? interpolate(text.precheckBlocked, {
                  errors: props.state.errors,
                  warnings: props.state.warnings,
                })
              : interpolate(text.precheckOk, { warnings: props.state.warnings })}
          </InlineAlert>
        </div>
      );
  }
}

function BlockingList(props: {
  items: readonly BlockingItem[];
  canReveal: boolean;
  onOpenTarget: (kind: string, id: string) => void;
  onCopyPath: (path: string) => void;
  onRevealPath: (path: string) => void;
}): ReactElement {
  const text = messages.publish;
  return (
    <div className="psb-publish-blockers">
      <p className="psb-publish-blockers-heading">
        {interpolate(text.blockingHeading, { count: props.items.length })}
      </p>
      <ul data-testid="publish-blocking-list">
        {props.items.map((item) => {
          const hash = targetHash(item.targetKind, item.targetId);
          const filePath = filePathForTarget(item.targetKind, item.targetId, item.evidencePath);
          return (
            <li className="psb-publish-blocker" key={`${item.code}:${item.target}`}>
              <div className="psb-publish-blocker-main">
                <code>{item.code}</code>
                <span className="psb-publish-blocker-target">{item.target}</span>
                <p>{item.message}</p>
              </div>
              <div className="psb-publish-blocker-actions">
                {hash === null ? null : (
                  <button
                    className="psb-button psb-button--secondary"
                    onClick={() => {
                      props.onOpenTarget(item.targetKind, item.targetId);
                    }}
                    type="button"
                  >
                    {text.openTarget}
                  </button>
                )}
                {filePath === null ? null : (
                  <>
                    <button
                      className="psb-button psb-button--secondary"
                      onClick={() => {
                        props.onCopyPath(filePath);
                      }}
                      type="button"
                    >
                      {text.copyPath}
                    </button>
                    {props.canReveal ? (
                      <button
                        className="psb-button psb-button--secondary"
                        onClick={() => {
                          props.onRevealPath(filePath);
                        }}
                        type="button"
                      >
                        {text.revealPath}
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PublishProgress(props: {
  action: Readonly<{ status: 'running'; phase: string; done: number; total: number }>;
}): ReactElement {
  const text = messages.publish;
  const { phase, done, total } = props.action;
  const label = (text.phaseLabels as Readonly<Record<string, string>>)[phase] ?? phase;
  return (
    <div className="psb-publish-progress" data-testid="publish-progress">
      <div className="psb-publish-progress-head">
        <span>{interpolate(text.publishing, { phase: label, done, total })}</span>
        <span>{total > 0 ? `${done}/${total}` : '—'}</span>
      </div>
      {total > 0 ? <progress max={total} value={done} /> : <progress />}
      <p>{text.runningHint}</p>
    </div>
  );
}

function SuccessCard(props: PublishPanelViewProps): ReactElement {
  const text = messages.publish;
  const output = `dist/${props.locale}/`;
  return (
    <div className="psb-publish-success" data-testid="publish-success">
      <div className="psb-publish-success-head">
        <Badge tone="success">{text.successTitle}</Badge>
        <p>{text.successHint}</p>
      </div>
      {props.record.status === 'ready' ? (
        <dl className="psb-publish-facts">
          <dt>{text.publishIdLabel}</dt>
          <dd>
            <code>{props.record.record.publishId}</code>
          </dd>
          <dt>{text.publishedAtLabel}</dt>
          <dd>{props.record.record.publishedAt}</dd>
          <dt>{text.previousLabel}</dt>
          <dd>{props.record.record.previousPublishId ?? text.previousNone}</dd>
          <dt>{text.confirmOutput}</dt>
          <dd>
            <code>{output}</code>
          </dd>
        </dl>
      ) : (
        <p>
          {text.confirmOutput}：<code>{output}</code>
        </p>
      )}
      {props.canReveal ? (
        <button
          className="psb-button psb-button--secondary"
          onClick={() => {
            props.onRevealPath(`dist/${props.locale}`);
          }}
          type="button"
        >
          {text.revealFolder}
        </button>
      ) : null}
    </div>
  );
}

function RecordBlock(props: { state: RecordState; hideFacts: boolean }): ReactElement | null {
  const text = messages.publish;
  switch (props.state.status) {
    case 'idle':
    case 'loading':
      return <p className="psb-publish-note">{text.recordLoading}</p>;
    case 'missing':
      return <p className="psb-publish-note">{text.recordNone}</p>;
    case 'failed':
      return (
        <p className="psb-publish-note" role="alert">
          {interpolate(text.recordFailed, { kind: props.state.errorKind })}
        </p>
      );
    case 'ready': {
      const record = props.state.record;
      const hasArchive = record.excluded.length > 0 || record.blocking.length > 0;
      if (props.hideFacts && !hasArchive) {
        return null;
      }
      return (
        <div className="psb-publish-record" data-testid="publish-record">
          {props.hideFacts ? null : (
            <>
              <h3>{text.recordHeading}</h3>
              <dl className="psb-publish-facts">
                <dt>{text.publishIdLabel}</dt>
                <dd>
                  <code>{record.publishId}</code>
                </dd>
                <dt>{text.buildIdLabel}</dt>
                <dd>
                  <code>{record.buildId}</code>
                </dd>
                <dt>{text.previousLabel}</dt>
                <dd>{record.previousPublishId ?? text.previousNone}</dd>
                <dt>{text.publishedAtLabel}</dt>
                <dd>{record.publishedAt}</dd>
              </dl>
            </>
          )}
          {record.excluded.length > 0 ? (
            <div>
              <p className="psb-publish-note">
                {interpolate(text.excludedHeading, { count: record.excluded.length })}
              </p>
              <ul data-testid="publish-excluded-list">
                {record.excluded.map((item) => (
                  <li key={`${item.kind}:${item.id}`}>
                    {item.kind}:{item.id}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {record.blocking.length > 0 ? (
            <div>
              <p className="psb-publish-note">
                {interpolate(text.blockingArchiveHeading, { count: record.blocking.length })}
              </p>
              <ul data-testid="publish-blocking-archive">
                {record.blocking.map((item) => (
                  <li key={`${item.target}:${item.pageId}`}>
                    <code>{item.code}</code> {item.target}:{item.pageId} →{' '}
                    {interpolate(
                      item.origin === 'rule' ? text.decisionRule : text.decisionExclude,
                      { decision: item.decision },
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      );
    }
  }
}

export interface PublishConfirmContentProps {
  readonly siteName: string;
  readonly locale: string;
  readonly record: RecordState;
}

/** 确认框正文：站点 / 输出目录 / 覆盖哪次发布 / 不可撤回（Portal 内容不进 SSR，单测直调）。 */
export function PublishConfirmContent(props: PublishConfirmContentProps): ReactElement {
  const text = messages.publish;
  const site = props.siteName.trim() === '' ? text.siteFallback : props.siteName;
  const previous =
    props.record.status === 'ready'
      ? `${props.record.record.publishId} · ${props.record.record.publishedAt}`
      : props.record.status === 'missing'
        ? text.confirmFirst
        : text.confirmUnknown;
  return (
    <div className="psb-publish-confirm">
      <dl className="psb-publish-facts">
        <dt>{text.confirmSite}</dt>
        <dd>{site}</dd>
        <dt>{text.confirmOutput}</dt>
        <dd>
          <code>{`dist/${props.locale}/`}</code>
        </dd>
        <dt>{text.confirmOverwrite}</dt>
        <dd>{previous}</dd>
      </dl>
      <InlineAlert tone="warning">{text.irreversible}</InlineAlert>
    </div>
  );
}

/** 供容器与测试复用的载荷形状（服务端 §10 投影的字段原样）。 */
export type { PublishRecordPayload };
