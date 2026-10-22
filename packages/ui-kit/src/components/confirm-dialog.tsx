/**
 * ConfirmDialog——确认对话框（危险操作的二次确认等）。
 *
 * 行为（焦点陷阱、Esc / 点背景关闭、aria）来自 `@base-ui/react/dialog`；
 * `Popup` 必须在 `Portal` 里（Base UI 1.9 强制）。
 *
 * 回调语义：确认/取消按钮各只触发一个回调（宿主负责翻转 `open`）；
 * Esc 或点击背景经 `onOpenChange(false)` 归入「取消」。
 * 已知边界：Portal 内容不进 `renderToStaticMarkup` 输出（React 服务端渲染
 * 丢弃传送门），开态结构由单测直接调组件断言元素树，见 `tests/unit/ui-kit/`。
 */
import { Dialog } from '@base-ui/react/dialog';
import type { ReactElement } from 'react';

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  /** 第三动作（未保存离开的「放弃改动」）：排在取消之后、确认之前。 */
  readonly alternateAction?: Readonly<{
    readonly label: string;
    readonly onClick: () => void;
    readonly disabled?: boolean;
  }>;
  readonly tone?: 'default' | 'danger';
  readonly pending?: boolean;
  readonly pendingLabel?: string;
}

export function ConfirmDialog(props: ConfirmDialogProps): ReactElement | null {
  const {
    open,
    title,
    message,
    onConfirm,
    onCancel,
    confirmLabel,
    cancelLabel,
    alternateAction,
    tone,
    pending,
    pendingLabel,
  } = props;
  if (!open) {
    return null;
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && pending !== true) {
          onCancel();
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="psb-dialog-backdrop" />
        <Dialog.Popup className="psb-dialog" data-psb="confirm-dialog">
          <Dialog.Title className="psb-dialog-title">{title}</Dialog.Title>
          <Dialog.Description className="psb-dialog-message">{message}</Dialog.Description>
          <div className="psb-dialog-actions">
            {/* 取消按钮在前：Base UI 默认把焦点给第一个可聚焦项，安全选项即默认焦点。 */}
            <button
              className="psb-button"
              data-psb="confirm-dialog-cancel"
              disabled={pending === true}
              type="button"
              onClick={onCancel}
            >
              {cancelLabel ?? '取消'}
            </button>
            {alternateAction === undefined ? null : (
              <button
                className="psb-button"
                data-psb="confirm-dialog-alternate"
                disabled={pending === true || alternateAction.disabled === true}
                type="button"
                onClick={alternateAction.onClick}
              >
                {alternateAction.label}
              </button>
            )}
            <button
              aria-busy={pending === true ? 'true' : undefined}
              className={
                tone === 'danger'
                  ? 'psb-button psb-button--danger'
                  : 'psb-button psb-button--primary'
              }
              data-psb="confirm-dialog-confirm"
              disabled={pending === true}
              type="button"
              onClick={onConfirm}
            >
              {pending === true
                ? (pendingLabel ?? confirmLabel ?? '确认')
                : (confirmLabel ?? '确认')}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
