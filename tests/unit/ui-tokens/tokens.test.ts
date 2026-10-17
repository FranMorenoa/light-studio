/**
 * @psb/ui-tokens 契约测试：`tokens.css` ↔ `TOKEN_NAMES` 双向无漂移 + 公共面形状。
 *
 * 契约来源：template-contract.md §7.1（令牌清单）、§7.2（断点白名单）、packages.md §5.10。
 * 这里的 36 个名字是一份「契约镜像」fixture，不是从实现反抄的：契约改了 fixture 也要改，
 * 测试才会继续绿——否则就说明实现悄悄漂移了。
 * 读文件用 node:fs（测试里允许 node: API；只有 packages/* 的 src 禁止）。
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  BREAKPOINTS,
  COLOR_TOKENS,
  TOKEN_NAMES,
  cssVar,
  type Breakpoint,
  type ColorToken,
  type FontSizeToken,
  type RadiusToken,
  type SpaceToken,
  type TokenName,
} from '../../../packages/ui-tokens/src/index.js';

const repoRoot = path.resolve(import.meta.dirname, '..', '..', '..');
const TOKENS_CSS_PATH = path.join(repoRoot, 'packages', 'ui-tokens', 'src', 'tokens.css');

interface TokenDeclaration {
  readonly name: string;
  readonly value: string;
}

/** 抽出 `--name: value;` 声明；行首缩进是锚点，因此值里的 `var(--x)` 不会被误认成声明。 */
function parseTokenDeclarations(source: string): TokenDeclaration[] {
  const declarations: TokenDeclaration[] = [];
  for (const match of source.matchAll(/^\s*(--[a-z0-9-]+)\s*:\s*([^;]*);/gm)) {
    const name = match[1];
    const rawValue = match[2];
    if (name === undefined || rawValue === undefined) {
      continue;
    }
    declarations.push({ name, value: rawValue.trim() });
  }
  return declarations;
}

