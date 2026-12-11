/**
 * 插值与 BCP-47 语言协商契约：number / boolean / string[] / 缺失占位符原样保留 / 缺键返回 [key] / locale 协商。
 */
import { describe, expect, it } from 'vitest';
import {
  isSupportedLocale,
  listSeparator,
  pickLocalizedText,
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

describe('pickLocalizedText BCP-47 同源回退', () => {
  it('按标准 BCP-47 优先级命中 en/ja/zh-TW/zh-CN 同源键并支持反向映射', () => {
    expect(pickLocalizedText({ 'en-US': 'Gallery US', 'en-GB': 'Gallery UK' }, 'en')).toBe(
      'Gallery US',
    );
    expect(pickLocalizedText({ 'en-GB': 'Gallery UK' }, 'en')).toBe('Gallery UK');
    expect(pickLocalizedText({ en: 'Gallery Generic', 'en-GB': 'UK' }, 'en-US')).toBe(
      'Gallery Generic',
    );

    expect(pickLocalizedText({ 'ja-JP': '写真展', 'ja-Kana': 'シャシン' }, 'ja')).toBe('写真展');
    expect(pickLocalizedText({ ja: '写真集' }, 'ja-JP')).toBe('写真集');

    expect(pickLocalizedText({ 'zh-Hant': '攝影作品', 'zh-HK': '香港版' }, 'zh-TW')).toBe(
      '攝影作品',
    );
    expect(pickLocalizedText({ 'zh-HK': '香港繁體', 'zh-MO': '澳門繁體' }, 'zh-TW')).toBe(
      '香港繁體',
    );
    expect(pickLocalizedText({ 'zh-MO': '澳門繁體' }, 'zh-TW')).toBe('澳門繁體');
    expect(pickLocalizedText({ 'zh-TW': '台灣正體' }, 'zh-Hant')).toBe('台灣正體');

    expect(pickLocalizedText({ 'zh-Hans': '摄影作品', zh: '中文' }, 'zh-CN')).toBe('摄影作品');
    expect(pickLocalizedText({ zh: '简体中文' }, 'zh-CN')).toBe('简体中文');
    expect(pickLocalizedText({ 'zh-CN': '大陆简体' }, 'zh')).toBe('大陆简体');
    expect(pickLocalizedText({ en_us: 'Underscore EN' }, 'EN-US')).toBe('Underscore EN');
  });

  it('繁简互不越级抢占 sourceLocale，按目标语言 → sourceLocale → 首个非空回退', () => {
    const onlySimplifiedAndEn = { 'zh-CN': '简体标题', en: 'English Title' };
    expect(pickLocalizedText(onlySimplifiedAndEn, 'zh-TW', { sourceLocale: 'en' })).toBe(
      'English Title',
    );
    expect(pickLocalizedText(onlySimplifiedAndEn, 'zh-TW', { sourceLocale: 'zh-CN' })).toBe(
      '简体标题',
    );

    const onlyTraditionalAndEn = { 'zh-TW': '繁體標題', en: 'English Title' };
    expect(pickLocalizedText(onlyTraditionalAndEn, 'zh-CN', { sourceLocale: 'en' })).toBe(
      'English Title',
    );

    expect(pickLocalizedText({ en: '  ', 'zh-CN': '回退文本' }, 'en')).toBe('回退文本');
    expect(pickLocalizedText({ ja: '第一条' }, 'fr', { sourceLocale: 'de' })).toBe('第一条');
    expect(
      pickLocalizedText({ ja: '第一条' }, 'fr', { sourceLocale: 'de', fallbackToFirst: false }),
    ).toBe('');
  });

  it('支持 allowEmpty 显式留空语义与 trim 选项，非对象返回空串', () => {
    expect(
      pickLocalizedText({ en: '', 'zh-CN': '源文案' }, 'en', {
        sourceLocale: 'zh-CN',
        allowEmpty: true,
      }),
    ).toBe('');
    expect(pickLocalizedText({ en: '  Spaced  ' }, 'en', { trim: true })).toBe('Spaced');
    expect(pickLocalizedText(undefined, 'en')).toBe('');
    expect(pickLocalizedText(['en'], 'en')).toBe('');
  });
});
