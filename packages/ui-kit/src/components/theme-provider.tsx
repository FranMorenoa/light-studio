/**
 * ThemeProvider——工作台主题根：给整棵界面树套上黑金令牌的底面、文字与焦点环。
 *
 * 令牌值来自 `@psb/ui-tokens/tokens.css`（由 `src/index.ts` 随包引入）；
 * 本组件不做主题切换逻辑——工作台只有一套深色主题（D-007：外观自研，无组件库基座）。
 */
import type { ReactElement, ReactNode } from 'react';

export interface ThemeProviderProps {
  readonly children: ReactNode;
}

export function ThemeProvider(props: ThemeProviderProps): ReactElement {
  return (
    <div className="psb-theme" data-psb="theme-provider">
      {props.children}
    </div>
  );
}
