/**
 * StatusBadge——工作状态徽标。
 *
 * 只负责把状态渲染出来：`data-state` 是给样式与 e2e 的钩子，配色按语义令牌
 * （dirty/stale 警示、saved/checked/fresh 通过、failed 危险）在 `ui-kit.css` 完成。
 */
import type { ReactElement } from 'react';

export type StatusState = 'idle' | 'dirty' | 'saved' | 'checked' | 'fresh' | 'stale' | 'failed';

export interface StatusBadgeProps {
  readonly state: StatusState;
  readonly label: string;
}

export function StatusBadge(props: StatusBadgeProps): ReactElement {
  return (
    <span className="psb-status-badge" data-psb="status-badge" data-state={props.state}>
      {props.label}
    </span>
  );
}
