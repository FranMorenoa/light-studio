/**
 * PreviewFrame——站点预览框：`src` 指向本地服务的预览/已发布产物页面。
 *
 * `kind` 区分预览（`dist/.preview`）与已发布（`dist/<locale>`）两种产物
 * （C-10：真实预览必须区别于已生效结果），落在 `data-kind` 上由样式与 e2e 消费。
 */
import type { ReactElement } from 'react';

import { DeviceFrame } from './device-frame.js';
import type { DeviceKind } from './device-frame.js';

export interface PreviewFrameProps {
  readonly src: string;
  readonly kind: 'preview' | 'published';
  readonly device?: DeviceKind;
}

export function PreviewFrame(props: PreviewFrameProps): ReactElement {
  return (
    <DeviceFrame device={props.device ?? 'desktop'}>
      <iframe
        className="psb-preview-frame"
        data-psb="preview-frame"
        data-kind={props.kind}
        src={props.src}
        title="站点预览"
      />
    </DeviceFrame>
  );
}
