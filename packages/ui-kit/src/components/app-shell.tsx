/**
 * AppShell——工作台外壳：192px 侧栏（品牌 + 分组导航 + 状态条）、独立滚动主区、
 * 可选诊断抽屉。
 *
 * 列宽与行高全部走 `workbench-theme.css` 的布局角色，不写内联 grid；抽屉在
 * ≥1366px 推挤主区、<1366px 覆盖（CSS 断点），组件只负责开合语义。
 */
import type { ReactElement, ReactNode } from 'react';

import { Drawer } from './drawer.js';

const NOOP = (): void => undefined;

export interface AppShellProps {
  readonly brand?: ReactNode;
  readonly nav: ReactNode;
  readonly status?: ReactNode;
  readonly main: ReactNode;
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
      <aside className="psb-sidebar" data-psb="sidebar">
        <div className="psb-brand">{props.brand}</div>
        <nav className="psb-sidebar-nav">{props.nav}</nav>
        {props.status === undefined ? null : (
          <div className="psb-sidebar-status">{props.status}</div>
        )}
      </aside>
      <div className="psb-workspace">
        <main className="psb-main" id="psb-main-content">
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
