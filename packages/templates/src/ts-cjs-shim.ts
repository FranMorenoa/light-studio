/**
 * 为 `esbuild` 将 `typescript`（CJS）打入单文件 ESM 产物时补全 `__filename` / `__dirname`。
 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

function installCjsGlobals(): boolean {
  const filename = fileURLToPath(import.meta.url);
  const holder = globalThis as Record<string, unknown>;
  if (typeof holder['__filename'] !== 'string') {
    holder['__filename'] = filename;
  }
  if (typeof holder['__dirname'] !== 'string') {
    holder['__dirname'] = dirname(filename);
  }
  return true;
}

export const TS_CJS_SHIM_READY: boolean = installCjsGlobals();
