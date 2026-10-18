import { createElement } from 'react';
import type { ReactElement, ReactNode } from 'react';

/**
 * `createElement` 的窄化包装。
 *
 * `data-slot` / `data-unmapped` / `data-renderer` 是模板样式与测试都依赖的钩子
 * （template-contract §6.1、§10.3），但 `@types/react` 的 props 类型里没有 `data-*`；
 * 直接写对象字面量会被多余属性检查拦下。这里只放宽 props 的静态形状，运行时仍是原生
 * `createElement`，不引入任何封装语义。
 */
export type CreateElement = (
  type: string,
  props?: Record<string, unknown> | null,
  ...children: ReactNode[]
) => ReactElement;

/** 见上方说明：本包唯一的元素工厂。 */
export const create = createElement as unknown as CreateElement;
