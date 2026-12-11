/**
 * 插值与 BCP-47 语言协商契约：number / boolean / string[] / 缺失占位符原样保留 / 缺键返回 [key] / locale 协商。
 */
import { describe, expect, it } from 'vitest';
import {
  isSupportedLocale,
  listSeparator,
  resolveLocale,
  t,
} from '../../../packages/i18n/src/index.js';
import type { Locale } from '../../../packages/i18n/src/index.js';

describe('t() 插值', () => {
  it('number 直接 String()', () => {
    const rendered = t('address.too_long', { slug: 'my-page', length: 61, max: 60 });

    expect(rendered).toContain('my-page');
    expect(rendered).toContain('61');
    expect(rendered).toContain('60');
    expect(rendered).not.toContain('{');
  });

  it('boolean 直接 String()', () => {
    const rendered = t('address.too_long', { slug: 'my-page', length: true, max: 60 });

    expect(rendered).toContain('true');
    expect(rendered).not.toContain('{');
  });

  it('string[] 按该 locale 的列表分隔符 join', () => {
    const params = { assetId: 'asset-1', count: 2, ids: ['work-1', 'work-2'] };

    expect(t('media.delete_blocked_by_reference', params, 'zh-CN')).toContain('work-1、work-2');
    expect(t('media.delete_blocked_by_reference', params, 'zh-TW')).toContain('work-1、work-2');
    expect(t('media.delete_blocked_by_reference', params, 'en')).toContain('work-1, work-2');
    expect(t('media.delete_blocked_by_reference', params, 'ja')).toContain('work-1、work-2');
    expect(listSeparator('en')).toBe(', ');
    expect(listSeparator('ja')).toBe('、');
  });

  it('模板里有而 params 里没有的占位符原样保留', () => {
    const rendered = t('address.too_long', { slug: 'my-page' });

    expect(rendered).toContain('my-page');
    expect(rendered).toContain('{length}');
    expect(rendered).toContain('{max}');
  });

  it('多余 params 不参与替换', () => {
    const rendered = t('address.too_long', { slug: 'my-page', length: 1, max: 2, unused: 'zzz' });

    expect(rendered).not.toContain('zzz');
  });

  it('params 省略时返回原文（占位符保留）', () => {
    expect(t('ui.error.unknown')).toContain('{code}');
  });
});

describe('t() 的 locale 与缺键语义', () => {
  it('缺键返回 [key] 占位而不抛错', () => {
    expect(t('address.not_a_real_code')).toBe('[address.not_a_real_code]');
    expect(t('address.not_a_real_code', { anything: 1 }, 'en')).toBe('[address.not_a_real_code]');
    expect(t('address.not_a_real_code', { anything: 1 }, 'ja')).toBe('[address.not_a_real_code]');
  });

  it('省略 locale 与未知 locale 都回退 SOURCE_LOCALE', () => {
    const source = t('ui.action.save', undefined, 'zh-CN');
    const unknownLocale = 'fr' as unknown as Locale;

    expect(t('ui.action.save')).toBe(source);
    expect(t('ui.action.save', undefined, unknownLocale)).toBe(source);
  });

  it('显式传入四语之一时取对应 locale 文案', () => {
    expect(t('ui.action.save', undefined, 'zh-CN')).toBe('保存');
    expect(t('ui.action.save', undefined, 'zh-TW')).toBe('儲存');
    expect(t('ui.action.save', undefined, 'en')).toBe('Save');
    expect(t('ui.action.retry', undefined, 'ja')).toBe('再試行');
  });
});

describe('resolveLocale / isSupportedLocale BCP-47 协商', () => {
  it('精确标识校验仅认四语', () => {
    expect(isSupportedLocale('zh-CN')).toBe(true);
    expect(isSupportedLocale('zh-TW')).toBe(true);
    expect(isSupportedLocale('en')).toBe(true);
    expect(isSupportedLocale('ja')).toBe(true);
    expect(isSupportedLocale('en-US')).toBe(false);
    expect(isSupportedLocale('fr')).toBe(false);
  });

  it('归一化大小写与下划线并正确映射繁中、简中、英文、日文', () => {
    expect(resolveLocale('zh-TW')).toBe('zh-TW');
    expect(resolveLocale('zh_hk')).toBe('zh-TW');
    expect(resolveLocale('zh-MO')).toBe('zh-TW');
    expect(resolveLocale('zh-Hant')).toBe('zh-TW');
    expect(resolveLocale('zh-Hant-TW')).toBe('zh-TW');

    expect(resolveLocale('zh')).toBe('zh-CN');
    expect(resolveLocale('zh_CN')).toBe('zh-CN');
    expect(resolveLocale('zh-SG')).toBe('zh-CN');
    expect(resolveLocale('zh-Hans')).toBe('zh-CN');
    expect(resolveLocale('zh-Hans-CN')).toBe('zh-CN');

    expect(resolveLocale('en')).toBe('en');
    expect(resolveLocale('EN-us')).toBe('en');
    expect(resolveLocale('en_GB')).toBe('en');

    expect(resolveLocale('ja')).toBe('ja');
    expect(resolveLocale('ja-JP')).toBe('ja');
    expect(resolveLocale('JA_jp')).toBe('ja');
  });

  it('支持优先级数组并按自定义回退值兜底', () => {
    expect(resolveLocale(['fr-FR', 'ja-JP', 'en-US'])).toBe('ja');
    expect(resolveLocale(['de-DE', 'zh_Hant_HK'])).toBe('zh-TW');
    expect(resolveLocale(['fr', 'es'], 'en')).toBe('en');
    expect(resolveLocale(undefined, 'ja')).toBe('ja');
    expect(resolveLocale('', 'zh-TW')).toBe('zh-TW');
  });
});
