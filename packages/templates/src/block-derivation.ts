/**
 * W16 S7 P5 系统字体与本地图标派生层（ADR-0080 / D-230）。
 *
 * 输入是**已适配块**的内存内容（`block-adapted/` 的 html/css 读取后的字符串），输出是把
 * 未随附字体（当前事实清单：`Space Grotesk`）替换为系统字体栈、把 Material Symbols 图标
 * token（18 个，见 `icon-geometry.ts`）替换为本地内联 SVG 之后的派生内容。
 *
 * 三条边界：
 * - 纯函数：输入字符串不被修改；`adaptBlock` / `localizeFonts` 等既有函数不经过本模块，
 *   默认行为零变化。派生只被显式调用（测试、物化层、review 壳页装配）。
 * - 字体替换用 postcss 逐声明处理；`var()` 引用与 `font` 简写带家族名的形态记 skipped
 *   留因，不做全仓文本替换，不静默。
 * - 图标替换用 parse5 定位 + 字符串切片重建：除图标子内容外 HTML 逐 bytes 不变；遇到
 *   不认识的 token 整体失败并列出清单，不允许半套产物或裸英文兜底。
 *
 * 失败用独立的 `DerivationFailure` 结构（不是产品诊断表里的 code）——派生层失败不进
 * checks/validation 的检查面，因此不触碰 `diagnostics.md` 的冻结登记。
 */
import { parse as parseHtml, type DefaultTreeAdapterMap, type Token } from 'parse5';
import postcss from 'postcss';
import valueParser from 'postcss-value-parser';

import { KNOWN_ICON_TOKENS, renderIconSvg } from './icon-geometry.js';

/** 几何表随子路径再导出，物化层与测试不必再引内部文件。 */
export { ICON_GEOMETRY, KNOWN_ICON_TOKENS, renderIconSvg } from './icon-geometry.js';

/** 派生版本：替换规则、字体栈或几何表变化时递进，物化清单按此版本对账。 */
export const DERIVATION_VERSION = 'p5-system-fonts-v1' as const;

/** 未随附、需要被替换的字面家族名（区分大小写精确匹配声明值里的词）。 */
export const UNSUBSTITUTED_FONT_FAMILIES: readonly string[] = ['Space Grotesk'];

/** 系统 sans 栈：替代 Space Grotesk（含其 sans 回落声明形态）。 */
export const SYSTEM_SANS_STACK =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';

/** 系统 mono 栈：替代带 monospace 回落的声明形态（原设计用 Space Grotesk 承载等宽意图）。 */
export const SYSTEM_MONO_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", "Courier New", monospace';

/** Material Symbols 的类名片段（class 含此片段的元素视为图标元素）。 */
const ICON_CLASS_FRAGMENT = 'material-symbols';

export interface DerivationFailure {
  readonly kind: 'css-parse' | 'unknown-icon-token' | 'icon-element-unsupported';
  readonly blockId: string;
  readonly resource: string;
  readonly detail: Readonly<Record<string, string | readonly string[]>>;
}

export type DerivationResult<Value> =
  | { readonly ok: true; readonly value: Value }
  | { readonly ok: false; readonly failures: readonly DerivationFailure[] };

export interface FontReplacement {
  /** 声明原文（trim 后），审计用。 */
  readonly source: string;
  readonly from: string;
  readonly to: typeof SYSTEM_SANS_STACK | typeof SYSTEM_MONO_STACK;
  readonly stack: 'sans' | 'mono';
}

export interface FontSkip {
  readonly reason: 'var-reference' | 'font-shorthand-family' | 'font-face-declaration';
  readonly source: string;
}

export interface FontDisposal {
  readonly unsubstitutedFamilies: readonly string[];
  readonly replacements: readonly FontReplacement[];
  readonly skips: readonly FontSkip[];
  readonly stacks: { readonly sans: string; readonly mono: string };
}

export interface IconReplacement {
  readonly token: string;
  readonly count: number;
}

export interface IconDisposal {
  readonly replacedElements: number;
  readonly tokens: readonly IconReplacement[];
  /** 装饰图标统一 aria-hidden；父级交互结构未动。 */
  readonly ariaHidden: true;
}

export interface DerivedAssets {
  readonly blockId: string;
  readonly derivationVersion: typeof DERIVATION_VERSION;
  readonly fontSourceStatus: 'user-approved-system-substitution';
  readonly html: string;
  readonly css: string;
  readonly fonts: FontDisposal;
  readonly icons: IconDisposal;
}

export interface DerivationInput {
  readonly blockId: string;
  readonly html: string;
  readonly css: string;
}

const failure = (
  kind: DerivationFailure['kind'],
  blockId: string,
  resource: string,
  detail: DerivationFailure['detail'],
): DerivationResult<never> => ({
  ok: false,
  failures: [{ kind, blockId, resource, detail }],
});

