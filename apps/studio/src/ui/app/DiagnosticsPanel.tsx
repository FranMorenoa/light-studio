/**
 * 右栏诊断面板：DiagnosisList + 一个「运行检查」动作。
 * 条目是 DiagnosisView（调用方已按 code 查表拼好字符串），本组件只渲染；
 * 空 / 检查中两种状态在这里切换。
 */
import type { ReactElement } from 'react';
import { DiagnosisList, Toolbar } from '@psb/ui-kit';
import type { DiagnosisView } from '@psb/ui-kit';

import { messages } from './messages.js';
import { buttonStyle, headingStyle, mutedStyle } from './styles.js';

export interface DiagnosticsPanelProps {
  readonly items: readonly DiagnosisView[];
  readonly checking: boolean;
  readonly onRunCheck: () => void;
}

export function DiagnosticsPanel(props: DiagnosticsPanelProps): ReactElement {
  return (
    <section aria-label={messages.aside.heading}>
      <h2 style={headingStyle}>{messages.aside.heading}</h2>
      <Toolbar>
        <button
          type="button"
          style={buttonStyle}
          disabled={props.checking}
          onClick={props.onRunCheck}
        >
          {props.checking ? messages.aside.checking : messages.aside.runCheck}
        </button>
      </Toolbar>
      {props.items.length === 0 ? (
        <p style={mutedStyle}>{messages.aside.empty}</p>
      ) : (
        <DiagnosisList items={props.items} />
      )}
    </section>
  );
}
