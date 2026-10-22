/**
 * SurfaceCard——工作台表面卡片：标题 / 描述 / 动作、内容、页脚。
 *
 * `flush` 让内容贴边，用于内部自带内边距的表格或图片网格；
 * 卡片只提供表面与分区，不承担折叠、拖拽等行为。
 */
import type { ReactElement, ReactNode } from 'react';

export interface SurfaceCardProps {
  readonly title?: string;
  readonly description?: string;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly flush?: boolean;
}

export function SurfaceCard(props: SurfaceCardProps): ReactElement {
  const hasHeader =
    props.title !== undefined || props.description !== undefined || props.actions !== undefined;
  return (
    <section
      className="psb-surface-card"
      data-flush={props.flush === true ? 'true' : undefined}
      data-psb="surface-card"
    >
      {hasHeader ? (
        <header className="psb-surface-card-header" data-psb="surface-card-header">
          <div className="psb-surface-card-heading">
            {props.title === undefined ? null : (
              <h2 className="psb-surface-card-title" data-psb="surface-card-title">
                {props.title}
              </h2>
            )}
            {props.description === undefined ? null : (
              <p className="psb-surface-card-description">{props.description}</p>
            )}
          </div>
          {props.actions === undefined ? null : (
            <div className="psb-surface-card-actions" data-psb="surface-card-actions">
              {props.actions}
            </div>
          )}
        </header>
      ) : null}
      <div className="psb-surface-card-body" data-psb="surface-card-body">
        {props.children}
      </div>
      {props.footer === undefined ? null : (
        <footer className="psb-surface-card-footer" data-psb="surface-card-footer">
          {props.footer}
        </footer>
      )}
    </section>
  );
}
