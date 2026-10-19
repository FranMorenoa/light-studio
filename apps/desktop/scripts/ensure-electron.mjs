/**
 * Electron 二进制自检（pnpm 12 默认不跑第三方包的 postinstall，`pnpm install` 后
 * `node_modules/electron/dist` 可能是空的；这里在启动前补一次下载）。
 *
 * 有 `path.txt` 就当二进制在位，直接返回 exe 路径；否则跑 electron 自带的
 * install.js（默认走国内镜像，已显式设置过的环境变量优先）。不引第三方依赖。
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/';

/** 返回 Electron 可执行文件的绝对路径；下载失败抛错并说明手动补救办法。 */
export function ensureElectronBinary(appDir) {
  const require = createRequire(join(appDir, 'package.json'));
  const electronDir = join(require.resolve('electron/package.json'), '..');
  if (!existsSync(join(electronDir, 'path.txt'))) {
    const result = spawnSync(process.execPath, [join(electronDir, 'install.js')], {
      stdio: 'inherit',
      env: { ...process.env, ELECTRON_MIRROR: process.env.ELECTRON_MIRROR ?? ELECTRON_MIRROR },
    });
    if (result.status !== 0 || !existsSync(join(electronDir, 'path.txt'))) {
      throw new Error(
        `Electron 二进制下载失败（可设 ELECTRON_MIRROR=${ELECTRON_MIRROR} 后重跑，` +
          `或手动执行：node ${join(electronDir, 'install.js')}）`,
      );
    }
  }
  return require('electron');
}
