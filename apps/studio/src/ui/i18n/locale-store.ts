import { useSyncExternalStore } from 'react';
import {
  isSupportedLocale,
  listSeparator,
  LOCALES,
  LOCALE_NATIVE_NAMES,
  resolveLocale,
  SOURCE_LOCALE,
  type Locale,
} from '@psb/i18n';

export {
  isSupportedLocale,
  listSeparator,
  LOCALES,
  LOCALE_NATIVE_NAMES,
  resolveLocale,
  SOURCE_LOCALE,
};
export type { Locale };

/** 工作台界面的语言键（标准 BCP-47，与 `@psb/i18n` 对齐）。 */
export type StudioLang = Locale;

/** 浏览器持久化键名。 */
export const UI_LOCALE_STORAGE_KEY = 'psb.studio.uiLocale';

export interface SetUiLanguageOptions {
  /** 是否同步写入 localStorage；测试调用 `setUiLanguage(lang)` 默认不写存储。 */
  readonly persist?: boolean;
  /** 是否同步通知桌面壳主进程更新托盘与窗口标题偏好。 */
  readonly syncDesktop?: boolean;
  /** 是否同步 `<html lang>`；默认 true。 */
  readonly syncDocument?: boolean;
}

export interface ResolveUiLanguageOptions {
  readonly storedLocale?: string | null;
  readonly desktopLocale?: string | null;
  readonly navigatorLanguages?: readonly string[];
}

let activeLang: Locale = SOURCE_LOCALE;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** 读当前工作台界面语言（可在 React 组件外与 Proxy 内实时读取）。 */
export function uiLanguage(): Locale {
  return activeLang;
}

/** 订阅界面语言切换事件。 */
export function subscribeUiLanguage(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React 组件内订阅当前界面语言：语言改变时当场重渲，不刷新整页、不丢草稿。 */
export function useUiLanguage(): Locale {
  return useSyncExternalStore(subscribeUiLanguage, uiLanguage, uiLanguage);
}

/** 切换工作台界面语言并按需同步文档属性、localStorage 与桌面壳偏好。 */
export function setUiLanguage(lang: Locale, options: SetUiLanguageOptions = {}): void {
  const next: Locale = isSupportedLocale(lang) ? lang : SOURCE_LOCALE;
  if (options.syncDocument !== false && typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  if (options.persist === true && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(UI_LOCALE_STORAGE_KEY, next);
    } catch {
      // 无痕模式或禁用存储时静默忽略，内存切换仍照常生效。
    }
  }
  if (options.syncDesktop === true && typeof window !== 'undefined') {
    const bridge = window.psbDesktop as
      | (typeof window.psbDesktop & { setUiLanguage?: (locale: string) => Promise<void> })
      | undefined;
    try {
      void bridge?.setUiLanguage?.(next)?.catch?.(() => undefined);
    } catch {
      // 仅浏览网页无桌面桥时忽略。
    }
  }
  if (next !== activeLang) {
    activeLang = next;
    notifyListeners();
  }
}

/**
 * 解析工作台启动语言：
 * URL `?lang=` → `localStorage` → 桌面壳语言偏好 → 浏览器 `navigator.languages` → `'zh-CN'`。
 * 单测只传入 `search` 时（未传浏览器数据源）稳定回退 `'zh-CN'`，不受宿主机系统语言影响。
 */
export function resolveUiLanguage(search: string, options?: ResolveUiLanguageOptions): Locale {
  const queryLang = new URLSearchParams(search).get('lang');
  if (queryLang !== null && queryLang.trim() !== '') {
    return resolveLocale(queryLang, SOURCE_LOCALE);
  }
  const stored = options?.storedLocale;
  if (stored !== undefined && stored !== null && stored.trim() !== '') {
    return resolveLocale(stored, SOURCE_LOCALE);
  }
  const desktop = options?.desktopLocale;
  if (desktop !== undefined && desktop !== null && desktop.trim() !== '') {
    return resolveLocale(desktop, SOURCE_LOCALE);
  }
  const nav = options?.navigatorLanguages;
  if (nav !== undefined && nav.length > 0) {
    return resolveLocale(nav, SOURCE_LOCALE);
  }
  return SOURCE_LOCALE;
}

/** 从四语表里安全取出当前语言文案，缺键回退源语言。 */
export function pickText<T>(table: Readonly<Record<Locale, T>>, lang: Locale = activeLang): T {
  return table[lang] ?? table[SOURCE_LOCALE];
}

/** 按当前语言的列表分隔符拼接字符串条目（中文/日文用「、」，英文用「, 」）。 */
export function formatLocaleList(items: readonly string[], lang: Locale = activeLang): string {
  return items.join(listSeparator(lang));
}
