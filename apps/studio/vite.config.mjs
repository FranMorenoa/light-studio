/**
 * @psb/studio 的 Vite 配置（D-012：Vite + React，自带轻量 Node 服务）。
 *
 * 为什么是 `.mjs` 而不是 `.ts`：根 typecheck 只跑一个 `tsc -p tsconfig.json`，
 * 它按 `include` 收 `.ts/.tsx`；`.mjs` 配置天然不进类型检查，也不会被
 * typescript-eslint 的 type-aware 规则要求「必须被某个 tsconfig 接住」。
 *
 * `@psb/source` 条件：workspace 包在开发期直接解析到 `src/index.ts`（D-060），
 * 所以 Vite 必须把源码包当源码编译，不能走 `dist`（阶段 1/2 都没有构建步骤）。
 */
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  resolve: {
    conditions: ['@psb/source', 'import'],
  },
  optimizeDeps: {
    // workspace 包是 TS 源码，交给 Vite 的 transform 管线，不做 prebundle。
    exclude: ['@psb/ui-kit', '@psb/ui-tokens', '@psb/core-schema', '@psb/i18n'],
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    // D-003：localhost Web UI，默认 4317。
    host: '127.0.0.1',
    port: 4317,
    strictPort: true,
  },
});
