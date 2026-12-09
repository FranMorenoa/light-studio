import type {
  HeadingGroupId,
  HeadingPresetId,
  ScrollTransitionId,
  SiteButtonKitId,
  SiteFontPairId,
  SitePaletteId,
  SiteRadiusTierId,
  SiteScalePresetId,
  SiteTheme,
  SurfaceSeamId,
  SurfaceSpacingId,
  SurfaceToneId,
  SurfaceWidthId,
} from '@psb/core-schema';

import type { FamilyManifest } from './family.js';

export interface SitePaletteSpec {
  readonly id: SitePaletteId;
  readonly name: string;
  readonly bg: string;
  readonly bgAlt: string;
  readonly ink: string;
  readonly muted: string;
  readonly accent: string;
  readonly accentInk: string;
  readonly line: string;
  readonly isLight: boolean;
}

export const SITE_PALETTES: readonly SitePaletteSpec[] = [
  {
    id: 'darkroom',
    name: '暗房炭黑',
    bg: '#0b0c0e',
    bgAlt: '#14161a',
    ink: '#f0eee6',
    muted: '#9e9f95',
    accent: '#ddc28e',
    accentInk: '#12110e',
    line: 'rgba(240, 238, 230, 0.14)',
    isLight: false,
  },
  {
    id: 'cinema',
    name: '影院深灰',
    bg: '#141518',
    bgAlt: '#1d1f24',
    ink: '#eceae4',
    muted: '#a2a5ae',
    accent: '#d8c39e',
    accentInk: '#141518',
    line: 'rgba(236, 234, 228, 0.14)',
    isLight: false,
  },
  {
    id: 'paper',
    name: '柔光暖纸',
    bg: '#F7F5F0',
    bgAlt: '#EFECE4',
    ink: '#1E1D1B',
    muted: '#645F55',
    accent: '#8B6D3B',
    accentInk: '#FAF8F4',
    line: 'rgba(30, 29, 27, 0.13)',
    isLight: true,
  },
  {
    id: 'pure',
    name: '美术馆纯白',
    bg: '#FAFAFA',
    bgAlt: '#F1F1EF',
    ink: '#171717',
    muted: '#5A5A5A',
    accent: '#2F5D50',
    accentInk: '#FAFAFA',
    line: 'rgba(23, 23, 23, 0.12)',
    isLight: true,
  },
];

export interface SiteFontPairSpec {
  readonly id: SiteFontPairId;
  readonly name: string;
  readonly display: string;
  readonly body: string;
  readonly mono: string;
}

export const SITE_FONT_PAIRS: readonly SiteFontPairSpec[] = [
  {
    id: 'sans-modern',
    name: '现代无衬线',
    display: "'MiSans UI', 'MiSans', 'PingFang SC', 'Inter', system-ui, sans-serif",
    body: "'MiSans UI', 'MiSans', 'PingFang SC', 'Inter', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  {
    id: 'serif-editorial',
    name: '衬线画册',
    display: "'Noto Serif SC', 'Source Han Serif SC', Georgia, serif",
    body: "'MiSans UI', 'PingFang SC', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  {
    id: 'mono-catalog',
    name: '编目档案混排',
    display: "'Noto Serif SC', 'MiSans UI', Georgia, serif",
    body: "'MiSans UI', 'PingFang SC', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Consolas, monospace",
  },
];

export interface SiteRadiusTierSpec {
  readonly id: SiteRadiusTierId;
  readonly name: string;
  readonly card: string;
  readonly btn: string;
  readonly inner: string;
}

export const SITE_RADIUS_TIERS: readonly SiteRadiusTierSpec[] = [
  { id: 'sharp', name: '锐角 0px', card: '0px', btn: '0px', inner: '0px' },
  { id: 'soft', name: '微弧 6px', card: '6px', btn: '4px', inner: '4px' },
  { id: 'round', name: '柔圆 12px', card: '12px', btn: '8px', inner: '8px' },
];

export interface SiteButtonKitSpec {
  readonly id: SiteButtonKitId;
  readonly name: string;
  readonly preview: string;
}

export const SITE_BUTTON_KITS: readonly SiteButtonKitSpec[] = [
  { id: 'minimal-rail', name: '极简底轨线', preview: 'underline' },
  { id: 'serif-underline', name: '衬线画册下划线', preview: 'serif' },
  { id: 'editorial-pill', name: '柔雾胶囊', preview: 'pill' },
  { id: 'orb-arrow', name: '圆环箭头徽章', preview: 'orb' },
  { id: 'curtain-fill', name: '建筑细线幕帘', preview: 'curtain' },
  { id: 'gallery-tag', name: '展签左侧脊线', preview: 'spine' },
  { id: 'monolith-slab', name: '实心块面压印', preview: 'slab' },
  { id: 'signal-dot-link', name: '圆点引导排印', preview: 'dot' },
];

export interface SiteScalePresetSpec {
  readonly id: SiteScalePresetId;
  readonly name: string;
  readonly mul: number;
}

export const SITE_SCALE_PRESETS: readonly SiteScalePresetSpec[] = [
  { id: 'compact', name: '紧凑', mul: 0.9 },
  { id: 'standard', name: '标准', mul: 1.0 },
  { id: 'display', name: '展示', mul: 1.12 },
];

export const SURFACE_TONES: readonly { readonly id: SurfaceToneId; readonly name: string }[] = [
  { id: 'follow', name: '跟随全站' },
  { id: 'base', name: '主底' },
  { id: 'alt', name: '微换底' },
  { id: 'darkroom', name: '深暗房' },
  { id: 'paper', name: '柔暖纸' },
];

