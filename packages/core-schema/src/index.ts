/**
 * @psb/core-schema —— L0 契约形状源。
 * 导出规范见 docs/architecture/packages.md §4：显式点名导出、类型用 `export type`、
 * 每个导出指向契约条款、无默认导出。
 */

// 类型：z.infer 推出的实体形状（docs/specs/data-model.md §3–§6）
export type { Localized } from './primitives.js';

// 函数：纯计算，无 I/O（docs/specs/data-model.md §3、docs/architecture/packages.md §5.1）
export { graphemeCount, zDisplayText, zLocalized } from './primitives.js';

// 常量：基础类型的 zod schema（docs/specs/data-model.md §3）
export { zId, zLocale, zSha256 } from './primitives.js';
