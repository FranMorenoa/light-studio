/**
 * SplitPane——主区内部的两栏分栏。
 *
 * `ratio` 是左栏占比（0–1），落在 `fr` 单位上随容器伸缩；两栏都 `min-width: 0`
 * 防止长内容撑破栅格。
 */
import type { ReactElement, ReactNode } from 'react';

export interface SplitPaneProps {
  readonly left: ReactNode;
  readonly right: ReactNode;
  readonly ratio?: number;
}

export function SplitPane(props: SplitPaneProps): ReactElement {
  const { left, right, ratio } = props;
  return (
    <div
      className="psb-split-pane"
      data-psb="split-pane"
      style={{ gridTemplateColumns: `${String(ratio ?? 0.5)}fr minmax(0, 1fr)` }}
    >
      <div className="psb-split-pane-left">{left}</div>
      <div className="psb-split-pane-right">{right}</div>
    </div>
  );
}
