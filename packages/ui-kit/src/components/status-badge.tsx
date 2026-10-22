/**
 * StatusBadge——工作状态徽标。
 *
 * 只负责把状态渲染出来：`data-state` 是给样式与 e2e 的钩子；配色复用
 * Badge 的 `psb-badge` 视觉，按语义把状态映射到 tone。
 */
import type { ReactElement } from 'react';

import type { BadgeTone } from './badge.js';

export type StatusState = 'idle' | 'dirty' | 'saved' | 'checked' | 'fresh' | 'stale' | 'failed';

const TONES: Readonly<Record<StatusState, BadgeTone>> = {
  idle: 'neutral',
  dirty: 'warning',
  saved: 'success',
  checked: 'success',
  fresh: 'success',
  stale: 'warning',
  failed: 'danger',
};

export interface StatusBadgeProps {
  readonly state: StatusState;
  readonly label: string;
}

export function StatusBadge(props: StatusBadgeProps): ReactElement {
  return (
    <span
      className="psb-badge psb-status-badge"
      data-psb="status-badge"
      data-state={props.state}
      data-tone={TONES[props.state]}
    >
      {props.label}
    </span>
  );
}
