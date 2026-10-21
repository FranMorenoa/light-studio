/**
 * Badge——类型 / 状态的通用徽标。
 *
 * 视觉变体走 `data-tone`，语义状态到 tone 的映射留给 StatusBadge 等调用方；
 * 本组件不做业务判断，也不内置图标。
 */
import type { ReactElement, ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'gold' | 'success' | 'warning' | 'danger' | 'info';

export interface BadgeProps {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
}

export function Badge(props: BadgeProps): ReactElement {
  return (
    <span className="psb-badge" data-psb="badge" data-tone={props.tone ?? 'neutral'}>
      {props.children}
    </span>
  );
}
