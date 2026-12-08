/**
 * 打包内核的运行时入口（Wave 7 S2，ADR-0029；W16 F1-03 加内部初始化与正式命令行模式）。
 *
 * 三种模式：
 * - 默认：解析 `--project/--port/--ui-dir` 后调用 `startStudio`（开发期的 serve.mjs
 *   是 Vite 版入口，打包后没有 Vite；本文件是 bundle 的入口，所以开发与打包跑的是
 *   同一条启动路径，D-145 的原则）。
 * - `--init-mode`：把剩余参数原样交给 `@psb/skill-cli` 的 `main`，供桌面壳
 *   在安装包里新建站点（ADR-0088 D-246）。这样桌面初始化与源码 `pnpm psb init`
 *   调的是同一个 `runInit`，不复制骨架逻辑、不新增依赖。
 * - `--cli-mode`：同一份 `main`，供安装包内的正式命令行入口（`resources/bin/psb.cmd`）
 *   在桌面与 Studio 关闭后从站点目录接手（本轮 ADR-0089）。不切 cwd，站点根由
 *   `--root` 给出，检查 / 写锁 / 正式历史规则全部复用 skill-cli。
 *
 * 放在 `apps/studio/scripts` 而不是 desktop：壳与 Studio 是两个 workspace，
 * 包边界门禁不许 `apps/desktop` 用相对路径 import `apps/studio` 的源码
 * （packages/.dependency-cruiser.js `no-relative-path-out-of-workspace`）；本文件
 * 与 serve.mjs 同属 Studio 的 CLI 入口，desktop 的构建脚本按路径交给 esbuild。
 *
 * 相对路径按调用者目录（`INIT_CWD`，壳会指向项目根）解析，与 serve.mjs 一致。
 */
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 静态导入（不是动态 import）：esbuild 打包时按 `@psb/source` 条件解析到源码；
// 动态 import 会留下打包后不存在的包名。
import { main, systemDeps } from '@psb/skill-cli';

import { startStudio } from '../src/server/main.ts';

/**
 * 安装布局里的随包 Git：`resources/kernel/server.mjs` 的 `../git/cmd/git.exe`。
 *
 * 只在安装位置存在时补 `PSB_GIT_EXECUTABLE`；调用方显式设置的值优先（桌面壳按
 * 自己的布局传入）。开发态不存在该目录，保持原样，由 `git-service` 回退到 PATH。
 */
function ensureBundledGit() {
  const configured = process.env.PSB_GIT_EXECUTABLE;
  if (configured !== undefined && configured.trim().length > 0) {
    return;
  }
  const candidate = join(dirname(fileURLToPath(import.meta.url)), '..', 'git', 'cmd', 'git.exe');
  if (existsSync(candidate)) {
    process.env.PSB_GIT_EXECUTABLE = candidate;
  }
}

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

ensureBundledGit();

if (process.argv.includes('--init-mode') || process.argv.includes('--cli-mode')) {
  const strip = process.argv.includes('--init-mode') ? '--init-mode' : '--cli-mode';
  const argv = process.argv.slice(2).filter((arg) => arg !== strip);
  process.exitCode = await main(argv, systemDeps());
} else {
  const baseDir = process.env.INIT_CWD ?? process.cwd();
  const root = resolve(
    baseDir,
    argValue('--project') ?? process.env.PSB_PROJECT_ROOT ?? process.env.PSB_STUDIO_PROJECT ?? '.',
  );
  const rawPort = argValue('--port') ?? process.env.PSB_STUDIO_PORT;
  const port = rawPort === undefined || rawPort === '' ? undefined : Number(rawPort);
  if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65_535)) {
    process.stderr.write(`无效端口：${String(rawPort)}\n`);
    process.exit(2);
  }
  const rawUiDir = argValue('--ui-dir') ?? process.env.PSB_UI_DIR;
  const uiDir = rawUiDir === undefined || rawUiDir === '' ? undefined : resolve(baseDir, rawUiDir);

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
}
