/**
 * ImportQueueRow——素材导入队列的一行。
 *
 * `progress` 是 0–1 的比例，直接落在原生 `<progress>` 上（max=1）；
 * `data-status` 驱动按状态着色，本组件不做「完成了几秒后自动消失」之类的业务判断。
 */
import type { ReactElement } from 'react';

export interface ImportQueueRowProps {
  readonly name: string;
  readonly status: 'pending' | 'running' | 'done' | 'failed';
  readonly progress?: number;
}

export function ImportQueueRow(props: ImportQueueRowProps): ReactElement {
  return (
    <div className="psb-import-queue-row" data-psb="import-queue-row" data-status={props.status}>
      <span className="psb-import-queue-row-name">{props.name}</span>
      <progress className="psb-import-queue-row-progress" max={1} value={props.progress ?? 0} />
    </div>
  );
}