export const SURFACE_SPACINGS: readonly {
  readonly id: SurfaceSpacingId;
  readonly name: string;
  readonly py: string | null;
}[] = [
  { id: 'follow', name: '跟随全站', py: null },
  { id: 'compact', name: '紧凑 28px', py: '28px' },
  { id: 'standard', name: '标准 52px', py: '52px' },
  { id: 'generous', name: '宽裕 88px', py: '88px' },
];

export const SURFACE_WIDTHS: readonly {
  readonly id: SurfaceWidthId;
  readonly name: string;
  readonly maxW: string | null;
}[] = [
  { id: 'follow', name: '跟随全站', maxW: null },
  { id: 'standard', name: '标准 1080px', maxW: '1080px' },
  { id: 'wide', name: '宽展 1360px', maxW: '1360px' },
  { id: 'full', name: '通栏 100%', maxW: '100%' },
];

export const SURFACE_SEAMS: readonly { readonly id: SurfaceSeamId; readonly name: string }[] = [
  { id: 'follow', name: '跟随全站' },
  { id: 'whitespace', name: '大留白' },
  { id: 'hairline', name: '1px 极细线' },
  { id: 'tone-shift', name: '微换底色' },
  { id: 'soft-arc', name: '柔和浅弧' },
  { id: 'slant-cut', name: '微斜切' },
  { id: 'paper-mist', name: '单色纸雾羽化' },
];

export interface ScrollTransitionSpec {
  readonly id: ScrollTransitionId;
  readonly name: string;
  readonly tier: 'none' | 'light' | 'heavy';
}

export const SCROLL_TRANSITIONS: readonly ScrollTransitionSpec[] = [
  { id: 'none', name: '无 · 静谧自然滚动', tier: 'none' },
  { id: 'stack-cover', name: '叠页上盖', tier: 'light' },
  { id: 'curtain-reveal', name: '卷帘揭幕', tier: 'light' },
  { id: 'soft-glow', name: '柔光渐显', tier: 'light' },
  { id: 'micro-parallax', name: '微视差', tier: 'light' },
  { id: 'iris-open', name: '光圈旋开', tier: 'heavy' },
  { id: 'diagonal-blade', name: '斜刃切幕', tier: 'heavy' },
  { id: 'louver-blinds', name: '建筑百叶', tier: 'heavy' },
  { id: 'split-doors', name: '双帘对开', tier: 'heavy' },
  { id: 'focus-dissolve', name: '35mm 跟焦溶切', tier: 'heavy' },
  { id: 'horizon-wash', name: '天际溶光', tier: 'heavy' },
  { id: 'concentric-ripple', name: '同心水波', tier: 'heavy' },
  { id: 'prism-diamond', name: '棱镜菱窗', tier: 'heavy' },
  { id: 'film-advance', name: '胶片过片', tier: 'heavy' },
];

export interface HeadingGroupSpec {
  readonly id: HeadingGroupId;
  readonly name: string;
  readonly count: number;
}

export const HEADING_GROUPS: readonly HeadingGroupSpec[] = [
  { id: 'minimal', name: '极简轻量', count: 6 },
  { id: 'editorial', name: '标准编辑', count: 11 },
  { id: 'poster', name: '强张力海报', count: 12 },
  { id: 'catalog', name: '编目展签', count: 3 },
];

export interface HeadingPresetSpec {
  readonly id: HeadingPresetId;
  readonly name: string;
  readonly group: HeadingGroupId;
  readonly kind: 'clean' | 'tag' | 'footnote' | 'lockup';
  readonly thumb: string;
}

