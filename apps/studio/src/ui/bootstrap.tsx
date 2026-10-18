/**
 * Studio 界面的装配入口（脚手架占位，C 树替换为真实 AppShell）。
 *
 * 约定：`main.tsx` 只调用本函数；路由、三栏壳、页面都在 `src/ui/` 下。
 * C 树只写 `src/ui/**`，不改 `main.tsx` 与 `vite.config.mjs`。
 */
import type { ReactElement } from 'react';

export function mountStudio(): ReactElement {
  return (
    <main style={{ fontFamily: 'system-ui, sans-serif', padding: '2rem' }}>
      <h1>Studio</h1>
      <p>界面脚手架：等待 C 树按 feature 目录填充。</p>
    </main>
  );
}
