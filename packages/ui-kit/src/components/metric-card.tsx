/**
 * MetricCard——总览页的单一指标（标签 + 大号数值 + 可选脚注）。
 *
 * 纯展示：数值由调用方从已有投影里算好，组件不做格式化或业务判断。
 */
import type { ReactElement, ReactNode } from 'react';

export interface MetricCardProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
}

export function MetricCard(props: MetricCardProps): ReactElement {
  return (
    <div className="psb-metric-card" data-psb="metric-card">
      <span className="psb-metric-card-label">{props.label}</span>
      <strong className="psb-metric-card-value">{props.value}</strong>
      {props.hint === undefined ? null : <span className="psb-metric-card-hint">{props.hint}</span>}
    </div>
  );
}