export const HEADING_PRESETS: readonly HeadingPresetSpec[] = [
  // minimal (6)
  {
    id: 'light-subtitle-clean',
    name: '轻量小标题',
    group: 'minimal',
    kind: 'clean',
    thumb: 'sub-clean',
  },
  { id: 'light-section-tag', name: '短线隔断签', group: 'minimal', kind: 'tag', thumb: 'sec-tag' },
  {
    id: 'light-micro-footnote',
    name: '等宽微注脚',
    group: 'minimal',
    kind: 'footnote',
    thumb: 'micro-foot',
  },
  {
    id: 'lockup-minimal-stair',
    name: '极简阶梯',
    group: 'minimal',
    kind: 'lockup',
    thumb: 'stair',
  },
  {
    id: 'lockup-capsule-horizon',
    name: '胶囊地平线',
    group: 'minimal',
    kind: 'lockup',
    thumb: 'capsule',
  },
  { id: 'lockup-baseline', name: '基线横齐', group: 'minimal', kind: 'lockup', thumb: 'baseline' },

  // editorial (11)
  {
    id: 'lockup-editorial',
    name: '编辑部标准头',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'editorial',
  },
  { id: 'lockup-stagger', name: '错落双行', group: 'editorial', kind: 'lockup', thumb: 'stagger' },
  { id: 'lockup-split', name: '左右双栏对望', group: 'editorial', kind: 'lockup', thumb: 'split' },
  {
    id: 'lockup-watermark',
    name: '水印衬底',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'watermark',
  },
  {
    id: 'lockup-index-rail',
    name: '左侧索引轨',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'index-rail',
  },
  {
    id: 'lockup-monograph-folio',
    name: '专著扉页',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'monograph',
  },
  {
    id: 'lockup-catalog-band',
    name: '编目横带',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'band',
  },
  {
    id: 'lockup-gallery-plinth',
    name: '展台基座',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'plinth',
  },
  {
    id: 'lockup-cinema-credit',
    name: '影展片头铭',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'cinema',
  },
  {
    id: 'lockup-asymmetric-folio',
    name: '非对称对开',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'asym',
  },
  {
    id: 'lockup-editorial-mast',
    name: '刊头中轴',
    group: 'editorial',
    kind: 'lockup',
    thumb: 'mast',
  },

  // poster (12)
  {
    id: 'lockup-duotone-stroke',
    name: '双色描边字',
    group: 'poster',
    kind: 'lockup',
    thumb: 'stroke',
  },
  {
    id: 'lockup-superscript-index',
    name: '上标序号海报',
    group: 'poster',
    kind: 'lockup',
    thumb: 'super',
  },
  {
    id: 'lockup-diagonal-balance',
    name: '对角张力',
    group: 'poster',
    kind: 'lockup',
    thumb: 'diag',
  },
  {
    id: 'lockup-band-backdrop',
    name: '色带衬背',
    group: 'poster',
    kind: 'lockup',
    thumb: 'backdrop',
  },
  {
    id: 'lockup-giant-scale-clash',
    name: '6:1 巨字反差',
    group: 'poster',
    kind: 'lockup',
    thumb: 'giant',
  },
  {
    id: 'lockup-kinetic-cascade',
    name: '阶梯瀑布字',
    group: 'poster',
    kind: 'lockup',
    thumb: 'cascade',
  },
  {
    id: 'lockup-right-flush-monograph',
    name: '右齐专著',
    group: 'poster',
    kind: 'lockup',
    thumb: 'right-flush',
  },
  {
    id: 'lockup-crosshair-folio',
    name: '十字四象限',
    group: 'poster',
    kind: 'lockup',
    thumb: 'crosshair',
  },
  {
    id: 'lockup-inverted-slab',
    name: '反色展牌',
    group: 'poster',
    kind: 'lockup',
    thumb: 'inverted',
  },
  {
    id: 'lockup-split-folio-serif',
    name: '衬线分栏大字',
    group: 'poster',
    kind: 'lockup',
    thumb: 'split-serif',
  },
  {
    id: 'lockup-floating-index-tag',
    name: '悬浮索引标牌',
    group: 'poster',
    kind: 'lockup',
    thumb: 'float-tag',
  },
  {
    id: 'lockup-kunsthalle-poster',
    name: '美术馆海报',
    group: 'poster',
    kind: 'lockup',
    thumb: 'kunsthalle',
  },

  // catalog (3)
  {
    id: 'lockup-ledger-sheet',
    name: '账本横线表',
    group: 'catalog',
    kind: 'lockup',
    thumb: 'ledger',
  },
  {
    id: 'lockup-bookplate-hanging',
    name: '藏书票垂签',
    group: 'catalog',
    kind: 'lockup',
    thumb: 'bookplate',
  },
  {
    id: 'lockup-widescreen-split',
    name: '宽银幕双栏签',
    group: 'catalog',
    kind: 'lockup',
    thumb: 'widescreen',
  },
];

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderHeadingThumbnailSvg(
  preset: Pick<HeadingPresetSpec, 'thumb'> | string,
): string {
  const thumbKey =
    typeof preset === 'string'
      ? (HEADING_PRESETS.find((item) => item.id === preset)?.thumb ?? preset)
      : preset.thumb;
  const ink = '#e6e8ed';
  const muted = 'rgba(230,232,237,0.45)';
  const gold = '#ddc28e';
  const line = 'rgba(230,232,237,0.22)';
  const map: Readonly<Record<string, string>> = {
    'sub-clean': `<rect x="8" y="18" width="44" height="5" rx="1" fill="${ink}"/><rect x="8" y="27" width="68" height="3" rx="1" fill="${muted}"/>`,
    'sec-tag': `<line x1="8" y1="22" x2="24" y2="22" stroke="${gold}" stroke-width="1.5"/><rect x="29" y="19" width="42" height="5" rx="1" fill="${ink}"/>`,
    'micro-foot': `<rect x="8" y="20" width="20" height="4" rx="1" fill="${gold}"/><rect x="34" y="20" width="54" height="4" rx="1" fill="${muted}"/>`,
    stair: `<rect x="8" y="11" width="22" height="3" rx="1" fill="${gold}"/><rect x="16" y="18" width="44" height="6" rx="1" fill="${ink}"/><rect x="28" y="28" width="50" height="3" rx="1" fill="${muted}"/>`,
    capsule: `<rect x="8" y="13" width="28" height="9" rx="4.5" fill="none" stroke="${gold}" stroke-width="1"/><line x1="40" y1="17.5" x2="96" y2="17.5" stroke="${line}" stroke-width="1"/><rect x="8" y="27" width="54" height="6" rx="1" fill="${ink}"/>`,
    baseline: `<rect x="8" y="16" width="42" height="9" rx="1" fill="${ink}"/><rect x="56" y="20" width="40" height="4" rx="1" fill="${muted}"/><line x1="8" y1="30" x2="96" y2="30" stroke="${line}" stroke-width="1"/>`,
    editorial: `<rect x="8" y="10" width="16" height="3" rx="1" fill="${gold}"/><rect x="8" y="17" width="52" height="7" rx="1" fill="${ink}"/><rect x="8" y="28" width="70" height="3" rx="1" fill="${muted}"/>`,
    stagger: `<rect x="8" y="10" width="40" height="6" rx="1" fill="${ink}"/><rect x="30" y="20" width="54" height="6" rx="1" fill="${gold}"/><rect x="30" y="30" width="42" height="3" rx="1" fill="${muted}"/>`,
    split: `<rect x="8" y="14" width="38" height="9" rx="1" fill="${ink}"/><line x1="52" y1="12" x2="52" y2="34" stroke="${line}" stroke-width="1"/><rect x="58" y="14" width="38" height="3" rx="1" fill="${gold}"/><rect x="58" y="21" width="34" height="3" rx="1" fill="${muted}"/>`,
    watermark: `<rect x="16" y="8" width="72" height="24" rx="2" fill="rgba(221,194,142,0.12)"/><rect x="10" y="17" width="54" height="8" rx="1" fill="${ink}"/><rect x="10" y="28" width="36" height="3" rx="1" fill="${gold}"/>`,
    'index-rail': `<line x1="18" y1="8" x2="18" y2="36" stroke="${gold}" stroke-width="1.5"/><rect x="8" y="12" width="6" height="6" rx="1" fill="${gold}"/><rect x="24" y="13" width="52" height="7" rx="1" fill="${ink}"/><rect x="24" y="24" width="64" height="3" rx="1" fill="${muted}"/>`,
    monograph: `<rect x="28" y="10" width="48" height="3" rx="1" fill="${gold}"/><rect x="18" y="17" width="68" height="8" rx="1" fill="${ink}"/><line x1="34" y1="29" x2="70" y2="29" stroke="${line}" stroke-width="1"/>`,
    band: `<rect x="6" y="12" width="92" height="20" rx="1" fill="rgba(255,255,255,0.06)" stroke="${line}"/><rect x="12" y="17" width="46" height="6" rx="1" fill="${ink}"/><rect x="68" y="19" width="24" height="4" rx="1" fill="${gold}"/>`,
    plinth: `<rect x="10" y="11" width="48" height="7" rx="1" fill="${ink}"/><line x1="8" y1="24" x2="96" y2="24" stroke="${gold}" stroke-width="1.5"/><rect x="10" y="28" width="36" height="3" rx="1" fill="${muted}"/>`,
    cinema: `<rect x="24" y="11" width="56" height="3" rx="1" fill="${muted}"/><rect x="14" y="18" width="76" height="7" rx="1" fill="${ink}"/><rect x="34" y="29" width="36" height="3" rx="1" fill="${gold}"/>`,
    asym: `<rect x="8" y="11" width="46" height="8" rx="1" fill="${ink}"/><rect x="54" y="24" width="42" height="6" rx="1" fill="${gold}"/>`,
    mast: `<line x1="8" y1="10" x2="96" y2="10" stroke="${line}"/><rect x="22" y="15" width="60" height="8" rx="1" fill="${ink}"/><line x1="8" y1="28" x2="96" y2="28" stroke="${line}"/><rect x="38" y="31" width="28" height="3" rx="1" fill="${gold}"/>`,
    stroke: `<rect x="8" y="11" width="50" height="10" rx="1" fill="${ink}"/><rect x="22" y="24" width="60" height="10" rx="1" fill="none" stroke="${gold}" stroke-width="1.4"/>`,
    super: `<rect x="8" y="10" width="12" height="7" rx="1" fill="${gold}"/><rect x="23" y="14" width="66" height="13" rx="1" fill="${ink}"/><rect x="23" y="30" width="42" height="3" rx="1" fill="${muted}"/>`,
    diag: `<rect x="8" y="9" width="44" height="9" rx="1" fill="${ink}"/><rect x="52" y="24" width="44" height="9" rx="1" fill="${gold}"/>`,
    backdrop: `<rect x="6" y="16" width="92" height="14" rx="1" fill="rgba(221,194,142,0.22)"/><rect x="14" y="12" width="62" height="12" rx="1" fill="${ink}"/>`,
    giant: `<rect x="8" y="7" width="84" height="18" rx="1" fill="${ink}"/><rect x="8" y="29" width="28" height="4" rx="1" fill="${gold}"/>`,
    cascade: `<rect x="8" y="8" width="36" height="6" rx="1" fill="${ink}"/><rect x="22" y="17" width="44" height="6" rx="1" fill="${ink}"/><rect x="38" y="26" width="50" height="6" rx="1" fill="${gold}"/>`,
    'right-flush': `<rect x="44" y="10" width="52" height="4" rx="1" fill="${gold}"/><rect x="24" y="17" width="72" height="9" rx="1" fill="${ink}"/><rect x="52" y="30" width="44" height="3" rx="1" fill="${muted}"/>`,
    crosshair: `<line x1="52" y1="6" x2="52" y2="38" stroke="${line}"/><line x1="6" y1="22" x2="98" y2="22" stroke="${line}"/><rect x="12" y="11" width="32" height="6" rx="1" fill="${ink}"/><rect x="58" y="26" width="32" height="6" rx="1" fill="${gold}"/>`,
    inverted: `<rect x="6" y="8" width="92" height="28" rx="2" fill="${gold}"/><rect x="14" y="15" width="54" height="8" rx="1" fill="#14120e"/><rect x="14" y="26" width="32" height="3" rx="1" fill="rgba(20,18,14,0.65)"/>`,
    'split-serif': `<rect x="8" y="10" width="42" height="14" rx="1" fill="${ink}"/><rect x="56" y="12" width="40" height="4" rx="1" fill="${gold}"/><rect x="56" y="20" width="34" height="4" rx="1" fill="${muted}"/>`,
    'float-tag': `<rect x="68" y="8" width="28" height="9" rx="1" fill="${gold}"/><rect x="8" y="18" width="66" height="10" rx="1" fill="${ink}"/><rect x="8" y="31" width="40" height="3" rx="1" fill="${muted}"/>`,
    kunsthalle: `<rect x="8" y="7" width="24" height="3" rx="1" fill="${gold}"/><rect x="8" y="13" width="88" height="14" rx="1" fill="${ink}"/><line x1="8" y1="32" x2="96" y2="32" stroke="${line}"/>`,
    ledger: `<line x1="8" y1="10" x2="96" y2="10" stroke="${line}"/><rect x="8" y="13" width="46" height="6" rx="1" fill="${ink}"/><line x1="8" y1="23" x2="96" y2="23" stroke="${line}"/><rect x="8" y="26" width="26" height="4" rx="1" fill="${gold}"/><rect x="62" y="26" width="34" height="4" rx="1" fill="${muted}"/><line x1="8" y1="34" x2="96" y2="34" stroke="${line}"/>`,
    bookplate: `<rect x="26" y="6" width="52" height="30" rx="1" fill="none" stroke="${gold}" stroke-width="1.2"/><rect x="34" y="14" width="36" height="6" rx="1" fill="${ink}"/><rect x="38" y="24" width="28" height="3" rx="1" fill="${muted}"/>`,
    widescreen: `<rect x="8" y="14" width="24" height="4" rx="1" fill="${gold}"/><rect x="36" y="13" width="42" height="8" rx="1" fill="${ink}"/><rect x="82" y="15" width="14" height="4" rx="1" fill="${muted}"/><line x1="8" y1="28" x2="96" y2="28" stroke="${line}"/>`,
  };
  const inner = map[thumbKey] ?? map['editorial']!;
  return `<svg viewBox="0 0 104 44" fill="none" aria-hidden="true">${inner}</svg>`;
}

