/**
 * Steps——流程步骤条（导入页的三步等）。
 *
 * `current` 是 0 基下标：之前为 done，当前为 current，之后为 todo。
 * 组件只负责呈现与可访问性（`aria-current="step"`），不处理跳转。
 */
import type { ReactElement } from 'react';

export interface StepItem {
  readonly label: string;
  readonly description?: string;
}

export interface StepsProps {
  readonly items: readonly StepItem[];
  readonly current: number;
  readonly label?: string;
}

export function Steps(props: StepsProps): ReactElement {
  return (
    <ol aria-label={props.label} className="psb-steps" data-psb="steps">
      {props.items.map((item, index) => {
        const state = index < props.current ? 'done' : index === props.current ? 'current' : 'todo';
        return (
          <li
            aria-current={state === 'current' ? 'step' : undefined}
            className="psb-step"
            data-psb="step"
            data-state={state}
            key={item.label}
          >
            <span aria-hidden="true" className="psb-step-index">
              {index + 1}
            </span>
            <span className="psb-step-text">
              <span className="psb-step-label">{item.label}</span>
              {item.description === undefined ? null : (
                <span className="psb-step-description">{item.description}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
