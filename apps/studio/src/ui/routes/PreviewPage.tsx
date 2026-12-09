/**
 * 发布与预览页面（阶段 U5 重构版）：
 * - 左侧全高预览台：无框 42px 顶栏（页面切换 + 语言标识 + 构建/刷新 + 桌面/平板/手机宽度 + 折叠发布步骤）+ 状态条 + 居中缩放设备预览框；
 * - 右侧固定宽度发布栏：三步分层（「1 检查 → 2 正式发布 → 3 检查并导出 ZIP」）+ 自托管近 K=3 线上版本列表与只读保护。
 *
 * 预览仍为临时构建（dist/.preview/，C-10），与正式产物严格隔离。
 */
import { useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { Badge, EmptyState, PreviewFrame } from '@psb/ui-kit';
import type { DeviceKind } from '@psb/ui-kit';

import { interpolate, messages, uiLanguage } from '../app/messages.js';
import type { BuildViewState } from '../data/build-events.js';
import type { StudioClient } from '../data/client.js';
import type { PageSummaryView, PreviewProbe } from '../data/types.js';
import { IconPanelRight } from '../features/library/u3-icons.js';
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
  /** 只读锁定状态（存在他人或会话 .lock 时禁写发布/回切）。 */
  readonly readOnly?: boolean;
  /** 项目页面清单（用于预览顶部页面切换下拉）。 */
  readonly pages?: readonly PageSummaryView[];
  /** 全站多语言页面地址映射（addresses[locale][pageId]）。 */
  readonly addresses?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** 当前项目本地目录路径（用于第 3 步输出路径回显）。 */
  readonly projectRoot?: string;
}

function previewPageCopy() {
  return uiLanguage() === 'en'
    ? {
        stageHeading: 'Site preview',
        pageSelectLabel: 'Preview page',
        deviceGroupLabel: 'Preview width',
        deviceTablet: 'Tablet',
        toggleRailClose: 'Collapse publish steps',
        toggleRailOpen: 'Expand publish steps',
        childSuffix: ' (subpage)',
      }
    : {
        stageHeading: '整站效果预览',
        pageSelectLabel: '选择预览页面',
        deviceGroupLabel: '预览宽度',
        deviceTablet: '平板',
        toggleRailClose: '折叠发布步骤',
        toggleRailOpen: '展开发布步骤',
        childSuffix: '（子页）',
      };
}

function DeviceDesktopIcon(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="15"
      stroke="currentColor"
      strokeWidth="1.4"
      viewBox="0 0 16 16"
      width="15"
    >
      <rect height="9" rx="1" width="13" x="1.5" y="2.5" />
      <path d="M5.5 13.5h5M8 11.5v2" />
    </svg>
  );
}

function DeviceTabletIcon(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="15"
      stroke="currentColor"
      strokeWidth="1.4"
      viewBox="0 0 16 16"
      width="15"
    >
      <rect height="12" rx="1.2" width="10" x="3" y="2" />
      <circle cx="8" cy="11.8" fill="currentColor" r="0.6" />
    </svg>
  );
}

function DeviceMobileIcon(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="15"
      stroke="currentColor"
      strokeWidth="1.4"
      viewBox="0 0 16 16"
      width="15"
    >
      <rect height="12" rx="1.2" width="7" x="4.5" y="2" />
      <path d="M7 12h2" />
    </svg>
  );
}

