/**
 * W16 S7 P5 派生层单测（ADR-0080 / D-230）。
 *
 * 覆盖：字体替换的四种真实声明形态与栈选择、跳过形态留因、图标替换与幂等、未知 token
 * 整体失败、中英混排与字重斜体保持、确定性、旧默认调用（adaptBlock）不受影响。
 */
import { describe, expect, it } from 'vitest';

import {
  DERIVATION_VERSION,
  deriveSystemFontAssets,
  replaceIconGlyphs,
  substituteSystemFonts,
  SYSTEM_MONO_STACK,
  SYSTEM_SANS_STACK,
  UNSUBSTITUTED_FONT_FAMILIES,
} from '../../../packages/templates/src/block-derivation.js';
import { adaptBlock } from '../../../packages/templates/src/adapt-block.js';
import { KNOWN_ICON_TOKENS } from '../../../packages/templates/src/icon-geometry.js';
import { makeBlockBundle } from './adaptation-helpers.js';

const input = (html: string, css: string) => ({ blockId: 'probe-01', html, css });

describe('substituteSystemFonts', () => {
  it('Space Grotesk 单独出现 → 系统 sans 栈整值替换', () => {
    const css = '.a { font-family: Space Grotesk; font-size: 16px; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.css).toContain(`font-family: ${SYSTEM_SANS_STACK}`);
    expect(result.value.css).not.toContain('Space Grotesk');
    expect(result.value.fonts.replacements).toHaveLength(1);
    expect(result.value.fonts.replacements[0]?.stack).toBe('sans');
    expect(result.value.css).toContain('font-size: 16px');
  });

  it('带 monospace 回落 → 系统 mono 栈', () => {
    const css = '.a { font-family: Space Grotesk, monospace; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.css).toContain(`font-family: ${SYSTEM_MONO_STACK}`);
    expect(result.value.fonts.replacements[0]?.stack).toBe('mono');
  });

  it('带 ui-monospace 回落 → 系统 mono 栈', () => {
    const css = '.a { font-family: Space Grotesk, ui-monospace, monospace; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fonts.replacements[0]?.stack).toBe('mono');
  });

  it('带 sans-serif 回落 → sans 栈', () => {
    const css = '.a { font-family: Space Grotesk, sans-serif; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fonts.replacements[0]?.stack).toBe('sans');
    expect(result.value.css).not.toContain('sans-serif, sans-serif');
  });

  it('var() 引用与 font 简写带家族名 → 记 skipped 不替换', () => {
    const css =
      '.a { font-family: var(--brand-font); } .b { font: 12px Space Grotesk, sans-serif; } .c { font: inherit; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fonts.replacements).toHaveLength(0);
    expect(result.value.fonts.skips.map((skip) => skip.reason)).toEqual([
      'var-reference',
      'font-shorthand-family',
    ]);
    expect(result.value.css).toContain('var(--brand-font)');
    expect(result.value.css).toContain('font: 12px Space Grotesk, sans-serif');
    expect(result.value.css).toContain('font: inherit');
  });

  it('非字体声明与选择器逐字节不动；中文注释与内容不受影响', () => {
    const css =
      '/* 中文字体注释 Space Grotesk */ .a::after { content: "正文"; font-weight: 700; font-style: italic; letter-spacing: 0.2em; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.css).toBe(css);
    expect(result.value.fonts.replacements).toHaveLength(0);
    expect(result.value.fonts.skips).toHaveLength(0);
  });

  it('字重、斜体、字号在替换后保持', () => {
    const css =
      '.a { font-family: Space Grotesk; font-weight: 500; font-style: italic; font-size: 13px; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.css).toContain('font-weight: 500');
    expect(result.value.css).toContain('font-style: italic');
    expect(result.value.css).toContain('font-size: 13px');
  });

  it('同名但大小写不同（space grotesk）不误替换（精确匹配）', () => {
    const css = '.a { font-family: space grotesk; }';
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.css).toBe(css);
  });

  it('带引号的家族名同样命中', () => {
    const css = `.a { font-family: "Space Grotesk", monospace; }`;
    const result = substituteSystemFonts(input('', css));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fonts.replacements[0]?.stack).toBe('mono');
    expect(result.value.css).toContain(SYSTEM_MONO_STACK);
  });

  it('CSS 解析失败 → 结构化失败，不抛裸错', () => {
    const result = substituteSystemFonts(input('', '.a { font-family: Space Grotesk;'));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.kind).toBe('css-parse');
  });
});

