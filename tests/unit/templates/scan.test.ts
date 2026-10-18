/**
 * `scanStyles`：docs/specs/template-contract.md §7.2 断点白名单 + §7.3 的 TC-01 / TC-03 / TC-08。
 *
 * 这一层只跑 postcss 解析，不跑任何 CSS 编译，所以整个文件是毫秒级（单元层要求单文件 ≤2s）。
 * 断言看的是**定位**（path / line / selector / property），因为下游 V-05 的检查结果要能跳到
 * 出错那一行，只报个数量等于没报。
 */

import { describe, expect, it } from 'vitest';

import { scanStyles } from '../../../packages/templates/src/index.js';
import type { Result, StyleFindings } from '../../../packages/templates/src/index.js';
import { bundleOf } from './helpers.js';

/** 用一段 CSS 造模板束再扫描。 */
function scan(css: string): Result<StyleFindings> {
  return scanStyles(bundleOf(css));
}

/** 取成功结果；失败时把诊断拼进消息。 */
function findings(result: Result<StyleFindings>): StyleFindings {
  if (!result.ok) {
    throw new Error(`期望扫描成功，实际报错：${result.diagnostics.map((d) => d.code).join('、')}`);
  }
  return result.value;
}

describe('scanStyles / TC-01 写死颜色', () => {
  it('正例：颜色全走令牌时零发现（var(--gold) 里的 gold 不算颜色字面量）', () => {
    const result = scan(
      '.tpl-item {\n  color: var(--ink);\n  background: var(--canvas);\n  border-top: 1px solid var(--line);\n}\n',
    );
    expect(findings(result).colorLiterals).toEqual([]);
  });

  it('反例：十六进制 #ddc28e 被报出字面量与行号', () => {
    const result = scan('.tpl-item {\n  color: #ddc28e;\n}\n');
    expect(findings(result).colorLiterals).toMatchObject([
      {
        path: 'styles/main.css',
        line: 2,
        selector: '.tpl-item',
        property: 'color',
        literal: '#ddc28e',
      },
    ]);
  });

  it('反例：rgb() 函数写法被报出', () => {
    const result = scan('.tpl-item {\n  background: rgb(0 0 0 / 40%);\n}\n');
    expect(findings(result).colorLiterals.map((finding) => finding.literal)).toEqual(['rgb(']);
  });

  it('反例：hsl() 函数写法被报出', () => {
    const result = scan('.tpl-item {\n  color: hsl(40 30% 60%);\n}\n');
    expect(findings(result).colorLiterals[0]?.literal).toBe('hsl(');
  });

  it('反例：颜色关键字（gold）在颜色属性上被报出', () => {
    const result = scan('.tpl-item {\n  background-color: gold;\n}\n');
    expect(findings(result).colorLiterals[0]).toMatchObject({
      property: 'background-color',
      literal: 'gold',
    });
  });

  it('反例：颜色出现在非颜色属性上（border 简写）同样被报出', () => {
    const result = scan('.tpl-item {\n  border: 1px solid #111111;\n}\n');
    expect(findings(result).colorLiterals[0]?.literal).toBe('#111111');
  });

  it('边界：url(#mask) 里的片段标识符不是颜色', () => {
    const result = scan('.tpl-icon {\n  fill: url(#mask);\n}\n');
    expect(findings(result).colorLiterals).toEqual([]);
  });

  it('边界：字符串字面量里的颜色词不算（content: "red"）', () => {
    const result = scan('.tpl-label::before {\n  content: "red";\n  color: var(--ink);\n}\n');
    expect(findings(result).colorLiterals).toEqual([]);
  });
});

