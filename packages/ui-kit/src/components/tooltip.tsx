/**
 * Tooltip & TooltipProvider——基于 `@base-ui/react/tooltip` 的悬停/聚焦说明气泡。
 *
 * 使用 `Trigger render={props.children}` 直接把属性合到宿主按钮/链接上，避免产生
 * 嵌套 `<button>`；Portal 挂载 `.psb-dialog-portal` 作用域以继承暗房变量。
 */
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import type { ReactElement, ReactNode } from 'react';

export interface TooltipProviderProps {
  readonly children: ReactNode;
  readonly delay?: number;
  readonly closeDelay?: number;
}

export function TooltipProvider(props: TooltipProviderProps): ReactElement {
  return (
    <BaseTooltip.Provider delay={props.delay ?? 350} closeDelay={props.closeDelay ?? 80}>
      {props.children}
    </BaseTooltip.Provider>
  );
}

export interface TooltipProps {
  readonly content: ReactNode;
  readonly children: ReactElement;
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly sideOffset?: number;
  readonly disabled?: boolean;
  readonly dataPsb?: string;
}

export function Tooltip(props: TooltipProps): ReactElement {
  const {
    content,
    children,
    side = 'bottom',
    sideOffset = 6,
    disabled = false,
    dataPsb = 'tooltip',
  } = props;

  if (disabled) {
    return children;
  }

  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal className="psb-dialog-portal">
        <BaseTooltip.Positioner
          className="psb-tooltip-positioner"
          side={side}
          sideOffset={sideOffset}
        >
          <BaseTooltip.Popup className="psb-tooltip-popup" data-psb={dataPsb}>
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}
