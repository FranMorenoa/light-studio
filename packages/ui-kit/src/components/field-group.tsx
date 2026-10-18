/**
 * FieldGroup——带标签与错误位的表单字段容器。
 *
 * 结构与可访问性接线（label 的 for、error 的 aria 关联）来自
 * `@base-ui/react/field` 的 Field.Root / Label / Error；`error` 给出时
 * 用 `match={true}` 强制显示，显隐由调用方控制（校验结果仍归 zod，见 D-007）。
 */
import { Field } from '@base-ui/react/field';
import type { ReactElement, ReactNode } from 'react';

export interface FieldGroupProps {
  readonly label: string;
  readonly error?: string;
  readonly children: ReactNode;
}

export function FieldGroup(props: FieldGroupProps): ReactElement {
  const { label, error, children } = props;
  return (
    <Field.Root className="psb-field-group" data-psb="field-group">
      <Field.Label className="psb-field-group-label">{label}</Field.Label>
      {children}
      {error === undefined ? null : (
        <Field.Error className="psb-field-group-error" match={true} role="alert">
          {error}
        </Field.Error>
      )}
    </Field.Root>
  );
}
