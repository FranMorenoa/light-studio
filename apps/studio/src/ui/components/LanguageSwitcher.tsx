/**
 * 全局界面语言切换器：
 * - `variant="menu"`：用于顶栏与登录门卫（关闭态仅渲染当前语言的母语名称，避免英文模式闭合 DOM 出现非英文字符）；
 * - `variant="cards"`：用于设置页的 4 语卡片选择组，展示母语名称与 BCP-47 标识。
 */
import type { ReactElement } from 'react';
import { Menu } from '@psb/ui-kit';

import {
  LOCALE_NATIVE_NAMES,
  LOCALES,
  messages,
  setUiLanguage,
  useUiLanguage,
  type Locale,
} from '../app/messages.js';

export interface LanguageSwitcherProps {
  readonly variant: 'menu' | 'cards';
  readonly className?: string;
}

function switchLocale(next: Locale): void {
  setUiLanguage(next, { persist: true, syncDesktop: true, syncDocument: true });
  if (typeof window !== 'undefined' && typeof window.history?.replaceState === 'function') {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang', next);
        window.history.replaceState(window.history.state, '', url.toString());
      }
    } catch {
      // 忽略只读或非标准 URL 环境（如 jsdom 特殊基址）。
    }
  }
}

export function LanguageSwitcher(props: LanguageSwitcherProps): ReactElement {
  const activeLocale = useUiLanguage();
  const label = messages.topbar.languageLabel;

  if (props.variant === 'cards') {
    const cls =
      props.className === undefined ? 'psb-lang-cards' : `psb-lang-cards ${props.className}`;
    return (
      <div aria-label={label} className={cls} data-psb="language-cards" role="group">
        {LOCALES.map((locale) => {
          const selected = locale === activeLocale;
          return (
            <button
              aria-pressed={selected}
              className="psb-lang-card"
              data-locale={locale}
              data-psb={`language-card-${locale}`}
              key={locale}
              onClick={() => {
                switchLocale(locale);
              }}
              type="button"
            >
              <span className="psb-lang-card__name">{LOCALE_NATIVE_NAMES[locale]}</span>
              <span className="psb-lang-card__code">{locale}</span>
            </button>
          );
        })}
      </div>
    );
  }

  const triggerCls =
    props.className === undefined ? 'psb-lang-trigger' : `psb-lang-trigger ${props.className}`;

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={label}
        className={triggerCls}
        data-locale={activeLocale}
        data-psb="language-switcher-trigger"
        title={label}
      >
        <svg
          aria-hidden="true"
          className="psb-lang-trigger__icon"
          fill="none"
          height="14"
          stroke="currentColor"
          strokeWidth="1.5"
          viewBox="0 0 16 16"
          width="14"
        >
          <circle cx="8" cy="8" r="6" />
          <path d="M2 8h12M8 2a9 9 0 0 1 0 12M8 2a9 9 0 0 0 0 12" />
        </svg>
        <span className="psb-lang-trigger__label">{LOCALE_NATIVE_NAMES[activeLocale]}</span>
        <svg
          aria-hidden="true"
          className="psb-lang-trigger__chevron"
          fill="none"
          height="12"
          stroke="currentColor"
          strokeWidth="1.6"
          viewBox="0 0 16 16"
          width="12"
        >
          <path d="m4 6 4 4 4-4" />
        </svg>
      </Menu.Trigger>
      <Menu.Portal className="psb-dialog-portal">
        <Menu.Positioner
          align="end"
          className="psb-row-menu-positioner psb-lang-menu-positioner"
          sideOffset={6}
        >
          <Menu.Popup
            className="psb-row-menu-list psb-lang-menu-popup"
            data-psb="language-switcher-menu"
          >
            {LOCALES.map((locale) => {
              const selected = locale === activeLocale;
              return (
                <Menu.Item
                  aria-current={selected ? 'true' : undefined}
                  className={
                    selected
                      ? 'psb-row-menu-item psb-lang-menu-item psb-lang-menu-item--active'
                      : 'psb-row-menu-item psb-lang-menu-item'
                  }
                  data-locale={locale}
                  data-psb={`language-option-${locale}`}
                  key={locale}
                  onClick={() => {
                    switchLocale(locale);
                  }}
                >
                  <span className="psb-lang-menu-item__name">{LOCALE_NATIVE_NAMES[locale]}</span>
                  <span className="psb-lang-menu-item__check" aria-hidden="true">
                    {selected ? '✓' : locale}
                  </span>
                </Menu.Item>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
