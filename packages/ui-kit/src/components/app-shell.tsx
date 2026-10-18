/**
 * AppShell——三栏工作台外壳：左侧导航、中间主区、可选右栏。
 *
 * 栏宽暴露成 CSS 变量 `--psb-nav-width` / `--psb-aside-width` 供宿主覆写；
 * 布局用 grid + minmax 自适应，不写媒体查询断点。
 */
import type { ReactElement, ReactNode } from 'react';

export interface AppShellProps {
  readonly nav: ReactNode;
  readonly main: ReactNode;
  readonly aside?: ReactNode;
}

export function AppShell(props: AppShellProps): ReactElement {
  const { nav, main, aside } = props;
  return (
    <div
      className="psb-app-shell"
      data-psb="app-shell"
      style={{
        gridTemplateColumns:
          aside === undefined
            ? undefined
            : 'var(--psb-nav-width) minmax(0, 1fr) var(--psb-aside-width)',
      }}
    >
      <nav className="psb-app-shell-nav">{nav}</nav>
      <main className="psb-app-shell-main">{main}</main>
      {aside === undefined ? null : <aside className="psb-app-shell-aside">{aside}</aside>}
    </div>
  );
}
