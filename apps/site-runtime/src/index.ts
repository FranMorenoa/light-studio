/**
 * @psb/site-runtime-app —— 宿主装配入口。
 *
 * 渲染内核在 packages/site-runtime（P-Q01）；本 app 目前只承担 W16 v3 板块资源的磁盘
 * source 装配（ADR-0062 / D-208）：族根目录由调用方给定，资源契约校验全部在
 * `@psb/templates` 侧完成。
 */
export { createNodeResourceSource, type NodeResourceSource } from './resource-source.js';
