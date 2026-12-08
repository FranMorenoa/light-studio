/**
 * Switch——基于 `@base-ui/react/switch` 的暗房开关控件。
 */
import { Switch as BaseSwitch } from '@base-ui/react/switch';
import type { ReactElement, ReactNode } from 'react';

export interface SwitchProps {
  readonly checked?: boolean;
  readonly defaultChecked?: boolean;
  readonly onCheckedChange?: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly name?: string;
  readonly label?: ReactNode;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly dataPsb?: string;
}

export function Switch(props: SwitchProps): ReactElement {
  const {
    checked,
    defaultChecked,
    onCheckedChange,
    disabled = false,
    id,
    name,
    label,
    ariaLabel,
    className,
    dataPsb = 'switch',
  } = props;

  const control = (
    <BaseSwitch.Root
      aria-label={label === undefined ? ariaLabel : undefined}
      className={className === undefined ? 'psb-switch-root' : `psb-switch-root ${className}`}
      data-psb={dataPsb}
      disabled={disabled}
      id={id}
      name={name}
      onCheckedChange={(nextChecked) => {
        onCheckedChange?.(nextChecked);
      }}
      {...(checked !== undefined ? { checked } : {})}
      {...(defaultChecked !== undefined ? { defaultChecked } : {})}
    >
      <BaseSwitch.Thumb className="psb-switch-thumb" />
    </BaseSwitch.Root>
  );

  if (label === undefined) {
    return control;
  }

  return (
    <label className="psb-switch" data-disabled={disabled ? 'true' : undefined}>
      {control}
      <span className="psb-switch-label">{label}</span>
    </label>
  );
}
