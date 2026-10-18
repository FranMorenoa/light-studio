/**
 * site-runtime 的公开面（docs/architecture/packages.md §5.9；ADR-0016 / D-072）。
 * 本切片只交付插槽填充、路径与链接；React 渲染入口与 renderer 沙箱随后补齐。
 */
export const RENDER_CONTRACT_VERSION = 1;

export type { RenderContext } from './render-context.js';
export type { SlotAssignment } from './slots.js';
export type { Result } from './result.js';
export type { RenderedPage } from '@psb/core-schema';

export { fillSlots } from './slots.js';
export { resolveHref } from './href.js';
export { buildSrcset } from './srcset.js';
