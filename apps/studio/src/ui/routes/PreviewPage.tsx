/**
 * 预览：PreviewFrame 内嵌 `/api/preview/:locale/`，未就绪时显示占位与状态。
 * 预览是临时构建（dist/.preview/，C-10），与已发布产物分开；构建走
 * POST /api/build（异步任务），本波未接事件流，完成后点「刷新」重新探测。
 */
import type { ReactElement } from 'react';
import { EmptyState, PreviewFrame, Toolbar } from '@psb/ui-kit';

import { messages } from '../app/messages.js';
import { buttonStyle, headingStyle, pageStyle } from '../app/styles.js';
import type { PreviewProbe } from '../data/types.js';

export type BuildState = 'idle' | 'submitting' | 'submitted' | 'failed';

export interface PreviewPageProps {
  readonly locale: string;
  readonly probe: PreviewProbe;
  readonly buildState: BuildState;
  readonly onBuild: () => void;
  readonly onRefresh: () => void;
}

export function PreviewPage(props: PreviewPageProps): ReactElement {
  const src = `/api/preview/${props.locale}/`;
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.nav.preview}</h2>
      <Toolbar>
        <button
          type="button"
          style={buttonStyle}
          disabled={props.buildState === 'submitting'}
          onClick={props.onBuild}
        >
          {props.buildState === 'submitting'
            ? messages.preview.buildSubmitting
            : messages.preview.build}
        </button>
        <button type="button" style={buttonStyle} onClick={props.onRefresh}>
          {messages.preview.refresh}
        </button>
      </Toolbar>
      <p role="status" style={{ color: 'var(--muted)' }}>
        {statusText(props.probe)}
        {props.buildState === 'submitted' ? ` ${messages.preview.buildSubmitted}` : ''}
        {props.buildState === 'failed' ? ` ${messages.preview.buildFailed}` : ''}
      </p>
      {props.probe.state === 'ready' ? (
        <PreviewFrame src={src} kind="preview" />
      ) : (
        <EmptyState
          title={messages.preview.pendingTitle}
          description={messages.preview.pendingDescription}
        />
      )}
    </div>
  );
}

function statusText(probe: PreviewProbe): string {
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
