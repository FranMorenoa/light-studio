/**
 * 工作台容器：三栏壳（AppShell）+ hash 路由。
 *
 * - hash 变化由浏览器原生 `hashchange` 驱动，导航项是普通 `<a href="#/…">`，
 *   不引路由库（依赖白名单没有）。
 * - 数据装配（StudioClient、诊断映射）随数据层切片接入；本文件只负责壳与路由。
 * - Node/SSR 环境（单测）没有 window，`readCurrentRoute` 回默认入口。
 */
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { AppShell, ThemeProvider } from '@psb/ui-kit';

import { messages } from './messages.js';
import { pageStyle } from './styles.js';
import { ROUTE_ORDER, readCurrentRoute, routeToHash } from './router.js';
import type { RouteId } from './router.js';

export function StudioApp(): ReactElement {
  const [route, setRoute] = useState<RouteId>(readCurrentRoute);

  useEffect(() => {
    const onHashChange = (): void => {
      setRoute(readCurrentRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
    };
  }, []);

  return (
    <ThemeProvider>
      <AppShell nav={<NavList route={route} />} main={<MainPlaceholder route={route} />} />
    </ThemeProvider>
  );
}

function NavList(props: { route: RouteId }): ReactElement {
  return (
    <ul aria-label={messages.app.navLabel} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {ROUTE_ORDER.map((id) => (
        <li key={id}>
          <a
            href={routeToHash(id)}
            aria-current={props.route === id ? 'page' : undefined}
            style={{
              color: 'var(--gold)',
              fontFamily: 'var(--sans)',
              fontSize: 'var(--text-base)',
            }}
          >
            {messages.nav[id]}
          </a>
        </li>
      ))}
    </ul>
  );
}

function MainPlaceholder(props: { route: RouteId }): ReactElement {
  return (
    <div style={pageStyle}>
      <h1>{messages.nav[props.route]}</h1>
    </div>
  );
}
