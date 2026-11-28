/**
 * W16 S7 P5 本地图标几何表（ADR-0080 / D-230）。
 *
 * 事实清单：85 个已适配块里有 51 个 HTML 使用 Material Symbols 图标字体类，实际出现的
 * token 共 18 个。原设计的图标字体没有随附字体文件，浏览器会回退成裸英文 token 文本；
 * 本表给出每个 token 的本地 SVG 几何实现（viewBox 24×24，stroke 用 currentColor，个别
 * 实心形状内联 fill="currentColor"），替换后随原字号类以 `1em` 尺寸渲染。
 *
 * 几何是本仓自绘的简单箭头/对勾/框线实现，不是任何图标库路径的复制；本模块不引入依赖、
 * 不产生网络请求。token 名保留原文仅作为审计标记（`data-psb-icon`），不再参与渲染。
 */

/** 单个图标的内联几何：`<svg>` 的子元素标记（不含 `<svg>` 本身）。 */
export type IconGeometry = string;

/**
 * token → 几何。键集即为「本派生层认识的全部 token」；未知 token 在派生层必须整体失败
 * （`block-derivation.ts` 的未知 token 清单），不允许半套产物或裸英文兜底。
 */
export const ICON_GEOMETRY: Readonly<Record<string, IconGeometry>> = {
  center_focus_strong:
    '<path d="M4 8V6a2 2 0 0 1 2-2h2"/><path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M20 16v2a2 2 0 0 1-2 2h-2"/><path d="M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3.5" fill="currentColor" stroke="none"/>',
  arrow_forward: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  verified:
    '<path d="M12 3l2.1 1.5 2.6-.2 1 2.4 2.2 1.4-.6 2.5.6 2.5-2.2 1.4-1 2.4-2.6-.2L12 21l-2.1-1.5-2.6.2-1-2.4L4.1 15.9l.6-2.5-.6-2.5 2.2-1.4 1-2.4 2.6.2Z"/><path d="M9.5 12l1.8 1.8 3.4-3.6"/>',
  call_made: '<path d="M5 19L19 5"/><path d="M11 5h8v8"/>',
  view_column:
    '<rect x="4" y="5" width="4" height="14" rx="1"/><rect x="10" y="5" width="4" height="14" rx="1"/><rect x="16" y="5" width="4" height="14" rx="1"/>',
  open_in_full:
    '<path d="M21 3h-6"/><path d="M21 3v6"/><path d="M21 3l-8 8"/><path d="M3 21h6"/><path d="M3 21v-6"/><path d="M3 21l8-8"/>',
  north_east: '<path d="M6 18L18 6"/><path d="M9 6h9v9"/>',
  grid_goldenratio:
    '<path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>',
  expand_more: '<path d="M6 9l6 6 6-6"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4Z"/>',
  fullscreen:
    '<path d="M4 9V5a1 1 0 0 1 1-1h4"/><path d="M15 4h4a1 1 0 0 1 1 1v4"/><path d="M20 15v4a1 1 0 0 1-1 1h-4"/><path d="M9 20H5a1 1 0 0 1-1-1v-4"/>',
  favorite:
    '<path d="M12 20s-7-4.5-9-9c-1.2-2.7.6-6 3.7-6C8.6 5 10.5 6.2 12 8c1.5-1.8 3.4-3 5.3-3 3.1 0 4.9 3.3 3.7 6-2 4.5-9 9-9 9Z" fill="currentColor" stroke="none"/>',
  arrow_downward: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
  arrow_back: '<path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/>',
  chevron_left: '<path d="M14.5 6L8.5 12l6 6"/>',
  chevron_right: '<path d="M9.5 6l6 6-6 6"/>',
  mouse: '<rect x="8" y="3" width="8" height="18" rx="4"/><path d="M12 7v3"/>',
};

/** 派生层认识的 token 集合（排序后导出，清单/测试断言用）。 */
export const KNOWN_ICON_TOKENS: readonly string[] = Object.keys(ICON_GEOMETRY).sort();

/**
 * 渲染单枚图标为内联 `<svg>`。装饰图标统一 `aria-hidden="true"`：这些 token 在原设计里
 * 都是伴生装饰（语义由相邻文本承载），父级可交互结构保持不动，点击区域不受影响。
 */
export function renderIconSvg(token: string): string {
  const body = ICON_GEOMETRY[token];
  if (body === undefined) {
    throw new Error(`unknown icon token: ${token}`);
  }
  return (
    '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' +
    `focusable="false" data-psb-icon="${token}">${body}</svg>`
  );
}
