/**
 * 顶栏 Portal 投影组件（Stage U4）：
 * 将页面编排 / 动线白板 / 页面编辑器的上下文动作无侵入地投影到宿主外壳
 * `#psb-topbar-left-slot` 与 `#psb-topbar-center-slot`（不修改 StudioApp.tsx）。
 * - Node / Vitest SSR 渲染或独立挂载（未找到宿主页插槽）时安全降级为可选 fallback；
 * - 浏览器端在挂载后通过 createPortal 投影到顶栏，彻底避免双顶栏与重复模式按钮。
 */
import { useSyncExternalStore } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface TopbarPortalProps {
  readonly left?: ReactNode;
  readonly center?: ReactNode;
  readonly rightSave?: ReactNode;
  readonly fallback?: ReactNode;
}

const subscribeNoop = (): (() => void) => () => undefined;
const getClientMounted = (): boolean => true;
const getServerMounted = (): boolean => false;

export function TopbarPortal(props: TopbarPortalProps): ReactElement | null {
  const mounted = useSyncExternalStore(subscribeNoop, getClientMounted, getServerMounted);
  const leftEl =
    mounted && typeof document !== 'undefined'
      ? document.getElementById('psb-topbar-left-slot')
      : null;
  const centerEl =
    mounted && typeof document !== 'undefined'
      ? document.getElementById('psb-topbar-center-slot')
      : null;
  const rightSaveEl =
    mounted && typeof document !== 'undefined'
      ? document.getElementById('psb-topbar-right-save-slot')
      : null;

  if (leftEl === null && centerEl === null && rightSaveEl === null) {
    return props.fallback === undefined ? null : <>{props.fallback}</>;
  }

  return (
    <>
      {leftEl !== null && props.left !== undefined ? createPortal(props.left, leftEl) : null}
      {centerEl !== null && props.center !== undefined
        ? createPortal(props.center, centerEl)
        : null}
      {rightSaveEl !== null && props.rightSave !== undefined
        ? createPortal(props.rightSave, rightSaveEl)
        : null}
    </>
  );
}
