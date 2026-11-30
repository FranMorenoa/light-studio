/**
 * Studio 本机服务的**生产入口**（`pnpm studio` → `apps/studio/scripts/serve.mjs` → 本文件）。
 *
 * 为什么入口分两段：服务端是 TypeScript 源码（阶段 1/2 无构建步骤，D-060），
 * 而 `node` 不能直接跑带 `.js` 说明符的 TS 源码；`scripts/serve.mjs` 先用 Vite 的
 * SSR 加载器把本文件编译进内存，再由本文件起服务。这样做的代价是启动多一个
 * Vite 实例（关闭后不占端口），好处是**与界面共用同一套 `@psb/source` 解析**，
 * 不需要为服务端单独引 `tsx`/`ts-node` 或加构建步骤（toolchain.md 的依赖白名单不动）。
 *
 * 负责的三件事（studio-http.md §1）：
 * 1. 解析项目根（`--project` / `PSB_STUDIO_PROJECT` / 当前目录）；
 * 2. 调 `createStudioServer`（它自己生成令牌并写 `<项目>/.studio/session.json`）；
 * 3. 把地址与令牌打到控制台，并把 Ctrl+C 转成优雅关闭。
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isProjectRoot } from '@psb/project-io';

import { createStudioServer } from './index.js';
import { readStyleFamilyRoots } from './style-family-roots.js';

const SERVER_DIR = fileURLToPath(new URL('.', import.meta.url));
/**
 * `apps/studio/src/server` → `apps/site-runtime/templates`（builtin 模板根）。
 *
 * 打包后源码目录不存在（内核是 esbuild 单文件），模板作为数据随安装包放在
 * `resources/templates`；Electron 壳用 `PSB_BUILTIN_TEMPLATES` 显式指向它，
 * 开发路径仍按相对仓库根的默认值解析。
 */
const BUILTIN_TEMPLATES =
  process.env.PSB_BUILTIN_TEMPLATES ??
  resolve(SERVER_DIR, '..', '..', '..', 'site-runtime', 'templates');
const PRODUCTION_STYLE_FAMILIES =
  process.env.PSB_PRODUCTION_STYLE_FAMILIES ??
  resolve(SERVER_DIR, '..', '..', '..', 'site-runtime', 'style-families');

export interface StartStudioOptions {
  /** 被打开的项目根（绝对路径）。 */
  readonly root: string;
  /** 监听端口；缺省由内核选空闲端口。 */
  readonly port?: number;
  /**
   * 生产模式界面目录（Wave 7 S1）：有值时由本服务提供界面静态文件与 SPA
   * 兜底，界面与 `/api/*` 同源；缺省不提供（开发 / 测试路径零回归）。
   */
  readonly uiDir?: string;
}

/**
 * 起服务并打印接入信息。返回后由 `node:http` 的监听句柄让进程保持存活；
 * 调用方（`scripts/serve.mjs`）可以在返回后关掉自己的 Vite 加载器。
 *
 * 注意：令牌是**控制台**可见的本地凭据（`.studio/session.json` 同一枚），
 * 不从 `/api/health` 回传（D-103），界面由宿主注入到 sessionStorage。
 */
export async function startStudio(options: StartStudioOptions): Promise<void> {
  const root = resolve(options.root);
  // 启动前先确认项目根（studio-http.md §1）：`--project` 写错时不要在错位置
  // 建 `.studio/` 与空目录，直接拒绝并让调用方报错退出。
  if (!(await isProjectRoot(root))) {
    throw new Error(`不是项目根（缺 project.json）：${root}`);
  }
  const server = await createStudioServer({
    root,
    appVersion: '0.0.0',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    productionStyleFamilyRoots: await readStyleFamilyRoots(PRODUCTION_STYLE_FAMILIES).catch(
      (error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      },
    ),
    ...(options.port === undefined ? {} : { port: options.port }),
    ...(options.uiDir === undefined ? {} : { uiDir: options.uiDir }),
  });

  process.stdout.write(
    [
      '',
      'Studio 已启动',
      `  项目：${root}`,
      `  地址：${server.url}`,
      `  令牌：${server.token}`,
      '',
      '（界面另开一个终端：pnpm --filter @psb/studio dev；Ctrl+C 关闭服务）',
      '',
    ].join('\n'),
  );

  const shutdown = (): void => {
    void server.close().then(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
