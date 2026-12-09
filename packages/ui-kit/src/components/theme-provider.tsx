import { useEffect } from 'react';
import type { ReactElement, ReactNode } from 'react';

/**
 * 工作台主题（工具蓝暗色 / 浅色）。
 *
 * 根容器 `.psb-theme` 与 `html` 同步写入 `[data-theme]`，并监听 `body` 下动态挂出的
 * Base UI `.psb-dialog-portal`（Select / Menu / Dialog / Tooltip / Lightbox），保证浮层
 * 与主界面始终处于同一主题。
 */
export type ThemeName = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'psb.studio.theme';

export interface ThemeProviderProps {
  readonly children: ReactNode;
  readonly theme?: ThemeName;
  /** 是否把显式传入或恢复后的主题写入 localStorage（测试可关闭，默认开启）。 */
  readonly persist?: boolean;
}

export function normalizeThemeName(value: unknown): ThemeName {
  return value === 'light' ? 'light' : 'dark';
}

export function readStoredTheme(): ThemeName {
  if (typeof window === 'undefined') {
    return 'dark';
  }
  try {
    return normalizeThemeName(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'dark';
  }
}

export function writeStoredTheme(theme: ThemeName): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // 禁用存储或隐私模式下忽略，不影响界面渲染。
  }
}

function applyThemeToPortalElement(node: Element, theme: ThemeName): void {
  if (node.classList.contains('psb-dialog-portal')) {
    node.setAttribute('data-theme', theme);
  }
  const nested = node.querySelectorAll('.psb-dialog-portal');
  for (const child of nested) {
    child.setAttribute('data-theme', theme);
  }
}

export function syncPortalThemes(theme: ThemeName): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.dataset.theme = theme;
  const portals = document.querySelectorAll('.psb-dialog-portal');
  for (const portal of portals) {
    portal.setAttribute('data-theme', theme);
  }
}

function ThemeEffectBridge(props: { readonly theme: ThemeName; readonly persist: boolean }): null {
  useEffect(() => {
    syncPortalThemes(props.theme);
    if (props.persist) {
      writeStoredTheme(props.theme);
    }
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
      return undefined;
    }
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) {
            applyThemeToPortalElement(node, props.theme);
          }
        }
      }
    });
    if (document.body !== null) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
    return () => {
      observer.disconnect();
    };
  }, [props.theme, props.persist]);

  return null;
}

export function ThemeProvider(props: ThemeProviderProps): ReactElement {
  const theme = normalizeThemeName(props.theme ?? readStoredTheme());
  const persist = props.persist ?? props.theme !== undefined;

  return (
    <div className="psb-theme" data-psb="theme-provider" data-theme={theme}>
      <ThemeEffectBridge persist={persist} theme={theme} />
      {props.children}
    </div>
  );
}