const isSubstitutedFamily = (word: string): boolean => UNSUBSTITUTED_FONT_FAMILIES.includes(word);

/** 声明值按逗号切成家族段：每段记原始节点与去引号拼接文本（`Space Grotesk` 无引号时是两个词节点）。 */
const parseFamilySegments = (
  nodes: readonly valueParser.Node[],
): readonly { readonly nodes: readonly valueParser.Node[]; readonly text: string }[] => {
  const segments: valueParser.Node[][] = [[]];
  for (const node of nodes) {
    if (node.type === 'div') {
      segments.push([]);
    } else {
      segments[segments.length - 1]?.push(node);
    }
  }
  return segments.map((segment) => ({
    nodes: segment,
    // postcss-value-parser 的 string 节点 value 已去引号（引号在 quote 字段），直接用。
    text: segment
      .filter((node) => node.type === 'word' || node.type === 'string')
      .map((node) => node.value)
      .join(' ')
      .trim(),
  }));
};

/** 段内是否含 mono 回落词（决定替代栈）。 */
const segmentHasMonoWord = (nodes: readonly valueParser.Node[]): boolean =>
  nodes.some(
    (node) => node.type === 'word' && (node.value === 'monospace' || node.value === 'ui-monospace'),
  );

/**
 * CSS 系统字体替换。逐 `font-family` 长手声明处理（AST 遍历，不改其余任何字节）：
 * 值里出现待替换家族名 → 整值替换为系统栈（有 mono 回落 → mono 栈，否则 sans 栈）。
 * `var()` 引用、`font` 简写带家族名、`@font-face` 内声明 → 记 skipped 不动。
 */
export function substituteSystemFonts(
  input: DerivationInput,
): DerivationResult<{ css: string; fonts: FontDisposal }> {
  let root;
  try {
    root = postcss.parse(input.css, { from: undefined });
  } catch {
    return failure('css-parse', input.blockId, 'style.css', { stage: 'parse' });
  }
  const replacements: FontReplacement[] = [];
  const skips: FontSkip[] = [];

  root.walkAtRules('font-face', (fontFace) => {
    fontFace.walkDecls((declaration) => {
      const property = declaration.prop.toLowerCase();
      if (property === 'font-family' || property === 'src') {
        skips.push({
          reason: 'font-face-declaration',
          source: `${declaration.prop}: ${declaration.value}`,
        });
      }
    });
  });

  root.walkDecls((declaration) => {
    if (declaration.parent?.type === 'atrule' && declaration.parent.name === 'font-face') return;
    const property = declaration.prop.toLowerCase();
    if (property === 'font-family') {
      const parsed = valueParser(declaration.value);
      const hasVar = parsed.nodes.some((node) => node.type === 'function' && node.value === 'var');
      if (hasVar) {
        skips.push({
          reason: 'var-reference',
          source: `${declaration.prop}: ${declaration.value}`,
        });
        return;
      }
      const segments = parseFamilySegments(parsed.nodes);
      const hitIndex = segments.findIndex((segment) => isSubstitutedFamily(segment.text));
      if (hitIndex < 0) return;
      const monoFallback = segments.some(
        (segment, index) => index !== hitIndex && segmentHasMonoWord(segment.nodes),
      );
      const stack: 'sans' | 'mono' = monoFallback ? 'mono' : 'sans';
      const to = stack === 'mono' ? SYSTEM_MONO_STACK : SYSTEM_SANS_STACK;
      replacements.push({
        source: `${declaration.prop}: ${declaration.value}`,
        from: UNSUBSTITUTED_FONT_FAMILIES.join(', '),
        to,
        stack,
      });
      declaration.value = to;
      return;
    }
    if (property === 'font') {
      const parsed = valueParser(declaration.value);
      const hasVar = parsed.nodes.some((node) => node.type === 'function' && node.value === 'var');
      // 简写里的家族按位置混在尺寸/行高等词之间，按词边界包含判断即可——这里只决定
      // 「记 skipped 不动」，不做改写，宽匹配是安全的。
      const hit = parseFamilySegments(parsed.nodes).some((segment) =>
        UNSUBSTITUTED_FONT_FAMILIES.some((family) =>
          new RegExp(`(^|\\s)${family.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|\\s)`).test(
            segment.text,
          ),
        ),
      );
      if (hit && !hasVar) {
        skips.push({
          reason: 'font-shorthand-family',
          source: `${declaration.prop}: ${declaration.value}`,
        });
      }
    }
  });

  return {
    ok: true,
    value: { css: root.toString(), fonts: buildFontDisposal(replacements, skips) },
  };
}

