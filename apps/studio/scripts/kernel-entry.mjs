/**
 * 打包内核的运行时入口（Wave 7 S2，ADR-0029）。
 *
 * `src/server/main.ts` 只导出 `startStudio`，不会自启动；serve.mjs 是开发期的
 * Vite 版入口，打包后没有 Vite。本文件是 bundle 的入口：解析
 * `--project/--port/--ui-dir` 后调用同一个 `startStudio`，所以开发与打包跑的是
 * 同一条启动路径（D-145 的原则）。
 *
 * 放在 `apps/studio/scripts` 而不是 desktop：壳与 Studio 是两个 workspace，
 * 包边界门禁不许 `apps/desktop` 用相对路径 import `apps/studio` 的源码
 * （packages/.dependency-cruiser.js `no-relative-path-out-of-workspace`）；本文件
 * 与 serve.mjs 同属 Studio 的 CLI 入口，desktop 的构建脚本按路径交给 esbuild。
 *
 * 相对路径按调用者目录（`INIT_CWD`，壳会指向项目根）解析，与 serve.mjs 一致。
 */
import { resolve } from 'node:path';

import { startStudio } from '../src/server/main.ts';

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const baseDir = process.env.INIT_CWD ?? process.cwd();
const root = resolve(baseDir, argValue('--project') ?? process.env.PSB_STUDIO_PROJECT ?? '.');
const rawPort = argValue('--port');
const port = rawPort === undefined ? undefined : Number(rawPort);
if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65_535)) {
  process.stderr.write(`无效端口：${String(rawPort)}\n`);
  process.exit(2);
}
const rawUiDir = argValue('--ui-dir');
const uiDir = rawUiDir === undefined ? undefined : resolve(baseDir, rawUiDir);

try {
  await startStudio({
    root,
    ...(port === undefined ? {} : { port }),
    ...(uiDir === undefined ? {} : { uiDir }),
  });
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 2;
}
