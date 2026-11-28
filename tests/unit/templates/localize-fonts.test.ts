import { describe, expect, it } from 'vitest';

import { localizeFonts } from '../../../packages/templates/src/localize-fonts.js';

describe('localizeFonts', () => {
  it('列出源稿实际字体与权重，缺来源/许可/字形资源时维持 unknown', () => {
    const css = `@font-face { font-family: "Space Grotesk"; src: url("./space.woff2") format("woff2"); font-weight: 400 700; unicode-range: U+0000-00FF; }\n.title { font-family: "Space Grotesk", sans-serif; font-weight: 600; }\n.icon { font-family: "Material Symbols Outlined"; font-variation-settings: "FILL" 1, "wght" 500; }`;
    const result = localizeFonts(css, {
      blockId: 'adapter-fixture',
      resource: 'style.css',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.fontStatus).toBe('unknown');
    expect(result.value.fonts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ family: 'Space Grotesk', weights: ['400 700', '600'] }),
        expect.objectContaining({ family: 'Material Symbols Outlined', weights: ['500'] }),
      ]),
    );
    expect(result.value.css).toBe(css);
    expect(result.value.assets).toEqual([]);
    expect(result.value.missingEvidence).toEqual(
      expect.arrayContaining(['source', 'license', 'font-file', 'glyph-coverage']),
    );
    expect(result.value.css).not.toContain('local(');
  });

  it('解析损坏的字体声明时返回已登记的结构诊断', () => {
    const result = localizeFonts('@font-face { font-family:', {
      blockId: 'adapter-fixture',
      resource: 'style.css',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.diagnostics[0]?.params.reason).toBe('css-parse');
  });
});
