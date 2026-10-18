/**
 * EmptyState——空态占位：列表为空、未导入照片等场景的引导。
 *
 * `action` 是调用方放入的操作按钮（本包不提供按钮组件，避免造第二个行为层）。
 */
import type { ReactElement, ReactNode } from 'react';

export interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}

export function EmptyState(props: EmptyStateProps): ReactElement {
  return (
    <div className="psb-empty-state" data-psb="empty-state">
      <h2 className="psb-empty-state-title">{props.title}</h2>
      <p className="psb-empty-state-description">{props.description}</p>
      {props.action}
    </div>
  );
}
