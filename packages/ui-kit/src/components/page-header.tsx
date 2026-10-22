/**
 * PageHeader——所有路由统一的页头：导航路径、标题、描述、右侧动作。
 *
 * 只有标题是必填；描述、动作与路径缺省时不渲染空槽，避免页面之间出现额外间距。
 * 路径只用于详情/编辑页，末项是当前页（纯文本），前面的项可带链接。
 */
import type { ReactElement, ReactNode } from 'react';

export interface PageHeaderBreadcrumb {
  readonly label: string;
  readonly href?: string;
}

export interface PageHeaderProps {
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
  /** `| undefined` 是给调用方的便利：读取中等瞬态可以直接传条件表达式。 */
  readonly breadcrumb?: readonly PageHeaderBreadcrumb[] | undefined;
  /** 路径导航的无障碍名称；缺省中文，页面按当前语言传入。 */
  readonly breadcrumbLabel?: string;
}

export function PageHeader(props: PageHeaderProps): ReactElement {
  const breadcrumb = props.breadcrumb;
  return (
    <header className="psb-page-header" data-psb="page-header">
      <div className="psb-page-header-main">
        {breadcrumb === undefined || breadcrumb.length === 0 ? null : (
          <nav
            aria-label={props.breadcrumbLabel ?? '当前位置'}
            className="psb-breadcrumbs"
            data-psb="page-breadcrumbs"
          >
            <ol className="psb-breadcrumbs-list">
              {breadcrumb.map((item, index) => {
                const current = index === breadcrumb.length - 1;
                return (
                  <li className="psb-breadcrumbs-item" key={`${String(index)}:${item.label}`}>
                    {current || item.href === undefined ? (
                      <span
                        aria-current={current ? 'page' : undefined}
                        className={current ? 'psb-breadcrumbs-current' : undefined}
                      >
                        {item.label}
                      </span>
                    ) : (
                      <a className="psb-breadcrumbs-link" href={item.href}>
                        {item.label}
                      </a>
                    )}
                    {current ? null : (
                      <span aria-hidden="true" className="psb-breadcrumbs-separator">
                        /
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        )}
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
