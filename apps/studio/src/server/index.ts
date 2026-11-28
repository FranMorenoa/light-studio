/**
 * Studio 本机服务（`apps/studio` 的 127.0.0.1 HTTP + SSE 入口）。
 *
 * `createStudioServer` 是唯一对外装配点：建 `node:http` 服务（只 bind 127.0.0.1，
 * ARCHITECTURE.md §11.2 第 1 条）、生成一次性 token 写 `<项目>/.studio/session.json`、
 * 挂 SSE 总线与文件监听；`close` 断开订阅者并停监听。界面的 main/Electron 壳之后
 * 调它拿 `port` + `token`，Vite 把 `/api` 与 `/preview` 反代到这个端口。
 *
 * 服务层不实现业务规则：open/state/save/check/build 全部转发给 `state.ts` 的
 * `StudioService`，后者直接 import `skill-cli` / `project-io` 的进程内函数。
 */

import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

import { createUlid } from '@psb/skill-cli';

import { generateToken, writeSessionFile } from './auth.js';
import { sendEnvelope } from './http.js';
import { MediaSession } from './media.js';
import { handleRequest, type RouterDeps } from './routes.js';
import { SERVICE_APP_VERSION, StudioService } from './state.js';
import { EventHub, TaskRunner } from './tasks.js';
import type { StudioServer, StudioServerOptions } from './types.js';
import { ProjectWatcher } from './watch.js';

const require = createRequire(import.meta.url);

/**
 * Studio 服务自身版本（`/api/health` 的 `version`；`appVersion` 才是 `psb` 的）。
 * 打包后内核在 `resources/kernel/`，`../../package.json` 指向安装根（不存在）；
 * 读不到时退回服务版本，不因版本展示而拒绝启动。
 */
const STUDIO_VERSION: string = (() => {
  try {
    return (require('../../package.json') as { version: string }).version;
  } catch {
    return SERVICE_APP_VERSION;
  }
})();

export type { StudioServer, StudioServerOptions } from './types.js';

export async function createStudioServer(options: StudioServerOptions): Promise<StudioServer> {
  const root = resolve(options.root);
  const uiDir = options.uiDir === undefined ? undefined : resolve(options.uiDir);
  const now = options.now ?? (() => new Date());
  const startedAt = now().toISOString();
  const token = generateToken();

  const hub = new EventHub();
  const media = new MediaSession();
  const watcher = new ProjectWatcher((path) => {
    hub.broadcast({ type: 'file.changed', path });
  });
  const service = new StudioService({
    appVersion: options.appVersion ?? SERVICE_APP_VERSION,
    now,
    newId: options.newId ?? createUlid,
    onFilesWritten: (paths) => {
      watcher.suppress(paths);
    },
    runner: new TaskRunner(hub),
    ...(options.builtinTemplatesDir === undefined
      ? {}
      : { builtinTemplatesDir: options.builtinTemplatesDir }),
    ...(options.productionStyleFamilyRoots === undefined
      ? {}
      : { productionStyleFamilyRoots: options.productionStyleFamilyRoots }),
    ...(options.backgroundDerivation === undefined
      ? {}
      : { backgroundDerivation: options.backgroundDerivation }),
  });

  const server = createServer((req, res) => {
    // 防御：任何一边的 socket 错误都不允许变成未捕获异常（进程崩溃 = 正在编辑的人遭殃）。
    req.on('error', () => {});
    res.on('error', () => {});
    const deps: RouterDeps = {
      token,
      service,
      hub,
      media,
      startedAt,
      version: STUDIO_VERSION,
      ...(uiDir === undefined ? {} : { uiDir }),
    };
    handleRequest(req, res, deps).catch((error: unknown) => {
      // 走到这里是程序 bug：按信封的 `internal` 回（头还没发时），并把栈留在 stderr。
      process.stderr.write(`psb-studio: 请求处理失败：${describe(error)}\n`);
      sendEnvelope(res, {
        ok: false,
        errorKind: 'internal',
        params: { stage: 'http' },
      });
    });
  });

  const port = await new Promise<number>((resolvePort, rejectPort) => {
    server.once('error', rejectPort);
    // host 写死 127.0.0.1：本机服务不上局域网（§11.2），不提供任何改绑的口子。
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      const address = server.address();
      resolvePort(typeof address === 'object' && address !== null ? address.port : 0);
    });
  });

  await writeSessionFile(root, { token, pid: process.pid, startedAt, port });
  watcher.start(root);

  return {
    token,
    port,
    url: `http://127.0.0.1:${String(port)}`,
    startedAt,
    close: () => closeServer(server, watcher, hub),
  };
}

async function closeServer(server: Server, watcher: ProjectWatcher, hub: EventHub): Promise<void> {
  watcher.stop();
  hub.closeAll();
  await new Promise<void>((resolveClose, rejectClose) => {
    server.close((error) => {
      if (error === undefined) {
        resolveClose();
      } else {
        rejectClose(error);
      }
    });
  });
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
