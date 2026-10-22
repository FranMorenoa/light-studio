/**
 * Skeleton——内容区加载骨架，替代整页 spinner。
 *
 * 三种形态：行（列表 / 表单）、卡（详情）、网格（素材）；形状全部由 CSS
 * 绘制，不加载图片，也不做「几秒后消失」之类的业务计时。
 */
import type { ReactElement } from 'react';

export type SkeletonVariant = 'line' | 'card' | 'grid';

export interface SkeletonProps {
  readonly label: string;
  readonly variant?: SkeletonVariant;
  readonly lines?: number;
  readonly items?: number;
}

function linesOf(count: number): ReactElement[] {
  return Array.from({ length: Math.max(1, count) }, (_, index) => (
    <span className="psb-skeleton-line" data-psb="skeleton-line" key={index} />
  ));
}

export function Skeleton(props: SkeletonProps): ReactElement {
  const variant = props.variant ?? 'line';
  const lines = props.lines ?? 3;
  return (
    <div
      aria-busy="true"
      aria-label={props.label}
      className="psb-skeleton"
      data-psb="skeleton"
      data-variant={variant}
      role="status"
    >
      {variant === 'line' ? linesOf(lines) : null}
      {variant === 'card' ? (
        <>
          <span className="psb-skeleton-block" data-psb="skeleton-block" />
          {linesOf(lines)}
        </>
      ) : null}
      {variant === 'grid'
        ? Array.from({ length: Math.max(1, props.items ?? 6) }, (_, index) => (
            <span className="psb-skeleton-tile" data-psb="skeleton-tile" key={index} />
          ))
        : null}
    </div>
  );
}
