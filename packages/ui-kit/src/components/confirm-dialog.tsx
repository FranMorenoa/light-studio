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
}

export function ConfirmDialog(props: ConfirmDialogProps): ReactElement | null {
  const { open, title, message, onConfirm, onCancel } = props;
  if (!open) {
    return null;
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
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
            <button
              className="psb-button"
              data-psb="confirm-dialog-cancel"
              type="button"
              onClick={onCancel}
            >
              取消
            </button>
            <button
              className="psb-button psb-button--primary"
              data-psb="confirm-dialog-confirm"
              type="button"
              onClick={onConfirm}
            >
              确认
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
