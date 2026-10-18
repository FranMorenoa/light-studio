/**
 * ReadOnlyBanner——只读提示条。
 *
 * 项目被锁、schemaVersion 过旧等场景下，宿主给出原因字符串（查 `i18n` 表得到），
 * 本组件只渲染；`role="status"` 让读屏器主动播报。
 */
import type { ReactElement } from 'react';

export interface ReadOnlyBannerProps {
  readonly reason: string;
}

export function ReadOnlyBanner(props: ReadOnlyBannerProps): ReactElement {
  return (
    <div className="psb-read-only-banner" data-psb="read-only-banner" role="status">
      {props.reason}
    </div>
  );
}
