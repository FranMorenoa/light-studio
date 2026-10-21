/**
 * ReadOnlyBanner——只读提示条（InlineAlert 的警告变体）。
 *
 * 项目被锁、schemaVersion 过旧等场景下，宿主给出原因字符串（查 `i18n` 表得到），
 * 本组件只渲染；`role="status"` 让读屏器主动播报，但不打断当前操作。
 */
import type { ReactElement } from 'react';

import { InlineAlert } from './inline-alert.js';

export interface ReadOnlyBannerProps {
  readonly reason: string;
}

export function ReadOnlyBanner(props: ReadOnlyBannerProps): ReactElement {
  return (
    <InlineAlert role="status" tone="warning">
      {props.reason}
    </InlineAlert>
  );
}
