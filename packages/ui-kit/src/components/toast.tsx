/**
 * Toast——瞬时成功 / 失败反馈（复制路径、在文件夹中显示等）。
 *
 * 只做展示：消息与自动消失的定时器都由持有状态的页面管理。组件不渲染任何
 * 可聚焦元素，`role="status"` + `aria-live="polite"` 由读屏器排队播报，
 * 不打断当前焦点（任务书 §5.7）。
 */
import type { ReactElement, ReactNode } from 'react';

export type ToastTone = 'info' | 'success' | 'danger';

export interface ToastProps {
  readonly message: ReactNode | null;
  readonly tone?: ToastTone;
}

export function Toast(props: ToastProps): ReactElement | null {
  if (props.message === null) {
    return null;
  }
  return (
    <div
      aria-atomic="true"
      aria-live="polite"
      className="psb-toast"
      data-psb="toast"
      data-tone={props.tone ?? 'success'}
      role="status"
    >
      {props.message}
    </div>
  );
}
