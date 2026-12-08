/**
 * Studio 运行时模式与会话上下文：向业务页面供给 `runtimeMode` / `authMode` / 登录态 / 退出能力。
 * 缺省值为桌面模式已认证，确保独立单测与 SSR 渲染在不包 Provider 时也能安全运行。
 */
import { createContext, createElement, useContext } from 'react';
import type { ReactElement, ReactNode } from 'react';

import type { AuthModeView, RuntimeModeView } from './types.js';

export interface RuntimeContextValue {
  readonly runtimeMode: RuntimeModeView;
  readonly authMode: AuthModeView;
  readonly authenticated: boolean;
  readonly initialized: boolean;
  readonly onLogout: () => Promise<void>;
}

const DEFAULT_RUNTIME_CONTEXT: RuntimeContextValue = {
  runtimeMode: 'desktop',
  authMode: 'desktop-token',
  authenticated: true,
  initialized: true,
  onLogout: () => Promise.resolve(),
};

export const RuntimeContext = createContext<RuntimeContextValue>(DEFAULT_RUNTIME_CONTEXT);

export interface RuntimeProviderProps {
  readonly value: RuntimeContextValue;
  readonly children?: ReactNode;
}

export function RuntimeProvider(props: RuntimeProviderProps): ReactElement {
  return createElement(RuntimeContext.Provider, { value: props.value }, props.children);
}

export function useRuntimeContext(): RuntimeContextValue {
  return useContext(RuntimeContext);
}
