/**
 * Toolbar——顶部工具条容器。
 *
 * 行为（roving focus、方向键移动焦点）来自 `@base-ui/react/toolbar` 的
 * `Toolbar.Root`（渲染 `role="toolbar"`）；本包是全仓唯一允许 import 它的地方。
 */
import { Toolbar as ToolbarPrimitive } from '@base-ui/react/toolbar';
import type { ReactElement, ReactNode } from 'react';

export interface ToolbarProps {
  readonly children: ReactNode;
}

export function Toolbar(props: ToolbarProps): ReactElement {
  return (
    <ToolbarPrimitive.Root className="psb-toolbar" data-psb="toolbar">
      {props.children}
    </ToolbarPrimitive.Root>
  );
}