describe('replaceIconGlyphs', () => {
  it('已知 token 替换为内联 SVG，保留元素与类名，其余 HTML 逐字节不变', () => {
    const html =
      '<div data-psb-instance="w16s3-x"><span class="material-symbols-outlined text-[18px]" data-psb-instance="w16s3-x">center_focus_strong</span><p>正文</p></div>';
    const result = replaceIconGlyphs(input(html, ''));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.icons.replacedElements).toBe(1);
    expect(result.value.icons.tokens).toEqual([{ token: 'center_focus_strong', count: 1 }]);
    const svg = '<svg viewBox="0 0 24 24" width="1em" height="1em"';
    expect(result.value.html).toContain(svg);
    expect(result.value.html).toContain('data-psb-icon="center_focus_strong"');
    expect(result.value.html).toContain('aria-hidden="true"');
    expect(result.value.html).toContain('stroke="currentColor"');
    // 原元素属性原样保留。
    expect(result.value.html).toContain('class="material-symbols-outlined text-[18px]"');
    expect(result.value.html).toContain('<p>正文</p>');
    // 除图标子内容外逐字节不变。
    const withoutIcon = html.replace('center_focus_strong', '');
    const derivedWithoutSvg = result.value.html.replace(/<svg[\s\S]*?<\/svg>/, '');
    expect(derivedWithoutSvg).toBe(withoutIcon);
  });

  it('同一 token 多次出现全部替换并计数', () => {
    const html =
      '<span class="material-symbols-outlined">arrow_forward</span><span class="material-symbols-outlined text-sm">arrow_forward</span>';
    const result = replaceIconGlyphs(input(html, ''));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.icons.tokens).toEqual([{ token: 'arrow_forward', count: 2 }]);
    expect(result.value.icons.replacedElements).toBe(2);
  });

  it('父级链接（点击区）保持不动', () => {
    const html =
      '<a href="#next" class="cta"><span class="material-symbols-outlined ml-2">arrow_forward</span></a>';
    const result = replaceIconGlyphs(input(html, ''));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.html).toContain('<a href="#next" class="cta">');
    expect(result.value.html).toContain('</a>');
    expect(result.value.html).toMatch(/<a[^>]*><span[^>]*><svg[\s\S]*<\/svg><\/span><\/a>/);
  });

  it('已含 SVG 的图标元素幂等跳过；无图标 HTML 原样返回', () => {
    const derived =
      '<span class="material-symbols-outlined"><svg viewBox="0 0 24 24" width="1em" height="1em"></svg></span>';
    const result = replaceIconGlyphs(input(derived, ''));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.icons.replacedElements).toBe(0);
    expect(result.value.html).toBe(derived);
    const plain = '<p>没有图标</p>';
    const plainResult = replaceIconGlyphs(input(plain, ''));
    expect(plainResult.ok).toBe(true);
    if (!plainResult.ok) return;
    expect(plainResult.value.html).toBe(plain);
  });

  it('未知 token → 整体失败并列出清单（不产出半套 HTML）', () => {
    const html =
      '<span class="material-symbols-outlined">arrow_forward</span><span class="material-symbols-outlined">some_future_icon</span>';
    const result = replaceIconGlyphs(input(html, ''));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.failures[0]?.kind).toBe('unknown-icon-token');
    expect(result.failures[0]?.detail.tokens).toEqual(['some_future_icon']);
  });

  it('几何表覆盖 18 个实际 token 且渲染稳定', () => {
    const actual = [
      'center_focus_strong',
      'arrow_forward',
      'verified',
      'call_made',
      'view_column',
      'open_in_full',
      'north_east',
      'grid_goldenratio',
      'download',
      'expand_more',
      'bookmark',
      'fullscreen',
      'favorite',
      'arrow_downward',
      'arrow_back',
      'chevron_left',
      'chevron_right',
      'mouse',
    ];
    expect(KNOWN_ICON_TOKENS).toEqual([...actual].sort());
    expect(KNOWN_ICON_TOKENS.length).toBe(18);
  });
});

describe('deriveSystemFontAssets', () => {
  it('组合派生：字体与图标一次完成，版本与来源状态标记正确', () => {
    const result = deriveSystemFontAssets({
      blockId: 'probe-01',
      html: '<span class="material-symbols-outlined">verified</span>',
      css: '.a { font-family: Space Grotesk, monospace; }',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.derivationVersion).toBe(DERIVATION_VERSION);
    expect(result.value.fontSourceStatus).toBe('user-approved-system-substitution');
    expect(result.value.css).toContain(SYSTEM_MONO_STACK);
    expect(result.value.html).toContain('data-psb-icon="verified"');
    expect(result.value.fonts.unsubstitutedFamilies).toEqual(UNSUBSTITUTED_FONT_FAMILIES);
  });

  it('任一步失败 → 整体失败', () => {
    const result = deriveSystemFontAssets({
      blockId: 'probe-01',
      html: '<span class="material-symbols-outlined">not_a_real_token</span>',
      css: '.a { font-family: Space Grotesk; }',
    });
    expect(result.ok).toBe(false);
  });

  it('同一输入派生两次逐字节一致（确定性）', () => {
    const source = {
      blockId: 'probe-01',
      html: '<span class="material-symbols-outlined">download</span><b>展示</b>',
      css: '.a { font-family: Space Grotesk; } .b { font-family: Space Grotesk, monospace; }',
    };
    const first = deriveSystemFontAssets(source);
    const second = deriveSystemFontAssets(source);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.value.html).toBe(second.value.html);
    expect(first.value.css).toBe(second.value.css);
    expect(JSON.stringify(first.value.fonts)).toBe(JSON.stringify(second.value.fonts));
  });

  it('输入字符串不被修改（纯函数）', () => {
    const source = {
      blockId: 'probe-01',
      html: '<span class="material-symbols-outlined">favorite</span>',
      css: '.a { font-family: Space Grotesk; }',
    };
    const htmlBefore = source.html;
    const cssBefore = source.css;
    deriveSystemFontAssets(source);
    expect(source.html).toBe(htmlBefore);
    expect(source.css).toBe(cssBefore);
  });
});

describe('旧默认调用不受派生层影响', () => {
  it('adaptBlock 在合成束上保持 fontStatus=unknown 与原摘要语义', () => {
    const bundle = makeBlockBundle({
      id: 'adapter-fixture',
      html: '<main id="hero"><h1>标题</h1><span class="material-symbols-outlined">arrow_forward</span></main>',
      css: 'main { font-family: Space Grotesk; } h1 { font-size: 32px; }',
    });
    const result = adaptBlock(bundle, { instanceId: 'probe-inst-01' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fontStatus).toBe('unknown');
    expect(result.value.css).toContain('Space Grotesk');
    // 适配输出不含 SVG 图标（派生层只被显式调用）。
    expect(result.value.html).toContain('arrow_forward');
    expect(result.value.html).not.toContain('<svg');
  });
});
