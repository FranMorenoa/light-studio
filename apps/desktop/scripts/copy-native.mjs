/**
 * 原生依赖复制（Wave 7 S2，ADR-0029 + C4-Mac）：`sharp` 不能进 esbuild bundle，需要与
 * 目标平台/架构对应的原生二进制及运行期依赖一起按 `kernel/node_modules/` 布局复制。
 *
 * pnpm 的 node_modules 是符号链接，`cp` 必须 `dereference`；否则安装包里会留下
 * 指向 `.pnpm` 的断链。只复制当前目标平台与架构的 `@img/*`，其它平台包一律跳过。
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

function parseTarget(argv) {
  let platform = process.platform;
  let arch = process.env.PSB_TARGET_ARCH?.trim() || (platform === 'win32' ? 'x64' : process.arch);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--platform' && argv[i + 1] !== undefined) {
      platform = argv[++i];
    } else if (arg?.startsWith('--platform=')) {
      platform = arg.slice('--platform='.length);
    } else if (arg === '--arch' && argv[i + 1] !== undefined) {
      arch = argv[++i];
    } else if (arg?.startsWith('--arch=')) {
      arch = arg.slice('--arch='.length);
    } else {
      throw new Error(`未知参数：${String(arg)}（仅支持 --platform / --arch）`);
    }
  }
  return { platform, arch };
}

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

const { platform, arch } = parseTarget(process.argv.slice(2));
const targetKey = `${platform}-${arch}`;

const SUPPORTED_TARGETS = {
  'win32-x64': {
    imgPackages: ['@img/sharp-win32-x64'],
    nodeDir: ['@img', 'sharp-win32-x64', 'lib'],
    dylibDir: null,
  },
  'darwin-arm64': {
    imgPackages: ['@img/sharp-darwin-arm64', '@img/sharp-libvips-darwin-arm64'],
    nodeDir: ['@img', 'sharp-darwin-arm64', 'lib'],
    dylibDir: ['@img', 'sharp-libvips-darwin-arm64', 'lib'],
  },
  'darwin-x64': {
    imgPackages: ['@img/sharp-darwin-x64', '@img/sharp-libvips-darwin-x64'],
    nodeDir: ['@img', 'sharp-darwin-x64', 'lib'],
    dylibDir: ['@img', 'sharp-libvips-darwin-x64', 'lib'],
  },
};

const spec = SUPPORTED_TARGETS[targetKey];
if (spec === undefined) {
  throw new Error(
    `不支持的桌面内核目标：${targetKey}（仅支持 ${Object.keys(SUPPORTED_TARGETS).join(', ')}）`,
  );
}

const sharpDir = packageDir(requireFromMedia, 'sharp');
const requireFromSharp = createRequire(join(sharpDir, 'package.json'));
const packages = [
  { name: 'sharp', from: sharpDir },
  { name: '@img/colour', from: packageDir(requireFromSharp, '@img/colour') },
  ...spec.imgPackages.map((name) => ({ name, from: packageDir(requireFromSharp, name) })),
  { name: 'detect-libc', from: packageDir(requireFromSharp, 'detect-libc') },
  { name: 'semver', from: packageDir(requireFromSharp, 'semver') },
];

await rm(kernelModules, { recursive: true, force: true });
for (const { name, from } of packages) {
  const target = join(kernelModules, name);
  await mkdir(dirname(target), { recursive: true });
  await cp(from, target, { recursive: true, dereference: true });
}

const nativeLib = join(kernelModules, ...spec.nodeDir);
const nativeNode = (await readdir(nativeLib)).find((name) => name.endsWith('.node'));
if (nativeNode === undefined) {
  throw new Error(`sharp 原生模块缺失：${nativeLib}`);
}
if (spec.dylibDir !== null) {
  const vipsLib = join(kernelModules, ...spec.dylibDir);
  const vipsDylib = (await readdir(vipsLib)).find((name) => name.endsWith('.dylib'));
  if (vipsDylib === undefined) {
    throw new Error(`sharp libvips 原生动态库缺失：${vipsLib}`);
  }
}

const bytes = await directorySize(kernelModules);
process.stdout.write(
  `kernel node_modules (${targetKey}): ${kernelModules} (${(bytes / 1024 / 1024).toFixed(2)} MB, ${String(packages.length)} packages)\n`,
);
