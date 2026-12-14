/**
 * site-runtime 的公开面（docs/architecture/packages.md §5.9；ADR-0016 / D-072）。
 * 三件事：插槽填充与路径、React 静态渲染、renderer.mjs 受控沙箱。
 */
export const RENDER_CONTRACT_VERSION = 1;
export const BLOCK_RENDER_CONTRACT_VERSION = 4;
export { renderBlock, renderBlockPage } from './blocks.js';
export type {
  BlockOutputFile,
  BlockRenderBundle,
  RenderedBlockPage,
  RuntimeVendorAsset,
  RuntimeVendorId,
  RuntimeVendorMap,
} from './blocks.js';
export { BLOCK_ENHANCEMENT_SOURCE } from './block-enhancement.js';
export { ANTI_THEFT_CSS, buildAntiTheftScriptSource } from './anti-theft.js';
export { LIGHTBOX_CSS, LIGHTBOX_SCRIPT_SOURCE } from './lightbox.js';
export {
  BLOCK_SCROLL_TRANSITION_SOURCE,
  hasActiveScrollTransitions,
} from './scroll-transitions.js';
export { SITE_SURFACE_SEAM_CSS, buildSiteThemeStylesheet } from './theme-css.js';
export {
  LOCALE_SWITCHER_SCRIPT_SOURCE,
  NEUTRAL_CHROME_CSS,
  renderNeutralChrome,
} from './neutral-chrome.js';
export { renderNeutralState } from './neutral-state.js';

export type { RenderContext } from './render-context.js';
export type { SlotAssignment } from './slots.js';
export type { Result } from './result.js';
export type { RenderedPage } from '@psb/core-schema';

export { fillSlots } from './slots.js';
export { resolveHref } from './href.js';
export { buildSrcset } from './srcset.js';
export { renderPage } from './page.js';
export { renderMovedAlias, renderWithdrawn } from './aliases.js';
export { runRendererScript } from './sandbox.js';
