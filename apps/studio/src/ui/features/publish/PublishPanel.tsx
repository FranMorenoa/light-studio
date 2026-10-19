/**
 * 发布面板（Wave 5 S3）：挂在预览页底部，回答「现在能不能发、发了没有、上次发的
 * 是什么」三个问题。
 *
 * 结构分两层（与 LibraryPage 同款）：
 * - `PublishPanel`（容器）：持有 client 副作用——挂载时拉发布级检查与发布记录、
 *   点发布时提交任务、订阅 SSE 按 taskId 认领进度。事件形状与 build 共用
 *   （studio-http.md §4），按 taskId 过滤的状态机在 `publish-state.ts`。
 * - `PublishPanelView`（纯展示）：全部状态走 props，单测用 renderToStaticMarkup
 *   直接驱动三态（成功 / 阻塞 / 清单不一致），不碰网络。
 *
 * 阻塞项只列 `{ code, target }`（不拼句子）；诊断文案按 code 查表归右栏诊断面板，
 * 本面板不翻译诊断（红线 3）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Toolbar } from '@psb/ui-kit';

import { interpolate, messages } from '../../app/messages.js';
import {
  buttonStyle,
  definitionListStyle,
  headingStyle,
  mutedStyle,
  stackStyle,
} from '../../app/styles.js';
import type { StudioClient } from '../../data/client.js';
import type { PublishRecordPayload } from '../../data/types.js';
import {
  canStartPublish,
  failureText,
  initialPrecheck,
  initialPublishAction,
  initialRecord,
  precheckFromPayload,
  recordFromResult,
  reducePublishEvent,
} from './publish-state.js';
import type { PrecheckState, PublishActionState, RecordState } from './publish-state.js';

export interface PublishPanelProps {
  readonly client: StudioClient;
  /** 最近一次预览构建的 buildId（发布前状态；null = 还没构建过）。 */
  readonly buildId: string | null;
}

export function PublishPanel(props: PublishPanelProps): ReactElement {
  const client = props.client;
  const [precheck, setPrecheck] = useState<PrecheckState>(initialPrecheck);
  const [action, setAction] = useState<PublishActionState>(initialPublishAction);
  const [record, setRecord] = useState<RecordState>(initialRecord);
  const [taskId, setTaskId] = useState<string | null>(null);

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
    // 不在这里同步置 loading：effect 里的同步 setState 会触发级联重渲（lint 红线）；
    // initialPrecheck 与 loading 渲染同一段文案，挂载间隙用户看到的语义一致。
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
    // 发布成功后记录与发布级检查都变了：各拉一遍，面板展示的就是本次的结果。
    refreshRecord();
    refreshPrecheck();
  }, [action.status, refreshPrecheck, refreshRecord]);

  const publish = useCallback((): void => {
    if (!canStartPublish(action)) {
      return;
    }
    void client.publish().then((result) => {
      if (!result.ok) {
        setAction({
          status: 'failed',
          errorKind: result.errorKind,
          ...(result.precondition === undefined ? {} : { reason: result.precondition.reason }),
        });
        return;
      }
      setTaskId(result.value.taskId);
      setAction({ status: 'running', phase: 'queued', done: 0, total: 1 });
    });
  }, [action, client]);

  useEffect(
    () =>
      client.subscribe((event) => {
        if (event.type !== 'task.progress' && event.type !== 'task.done') {
          return;
        }
        const current = taskId;
        if (current === null) {
          return;
        }
        setAction((previous) => reducePublishEvent(previous, current, event));
      }),
    [client, taskId],
  );

  return (
    <PublishPanelView
      buildId={props.buildId}
      precheck={precheck}
      action={action}
      record={record}
      onPublish={publish}
    />
  );
}

export interface PublishPanelViewProps {
  readonly buildId: string | null;
  readonly precheck: PrecheckState;
  readonly action: PublishActionState;
  readonly record: RecordState;
  readonly onPublish: () => void;
}

