/**
 * Studio 界面的装配入口（`main.tsx` 只调用本函数）。
 *
 * 约定：`main.tsx` 只做 React 挂载；壳、路由、数据、页面都在 `src/ui/` 下，
 * C 树只写 `src/ui/**`，不改 `main.tsx` 与 `vite.config.mjs`。
 */
import type { ReactElement } from 'react';

import { StudioApp } from './app/StudioApp.js';

export function mountStudio(): ReactElement {
  return <StudioApp />;
}