function buildFontDisposal(replacements: FontReplacement[], skips: FontSkip[]): FontDisposal {
  return {
    unsubstitutedFamilies: UNSUBSTITUTED_FONT_FAMILIES,
    replacements,
    skips,
    stacks: { sans: SYSTEM_SANS_STACK, mono: SYSTEM_MONO_STACK },
  };
}

interface IconElementHit {
  readonly token: string;
  readonly startTagEnd: number;
  readonly endTagStart: number;
}

/**
 * HTML 本地图标替换。parse5 只用来**定位**（带 sourceCodeLocationInfo），最终 HTML 由
 * 字符串切片重建——除图标元素的子内容外逐 bytes 不变（含属性顺序、大小写、原有空白）。
 * 图标元素已含 `<svg>` 子内容时视为已派生，跳过（幂等）。
 */
export function replaceIconGlyphs(
  input: DerivationInput,
): DerivationResult<{ html: string; icons: IconDisposal }> {
  const document = parseHtml(input.html, { sourceCodeLocationInfo: true });
  const hits: IconElementHit[] = [];
  const unknown = new Set<string>();
  const unsupported: string[] = [];

  const visit = (node: DefaultTreeAdapterMap['node']): void => {
    const children = (node as { childNodes?: readonly DefaultTreeAdapterMap['node'][] }).childNodes;
    if (children !== undefined) for (const child of children) visit(child);
    if (node.nodeName !== 'span' && node.nodeName !== 'i' && node.nodeName !== 'em') return;
    const element = node as DefaultTreeAdapterMap['element'] & {
      sourceCodeLocation?: Token.ElementLocation;
    };
    const className =
      element.attrs?.find((attribute: Token.Attribute) => attribute.name === 'class')?.value ?? '';
    if (!className.includes(ICON_CLASS_FRAGMENT)) return;
    const location = element.sourceCodeLocation;
    // startTag/endTag 缺失（如空元素）无法定位子内容，按不支持记录。
    if (
      location === undefined ||
      location.startTag === undefined ||
      location.endTag === undefined
    ) {
      unsupported.push(className);
      return;
    }
    // 子内容：startTag 之后、endTag 之前。
    const inner = input.html.slice(location.startTag.endOffset, location.endTag.startOffset);
    const token = inner.trim();
    if (inner.includes('<svg')) return; // 已派生，幂等跳过。
    if (!ICON_TOKEN_SET.has(token)) {
      unknown.add(token);
      return;
    }
    hits.push({
      token,
      startTagEnd: location.startTag.endOffset,
      endTagStart: location.endTag.startOffset,
    });
  };
  visit(document);

  if (unknown.size > 0) {
    return failure('unknown-icon-token', input.blockId, 'index.html', {
      tokens: [...unknown].sort(),
      knownTokens: KNOWN_TOKEN_LIST,
    });
  }
  if (unsupported.length > 0) {
    return failure('icon-element-unsupported', input.blockId, 'index.html', {
      classes: unsupported,
    });
  }
  if (hits.length === 0) {
    return {
      ok: true,
      value: {
        html: input.html,
        icons: { replacedElements: 0, tokens: [], ariaHidden: true },
      },
    };
  }

  // 自后向前切片替换，偏移互不影响。
  const ordered = [...hits].sort((left, right) => right.startTagEnd - left.startTagEnd);
  let html = input.html;
  for (const hit of ordered) {
    html = html.slice(0, hit.startTagEnd) + renderIconSvg(hit.token) + html.slice(hit.endTagStart);
  }

  const counts = new Map<string, number>();
  for (const hit of hits) counts.set(hit.token, (counts.get(hit.token) ?? 0) + 1);
  const tokens = [...counts.entries()]
    .map(([token, count]) => ({ token, count }))
    .sort((left, right) => left.token.localeCompare(right.token));
  return {
    ok: true,
    value: {
      html,
      icons: { replacedElements: hits.length, tokens, ariaHidden: true },
    },
  };
}

const ICON_TOKEN_SET: ReadonlySet<string> = new Set(KNOWN_ICON_TOKENS);
const KNOWN_TOKEN_LIST: readonly string[] = KNOWN_ICON_TOKENS;

/** 组合入口：字体 + 图标一起派生；任一步失败即整体失败（无半套产物）。 */
export function deriveSystemFontAssets(input: DerivationInput): DerivationResult<DerivedAssets> {
  const css = substituteSystemFonts(input);
  if (!css.ok) return css;
  const html = replaceIconGlyphs(input);
  if (!html.ok) return html;
  return {
    ok: true,
    value: {
      blockId: input.blockId,
      derivationVersion: DERIVATION_VERSION,
      fontSourceStatus: 'user-approved-system-substitution',
      html: html.value.html,
      css: css.value.css,
      fonts: css.value.fonts,
      icons: html.value.icons,
    },
  };
}