export interface HeadingLockupData {
  readonly headerTitle?: string | undefined;
  readonly headerKicker?: string | undefined;
  readonly headerSub?: string | undefined;
  readonly headerNum?: string | undefined;
  readonly headerMeta?: string | undefined;
  readonly title?: string | undefined;
  readonly kicker?: string | undefined;
  readonly sub?: string | undefined;
  readonly subtitle?: string | undefined;
  readonly heading?: string | undefined;
  readonly headline?: string | undefined;
  readonly num?: string | undefined;
  readonly meta?: string | undefined;
}

export function renderHeadingLockupHtml(
  presetId: string | undefined,
  data: HeadingLockupData = {},
): string {
  if (!presetId) return '';
  const preset = HEADING_PRESETS.find((item) => item.id === presetId);
  if (!preset) return '';
  const title = String(
    data.headerTitle ?? data.title ?? data.heading ?? data.headline ?? '',
  ).trim();
  const kicker = String(data.headerKicker ?? data.kicker ?? '').trim();
  const sub = String(data.headerSub ?? data.sub ?? data.subtitle ?? '').trim();
  const num = String(data.headerNum ?? data.num ?? '').trim();
  const meta = String(data.headerMeta ?? data.meta ?? '').trim();
  if (!title && !kicker && !sub && !num && !meta) return '';

  const parts = [
    num ? `<span class="psb-lk-num num" aria-hidden="true">${escapeHtml(num)}</span>` : '',
    kicker ? `<span class="psb-lk-kicker">${escapeHtml(kicker)}</span>` : '',
    title ? `<h2 class="psb-lk-title">${escapeHtml(title)}</h2>` : '',
    sub ? `<p class="psb-lk-sub">${escapeHtml(sub)}</p>` : '',
    meta ? `<span class="psb-lk-meta num">${escapeHtml(meta)}</span>` : '',
  ].filter(Boolean);

  return `<header class="psb-lockup psb-lockup--${escapeHtml(preset.id)}" data-header-preset="${escapeHtml(preset.id)}">${parts.join('')}</header>`;
}

