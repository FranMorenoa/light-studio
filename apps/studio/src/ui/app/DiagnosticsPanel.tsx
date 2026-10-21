/**
 * 诊断抽屉内容与侧栏底部入口。
 *
 * 面板只渲染调用方拼好的 DiagnosisView（空 / 检查中两态在此切换）；入口是
 * 状态条上的「检查 · N」按钮，开合状态与焦点归还由 StudioApp / ui-kit Drawer 管。
 */
import type { ReactElement } from 'react';
import { DiagnosisList } from '@psb/ui-kit';
import type { DiagnosisView } from '@psb/ui-kit';

import { DIAGNOSTICS_DRAWER_ID } from './navigation.js';
import { interpolate, messages } from './messages.js';

const SEVERITIES = ['error', 'warning', 'info'] as const;

export interface DiagnosticsPanelProps {
  readonly items: readonly DiagnosisView[];
  readonly checking: boolean;
  readonly onRunCheck: () => void;
}

export function DiagnosticsPanel(props: DiagnosticsPanelProps): ReactElement {
  return (
    <section
      aria-label={messages.aside.heading}
      className="psb-drawer-panel"
      data-psb="diagnostics-panel"
    >
      <div>
        <button
          className="psb-button"
          data-psb="run-check"
          disabled={props.checking}
          onClick={props.onRunCheck}
          type="button"
        >
          {props.checking ? messages.aside.checking : messages.aside.runCheck}
        </button>
      </div>
      {props.items.length === 0 ? (
        <p className="psb-drawer-note">{messages.aside.empty}</p>
      ) : (
        <DiagnosisList items={props.items} />
      )}
    </section>
  );
}

export interface DiagnosticsTriggerProps {
  readonly items: readonly DiagnosisView[];
  readonly open: boolean;
  readonly onToggle: () => void;
}

/** 状态条入口：0 问题显示「检查 · 通过」，否则「检查 · N」+ 严重度圆点。 */
export function DiagnosticsTrigger(props: DiagnosticsTriggerProps): ReactElement {
  const counts: Record<(typeof SEVERITIES)[number], number> = {
    error: 0,
    warning: 0,
    info: 0,
  };
  for (const item of props.items) {
    counts[item.severity] += 1;
  }
  const total = props.items.length;
  const label =
    total === 0 ? messages.status.pass : interpolate(messages.status.count, { count: total });
  return (
    <button
      aria-controls={DIAGNOSTICS_DRAWER_ID}
      aria-expanded={props.open}
      className="psb-status-button"
      data-psb="drawer-trigger"
      onClick={props.onToggle}
      type="button"
    >
      <span>{label}</span>
      {total === 0 ? null : (
        <span aria-hidden="true" className="psb-status-dots">
          {SEVERITIES.filter((severity) => counts[severity] > 0).map((severity) => (
            <span className="psb-status-dot" data-severity={severity} key={severity} />
          ))}
        </span>
      )}
    </button>
  );
}
