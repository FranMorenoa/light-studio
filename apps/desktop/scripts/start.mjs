/**
 * `pnpm desktop` 的启动器（根脚本 `desktop` → `pnpm --filter @psb/desktop start` → 本文件）。
 *
 * 为什么不经 `electron .` 直接跑：CLI 参数要原样透传给主进程（`--project <根>`），
 * pnpm 脚本的追加参数落在整条 shell 命令尾部，链式 `&&` 下落到哪一段不可靠；
 * 这里用 Node 显式 spawn，参数语义完全可控。cwd 固定在 apps/desktop，`.` 即本包。
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { ensureElectronBinary } from './ensure-electron.mjs';

const appDir = fileURLToPath(new URL('..', import.meta.url));
const electronPath = ensureElectronBinary(appDir);

const child = spawn(electronPath, ['.', ...process.argv.slice(2)], {
  stdio: 'inherit',
  cwd: appDir,
});
child.on('exit', (code) => {
  process.exitCode = code ?? 0;
});
