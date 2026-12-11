/**
 * Stage 4 站点外观、板块表面、交互动作、章头与页面标题枚举与校验形状（ADR-0095 / ADR-0096）。
 * L0 仅定义受控枚举与结构，零运行时依赖（除 zod 外）。
 */
import { z } from 'zod';

export const SITE_PALETTE_IDS = ['darkroom', 'cinema', 'paper', 'pure'] as const;
export const SitePaletteIdSchema = z.enum(SITE_PALETTE_IDS);
export type SitePaletteId = z.infer<typeof SitePaletteIdSchema>;

export const SITE_FONT_PAIR_IDS = ['sans-modern', 'serif-editorial', 'mono-catalog'] as const;
export const SiteFontPairIdSchema = z.enum(SITE_FONT_PAIR_IDS);
export type SiteFontPairId = z.infer<typeof SiteFontPairIdSchema>;

export const SITE_RADIUS_TIER_IDS = ['sharp', 'soft', 'round'] as const;
export const SiteRadiusTierIdSchema = z.enum(SITE_RADIUS_TIER_IDS);
export type SiteRadiusTierId = z.infer<typeof SiteRadiusTierIdSchema>;

export const SITE_BUTTON_KIT_IDS = [
  // Existing 8 classic kits
  'minimal-rail',
  'serif-underline',
  'editorial-pill',
  'orb-arrow',
  'curtain-fill',
  'gallery-tag',
  'monolith-slab',
  'signal-dot-link',
  // 4388 Tier 1 (21)
  'liquid-glass',
  'double-hairline',
  'split-duo-badge',
  'soft-sculpt',
  'kinetic-underline-box',
  'hover-bloom-ghost',
  'kinetic-roller-type',
  'elastic-underline-badge',
  'spotlight-halo-touch',
  'magnetic-pill-ring',
  'chamfer-octa-plate',
  'editorial-index-num',
  'ribbon-fold-corner',
  'vertical-spine-pair',
  'frosted-ink-badge',
  'museum-plinth-elevated',
  'corner-reticle-marks',
  'twin-notch-ticket',
  'split-curtain-lift',
  'hairline-pill-notch',
  'diagonal-chevron-tab',
  // 4388 Tier 2 (6)
  'dotted-stitch-folio',
  'sliding-pill-shutter',
  'underline-orbit-dot',
  'slash-index-tab',
  'contact-slip',
  'aperture-bezel',
  // 4389 Soft-Minimal (5)
  'sm-kit-01',
  'sm-kit-02',
  'sm-kit-03',
  'sm-kit-04',
  'sm-kit-05',
] as const;
export const SiteButtonKitIdSchema = z.enum(SITE_BUTTON_KIT_IDS);
export type SiteButtonKitId = z.infer<typeof SiteButtonKitIdSchema>;

export const SITE_SCALE_PRESET_IDS = ['compact', 'standard', 'display'] as const;
export const SiteScalePresetIdSchema = z.enum(SITE_SCALE_PRESET_IDS);
export type SiteScalePresetId = z.infer<typeof SiteScalePresetIdSchema>;

export const HEADING_GROUP_IDS = ['minimal', 'editorial', 'poster', 'catalog'] as const;
export const HeadingGroupIdSchema = z.enum(HEADING_GROUP_IDS);
export type HeadingGroupId = z.infer<typeof HeadingGroupIdSchema>;

export const HEADING_PRESET_IDS = [
  // minimal (6)
  'light-subtitle-clean',
  'light-section-tag',
  'light-micro-footnote',
  'lockup-minimal-stair',
  'lockup-capsule-horizon',
  'lockup-baseline',
  // editorial (11)
  'lockup-editorial',
  'lockup-stagger',
  'lockup-split',
  'lockup-watermark',
  'lockup-index-rail',
  'lockup-monograph-folio',
  'lockup-catalog-band',
  'lockup-gallery-plinth',
  'lockup-cinema-credit',
  'lockup-asymmetric-folio',
  'lockup-editorial-mast',
  // poster (12)
  'lockup-duotone-stroke',
  'lockup-superscript-index',
  'lockup-diagonal-balance',
  'lockup-band-backdrop',
  'lockup-giant-scale-clash',
  'lockup-kinetic-cascade',
  'lockup-right-flush-monograph',
  'lockup-crosshair-folio',
  'lockup-inverted-slab',
  'lockup-split-folio-serif',
  'lockup-floating-index-tag',
  'lockup-kunsthalle-poster',
  // catalog (3)
  'lockup-ledger-sheet',
  'lockup-bookplate-hanging',
  'lockup-widescreen-split',
] as const;
export const HeadingPresetIdSchema = z.enum(HEADING_PRESET_IDS);
export type HeadingPresetId = z.infer<typeof HeadingPresetIdSchema>;

