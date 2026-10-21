/**
 * 壳与页面的共享内联样式。
 *
 * 外观只用 `@psb/ui-tokens` 的 CSS 变量（template-contract.md §7.1 的令牌名），
 * 不写颜色 / 字号 / 间距字面量；变量由 ui-kit（A 树）引入的 tokens.css 提供，
 * A 合入前 dev 里变量未定义，表现为浏览器默认值——这是并行期的已知状态。
 * 尺寸类（三栏宽度等）属于工作台外壳，不在公开站令牌清单里，用少量布局值。
 */
import type { CSSProperties } from 'react';

// 页面留白统一由壳层 `.psb-page` 提供，内层不再叠一层 padding。
export const pageStyle: CSSProperties = {
  padding: 0,
  fontFamily: 'var(--sans)',
  fontSize: 'var(--text-base)',
  color: 'var(--ink)',
  minWidth: 0,
};

export const headingStyle: CSSProperties = {
  fontFamily: 'var(--serif)',
  fontSize: 'var(--text-title)',
  fontWeight: 400,
  color: 'var(--ink)',
  margin: '0 0 var(--space-4)',
};

export const mutedStyle: CSSProperties = {
  color: 'var(--muted)',
  fontSize: 'var(--text-sm)',
  margin: '0 0 var(--space-4)',
};

export const stackStyle: CSSProperties = {
  display: 'grid',
  gap: 'var(--space-3)',
  alignContent: 'start',
};

export const definitionListStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'max-content 1fr',
  columnGap: 'var(--space-4)',
  rowGap: 'var(--space-2)',
  margin: '0 0 var(--space-5)',
};

export const inputStyle: CSSProperties = {
  fontFamily: 'var(--sans)',
  fontSize: 'var(--text-base)',
  color: 'var(--ink)',
  background: 'var(--raised)',
  border: '1px solid var(--line)',
  padding: 'var(--space-2)',
  width: 'min(24rem, 100%)',
};

export const buttonStyle: CSSProperties = {
  fontFamily: 'var(--sans)',
  fontSize: 'var(--text-sm)',
  color: 'var(--ink)',
  background: 'var(--gold-dim)',
  border: '1px solid var(--line)',
  padding: 'var(--space-1) var(--space-3)',
  cursor: 'pointer',
};
