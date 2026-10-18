#!/usr/bin/env node
/**
 * `psb` 的可执行入口（`packages.md` §5.12 的 `bin`）。
 *
 * 只做三件事：造生产依赖、调 `main`、把返回的退出码交给 `process.exitCode`。
 * **不调用 `process.exit`**：stdout 写完可能还没刷到管道，硬退会截断 JSON 信封；
 * 设 `process.exitCode` 让事件循环自然收尾，退出码一样正确。
 */

import { systemDeps } from './deps.js';
import { main } from './main.js';

const exitCode = await main(process.argv.slice(2), systemDeps());
process.exitCode = exitCode;
