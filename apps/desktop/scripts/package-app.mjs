/**
 * 打包外壳（Wave 10 / S1）：把 electron-builder 的输出改到
 * `release/<version>-<shortSha>/`，不再覆盖上一次构建。
 *
 * electron-builder 的 target、签名与安装器语义不变，只覆盖
 * `directories.output`；参数走数组、不经 shell，路径含中文或空格也不会被拆开。
 * `pnpm package` 与 `package:dir` 共用本脚本，后者只多一个 `--dir`。
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveReleaseDir } from './release-env.mjs';

const APP_DIR = fileURLToPath(new URL('..', import.meta.url));
const REPO_ROOT = resolve(APP_DIR, '..', '..');
const dirOnly = process.argv.includes('--dir');
const unknown = process.argv.slice(2).filter((arg) => arg !== '--dir');
if (unknown.length > 0) {
  console.error(`未知参数：${unknown.join(' ')}（只接受 --dir）`);
  process.exit(2);
}

const release = resolveReleaseDir({ appDir: APP_DIR, repoRoot: REPO_ROOT });
const require = createRequire(join(REPO_ROOT, 'package.json'));
const builderCli = require.resolve('electron-builder/cli.js');

console.log(`[package] releaseId=${release.releaseId}`);
console.log(`[package] 输出目录：${release.dir}`);

const result = spawnSync(
  process.execPath,
  [builderCli, `--config.directories.output=${release.dir}`, ...(dirOnly ? ['--dir'] : [])],
  {
    cwd: APP_DIR,
    stdio: 'inherit',
    env: process.env,
  },
);

if (result.error !== undefined) {
  console.error(`[package] 启动 electron-builder 失败：${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`[package] electron-builder 退出码 ${String(result.status)}`);
  process.exit(result.status ?? 1);
}

console.log(`[package] 完成，输出目录：${release.dir}`);
