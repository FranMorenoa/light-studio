/**
 * 预览：PreviewFrame 内嵌 `/api/preview/:locale/`，未就绪时显示占位与状态。
 * 预览是临时构建（dist/.preview/，C-10），与已发布产物分开。
 *
 * 构建进度来自 `/api/events` 的三帧事件（queued/precheck/write，ADR-0021 D-110），
 * 状态由 `data/build-events.ts` 的状态机算出；`preview.ready` 后 iframe 的 src
 * 带上 `?v=<buildId>`，浏览器不会拿旧缓存糊住新产物。
 */
import type { ReactElement } from 'react';
import { EmptyState, PreviewFrame, Toolbar } from '@psb/ui-kit';

import { interpolate, messages } from '../app/messages.js';
import { buttonStyle, headingStyle, pageStyle } from '../app/styles.js';
import type { BuildViewState } from '../data/build-events.js';
import type { StudioClient } from '../data/client.js';
import type { PreviewProbe } from '../data/types.js';
import { PublishPanel } from '../features/publish/PublishPanel.js';

export interface PreviewPageProps {
  readonly locale: string;
  readonly probe: PreviewProbe;
  readonly build: BuildViewState;
  readonly onBuild: () => void;
  readonly onRefresh: () => void;
  /** 发布面板走的数据入口（与页面同一条本机 HTTP；SSR/单测可传 mock）。 */
  readonly client?: StudioClient;
}

export function PreviewPage(props: PreviewPageProps): ReactElement {
  const buildId = props.build.status === 'done' ? props.build.buildId : null;
  const src =
    buildId === null
      ? `/api/preview/${props.locale}/`
      : `/api/preview/${props.locale}/?v=${encodeURIComponent(buildId)}`;
  const running = props.build.status === 'running';
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.nav.preview}</h2>
      <Toolbar>
        <button type="button" style={buttonStyle} disabled={running} onClick={props.onBuild}>
          {running ? messages.preview.buildRunning : messages.preview.build}
        </button>
        <button type="button" style={buttonStyle} onClick={props.onRefresh}>
          {messages.preview.refresh}
        </button>
      </Toolbar>
      <p role="status" style={{ color: 'var(--muted)' }}>
        {statusText(props.probe, props.build)}
      </p>
      {props.probe.state === 'ready' ? (
        <PreviewFrame src={src} kind="preview" />
      ) : (
        <EmptyState
          title={messages.preview.pendingTitle}
          description={messages.preview.pendingDescription}
        />
      )}
      {props.client === undefined ? null : <PublishPanel client={props.client} buildId={buildId} />}
    </div>
  );
}

function statusText(probe: PreviewProbe, build: BuildViewState): string {
  if (build.status === 'running') {
    return interpolate(messages.preview.buildRunning, {
      phase: messages.preview.phaseLabels[build.phase],
      done: build.done,
      total: build.total,
    });
  }
  if (build.status === 'failed') {
    return interpolate(messages.preview.buildFailedDetail, { kind: build.errorKind });
  }
  const base = probeText(probe);
  // 构建刚完成且探测也确认就绪：告诉用户不用再手点刷新。
  if (build.status === 'done' && probe.state === 'ready') {
    return `${base} ${messages.preview.buildReady}`;
  }
  return base;
}

function probeText(probe: PreviewProbe): string {
  switch (probe.state) {
    case 'ready':
      return messages.preview.statusReady;
    case 'missing':
      return messages.preview.statusMissing;
    case 'unreachable':
      return messages.preview.statusUnreachable;
    case 'unknown':
      return messages.preview.statusUnknown;
  }
}
