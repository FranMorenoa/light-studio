/**
 * ThemeProvider——工作台主题根：给整棵界面树套上角色令牌的底面、文字与焦点环。
 *
 * 令牌值来自 `workbench-theme.css`（本包 `src/index.ts` 随包引入）；本组件不做
 * 主题切换逻辑——工作台只有一套深色主题（D-007：外观自研，无组件库基座）。
 * `theme` 只留 `dark`：浅色主题的入口已预留，B1 不交付浅色值与切换 UI。
 */
import type { ReactElement, ReactNode } from 'react';

export type ThemeName = 'dark';

export interface ThemeProviderProps {
  readonly children: ReactNode;
  readonly theme?: ThemeName;
}

export function ThemeProvider(props: ThemeProviderProps): ReactElement {
  return (
    <div className="psb-theme" data-theme={props.theme ?? 'dark'} data-psb="theme-provider">
      {props.children}
    </div>
  );
}
