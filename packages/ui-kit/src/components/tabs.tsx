/**
 * Tabs——基于 `@base-ui/react/tabs` 的页签切换组件。
 *
 * 支持 `underline`（下划线页签，适合设置/属性分区）与 `segmented`（紧凑胶囊分段，
 * 适合编辑器模式或画廊/列表切换）。
 */
import { Tabs as BaseTabs } from '@base-ui/react/tabs';
import type { ReactElement, ReactNode } from 'react';

export interface TabItem {
  readonly value: string;
  readonly label: ReactNode;
  readonly content?: ReactNode;
  readonly disabled?: boolean;
  readonly testId?: string;
}

export interface TabsProps {
  readonly items: readonly TabItem[];
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  readonly label?: string;
  readonly variant?: 'underline' | 'segmented';
  readonly orientation?: 'horizontal' | 'vertical';
  readonly className?: string;
  readonly dataPsb?: string;
}

export function Tabs(props: TabsProps): ReactElement {
  const {
    items,
    value,
    defaultValue,
    onValueChange,
    label,
    variant = 'underline',
    orientation = 'horizontal',
    className,
    dataPsb = 'tabs',
  } = props;

  return (
    <BaseTabs.Root
      className={className === undefined ? 'psb-tabs' : `psb-tabs ${className}`}
      data-psb={dataPsb}
      data-variant={variant}
      onValueChange={(nextValue) => {
        if (typeof nextValue === 'string') {
          onValueChange?.(nextValue);
        }
      }}
      orientation={orientation}
      {...(value !== undefined ? { value } : {})}
      {...(defaultValue !== undefined ? { defaultValue } : {})}
    >
      <BaseTabs.List aria-label={label} className="psb-tabs-list" data-psb={`${dataPsb}-list`}>
        {items.map((item) => (
          <BaseTabs.Tab
            className="psb-tabs-tab"
            data-psb={`${dataPsb}-tab`}
            data-testid={item.testId}
            disabled={item.disabled === true}
            key={item.value}
            value={item.value}
          >
            {item.label}
          </BaseTabs.Tab>
        ))}
      </BaseTabs.List>
      {items.map((item) =>
        item.content === undefined ? null : (
          <BaseTabs.Panel
            className="psb-tabs-panel"
            data-psb={`${dataPsb}-panel`}
            key={item.value}
            value={item.value}
          >
            {item.content}
          </BaseTabs.Panel>
        ),
      )}
    </BaseTabs.Root>
  );
}
