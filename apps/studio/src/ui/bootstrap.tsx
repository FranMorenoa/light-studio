/**
 * Studio 界面的装配入口（`main.tsx` 只调用本函数）。
 *
 * 约定：`main.tsx` 只做 React 挂载；壳、路由、数据、页面都在 `src/ui/` 下，
 * C 树只写 `src/ui/**`，不改 `main.tsx` 与 `vite.config.mjs`。
 * 数据模式：`VITE_MOCK=1` 换内存 mock（服务没起也能跑 dev），否则走本机 HTTP。
 */
import type { ReactElement } from 'react';

import { StudioApp } from './app/StudioApp.js';
import { resolveUiLanguage, setUiLanguage } from './app/messages.js';
import { createStudioClient } from './data/client.js';

export function mountStudio(): ReactElement {
  // 语言在挂载前定一次（ADR-0024）：`?lang=en` 走英文表，其余 zh-CN。
  setUiLanguage(resolveUiLanguage(window.location.search));
  // 桌面壳路径（ADR-0028 D-147）：preload 已同步拿到会话，挂载前把令牌写进
  // sessionStorage，避免首屏一次 401；浏览器路径不变（Vite 反代照旧补头）。
  const token = window.psbDesktop?.getSession()?.token;
  if (typeof token === 'string' && token.length > 0) {
    sessionStorage.setItem('psb.studio.token', token);
  }
  const client = createStudioClient({ mock: import.meta.env.VITE_MOCK === '1' });
  return <StudioApp client={client} />;
}
