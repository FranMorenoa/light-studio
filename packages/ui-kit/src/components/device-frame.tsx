/**
 * DeviceFrame——设备框：按设备形态给预览内容一个带边框的容器。
 *
 * 平板 / 手机宽度是「设备模拟尺寸」而非响应式断点，暴露成
 * `--psb-device-tablet` / `--psb-device-mobile` 供覆写。`maxWidth` 是 Wave 12 S5
 * 的宽度档位（390 / 767 / 1120 / 1600）：给出时以像素封顶（style 内联，优先于
 * data-device 的类上限），data-device 仍表达形态语义供样式与 e2e 消费。
 */
import type { CSSProperties, ReactElement, ReactNode } from 'react';

export type DeviceKind = 'desktop' | 'tablet' | 'mobile';

export interface DeviceFrameProps {
  readonly children: ReactNode;
  readonly device?: DeviceKind;
  /** 宽度档位（px）；缺省沿用 data-device 的类上限。 */
  readonly maxWidth?: number;
}

export function DeviceFrame(props: DeviceFrameProps): ReactElement {
  const style: CSSProperties | undefined =
    props.maxWidth === undefined ? undefined : { maxWidth: `${String(props.maxWidth)}px` };
  return (
    <div
      className="psb-device-frame"
      data-psb="device-frame"
      data-device={props.device ?? 'desktop'}
      {...(style === undefined ? {} : { style })}
    >
      {props.children}
    </div>
  );
}
