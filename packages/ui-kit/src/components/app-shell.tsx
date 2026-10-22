/**
 * AppShell——工作台外壳：192px 侧栏（品牌 + 分组导航 + 状态条）、独立滚动主区、
 * 可选诊断抽屉。
 *
 * 列宽与行高全部走 `workbench-theme.css` 的布局角色，不写内联 grid；抽屉在
 * ≥1366px 推挤主区、<1366px 覆盖（CSS 断点），组件只负责开合语义。
 */
import type { MouseEvent, ReactElement, ReactNode } from 'react';

import { Drawer } from './drawer.js';

const NOOP = (): void => undefined;

/**
 * 跳过导航只移动焦点，不改地址：工作室的路由就是 hash，直接跟随
 * `#psb-main-content` 会被 `parseHashRoute` 当成未知路由打回项目总览。
 */
function focusMain(event: MouseEvent<HTMLAnchorElement>): void {
  event.preventDefault();
  document.getElementById('psb-main-content')?.focus();
}

export interface AppShellProps {
  readonly brand?: ReactNode;
  readonly nav: ReactNode;
  readonly status?: ReactNode;
  readonly main: ReactNode;
  /** 跳过导航链接的文案；缺省中文，页面按当前语言传入。 */
  readonly skipLabel?: string;
  /** 抽屉内容；不传则不渲染抽屉。 */
  readonly aside?: ReactNode;
  readonly drawerOpen?: boolean;
  readonly drawerTitle?: string;
  readonly drawerCloseLabel?: string;
  readonly drawerId?: string;
  readonly onDrawerClose?: () => void;
}

export function AppShell(props: AppShellProps): ReactElement {
  const { aside, drawerOpen = false } = props;
  return (
    <div
      className="psb-app-shell"
      data-drawer={aside === undefined ? 'none' : drawerOpen ? 'open' : 'closed'}
      data-psb="app-shell"
    >
      <a className="psb-skip-link" href="#psb-main-content" onClick={focusMain}>
        {props.skipLabel ?? '跳到主内容'}
      </a>
      <aside className="psb-sidebar" data-psb="sidebar">
        <div className="psb-brand">{props.brand}</div>
        <nav className="psb-sidebar-nav">{props.nav}</nav>
        {props.status === undefined ? null : (
          <div className="psb-sidebar-status">{props.status}</div>
        )}
      </aside>
      <div className="psb-workspace">
        <main className="psb-main" id="psb-main-content" tabIndex={-1}>
          <div className="psb-page">{props.main}</div>
        </main>
      </div>
      {aside === undefined ? null : (
        <Drawer
          closeLabel={props.drawerCloseLabel ?? 'Close'}
          id={props.drawerId}
          onClose={props.onDrawerClose ?? NOOP}
          open={drawerOpen}
          title={props.drawerTitle ?? 'Diagnostics'}
        >
          {aside}
        </Drawer>
      )}
    </div>
  );
}
