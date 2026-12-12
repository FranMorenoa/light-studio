/**
 * 打包外壳（Wave 10 / S1）：把 electron-builder 的输出改到
 * `release/<version>-<shortSha>/`，不再覆盖上一次构建。
 *
 * electron-builder 的 target、签名与安装器语义不变，只覆盖
 * `directories.output`；参数走数组、不经 shell，路径含中文或空格也不会被拆开。
 * `pnpm package` 与 `package:dir` 共用本脚本，后者只多一个 `--dir`。
 * 完整打包在成功后生成 `manifest.json`；清单失败（缺产物）即整次打包失败。
 * `package:dir` 只出 `win-unpacked`，不满足三件产物，故不自动生成清单。
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { renderMarkdown, writeManifest } from './release-manifest.mjs';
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
// 宿主索引器可能锁住解压目录里的 default_app.asar，导致 electron-builder 的
// `win-unpacked.tmp -> win-unpacked` 重命名报 EPERM。此变量可指向一份已解压、
// 已做与 electron-builder 相同清理的 Electron 目录；默认不设，仍走官方下载解压。
const electronDist = process.env.PSB_ELECTRON_DIST?.trim();

console.log(`[package] releaseId=${release.releaseId}`);
console.log(`[package] 输出目录：${release.dir}`);
if (electronDist !== undefined && electronDist.length > 0) {
  console.log(`[package] electronDist=${resolve(electronDist)}`);
}

const builderArgs = [builderCli, `--config.directories.output=${release.dir}`];
if (electronDist !== undefined && electronDist.length > 0) {
  builderArgs.push(`--config.electronDist=${resolve(electronDist)}`);
}
if (dirOnly) {
  builderArgs.push('--dir');
}

const result = spawnSync(process.execPath, builderArgs, {
  cwd: APP_DIR,
  stdio: 'inherit',
  env: process.env,
});

if (result.error !== undefined) {
  console.error(`[package] 启动 electron-builder 失败：${result.error.message}`);
  process.exit(1);
}
if (result.status !== 0) {
  console.error(`[package] electron-builder 退出码 ${String(result.status)}`);
  process.exit(result.status ?? 1);
}

const PREVIEW_SAMPLE_IMAGES = [
  'compare-after.webp',
  'compare-before.webp',
  'landscape-01.webp',
  'landscape-02.webp',
  'portrait-01.webp',
  'portrait-02.webp',
  'square-01.webp',
  'wide-01.webp',
];

// 打包后必须存在的随包资源：缺任一即构建失败（不做「先发出再说」）。
const REQUIRED_RESOURCES = [
  join(release.dir, 'win-unpacked', 'resources', 'git', 'cmd', 'git.exe'),
  join(release.dir, 'win-unpacked', 'resources', 'git', 'LICENSE.txt'),
  join(release.dir, 'win-unpacked', 'resources', 'git', 'THIRD-PARTY-NOTICES.txt'),
  join(release.dir, 'win-unpacked', 'resources', 'kernel', 'server.mjs'),
  ...PREVIEW_SAMPLE_IMAGES.map((fileName) =>
    join(release.dir, 'win-unpacked', 'resources', 'kernel', 'images', fileName),
  ),
  join(release.dir, 'win-unpacked', 'resources', 'ui', 'index.html'),
  join(release.dir, 'win-unpacked', 'resources', 'bin', 'psb.cmd'),
  join(release.dir, 'win-unpacked', 'resources', 'runtime-vendors', 'three', 'three.min.js'),
  join(release.dir, 'win-unpacked', 'resources', 'runtime-vendors', 'three', 'LICENSE.txt'),
  join(release.dir, 'win-unpacked', 'resources', 'LICENSE'),
  join(release.dir, 'win-unpacked', 'resources', 'THIRD-PARTY-NOTICES.md'),
];
const missingResources = REQUIRED_RESOURCES.filter((file) => !existsSync(file));
if (missingResources.length > 0) {
  console.error(`[package] 打包产物缺少随包资源 ${String(missingResources.length)} 项：`);
  for (const file of missingResources) {
    console.error(`  - ${file}`);
  }
  process.exit(1);
}

if (!dirOnly) {
  const manifestResult = await writeManifest({
    releaseDir: release.dir,
    appDir: APP_DIR,
    repoRoot: REPO_ROOT,
  });
  if (!manifestResult.ok) {
    console.error(`[package] 产物清单失败，缺少 ${String(manifestResult.missing.length)} 件：`);
    for (const file of manifestResult.missing) {
      console.error(`  - ${file}`);
    }
    process.exit(1);
  }
  console.log(renderMarkdown(manifestResult.manifest));
  console.log(`[package] 清单：${join(release.dir, 'manifest.json')}`);
}

console.log(`[package] 完成，输出目录：${release.dir}`);