/** 严格限定 5 个全站主题字段；headerPreset 归属板块参数或 Variant.header。 */
export const SiteThemeSchema = z
  .object({
    palette: SitePaletteIdSchema.optional(),
    fontPair: SiteFontPairIdSchema.optional(),
    radiusTier: SiteRadiusTierIdSchema.optional(),
    buttonKit: SiteButtonKitIdSchema.optional(),
    scalePreset: SiteScalePresetIdSchema.optional(),
  })
  .strict();
export type SiteTheme = z.infer<typeof SiteThemeSchema>;

export const SURFACE_TONE_IDS = ['follow', 'base', 'alt', 'darkroom', 'paper'] as const;
export const SurfaceToneIdSchema = z.enum(SURFACE_TONE_IDS);
export type SurfaceToneId = z.infer<typeof SurfaceToneIdSchema>;

export const SURFACE_SPACING_IDS = ['follow', 'compact', 'standard', 'generous'] as const;
export const SurfaceSpacingIdSchema = z.enum(SURFACE_SPACING_IDS);
export type SurfaceSpacingId = z.infer<typeof SurfaceSpacingIdSchema>;

export const SURFACE_WIDTH_IDS = ['follow', 'standard', 'wide', 'full'] as const;
export const SurfaceWidthIdSchema = z.enum(SURFACE_WIDTH_IDS);
export type SurfaceWidthId = z.infer<typeof SurfaceWidthIdSchema>;

export const SURFACE_SEAM_IDS = [
  'follow',
  'whitespace',
  'hairline',
  'tone-shift',
  'soft-arc',
  'slant-cut',
  'paper-mist',
] as const;
export const SurfaceSeamIdSchema = z.enum(SURFACE_SEAM_IDS);
export type SurfaceSeamId = z.infer<typeof SurfaceSeamIdSchema>;

export const SCROLL_TRANSITION_IDS = [
  'none',
  // light (4)
  'stack-cover',
  'curtain-reveal',
  'soft-glow',
  'micro-parallax',
  // heavy (9)
  'iris-open',
  'diagonal-blade',
  'louver-blinds',
  'split-doors',
  'focus-dissolve',
  'horizon-wash',
  'concentric-ripple',
  'prism-diamond',
  'film-advance',
] as const;
export const ScrollTransitionIdSchema = z.enum(SCROLL_TRANSITION_IDS);
export type ScrollTransitionId = z.infer<typeof ScrollTransitionIdSchema>;

export const BlockSurfaceSchema = z
  .object({
    tone: SurfaceToneIdSchema.optional(),
    spacing: SurfaceSpacingIdSchema.optional(),
    width: SurfaceWidthIdSchema.optional(),
    seam: SurfaceSeamIdSchema.optional(),
    scrollTransition: ScrollTransitionIdSchema.optional(),
  })
  .strict();
export type BlockSurface = z.infer<typeof BlockSurfaceSchema>;

export const BLOCK_CLICK_ACTIONS = ['lightbox', 'work-detail', 'link', 'none'] as const;
export const BlockClickActionSchema = z.enum(BLOCK_CLICK_ACTIONS);
export type BlockClickAction = z.infer<typeof BlockClickActionSchema>;

export const LINK_ROLES = ['primary', 'secondary', 'link'] as const;
export const LinkRoleSchema = z.enum(LINK_ROLES);
export type LinkRole = z.infer<typeof LinkRoleSchema>;

export const PAGE_HEADING_MODES = ['auto', 'show', 'hide'] as const;
export const PageHeadingModeSchema = z.enum(PAGE_HEADING_MODES);
export type PageHeadingMode = z.infer<typeof PageHeadingModeSchema>;
