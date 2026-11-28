/**
 * 页面列表的纯模型函数：行菜单「设为首页」的入口判据。
 *
 * 独立成文件的原因：组件文件只导出组件（react-refresh 纪律，Wave 12 起
 * PagesPage 的模块级文案快照教训同源）；纯函数放模型文件（`page-editor-model.ts`
 * 的 `localizedIntroText` 先例），单测直接咬判据矩阵——行菜单项在 Portal 里，
 * SSR 不可见，开态交互归 e2e。
 */
import type { PageSummaryView } from '../data/types.js';

/**
 * 「设为首页」入口判据（ADR-0086 / D-242，与服务端拒绝面同向，双保险）：
 * 合规候选 = 普通页（about / gallery / custom）、未撤下、根级（parentId === null）
 * 且没有子页——首页行与详情预设行不在候选（kind 判据天然排除）；当前首页带子页时
 * 全部行都不出现：原首页换址会让子页地址 `index/…` 破前缀，服务端同判据拒绝并回
 * `children`（入口先隐藏，不让用户点完确认再被打回）。
 */
export function canOfferSetHome(
  page: Pick<PageSummaryView, 'id' | 'kind' | 'withdrawn' | 'parentId'>,
  pages: readonly PageSummaryView[],
): boolean {
  if (page.kind !== 'about' && page.kind !== 'gallery' && page.kind !== 'custom') {
    return false;
  }
  if (page.withdrawn || page.parentId !== null) {
    return false;
  }
  if (pages.some((child) => child.parentId === page.id)) {
    return false;
  }
  const home = pages.find((candidate) => candidate.kind === 'home');
  return home === undefined || !pages.some((child) => child.parentId === home.id);
}
