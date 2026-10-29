/**
 * 预览与发布：左侧预览台（工具条 + 设备切换 + iframe），右侧发布面板。
 *
 * 预览是临时构建（dist/.preview/，C-10），与已发布产物分开；构建进度来自
 * `/api/events` 的三帧事件（ADR-0021 D-110），状态由 `data/build-events.ts` 算出。
 * `preview.ready` 后 iframe 的 src 带上 `?v=<buildId>`，浏览器不会拿旧缓存糊住新产物。
 *
 * 布局按任务书 S5：1.6fr / minmax(320px, 1fr)；可用宽度不足时发布面板降为
 * 下方单列，不压预览（断点由 `.psb-page` 容器查询负责）。
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import {
  Badge,
  EmptyState,
  PageHeader,
  PreviewFrame,
  SegmentedControl,
  Toolbar,
} from '@psb/ui-kit';
import type { DeviceKind } from '@psb/ui-kit';

import { interpolate, messages } from '../app/messages.js';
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
  /** 站点名（发布确认框里写清「发的是哪个站」）。 */
  readonly siteName: string;
  /** 发布面板走的数据入口（与页面同一条本机 HTTP；单测传 tests 树的 client fixture）。 */
  readonly client?: StudioClient;
  /** 最近编辑的页面（S11「本页待处理」范围；undefined = 没有页面语境）。 */
  readonly currentPage?: Readonly<{ readonly id: string; readonly title: string }>;
}

type PreviewDevice = Extract<DeviceKind, 'desktop' | 'mobile'>;

export function PreviewPage(props: PreviewPageProps): ReactElement {
  const [device, setDevice] = useState<PreviewDevice>('desktop');
  const buildId = props.build.status === 'done' ? props.build.buildId : null;
  const src =
    buildId === null
      ? `/api/preview/${props.locale}/`
      : `/api/preview/${props.locale}/?v=${encodeURIComponent(buildId)}`;
  const running = props.build.status === 'running';
  return (
    <div className="psb-preview-page" data-psb="preview-page">
      <PageHeader
        title={messages.preview.heading}
        description={messages.preview.description}
        actions={<Badge tone="info">{props.locale}</Badge>}
      />
      <div className="psb-preview-grid" data-psb="preview-grid">
        <section
          aria-label={messages.preview.heading}
          className="psb-surface-card psb-preview-stage"
          data-device={device}
        >
          <Toolbar>
            <div className="psb-preview-toolbar">
              <div className="psb-preview-toolbar-actions">
                <button
                  className="psb-button psb-button--primary"
                  type="button"
                  disabled={running}
                  onClick={props.onBuild}
                >
                  {running ? messages.preview.buildRunning : messages.preview.build}
                </button>
                <button className="psb-button" type="button" onClick={props.onRefresh}>
                  {messages.preview.refresh}
                </button>
              </div>
              <SegmentedControl<PreviewDevice>
                label={messages.preview.device}
                value={device}
                options={[
                  { value: 'desktop', label: messages.preview.deviceDesktop },
                  { value: 'mobile', label: messages.preview.deviceMobile },
                ]}
                onChange={setDevice}
              />
            </div>
          </Toolbar>
          <p className="psb-preview-status" role="status">
            {statusText(props.probe, props.build)}
          </p>
          <div className="psb-preview-viewport">
            {props.probe.state === 'ready' ? (
              <PreviewFrame src={src} kind="preview" device={device} />
            ) : (
              <EmptyState
                title={messages.preview.pendingTitle}
                description={messages.preview.pendingDescription}
              />
            )}
          </div>
        </section>
        {props.client === undefined ? null : (
          <aside className="psb-preview-publish" aria-label={messages.publish.heading}>
            <PublishPanel
              client={props.client}
              buildId={buildId}
              siteName={props.siteName}
              locale={props.locale}
              onBuild={props.onBuild}
              {...(props.currentPage === undefined ? {} : { pageScope: props.currentPage })}
            />
          </aside>
        )}
      </div>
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