const SAFE_TOKEN_KEY_RE = /^(?:--)?[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/u;
const UNSAFE_CSS_VALUE_RE =
  /\b(?:url|image-set|-webkit-image-set|image|src|expression)\s*\(|@import|javascript\s*:/iu;

function hasUnsafeControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function hasBalancedParens(value: string): boolean {
  let depth = 0;
  for (let index = 0; index < value.length; index += 1) {
    const ch = value[index];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  return depth === 0;
}

function formatSafeCssTokenValue(raw: unknown): string | null {
  if (typeof raw === 'boolean') return raw ? 'true' : 'false';
  if (typeof raw === 'number') return Number.isFinite(raw) ? String(raw) : null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (
    trimmed === '' ||
    trimmed.length > 256 ||
    hasUnsafeControlChars(trimmed) ||
    trimmed.includes(';') ||
    trimmed.includes('{') ||
    trimmed.includes('}') ||
    trimmed.includes('\\') ||
    trimmed.includes('/*') ||
    trimmed.includes('*/') ||
    !hasBalancedParens(trimmed) ||
    UNSAFE_CSS_VALUE_RE.test(trimmed)
  ) {
    return null;
  }
  return trimmed;
}

function buildFamilyDefaultsCss(familyTokens?: FamilyManifest['tokens']): string {
  const defaults = familyTokens?.defaults;
  if (!defaults) return '';
  const decls: string[] = [];
  for (const key of Object.keys(defaults).sort()) {
    if (!SAFE_TOKEN_KEY_RE.test(key)) continue;
    const safeVal = formatSafeCssTokenValue(defaults[key]);
    if (safeVal === null) continue;
    const prop = key.startsWith('--') ? key : `--psb-family-${key}`;
    decls.push(`${prop}:${safeVal};`);
  }
  return decls.length === 0 ? '' : `:root{${decls.join('')}}`;
}

export function buildThemeTokensCss(
  theme?: SiteTheme,
  familyTokens?: FamilyManifest['tokens'],
): string {
  const pal = SITE_PALETTES.find((item) => item.id === theme?.palette) ?? SITE_PALETTES[0]!;
  const fp = SITE_FONT_PAIRS.find((item) => item.id === theme?.fontPair) ?? SITE_FONT_PAIRS[0]!;
  const rad =
    SITE_RADIUS_TIERS.find((item) => item.id === theme?.radiusTier) ?? SITE_RADIUS_TIERS[1]!;
  const sc =
    SITE_SCALE_PRESETS.find((item) => item.id === theme?.scalePreset) ?? SITE_SCALE_PRESETS[1]!;

  const familyLayer = buildFamilyDefaultsCss(familyTokens);

  const btnSelectors =
    ':is(.psb-btn,.psb-jump-cta,.eb-link-pill,.psb-dock-btn,.psb-mini-btn,.psb-lb-btn,.eb-det-back-btn,.eb-det-page-btn)';

  const lightOverrideCss = pal.isLight
    ? `
body[data-psb-light="true"]{background:${pal.bg};color:${pal.ink};}
body[data-psb-light="true"] .eb-header{background:${pal.bg};border-bottom-color:${pal.line};}
body[data-psb-light="true"] .eb-brand{color:${pal.ink};}
body[data-psb-light="true"] .eb-nav{color:${pal.muted};}
body[data-psb-light="true"] .eb-nav-btn[data-active='true']{color:${pal.accent};}
body[data-psb-light="true"] .eb-breadcrumb{background:${pal.bgAlt};border-bottom-color:${pal.line};color:${pal.muted};}
body[data-psb-light="true"] .eb-breadcrumb-btn{color:${pal.accent};}
body[data-psb-light="true"] .eb-sec{background:transparent;color:${pal.ink};border-top-color:${pal.line};}
body[data-psb-light="true"] .eb-h1,
body[data-psb-light="true"] .eb-h2,
body[data-psb-light="true"] .eb-topic-title,
body[data-psb-light="true"] .eb-tier-name,
body[data-psb-light="true"] .eb-quad-title,
body[data-psb-light="true"] .eb-map-card-title,
body[data-psb-light="true"] .eb-work-cap{color:${pal.ink};}
body[data-psb-light="true"] .eb-lead,
body[data-psb-light="true"] .eb-p,
body[data-psb-light="true"] .eb-tier-desc,
body[data-psb-light="true"] .eb-highlights,
body[data-psb-light="true"] .eb-quad-sub,
body[data-psb-light="true"] .eb-map-card-note{color:${pal.muted};}
body[data-psb-light="true"] .eb-gold-sub,
body[data-psb-light="true"] .eb-topic-dest,
body[data-psb-light="true"] .eb-author-sub,
body[data-psb-light="true"] .eb-tier-price,
body[data-psb-light="true"] .eb-work-cnt,
body[data-psb-light="true"] .eb-quad-go,
body[data-psb-light="true"] .eb-map-card-kicker{color:${pal.accent};}
body[data-psb-light="true"] .eb-tier,
body[data-psb-light="true"] .eb-quad-card,
body[data-psb-light="true"] .eb-map-card,
body[data-psb-light="true"] .eb-qr-box,
body[data-psb-light="true"] .eb-det-aside,
body[data-psb-light="true"] .eb-det-exif{background:${pal.bgAlt};border-color:${pal.line};color:${pal.ink};}
body[data-psb-light="true"] .eb-footer{background:${pal.bgAlt};border-top-color:${pal.line};color:${pal.muted};}
`
    : '';

  return `${familyLayer}
:root{
  --psb-bg:${pal.bg};
  --psb-bg-alt:${pal.bgAlt};
  --psb-ink:${pal.ink};
  --psb-muted:${pal.muted};
  --psb-accent:${pal.accent};
  --psb-accent-ink:${pal.accentInk};
  --psb-line:${pal.line};
  --psb-font-display:${fp.display};
  --psb-font-body:${fp.body};
  --psb-font-mono:${fp.mono};
  --psb-radius-card:${rad.card};
  --psb-radius-btn:${rad.btn};
  --psb-radius-inner:${rad.inner};
  --psb-radius-sm:${rad.btn};
  --psb-scale-mul:${String(sc.mul)};
}
html,body{overflow-x:clip;background:var(--psb-bg);color:var(--psb-ink);font-family:var(--psb-font-body);}
body{min-height:100dvh;}
.eb-h1{font-family:var(--psb-font-display);font-size:calc(36px * var(--psb-scale-mul));}
.eb-h2,.eb-topic-title,.eb-brand,.eb-tier-name,.eb-quad-title,.eb-map-card-title{font-family:var(--psb-font-display);}
.eb-h2{font-size:calc(21px * var(--psb-scale-mul));}
.eb-det-meta,.eb-det-exif-grid dd,.eb-work-cnt,.psb-lk-num,.psb-lk-meta{font-family:var(--psb-font-mono);font-variant-numeric:tabular-nums;}

/* Shared interactive button tokens (.psb-btn, .psb-jump-cta, .eb-link-pill, .psb-dock-btn, .psb-mini-btn, .psb-lb-btn) */
${btnSelectors}{
  display:inline-flex;align-items:center;justify-content:center;gap:6px;
  min-height:36px;cursor:pointer;text-decoration:none;font:inherit;
  border-radius:var(--psb-radius-btn);
  transition:background-color 160ms ease,color 160ms ease,border-color 160ms ease,transform 160ms ease;
}
.psb-dock-btn{min-height:34px;padding:6px 12px;font-size:12px;}
.psb-mini-btn{min-height:28px;padding:4px 10px;font-size:12px;}
.psb-lb-btn{min-width:40px;min-height:40px;padding:6px 12px;font-size:13px;}
${btnSelectors}:focus-visible{outline:2px solid var(--psb-accent);outline-offset:2px;}

/* 8 orthogonal button kits */
body[data-button-kit='minimal-rail'] ${btnSelectors}{background:transparent;border:0;border-bottom:1.5px solid var(--psb-accent);border-radius:0;color:var(--psb-accent);padding:6px 2px;}
body[data-button-kit='minimal-rail'] ${btnSelectors}:hover{color:var(--psb-ink);border-bottom-color:var(--psb-ink);}
body[data-button-kit='serif-underline'] ${btnSelectors}{font-family:var(--psb-font-display);background:transparent;border:0;border-bottom:1px solid var(--psb-ink);border-radius:0;color:var(--psb-ink);padding:6px 4px;letter-spacing:0.08em;}
body[data-button-kit='serif-underline'] ${btnSelectors}:hover{color:var(--psb-accent);border-bottom-color:var(--psb-accent);}
body[data-button-kit='editorial-pill'] ${btnSelectors}{border-radius:999px;background:color-mix(in srgb,var(--psb-accent) 14%,transparent);border:1px solid color-mix(in srgb,var(--psb-accent) 48%,transparent);color:var(--psb-ink);padding:8px 18px;}
body[data-button-kit='editorial-pill'] ${btnSelectors}:hover{background:color-mix(in srgb,var(--psb-accent) 24%,transparent);border-color:var(--psb-accent);}
body[data-button-kit='orb-arrow'] ${btnSelectors}{border-radius:999px;background:var(--psb-bg-alt);border:1px solid var(--psb-accent);color:var(--psb-accent);padding:8px 16px;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--psb-accent) 20%,transparent);}
body[data-button-kit='orb-arrow'] ${btnSelectors}:hover{background:var(--psb-accent);color:var(--psb-accent-ink);}
body[data-button-kit='curtain-fill'] ${btnSelectors}{background:transparent;border:1px solid var(--psb-accent);color:var(--psb-accent);padding:9px 20px;}
body[data-button-kit='curtain-fill'] ${btnSelectors}:hover{background:var(--psb-accent);color:var(--psb-accent-ink);}
body[data-button-kit='gallery-tag'] ${btnSelectors}{background:var(--psb-bg-alt);border:1px solid var(--psb-line);border-left:3px solid var(--psb-accent);border-radius:2px;color:var(--psb-ink);padding:8px 16px;}
body[data-button-kit='gallery-tag'] ${btnSelectors}:hover{border-color:var(--psb-accent);background:color-mix(in srgb,var(--psb-accent) 10%,var(--psb-bg-alt));}
body[data-button-kit='monolith-slab'] ${btnSelectors}{background:var(--psb-accent);border:1px solid var(--psb-accent);color:var(--psb-accent-ink);font-weight:600;padding:10px 22px;}
body[data-button-kit='monolith-slab'] ${btnSelectors}:hover{filter:brightness(1.08);transform:translateY(-1px);}
body[data-button-kit='signal-dot-link'] ${btnSelectors}{background:transparent;border:1px solid var(--psb-line);color:var(--psb-ink);padding:7px 14px;}
body[data-button-kit='signal-dot-link'] ${btnSelectors}:hover{border-color:var(--psb-accent);color:var(--psb-accent);}
body[data-button-kit='signal-dot-link'] :is(.psb-btn,.psb-jump-cta,.eb-link-pill,.psb-dock-btn,.psb-mini-btn,.psb-lb-btn)::before{content:'● ';color:var(--psb-accent);font-size:9px;vertical-align:1px;}

/* Whole-block clickable hitarea */
.psb-block-hitarea{position:absolute;inset:0;z-index:2;min-width:44px;min-height:44px;display:block;text-decoration:none;color:transparent;background:transparent;}
.psb-block-hitarea:focus-visible{outline:2px solid var(--psb-accent);outline-offset:-2px;}
@media(hover:hover){section[data-click-action='link']:hover{background:color-mix(in srgb,var(--psb-accent) 4%,transparent);}}

/* 32 headerPreset lockup system */
.psb-lockup{padding:24px 36px 12px;display:flex;flex-direction:column;gap:6px;color:var(--psb-ink);}
.psb-lockup:empty,.psb-lockup:not(:has(.psb-lk-title,.psb-lk-kicker,.psb-lk-sub,.psb-lk-num,.psb-lk-meta)){display:none;padding:0;margin:0;}
.psb-lk-kicker{font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:var(--psb-accent);}
.psb-lk-title{margin:0;font-family:var(--psb-font-display);font-size:clamp(1.25rem,3vw,calc(2.1rem * var(--psb-scale-mul)));line-height:1.15;text-wrap:balance;word-break:break-word;}
.psb-lk-sub{margin:0;font-size:13px;color:var(--psb-muted);max-width:58ch;text-wrap:pretty;}
.psb-lk-num{font-size:12px;color:var(--psb-accent);letter-spacing:0.08em;}
.psb-lk-meta{font-size:12px;color:var(--psb-muted);}
.psb-lockup--light-subtitle-clean .psb-lk-title{font-size:calc(15px * var(--psb-scale-mul));font-weight:500;}
.psb-lockup--light-section-tag{flex-direction:row;align-items:center;gap:10px;}
.psb-lockup--light-section-tag::before{content:'';width:22px;height:1px;background:var(--psb-accent);flex-shrink:0;}
.psb-lockup--light-section-tag .psb-lk-title{font-size:calc(14px * var(--psb-scale-mul));letter-spacing:0.06em;}
.psb-lockup--light-micro-footnote{flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:10px;padding-block:10px;}
.psb-lockup--light-micro-footnote .psb-lk-title{font-size:12px;font-family:var(--psb-font-mono);color:var(--psb-muted);font-weight:400;}
.psb-lockup--lockup-minimal-stair{padding-left:48px;}
.psb-lockup--lockup-minimal-stair .psb-lk-sub{padding-left:18px;}
.psb-lockup--lockup-capsule-horizon .psb-lk-kicker{display:inline-block;align-self:flex-start;padding:2px 10px;border-radius:999px;border:1px solid var(--psb-accent);}
.psb-lockup--lockup-baseline{flex-direction:row;align-items:baseline;justify-content:space-between;flex-wrap:wrap;border-bottom:1px solid var(--psb-line);padding-bottom:14px;}
.psb-lockup--lockup-editorial{border-top:1px solid var(--psb-line);padding-top:20px;}
.psb-lockup--lockup-stagger .psb-lk-sub{padding-left:clamp(16px,4vw,48px);}
.psb-lockup--lockup-split,.psb-lockup--lockup-split-folio-serif{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:8px 24px;align-items:end;}
.psb-lockup--lockup-split-folio-serif .psb-lk-title{font-family:Georgia,'Noto Serif SC','Songti SC',serif;font-style:italic;}
.psb-lockup--lockup-monograph-folio{align-items:center;text-align:center;border-top:1px solid var(--psb-line);padding-top:26px;}
.psb-lockup--lockup-editorial-mast{align-items:center;text-align:center;border-bottom:1px solid var(--psb-line);padding-bottom:18px;}
.psb-lockup--lockup-editorial-mast .psb-lk-kicker{letter-spacing:0.24em;}
.psb-lockup--lockup-cinema-credit{align-items:center;text-align:center;letter-spacing:0.06em;padding-block:28px;}
.psb-lockup--lockup-cinema-credit .psb-lk-title{text-transform:uppercase;letter-spacing:0.12em;}
.psb-lockup--lockup-index-rail{border-left:2px solid var(--psb-accent);margin-left:36px;padding-left:18px;}
.psb-lockup--lockup-catalog-band{background:var(--psb-bg-alt);border-top:1px solid var(--psb-line);border-bottom:1px solid var(--psb-line);}
.psb-lockup--lockup-band-backdrop{background:color-mix(in srgb,var(--psb-accent) 10%,var(--psb-bg-alt));border-left:4px solid var(--psb-accent);padding-block:20px;}
.psb-lockup--lockup-gallery-plinth{border-bottom:2px solid var(--psb-accent);padding-bottom:14px;}
.psb-lockup--lockup-asymmetric-folio{padding-right:clamp(24px,12vw,160px);}
.psb-lockup--lockup-duotone-stroke .psb-lk-title{-webkit-text-stroke:1px var(--psb-accent);color:transparent;}
.psb-lockup--lockup-superscript-index{flex-direction:row;flex-wrap:wrap;align-items:flex-start;gap:12px;}
.psb-lockup--lockup-superscript-index .psb-lk-num{font-size:11px;vertical-align:super;}
.psb-lockup--lockup-diagonal-balance{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:end;}
.psb-lockup--lockup-giant-scale-clash .psb-lk-title,.psb-lockup--lockup-kunsthalle-poster .psb-lk-title{font-size:clamp(1.85rem,6.2vw,calc(4.2rem * var(--psb-scale-mul)));letter-spacing:-0.02em;}
.psb-lockup--lockup-kunsthalle-poster{border-bottom:1px solid var(--psb-line);padding-bottom:20px;}
.psb-lockup--lockup-kinetic-cascade .psb-lk-sub{margin-left:clamp(12px,3vw,40px);}
.psb-lockup--lockup-watermark{position:relative;overflow:hidden;}
.psb-lockup--lockup-watermark .psb-lk-num{position:absolute;right:24px;top:4px;font-size:clamp(3rem,8vw,5.5rem);line-height:1;opacity:0.14;pointer-events:none;}
.psb-lockup--lockup-right-flush-monograph{align-items:flex-end;text-align:right;}
.psb-lockup--lockup-crosshair-folio{border:1px solid var(--psb-line);padding:20px 28px;position:relative;}
.psb-lockup--lockup-crosshair-folio::after{content:'+';position:absolute;right:12px;top:8px;font-family:var(--psb-font-mono);color:var(--psb-accent);font-size:12px;}
.psb-lockup--lockup-inverted-slab{background:var(--psb-accent);color:var(--psb-accent-ink);padding:24px 36px;}
.psb-lockup--lockup-inverted-slab .psb-lk-kicker,.psb-lockup--lockup-inverted-slab .psb-lk-sub,.psb-lockup--lockup-inverted-slab .psb-lk-num{color:var(--psb-accent-ink);opacity:0.82;}
.psb-lockup--lockup-floating-index-tag{position:relative;padding-top:34px;}
.psb-lockup--lockup-floating-index-tag .psb-lk-num{position:absolute;top:10px;left:36px;padding:2px 8px;border:1px solid var(--psb-accent);border-radius:999px;font-size:11px;}
.psb-lockup--lockup-ledger-sheet{border-top:1px solid var(--psb-line);border-bottom:1px solid var(--psb-line);padding-block:16px;}
.psb-lockup--lockup-bookplate-hanging{max-width:440px;margin:12px auto;border:1px solid var(--psb-accent);padding:20px 24px;align-items:center;text-align:center;}
.psb-lockup--lockup-widescreen-split{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:16px;align-items:baseline;}
@media(max-width:640px){
  .psb-lockup{padding:18px 18px 10px;}
  .psb-lockup--lockup-index-rail{margin-left:18px;}
  .psb-lockup--lockup-floating-index-tag .psb-lk-num{left:18px;}
  .psb-lockup--lockup-baseline,.psb-lockup--lockup-split,.psb-lockup--lockup-split-folio-serif,.psb-lockup--lockup-diagonal-balance,.psb-lockup--lockup-widescreen-split{display:flex;flex-direction:column;align-items:flex-start;}
  .psb-lockup--lockup-right-flush-monograph{align-items:flex-start;text-align:left;}
}

/* Item caption & EXIF bar collapsing */
.psb-item-meta{display:block;}
.psb-item-cap{padding:7px 10px;font-size:12px;line-height:1.4;color:var(--psb-ink);background:color-mix(in srgb,var(--psb-bg-alt) 88%,transparent);border-top:1px solid var(--psb-line);}
.psb-item-exif{padding:4px 10px 7px;font-family:var(--psb-font-mono);font-size:11px;line-height:1.4;color:var(--psb-muted);background:color-mix(in srgb,var(--psb-bg-alt) 88%,transparent);}

@media(prefers-reduced-motion:reduce){
  *,*::before,*::after{transition-duration:0.01ms !important;animation-duration:0.01ms !important;animation-delay:0ms !important;}
}
${lightOverrideCss}`.trim();
}
