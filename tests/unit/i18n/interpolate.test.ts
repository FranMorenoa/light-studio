/**
 * 插值契约：number / boolean / string[] / 缺失占位符原样保留 / 缺键返回 [key] / locale 回退。
 */
import { describe, expect, it } from 'vitest';
import { t } from '../../../packages/i18n/src/index.js';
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
    // 46 条诊断没有布尔参数；MessageParams 契约允许 boolean（diagnostics.md §4.1），
    // 这里借同一模板的占位符验证 String() 分支。
    const rendered = t('address.too_long', { slug: 'my-page', length: true, max: 60 });

    expect(rendered).toContain('true');
    expect(rendered).not.toContain('{');
  });

  it('string[] 按该 locale 的列表分隔符 join', () => {
    const params = { assetId: 'asset-1', count: 2, ids: ['work-1', 'work-2'] };

    expect(t('media.delete_blocked_by_reference', params, 'zh-CN')).toContain('work-1、work-2');
    expect(t('media.delete_blocked_by_reference', params, 'en')).toContain('work-1, work-2');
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
  });

  it('省略 locale 与未知 locale 都回退 SOURCE_LOCALE', () => {
    const source = t('ui.action.save', undefined, 'zh-CN');
    const unknownLocale = 'fr' as unknown as Locale;

    expect(t('ui.action.save')).toBe(source);
    expect(t('ui.action.save', undefined, unknownLocale)).toBe(source);
  });

  it('显式传入目标 locale 时取该 locale 文案', () => {
    expect(t('ui.action.save', undefined, 'zh-CN')).toBe('保存');
    expect(t('ui.action.save', undefined, 'en')).toBe('Save');
  });
});
