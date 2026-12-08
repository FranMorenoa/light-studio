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

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * 开发期反代的目标：Studio 本机服务启动时把 `{ port, token }` 写进
 * `<项目>/.studio/session.json`（studio-http.md §1）。环境变量
 * `PSB_STUDIO_PROJECT` 指向被打开的项目；没给就试当前目录。
 *
 * 为什么在这里注入令牌：`/api/preview/...` 是 iframe 的地址，浏览器不会给
 * iframe 请求加自定义头，令牌只能由反代补；其余 API 也从这里统一补，界面侧
 * 只需在 `sessionStorage` 里放同一枚令牌（壳或开发工具注入）。
 */
function readSession() {
  const root = process.env.PSB_STUDIO_PROJECT ?? process.cwd();
  try {
    const parsed = JSON.parse(readFileSync(join(root, '.studio', 'session.json'), 'utf8'));
    if (typeof parsed.port === 'number' && typeof parsed.token === 'string') {
      return parsed;
    }
  } catch {
    // 服务还没起过：退回环境变量/默认端口，请求会拿到 401，界面按未连接处理。
  }
  return undefined;
}

const session = readSession();
const apiPort = session?.port ?? Number(process.env.PSB_STUDIO_PORT ?? 4318);
const apiToken = session?.token ?? process.env.PSB_STUDIO_TOKEN ?? '';
/**
 * 界面启动时自动打开的项目根：`pnpm studio --project X` 起的服务只把 X 记在
 * `.studio/session.json` 旁，HTTP 侧要显式 `POST /api/open`（契约如此，Electron 壳
 * 负责调）。开发期没有壳，界面就从这里拿同一个根自己调，免得每次手点。
 */
const projectRoot = resolve(process.env.PSB_STUDIO_PROJECT ?? process.cwd());
const apiProxy = {
  '/api': {
    target: `http://127.0.0.1:${apiPort}`,
    changeOrigin: false,
    headers: apiToken.length > 0 ? { 'x-psb-token': apiToken } : {},
  },
};

export default defineConfig({
  // 桌面端默认 `'/'`，自托管同域管理台通过 `PSB_UI_BASE=/admin/` 构建（ADR-0097 / D-293）。
  base: process.env.PSB_UI_BASE || '/',
  plugins: [react()],
  // 界面拿它做启动时 `POST /api/open`（见 StudioApp）。只在 dev 注入：生产构建里
  // 硬编码绝对路径既无意义又会泄露布局，构建时置空，壳自己调 open。
  define: {
    'import.meta.env.VITE_STUDIO_PROJECT': JSON.stringify(
      process.env.NODE_ENV === 'production' ? '' : projectRoot,
    ),
  },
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
    rollupOptions: {
      // 即使已将 `@psb/ui-kit` 与 `@psb/ui-tokens` 的 `sideEffects` 改为 `["**/*.css"]`，
      // 经 `@psb/source` 源码解析时 Vite 8.3.4/Rolldown 仍会摇掉 `ui-kit`/`ui-tokens` 的 CSS
      // 导入（实测 CSS 从 ~85.58 kB 骤降至 3.64 kB / 3640 B，只剩 builder-narrow.css）。
      // 因此必须保留 `treeshake: false` 以确保生产构建完整保留样式表（ADR-0097 / D-293）。
      treeshake: false,
    },
  },
  server: {
    // D-003：localhost Web UI，默认 4317。桌面壳（ADR-0028 D-145）先选空闲端口，
    // 用 PSB_STUDIO_UI_PORT 传进来；浏览器开发仍走默认值。
    host: '127.0.0.1',
    port: Number(process.env.PSB_STUDIO_UI_PORT ?? 4317),
    strictPort: true,
    // 开发期同源：界面请求 `/api/**`（含预览 iframe）都转给本机 Studio 服务。
    proxy: apiProxy,
  },
});