describe('scanStyles / TC-03 照片滤镜与混合模式', () => {
  it('正例：不碰 filter / mix-blend-mode 时零发现', () => {
    const result = scan('.tpl-item {\n  opacity: 0.9;\n}\n');
    expect(findings(result).photoFilters).toEqual([]);
  });

  it('反例：filter: grayscale(1) 被报出', () => {
    const result = scan('.tpl-item {\n  filter: grayscale(1);\n}\n');
    expect(findings(result).photoFilters).toMatchObject([{ property: 'filter', line: 2 }]);
  });

  it('反例：mix-blend-mode: multiply 被报出', () => {
    const result = scan('.tpl-item {\n  mix-blend-mode: multiply;\n}\n');
    expect(findings(result).photoFilters[0]?.property).toBe('mix-blend-mode');
  });

  it('反例：backdrop-filter 被报出（这是给照片加虚化的常见写法）', () => {
    const result = scan('.tpl-hero {\n  backdrop-filter: blur(8px);\n}\n');
    expect(findings(result).photoFilters[0]?.property).toBe('backdrop-filter');
  });
});

describe('scanStyles / TC-08 !important 覆盖布局属性', () => {
  it('正例：普通 !important 不在布局属性上时不算 TC-08', () => {
    const result = scan('.tpl-item {\n  color: var(--ink) !important;\n}\n');
    expect(findings(result).importantOverrides).toEqual([]);
  });

  it('反例：position: absolute !important 被报出', () => {
    const result = scan('.tpl-hero {\n  position: absolute !important;\n}\n');
    expect(findings(result).importantOverrides).toMatchObject([
      { path: 'styles/main.css', line: 2, selector: '.tpl-hero', property: 'position' },
    ]);
  });

  it('反例：width !important 被报出', () => {
    const result = scan('.tpl-body {\n  width: 100% !important;\n}\n');
    expect(findings(result).importantOverrides[0]?.property).toBe('width');
  });
});

describe('scanStyles / §7.2 断点白名单（480 / 767 / 1120 / 1600）', () => {
  it('正例：四个白名单断点全部接受', () => {
    const result = scan(
      [
        '@media (max-width: 480px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}',
        '@media (max-width: 767px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}',
        '@media (min-width: 1120px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}',
        '@media (min-width: 1600px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}',
        '',
      ].join('\n'),
    );
    expect(result.ok).toBe(true);
    expect(findings(result).breakpoints.map((finding) => finding.breakpoint)).toEqual([
      480, 767, 1120, 1600,
    ]);
  });

  it('反例：900px 不在白名单 → 失败并给出 template.breakpoint_unknown', () => {
    const result = scan(
      '@media (max-width: 900px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}\n',
    );
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.diagnostics.map((d) => d.code)).toEqual([
      'template.breakpoint_unknown',
    ]);
  });

  it('反例：600px（工作台外壳判据）不进白名单', () => {
    const result = scan(
      '@media (max-width: 600px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}\n',
    );
    expect(result.ok ? [] : result.diagnostics[0]?.params).toMatchObject({ breakpoint: 600 });
  });

  it('正例：非断点 feature（min-resolution）不误报', () => {
    const result = scan(
      '@media (min-resolution: 2dppx) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}\n',
    );
    expect(result.ok).toBe(true);
    expect(findings(result).breakpoints).toEqual([]);
  });

  it('正例：区间语法 (width >= 1120px) 也能认出白名单断点', () => {
    const result = scan(
      '@media (width >= 1120px) {\n  .tpl-item {\n    color: var(--ink);\n  }\n}\n',
    );
    expect(result.ok).toBe(true);
    expect(findings(result).breakpoints.map((finding) => finding.breakpoint)).toEqual([1120]);
  });
});

describe('scanStyles / §11 第 13 条注记：裸 px 归入样式预算', () => {
  it('反例：font-size 写裸 px 时进入 barePixels（不单独产 code）', () => {
    const result = scan('.tpl-title {\n  font-size: 21px;\n}\n');
    expect(findings(result).barePixels).toMatchObject([{ property: 'font-size', line: 2 }]);
  });

  it('正例：字号与间距走令牌时 barePixels 为空', () => {
    const result = scan(
      '.tpl-title {\n  font-size: var(--text-lg);\n  padding: var(--space-3);\n}\n',
    );
    expect(findings(result).barePixels).toEqual([]);
  });
});
