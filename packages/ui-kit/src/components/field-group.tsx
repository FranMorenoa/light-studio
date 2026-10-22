/**
 * FieldGroup——带标签、提示与错误位的表单字段容器。
 *
 * 结构与可访问性接线（label 的 for、hint / error 的 aria 关联）来自
 * `@base-ui/react/field` 的 Field.Root / Label / Description / Error；
 * `error` 给出时用 `match={true}` 强制显示，显隐由调用方控制（校验结果仍归 zod）。
 */
import { Field } from '@base-ui/react/field';
import type { ReactElement, ReactNode } from 'react';

export interface FieldGroupProps {
  readonly label: string;
  readonly error?: string;
  readonly hint?: string;
  readonly required?: boolean;
  readonly requiredLabel?: string;
  /** 原生控件 id：子节点不是 Field.Control 时用它把 label 关联到输入框。 */
  readonly htmlFor?: string;
  readonly children: ReactNode;
}

export function FieldGroup(props: FieldGroupProps): ReactElement {
  const { label, error, hint, required, requiredLabel, htmlFor, children } = props;
  return (
    <Field.Root
      className="psb-field-group"
      data-psb="field-group"
      data-required={required === true ? 'true' : undefined}
    >
      <Field.Label
        className="psb-field-group-label"
        {...(htmlFor === undefined ? {} : { htmlFor })}
      >
        {label}
        {required === true ? (
          <span className="psb-field-group-required" data-psb="field-group-required">
            {requiredLabel ?? '*'}
          </span>
        ) : null}
      </Field.Label>
      {children}
      {hint === undefined ? null : (
        <Field.Description className="psb-field-group-hint" data-psb="field-group-hint">
          {hint}
        </Field.Description>
      )}
      {error === undefined ? null : (
        <Field.Error className="psb-field-group-error" match={true} role="alert">
          {error}
        </Field.Error>
      )}
    </Field.Root>
  );
}
