/**
 * 构建收尾：把 `src/preload.cjs` 与启动页三件套拷进 dist（preload 不能是 TS——沙箱
 * 不走 Node 的类型剥离，见 ADR-0028 执行记录；tsc 只管 src 下的 .ts，CJS/HTML/JS/CSS
 * 在这里随产物同步）。
 */
import { copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
copyFileSync(`${here}src/preload.cjs`, `${here}dist/preload.cjs`);
for (const asset of ['launcher.html', 'launcher.js', 'launcher.css']) {
  copyFileSync(`${here}src/${asset}`, `${here}dist/${asset}`);
}
