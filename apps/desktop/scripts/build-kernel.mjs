/**
 * 打包内核构建（Wave 7 S2，ADR-0029）：esbuild 把 Studio 服务端与全部内核包打成
 * 单文件 `apps/desktop/dist/kernel/server.mjs`。
 *
 * 为什么不直接 bundle `main.ts`：它只导出 `startStudio`，不自启动；入口是
 * `apps/studio/scripts/kernel-entry.mjs`（解析参数后调用同一个函数；放在 studio
 * 是为了不违反包边界门禁的「不许相对 import 跨 workspace」）。`sharp` 与
 * `@img/*` 保持外部，由 `copy-native.mjs` 按 `kernel/node_modules/` 布局复制。
 *
 * 产物断言（任务书 S2）：不含仓库绝对路径、不含 Vite。相对注释里的
 * `apps/studio/src/...` 字样无碍——它不是绝对路径，也不含运行时依赖。
 */
import { cpSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(appDir, '..', '..');
const outDir = join(appDir, 'dist', 'kernel');
const outfile = join(outDir, 'server.mjs');
const entry = join(repoRoot, 'apps', 'studio', 'scripts', 'kernel-entry.mjs');
const require = createRequire(import.meta.url);

rmSync(outDir, { recursive: true, force: true });

await build({
  absWorkingDir: repoRoot,
  entryPoints: [entry],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  conditions: ['@psb/source'],
  external: ['sharp', '@img/*'],
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
  charset: 'utf8',
  // CJS 依赖（yaml 等）在 ESM 产物里会走 __require；注入一个真实 require。
  // 必须起别名：产物里已有 `createRequire` 的具名导入。
  banner: {
    js: "import { createRequire as __psbCreateRequire } from 'node:module';const require = __psbCreateRequire(import.meta.url);",
  },
});

const text = readFileSync(outfile, 'utf8');
const failures = [];
const absolute = repoRoot.replaceAll('\\', '/');
for (const needle of [repoRoot, absolute, absolute.toLowerCase()]) {
  if (text.toLowerCase().includes(needle.toLowerCase())) {
    failures.push(`产物含仓库绝对路径：${needle}`);
  }
}
for (const needle of ["import('vite')", 'from "vite"', "from 'vite'", 'require("vite")']) {
  if (text.includes(needle)) {
    failures.push(`产物含 Vite 依赖：${needle}`);
  }
}
if (!/from ["']sharp["']/u.test(text)) {
  failures.push('产物没有保留 external 的 sharp 导入');
}
if (failures.length > 0) {
  rmSync(outDir, { recursive: true, force: true });
  throw new Error(failures.join('\n'));
}

// skill-cli 在模块加载时读 `../package.json`（`packages/**` 不能改）。打包布局里
// 它是 `resources/package.json`；本地直接跑时对应 `dist/package.json`，两处同源。
const skillCli = require(join(repoRoot, 'packages', 'skill-cli', 'package.json'));
writeFileSync(
  join(appDir, 'dist', 'package.json'),
  `${JSON.stringify({ name: '@psb/skill-cli', version: skillCli.version }, null, 2)}\n`,
  'utf8',
);

// preview-samples/catalog.ts 通过 `dirname(fileURLToPath(import.meta.url))/images` 读内置预览图；
// 单文件打包后 import.meta.url 落在 resources/kernel/server.mjs，必须一并随内核复制。
const previewImagesSrc = join(
  repoRoot,
  'apps',
  'studio',
  'src',
  'server',
  'preview-samples',
  'images',
);
const previewImagesDst = join(outDir, 'images');
const previewImages = readdirSync(previewImagesSrc).filter((name) => name.endsWith('.webp'));
if (previewImages.length === 0) {
  throw new Error(`预览样本图片目录为空：${previewImagesSrc}`);
}
cpSync(previewImagesSrc, previewImagesDst, { recursive: true });

const size = statSync(outfile).size;
process.stdout.write(`kernel bundle: ${outfile} (${(size / 1024 / 1024).toFixed(2)} MB)\n`);
process.stdout.write(
  `kernel preview images: ${previewImagesDst} (${String(previewImages.length)} files)\n`,
);