const tokensCss = await readFile(TOKENS_CSS_PATH, 'utf8');
/** 注释里的字面量不算 CSS 规则（头部注释会解释为什么没有断点）。 */
const cssWithoutComments = tokensCss.replaceAll(/\/\*[\s\S]*?\*\//g, '');
const declarations = parseTokenDeclarations(cssWithoutComments);
const declaredNames = declarations.map((declaration) => declaration.name);
const declaredNameSet = new Set(declaredNames);
const tokenNameSet = new Set<string>(TOKEN_NAMES);

/** template-contract.md §7.1 的 36 个源变量，按表内类别顺序（契约镜像）。 */
const EXPECTED_TOKEN_NAMES = [
  // 底面（5）
  '--canvas',
  '--surface',
  '--raised',
  '--hover',
  '--media',
  // 线（3）
  '--line',
  '--surface-edge',
  '--help-surface',
  // 文字（3）
  '--ink',
  '--muted',
  '--subtle',
  // 强调（2）
  '--gold',
  '--gold-dim',
  // 语义（4）
  '--success',
  '--warning',
  '--danger',
  '--info',
  // 字体族（3）
  '--serif',
  '--sans',
  '--mono',
  // 字号（5）
  '--text-xs',
  '--text-sm',
  '--text-base',
  '--text-lg',
  '--text-title',
  // 间距（7）
  '--space-1',
  '--space-2',
  '--space-3',
  '--space-4',
  '--space-5',
  '--space-6',
  '--space-7',
  // 圆角（2）
  '--radius',
  '--radius-lg',
  // 尺寸（1）
  '--public-max',
  // 焦点（1）
  '--focus',
] as const satisfies readonly TokenName[];

/** template-contract.md §7.1 的颜色类令牌：底面 5 + 线 3 + 文字 3 + 强调 2 + 语义 4，共 17 个。 */
const EXPECTED_COLOR_TOKENS = [
  '--canvas',
  '--surface',
  '--raised',
  '--hover',
  '--media',
  '--line',
  '--surface-edge',
  '--help-surface',
  '--ink',
  '--muted',
  '--subtle',
  '--gold',
  '--gold-dim',
  '--success',
  '--warning',
  '--danger',
  '--info',
] as const satisfies readonly ColorToken[];

/** 从 TokenName 派生的子集类型，逐一点名全部成员（`satisfies` 同时证明这些名字合法）。 */
const EXPECTED_FONT_SIZE_TOKENS = [
  '--text-xs',
  '--text-sm',
  '--text-base',
  '--text-lg',
  '--text-title',
] as const satisfies readonly FontSizeToken[];

const EXPECTED_SPACE_TOKENS = [
  '--space-1',
  '--space-2',
  '--space-3',
  '--space-4',
  '--space-5',
  '--space-6',
  '--space-7',
] as const satisfies readonly SpaceToken[];

const EXPECTED_RADIUS_TOKENS = [
  '--radius',
  '--radius-lg',
] as const satisfies readonly RadiusToken[];

/** template-contract.md §7.2 首版白名单 / packages.md §5.10。 */
const EXPECTED_BREAKPOINTS = [480, 767, 1120, 1600] as const satisfies readonly Breakpoint[];

describe('tokens.css 与 TOKEN_NAMES 双向无漂移', () => {
  it('CSS 里声明的每个 --变量 都在 TOKEN_NAMES 里', () => {
    expect(declaredNames.filter((name) => !tokenNameSet.has(name))).toEqual([]);
  });

  it('TOKEN_NAMES 里每个变量都在 CSS 里声明', () => {
    expect(TOKEN_NAMES.filter((name) => !declaredNameSet.has(name))).toEqual([]);
  });

  it('CSS 声明顺序与 §7.1 表一致，且名字集合与契约镜像逐字相等', () => {
    expect(declaredNames).toEqual(EXPECTED_TOKEN_NAMES);
  });

  it('CSS 里没有重复声明', () => {
    expect(declaredNameSet.size).toBe(declaredNames.length);
  });

  it('每个变量都有非空值', () => {
    expect(declarations.filter((declaration) => declaration.value.length === 0)).toEqual([]);
  });

  it('CSS 里没有 @media（§7.2：断点不能令牌化，tokens.css 不该有断点）', () => {
    expect(cssWithoutComments).not.toContain('@media');
  });

  it('tokens.css 不含 --sidebar（§7.1：归工作台，公开站不用）', () => {
    expect(declaredNames).not.toContain('--sidebar');
    expect(tokenNameSet.has('--sidebar')).toBe(false);
  });

  it(':root 声明 color-scheme: dark（黑金深色底）', () => {
    expect(cssWithoutComments).toMatch(/:root\s*\{[^}]*color-scheme:\s*dark/);
  });
});

describe('TOKEN_NAMES（template-contract.md §7.1 全集）', () => {
  it('恰好是 §7.1 的 36 个名字', () => {
    expect(TOKEN_NAMES).toHaveLength(36);
    expect(TOKEN_NAMES).toEqual(EXPECTED_TOKEN_NAMES);
  });

  it('名字不重复', () => {
    expect(tokenNameSet.size).toBe(TOKEN_NAMES.length);
  });
});

describe('COLOR_TOKENS（template-contract.md §7.1 颜色类）', () => {
  it('恰好是 §7.1 的 17 个颜色令牌', () => {
    expect(COLOR_TOKENS).toHaveLength(17);
    expect(COLOR_TOKENS).toEqual(EXPECTED_COLOR_TOKENS);
  });

  it('全部来自 TOKEN_NAMES 且无重复', () => {
    expect(COLOR_TOKENS.filter((name) => !tokenNameSet.has(name))).toEqual([]);
    expect(new Set<string>(COLOR_TOKENS).size).toBe(COLOR_TOKENS.length);
  });
});

describe('从 TokenName 派生的子集类型', () => {
  it('FontSizeToken 覆盖 §7.1「字号」的 5 个', () => {
    expect(TOKEN_NAMES.filter((name) => name.startsWith('--text-'))).toEqual(
      EXPECTED_FONT_SIZE_TOKENS,
    );
  });

  it('SpaceToken 覆盖 §7.1「间距」的 7 个', () => {
    expect(TOKEN_NAMES.filter((name) => name.startsWith('--space-'))).toEqual(
      EXPECTED_SPACE_TOKENS,
    );
  });

  it('RadiusToken 覆盖 §7.1「圆角」的 2 个', () => {
    expect(TOKEN_NAMES.filter((name) => name.startsWith('--radius'))).toEqual(
      EXPECTED_RADIUS_TOKENS,
    );
  });
});

describe('BREAKPOINTS（template-contract.md §7.2 白名单 / packages.md §5.10）', () => {
  it('深等于 [480, 767, 1120, 1600]', () => {
    expect(BREAKPOINTS).toEqual(EXPECTED_BREAKPOINTS);
  });

  it('升序且无重复（升序是模板媒体查询的书写前提）', () => {
    expect([...BREAKPOINTS]).toEqual([480, 767, 1120, 1600]);
    expect(new Set<number>(BREAKPOINTS).size).toBe(BREAKPOINTS.length);
  });
});

describe('cssVar（packages.md §5.10）', () => {
  it("cssVar('--gold') === 'var(--gold)'", () => {
    expect(cssVar('--gold')).toBe('var(--gold)');
  });

  it('返回类型是 `var(${string})`（类型端断言）', () => {
    const rendered: `var(${string})` = cssVar('--gold');
    expect(rendered).toBe('var(--gold)');
  });

  it('纯函数：不校验令牌名，-- 前缀原样包起来', () => {
    expect(cssVar('--not-a-contract-token')).toBe('var(--not-a-contract-token)');
  });
});
