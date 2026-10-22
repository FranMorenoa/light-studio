/**
 * DeviceFrame——设备框：按设备形态给预览内容一个带边框的容器。
 *
 * 平板 / 手机宽度是「设备模拟尺寸」而非响应式断点，暴露成
 * `--psb-device-tablet` / `--psb-device-mobile` 供覆写。
 */
import type { ReactElement, ReactNode } from 'react';

export type DeviceKind = 'desktop' | 'tablet' | 'mobile';

export interface DeviceFrameProps {
  readonly children: ReactNode;
  readonly device?: DeviceKind;
}

export function DeviceFrame(props: DeviceFrameProps): ReactElement {
  return (
    <div
      className="psb-device-frame"
      data-psb="device-frame"
      data-device={props.device ?? 'desktop'}
    >
      {props.children}
    </div>
  );
}
