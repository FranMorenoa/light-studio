/**
 * PageHeader——所有路由统一的页头：标题、描述、右侧动作。
 *
 * 只有标题是必填；描述与动作缺省时不渲染空槽，避免页面之间出现额外间距。
 */
import type { ReactElement, ReactNode } from 'react';

export interface PageHeaderProps {
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
}

export function PageHeader(props: PageHeaderProps): ReactElement {
  return (
    <header className="psb-page-header" data-psb="page-header">
      <div className="psb-page-header-main">
        <h1 className="psb-page-header-title">{props.title}</h1>
        {props.description === undefined ? null : (
          <p className="psb-page-header-description">{props.description}</p>
        )}
      </div>
      {props.actions === undefined ? null : (
        <div className="psb-page-header-actions" data-psb="page-header-actions">
          {props.actions}
        </div>
      )}
    </header>
  );
}
