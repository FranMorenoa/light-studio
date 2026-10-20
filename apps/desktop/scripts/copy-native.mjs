/**
 * 原生依赖复制（Wave 7 S2，ADR-0029）：`sharp` 不能进 esbuild bundle，需要与它
 * 的 Windows x64 二进制、以及运行期依赖一起按 `kernel/node_modules/` 布局复制。
 *
 * pnpm 的 node_modules 是符号链接，`cp` 必须 `dereference`；否则安装包里会留下
 * 指向 `.pnpm` 的断链。只复制当前目标平台（win32-x64）的 `@img/*`，其它平台包
 * 一律跳过。`detect-libc` / `semver` 是 sharp 的普通依赖，不复制会在 require
 * 时向上找到不存在的目录。
 */
import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(appDir, '..', '..');
const kernelModules = join(appDir, 'dist', 'kernel', 'node_modules');
const requireFromMedia = createRequire(join(repoRoot, 'packages', 'media', 'package.json'));

/** 从包入口向上找到包根（sharp 的 exports 不暴露 package.json）。 */
function packageDir(requireFrom, name) {
  let entry;
  try {
    entry = requireFrom.resolve(name);
  } catch {
    entry = requireFrom.resolve(`${name}/package`);
  }
  let current = dirname(entry);
  for (;;) {
    if (existsSync(join(current, 'package.json'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) {
      throw new Error(`找不到包根：${name}`);
    }
    current = parent;
  }
}

async function directorySize(dir) {
  let total = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? await directorySize(path) : (await stat(path)).size;
  }
  return total;
}

if (process.platform !== 'win32') {
  throw new Error(`本轮只产出 win32-x64 内核（当前平台 ${process.platform}）`);
}

const sharpDir = packageDir(requireFromMedia, 'sharp');
const requireFromSharp = createRequire(join(sharpDir, 'package.json'));
const packages = [
  { name: 'sharp', from: sharpDir },
  { name: '@img/colour', from: packageDir(requireFromSharp, '@img/colour') },
  { name: '@img/sharp-win32-x64', from: packageDir(requireFromSharp, '@img/sharp-win32-x64') },
  { name: 'detect-libc', from: packageDir(requireFromSharp, 'detect-libc') },
  { name: 'semver', from: packageDir(requireFromSharp, 'semver') },
];

await rm(kernelModules, { recursive: true, force: true });
for (const { name, from } of packages) {
  const target = join(kernelModules, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(from, target, { recursive: true, dereference: true });
}

const nativeLib = join(kernelModules, '@img', 'sharp-win32-x64', 'lib');
const nativeNode = (await readdir(nativeLib)).find((name) => name.endsWith('.node'));
if (nativeNode === undefined) {
  throw new Error(`sharp 原生模块缺失：${nativeLib}`);
}
const bytes = await directorySize(kernelModules);
process.stdout.write(
  `kernel node_modules: ${kernelModules} (${(bytes / 1024 / 1024).toFixed(2)} MB, ${String(packages.length)} packages)\n`,
);