export function PreviewPage(props: PreviewPageProps): ReactElement {
  const copy = previewPageCopy();
  const [device, setDevice] = useState<DeviceKind>('desktop');
  const [railCollapsed, setRailCollapsed] = useState(false);

  const previewPages = useMemo(
    () => (props.pages ?? []).filter((page) => !page.withdrawn && page.kind !== 'detail-preset'),
    [props.pages],
  );
  const defaultPageId = useMemo(() => {
    if (props.currentPage !== undefined) {
      const matched = previewPages.find((page) => page.id === props.currentPage?.id);
      if (matched !== undefined) {
        return matched.id;
      }
    }
    const home = previewPages.find((page) => page.kind === 'home');
    return home?.id ?? previewPages[0]?.id ?? '';
  }, [previewPages, props.currentPage]);

  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const effectivePageId =
    selectedPageId !== null && previewPages.some((page) => page.id === selectedPageId)
      ? selectedPageId
      : defaultPageId;

  const buildId = props.build.status === 'done' ? props.build.buildId : null;
  const src = useMemo(() => {
    const selected = previewPages.find((page) => page.id === effectivePageId);
    const rawAddress =
      selected === undefined ? undefined : props.addresses?.[props.locale]?.[selected.id];
    const encodedLocale = encodeURIComponent(props.locale);
    const subPath =
      selected !== undefined &&
      selected.kind !== 'home' &&
      typeof rawAddress === 'string' &&
      rawAddress.trim().length > 0 &&
      rawAddress.trim() !== 'index'
        ? `${rawAddress
            .trim()
            .split('/')
            .filter((seg) => seg.length > 0)
            .map(encodeURIComponent)
            .join('/')}/`
        : '';
    const base = `/api/preview/${encodedLocale}/${subPath}`;
    return buildId === null ? base : `${base}?v=${encodeURIComponent(buildId)}`;
  }, [buildId, effectivePageId, previewPages, props.addresses, props.locale]);

  const running = props.build.status === 'running';
  const showPublishRail = props.client !== undefined && !railCollapsed;

  return (
    <div className="psb-preview-page" data-psb="preview-page">
      <div
        className="psb-preview-grid"
        data-psb="preview-grid"
        data-rail-collapsed={railCollapsed ? 'true' : 'false'}
      >
        <section
          aria-label={messages.preview.heading}
          className="psb-preview-stage"
          data-device={device}
        >
          <div className="psb-preview-subbar" data-psb="preview-subbar">
            <div className="psb-preview-subbar-left">
              <h1 className="psb-preview-heading">{copy.stageHeading}</h1>
              {previewPages.length > 0 ? (
                <select
                  aria-label={copy.pageSelectLabel}
                  className="psb-preview-page-select"
                  data-psb="preview-page-select"
                  onChange={(event) => {
                    setSelectedPageId(event.target.value);
                  }}
                  value={effectivePageId}
                >
                  {previewPages.map((page) => (
                    <option key={page.id} value={page.id}>
                      {page.title}
                      {page.parentId !== null ? copy.childSuffix : ''}
                    </option>
                  ))}
                </select>
              ) : null}
              <Badge tone="info">{props.locale}</Badge>
            </div>

            <div className="psb-preview-subbar-right">
              <button
                className="psb-button psb-button--primary psb-button--sm"
                data-psb="preview-build-btn"
                disabled={running}
                onClick={props.onBuild}
                type="button"
              >
                {props.build.status === 'running'
                  ? interpolate(messages.preview.buildRunning, {
                      phase: messages.preview.phaseLabels[props.build.phase],
                      done: props.build.done,
                      total: props.build.total,
                    })
                  : messages.preview.build}
              </button>
              <button
                className="psb-button psb-button--ghost psb-button--sm"
                data-psb="preview-refresh-btn"
                onClick={props.onRefresh}
                type="button"
              >
                {messages.preview.refresh}
              </button>

              <div
                aria-label={copy.deviceGroupLabel}
                className="psb-preview-device-group"
                role="group"
              >
                <button
                  aria-label={messages.preview.deviceDesktop}
                  aria-pressed={device === 'desktop'}
                  className="psb-preview-icon-btn"
                  data-psb="preview-device-desktop"
                  onClick={() => {
                    setDevice('desktop');
                  }}
                  title={messages.preview.deviceDesktop}
                  type="button"
                >
                  <DeviceDesktopIcon />
                </button>
                <button
                  aria-label={copy.deviceTablet}
                  aria-pressed={device === 'tablet'}
                  className="psb-preview-icon-btn"
                  data-psb="preview-device-tablet"
                  onClick={() => {
                    setDevice('tablet');
                  }}
                  title={copy.deviceTablet}
                  type="button"
                >
                  <DeviceTabletIcon />
                </button>
                <button
                  aria-label={messages.preview.deviceMobile}
                  aria-pressed={device === 'mobile'}
                  className="psb-preview-icon-btn"
                  data-psb="preview-device-mobile"
                  onClick={() => {
                    setDevice('mobile');
                  }}
                  title={messages.preview.deviceMobile}
                  type="button"
                >
                  <DeviceMobileIcon />
                </button>
              </div>

              {props.client === undefined ? null : (
                <button
                  aria-expanded={!railCollapsed}
                  aria-label={railCollapsed ? copy.toggleRailOpen : copy.toggleRailClose}
                  className="psb-preview-icon-btn"
                  data-psb="preview-toggle-rail"
                  onClick={() => {
                    setRailCollapsed((prev) => !prev);
                  }}
                  title={railCollapsed ? copy.toggleRailOpen : copy.toggleRailClose}
                  type="button"
                >
                  <IconPanelRight size={15} />
                </button>
              )}
            </div>
          </div>

          <p className="psb-preview-status" role="status">
            {statusText(props.probe, props.build)}
          </p>

          <div className="psb-preview-viewport">
            {props.probe.state === 'ready' ? (
              <PreviewFrame device={device} kind="preview" src={src} />
            ) : (
              <EmptyState
                description={messages.preview.pendingDescription}
                title={messages.preview.pendingTitle}
              />
            )}
          </div>
        </section>

        {showPublishRail && props.client !== undefined ? (
          <aside aria-label={messages.publish.heading} className="psb-preview-publish">
            <PublishPanel
              buildId={buildId}
              client={props.client}
              locale={props.locale}
              onBuild={props.onBuild}
              siteName={props.siteName}
              {...(props.readOnly === undefined ? {} : { readOnly: props.readOnly })}
              {...(props.projectRoot === undefined ? {} : { projectRoot: props.projectRoot })}
              {...(props.currentPage === undefined ? {} : { pageScope: props.currentPage })}
            />
          </aside>
        ) : null}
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
