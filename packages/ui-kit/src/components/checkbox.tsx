/**
 * Checkbox——基于 `@base-ui/react/checkbox` 的暗房复选框控件。
 */
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import type { ReactElement, ReactNode } from 'react';

export interface CheckboxProps {
  readonly checked?: boolean;
  readonly defaultChecked?: boolean;
  readonly indeterminate?: boolean;
  readonly onCheckedChange?: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly id?: string;
  readonly name?: string;
  readonly label?: ReactNode;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly dataPsb?: string;
}

export function Checkbox(props: CheckboxProps): ReactElement {
  const {
    checked,
    defaultChecked,
    indeterminate = false,
    onCheckedChange,
    disabled = false,
    id,
    name,
    label,
    ariaLabel,
    className,
    dataPsb = 'checkbox',
  } = props;

  const box = (
    <BaseCheckbox.Root
      aria-label={label === undefined ? ariaLabel : undefined}
      className={className === undefined ? 'psb-checkbox-root' : `psb-checkbox-root ${className}`}
      data-psb={dataPsb}
      disabled={disabled}
      id={id}
      indeterminate={indeterminate}
      name={name}
      onCheckedChange={(nextChecked) => {
        onCheckedChange?.(nextChecked);
      }}
      {...(checked !== undefined ? { checked } : {})}
      {...(defaultChecked !== undefined ? { defaultChecked } : {})}
    >
      <BaseCheckbox.Indicator className="psb-checkbox-indicator" keepMounted={false}>
        {indeterminate ? (
          <svg
            aria-hidden="true"
            fill="none"
            height="12"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 16 16"
            width="12"
          >
            <path d="M3.5 8h9" />
          </svg>
        ) : (
          <svg
            aria-hidden="true"
            fill="none"
            height="12"
            stroke="currentColor"
            strokeWidth="2"
            viewBox="0 0 16 16"
            width="12"
          >
            <path d="m3.5 8.2 3 3 6-6.2" />
          </svg>
        )}
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );

  if (label === undefined) {
    return box;
  }

  return (
    <label className="psb-checkbox" data-disabled={disabled ? 'true' : undefined}>
      {box}
      <span className="psb-checkbox-label">{label}</span>
    </label>
  );
}
