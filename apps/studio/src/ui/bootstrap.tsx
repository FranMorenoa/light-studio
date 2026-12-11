/**
 * 浏览器入口共用的挂载流程：`mountStudio()` 被 `main.tsx` 和单测复用。
 *
 * 为什么单独一个文件而不是全写进 `main.tsx`：测试文件 import `mountStudio` 跑在 Node/jsdom
 * 里，不需要带 Vite 的 CSS/字体副作用和立即 `createRoot`。
 */
import type { ReactElement } from 'react';

import { resolveUiLanguage, setUiLanguage, UI_LOCALE_STORAGE_KEY } from './app/messages.js';
import { StudioApp } from './app/StudioApp.js';
import { createStudioClient } from './data/client.js';

function readStoredUiLocale(): string | null {
  try {
    return window.localStorage.getItem(UI_LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function readDesktopUiLocale(): string | null {
  try {
    const value = window.psbDesktop?.getUiLanguage?.();
    return typeof value === 'string' && value.trim().length > 0 ? value : null;
  } catch {
    return null;
  }
}

function readNavigatorLanguages(): readonly string[] | undefined {
  if (typeof navigator === 'undefined') {
    return undefined;
  }
  const langs = navigator.languages as readonly string[] | undefined;
  if (langs !== undefined && langs.length > 0) {
    return langs.map((item) => String(item));
  }
  return typeof navigator.language === 'string' && navigator.language.trim().length > 0
    ? [navigator.language]
    : undefined;
}

export function mountStudio(): ReactElement {
  const navLangs = readNavigatorLanguages();
  const initialLang = resolveUiLanguage(window.location.search, {
    storedLocale: readStoredUiLocale(),
    desktopLocale: readDesktopUiLocale(),
    ...(navLangs === undefined ? {} : { navigatorLanguages: navLangs }),
  });
  setUiLanguage(initialLang, { syncDocument: true });
  // 桌面壳路径（ADR-0028 D-147）：preload 已同步拿到会话，挂载前把令牌写进
  // sessionStorage，避免首屏一次 401；浏览器路径不变（Vite 反代照旧补头）。
  const token = window.psbDesktop?.getSession()?.token;
  if (typeof token === 'string' && token.length > 0) {
    sessionStorage.setItem('psb.studio.token', token);
  }
  const client = createStudioClient();
  return <StudioApp client={client} />;
}