export function PublishPanelView(props: PublishPanelViewProps): ReactElement {
  const text = messages.publish;
  const running = props.action.status === 'running';
  return (
    <section aria-label={text.heading} style={stackStyle}>
      <h3 style={{ ...headingStyle, margin: 0 }}>{text.heading}</h3>
      <p style={mutedStyle}>{text.intro}</p>

      <dl style={definitionListStyle}>
        <dt>{text.latestBuild}</dt>
        <dd>{props.buildId ?? text.noBuild}</dd>
      </dl>

      <PrecheckBlock state={props.precheck} />
      {props.precheck.status === 'ready' && props.precheck.blocking.length > 0 ? (
        <div>
          <p style={{ ...mutedStyle, marginBottom: 0 }}>
            {interpolate(text.blockingHeading, { count: props.precheck.blocking.length })}
          </p>
          <ul data-testid="publish-blocking-list">
            {props.precheck.blocking.map((item) => (
              <li key={`${item.code}:${item.target}`}>
                <code>{item.code}</code> {item.target}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <Toolbar>
        <button
          type="button"
          style={buttonStyle}
          disabled={running}
          onClick={props.onPublish}
          data-testid="publish-button"
        >
          {running ? text.publishing : text.publish}
        </button>
        <span role="status">{actionStatusText(props.action)}</span>
      </Toolbar>

      <RecordBlock state={props.record} />
    </section>
  );
}

function actionStatusText(action: PublishActionState): string {
  const text = messages.publish;
  switch (action.status) {
    case 'idle':
      return '';
    case 'running':
      return interpolate(text.publishing, {
        phase: text.phaseLabels[action.phase],
        done: action.done,
        total: action.total,
      });
    case 'done':
      return text.doneMessage;
    case 'failed':
      return failureText(action.errorKind, action.reason);
  }
}

function PrecheckBlock(props: { state: PrecheckState }): ReactElement | null {
  const text = messages.publish;
  switch (props.state.status) {
    case 'idle':
    case 'loading':
      return <p style={mutedStyle}>{text.precheckRunning}</p>;
    case 'failed':
      return (
        <p role="alert" style={mutedStyle}>
          {interpolate(text.precheckFailed, { kind: props.state.errorKind })}
        </p>
      );
    case 'ready':
      return (
        <p style={mutedStyle} data-testid="publish-precheck">
          {props.state.blocking.length > 0
            ? interpolate(text.precheckBlocked, {
                errors: props.state.errors,
                warnings: props.state.warnings,
              })
            : interpolate(text.precheckOk, { warnings: props.state.warnings })}
        </p>
      );
  }
}

function RecordBlock(props: { state: RecordState }): ReactElement | null {
  const text = messages.publish;
  switch (props.state.status) {
    case 'idle':
    case 'loading':
      return <p style={mutedStyle}>{text.recordLoading}</p>;
    case 'missing':
      return <p style={mutedStyle}>{text.recordNone}</p>;
    case 'failed':
      return (
        <p role="alert" style={mutedStyle}>
          {interpolate(text.recordFailed, { kind: props.state.errorKind })}
        </p>
      );
    case 'ready': {
      const record = props.state.record;
      return (
        <div data-testid="publish-record">
          <dl style={definitionListStyle}>
            <dt>{text.publishIdLabel}</dt>
            <dd>{record.publishId}</dd>
            <dt>{text.buildIdLabel}</dt>
            <dd>{record.buildId}</dd>
            <dt>{text.previousLabel}</dt>
            <dd>{record.previousPublishId ?? text.previousNone}</dd>
            <dt>{text.publishedAtLabel}</dt>
            <dd>{record.publishedAt}</dd>
          </dl>
          {record.excluded.length > 0 ? (
            <div>
              <p style={{ ...mutedStyle, marginBottom: 0 }}>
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
              <p style={{ ...mutedStyle, marginBottom: 0 }}>
                {interpolate(text.blockingArchiveHeading, { count: record.blocking.length })}
              </p>
              <ul data-testid="publish-blocking-archive">
                {record.blocking.map((item) => (
                  <li key={`${item.target}:${item.pageId}`}>
                    <code>{item.code}</code> {item.target}:{item.pageId} →{' '}
                    {interpolate(text.decisionExclude, {
                      decision: item.decision,
                    })}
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

/** 供容器与测试复用的载荷形状（服务端 §10 投影的字段原样）。 */
export type { PublishRecordPayload };
