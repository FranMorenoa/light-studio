/**
 * @psb/ui-tokens 公共面（packages.md §5.10）。
 *
 * 约定（packages.md §4 I1–I4）：只做显式点名导出、一行一个符号、按「类型 → 函数 → 常量」分组，
 * 每个导出上方一行注释指向契约条款。本包零依赖：本文件不 import 任何包（含 @psb/* 与 node: 内置）。
 */

// ---------------------------------------------------------------------------
// 类型
// ---------------------------------------------------------------------------

/** 见 packages.md §5.10：template-contract.md §7.1 令牌全集里的单个令牌名（带 `--` 前缀）。 */
export type TokenName = (typeof TOKEN_NAMES)[number];

/** 见 template-contract.md §7.1：颜色类令牌——底面 5 + 线 3 + 文字 3 + 强调 2 + 语义 4，共 17 个。 */
export type ColorToken = (typeof COLOR_TOKENS)[number];

/** 见 template-contract.md §7.1「字号」：从 TokenName 派生，不另抄名单。 */
export type FontSizeToken = Extract<TokenName, `--text-${string}`>;

/** 见 template-contract.md §7.1「间距」：从 TokenName 派生，不另抄名单。 */
export type SpaceToken = Extract<TokenName, `--space-${string}`>;

/** 见 template-contract.md §7.1「圆角」：从 TokenName 派生，不另抄名单。 */
export type RadiusToken = Extract<TokenName, `--radius${string}`>;

/** 见 packages.md §5.10 + template-contract.md §7.2：公开站断点白名单的元素类型。 */
export type Breakpoint = (typeof BREAKPOINTS)[number];

// ---------------------------------------------------------------------------
// 函数
// ---------------------------------------------------------------------------

/**
 * 见 packages.md §5.10：把令牌名包成 `var(--x)`，供运行时拼模板 CSS 用。
 * 纯函数：不校验名字、不抛错——名字的合法性由 TS 签名 `--${string}` 兜底。
 */
export function cssVar(name: `--${string}`): `var(${string})` {
  return `var(${name})`;
}

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

/**
 * 见 template-contract.md §7.1 + packages.md §5.10：令牌全集，顺序与 §7.1 表一致。
 * 映射规则（§7.1）：源变量名直接落进 `tokens.allowed`，不重命名、不加减前缀，故 36 个名字都带 `--`。
 * 不含 `--sidebar`：§7.1 明说它归工作台，公开站不用。
 */
export const TOKEN_NAMES = [
  // 底面
  '--canvas',
  '--surface',
  '--raised',
  '--hover',
  '--media',
  // 线
  '--line',
  '--surface-edge',
  '--help-surface',
  // 文字
  '--ink',
  '--muted',
  '--subtle',
  // 强调
  '--gold',
  '--gold-dim',
  // 语义
  '--success',
  '--warning',
  '--danger',
  '--info',
  // 字体族
  '--serif',
  '--sans',
  '--mono',
  // 字号
  '--text-xs',
  '--text-sm',
  '--text-base',
  '--text-lg',
  '--text-title',
  // 间距
  '--space-1',
  '--space-2',
  '--space-3',
  '--space-4',
  '--space-5',
  '--space-6',
  '--space-7',
  // 圆角
  '--radius',
  '--radius-lg',
  // 尺寸
  '--public-max',
  // 焦点
  '--focus',
] as const;

/** 见 template-contract.md §7.1：颜色类令牌子集（底面 / 线 / 文字 / 强调 / 语义，共 17 个）。 */
export const COLOR_TOKENS = [
  // 底面
  '--canvas',
  '--surface',
  '--raised',
  '--hover',
  '--media',
  // 线
  '--line',
  '--surface-edge',
  '--help-surface',
  // 文字
  '--ink',
  '--muted',
  '--subtle',
  // 强调
  '--gold',
  '--gold-dim',
  // 语义
  '--success',
  '--warning',
  '--danger',
  '--info',
] as const satisfies readonly TokenName[];

/**
 * 见 packages.md §5.10 + template-contract.md §7.2：公开站断点白名单（T-Q06 要求 TS 侧复用）。
 * 只有这四个值；工作台外壳的回退判据 900 / 600（C-13）不属于公开站断点，不进本数组。
 */
export const BREAKPOINTS = [480, 767, 1120, 1600] as const;
