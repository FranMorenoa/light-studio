/**
 * AddressInput——站点地址输入框。
 *
 * 行为（焦点、受控值）来自 `@base-ui/react/input`（`Input`，即 Field.Control 的
 * 薄封装），`onValueChange` 直通本组件的 `onChange(next: string)`；
 * `invalid` / `disabled` 落在原生 `aria-invalid` / `disabled` 上。
 */
import { Input } from '@base-ui/react/input';
import type { ReactElement } from 'react';

export interface AddressInputProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
}

export function AddressInput(props: AddressInputProps): ReactElement {
  const { value, onChange, disabled, invalid } = props;
  return (
    <Input
      className="psb-address-input"
      data-psb="address-input"
      value={value}
      onValueChange={onChange}
      aria-invalid={invalid === true}
      disabled={disabled === true}
    />
  );
}
