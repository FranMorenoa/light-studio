#!/usr/bin/env node
/**
 * `pnpm studio` 的启动器：用 Vite 的 SSR 加载器把 `src/server/main.ts` 编译进内存，
 * 再交给它起 `node:http` 服务。
 *
 * 为什么不用 `node --experimental-strip-types`：源码内部的相对导入写的是 `.js`
 * 说明符（NodeNext 的要求），Node 的类型剥离不会把 `.js` 重写成 `.ts`；用 Vite
 * 加载则与界面共享同一套 `@psb/source` 条件解析（D-060），也不需要新增依赖。
 *
 * 用法：
 *   pnpm studio                     # 打开当前目录的项目
 *   pnpm studio --project ../某项目  # 指定项目根
 *   pnpm studio --port 4318         # 固定端口（默认由内核选空闲端口）
 */
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** 取 `--name value` 形式的参数。 */
function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const project = resolve(argValue('--project') ?? process.env.PSB_STUDIO_PROJECT ?? process.cwd());
const rawPort = argValue('--port');
const port = rawPort === undefined ? undefined : Number(rawPort);
if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65_535)) {
  process.stderr.write(`无效端口：${String(rawPort)}\n`);
  process.exit(2);
}

const vite = await createServer({
  configFile: resolve(appRoot, 'vite.config.mjs'),
  root: appRoot,
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true },
  resolve: { conditions: ['@psb/source', 'import', 'types', 'node'] },
  ssr: { resolve: { conditions: ['@psb/source', 'import', 'node'] } },
});

try {
  const module = await vite.ssrLoadModule('/src/server/main.ts');
  await module.startStudio({ root: project, port });
} finally {
  // 模块已经进 Node 的模块图，关掉 Vite 不会卸载它；关掉后不占文件锁与端口。
  await vite.close();
}
