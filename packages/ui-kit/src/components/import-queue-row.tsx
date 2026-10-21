/**
 * ImportQueueRow——素材导入队列的一行。
 *
 * 65×65 缩略图 + 文件名 + 尺寸 / 大小 + 状态；`progress` 是 0–1 的比例，
 * 落在原生 `<progress>` 上（max=1）。重复项用 `skipped` 状态，不伪装成
 * 进行中或失败；`error` 是调用方给的原因文案，组件不做业务判断。
 */
import type { ReactElement } from 'react';

export interface ImportQueueRowProps {
  readonly name: string;
  readonly status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  readonly progress?: number | undefined;
  readonly thumbnailUrl?: string | null;
  readonly detail?: string;
  readonly statusLabel?: string;
  readonly error?: string;
}

export function ImportQueueRow(props: ImportQueueRowProps): ReactElement {
  return (
    <div className="psb-import-queue-row" data-psb="import-queue-row" data-status={props.status}>
      <span aria-hidden="true" className="psb-import-queue-row-thumb">
        {props.thumbnailUrl === null || props.thumbnailUrl === undefined ? null : (
          <img alt="" data-psb="import-queue-thumb" src={props.thumbnailUrl} />
        )}
      </span>
      <span className="psb-import-queue-row-main">
        <span className="psb-import-queue-row-name">{props.name}</span>
        {props.detail === undefined ? null : (
          <span className="psb-import-queue-row-detail">{props.detail}</span>
        )}
        {props.error === undefined ? null : (
          <span className="psb-import-queue-row-error">{props.error}</span>
        )}
      </span>
      {props.statusLabel === undefined ? null : (
        <span className="psb-import-queue-row-status">{props.statusLabel}</span>
      )}
      {props.status === 'skipped' ? null : (
        <progress className="psb-import-queue-row-progress" max={1} value={props.progress ?? 0} />
      )}
    </div>
  );
}
