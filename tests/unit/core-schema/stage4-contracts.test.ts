import { describe, expect, it } from 'vitest';

import {
  AssetSchema,
  BindingSchema,
  DesignBlockInstanceSchema,
  HEADING_GROUP_IDS,
  HEADING_PRESET_IDS,
  PageV2Schema,
  ProjectBlockInstanceSchema,
  ProjectV2Schema,
  SCROLL_TRANSITION_IDS,
  SITE_BUTTON_KIT_IDS,
  SITE_FONT_PAIR_IDS,
  SITE_PALETTE_IDS,
  SITE_RADIUS_TIER_IDS,
  SITE_SCALE_PRESET_IDS,
  SURFACE_SEAM_IDS,
  SiteManifestV2Schema,
  SiteThemeSchema,
} from '../../../packages/core-schema/src/index.js';

const SHA_A = 'a'.repeat(64);
const SHA_B = 'b'.repeat(64);
const ID_1 = '01ARZ3NDEKTSV4RRFFQ69G5FA1';
const ID_2 = '01ARZ3NDEKTSV4RRFFQ69G5FA2';
const ID_3 = '01ARZ3NDEKTSV4RRFFQ69G5FA3';
const ID_4 = '01ARZ3NDEKTSV4RRFFQ69G5FA4';

function baseAsset() {
  return {
    id: ID_1,
    sha256: SHA_A,
    bytes: 2048,
    mime: 'image/jpeg' as const,
    width: 1600,
    height: 1066,
    originalPath: 'assets/originals/IMG_0001.JPG',
    importedAt: '2026-10-01T10:00:00.000Z',
    title: 'Shibuya Crossing',
    text: { 'zh-CN': '雨夜十字路口' },
    exif: {
      capturedAt: '2026-09-20T18:30:00.000Z',
      camera: 'Leica M11',
      lens: 'Summilux 35mm',
      focalLength: '35mm',
      aperture: 'f/2',
      shutter: '1/125s',
      iso: 800,
      location: { lat: 35.6595, lon: 139.7004 },
      readOk: true,
    },
    params: [],
  };
}

function baseProjectV2() {
  return {
    schemaVersion: 2 as const,
    site: {
      name: 'Studio Folio',
      author: 'Lin',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en-US'],
      styleFamily: { id: 'folio-paper', version: '1.0.0', digest: SHA_A },
      favicon: null,
      footer: { 'zh-CN': '版权所有' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [{ pageId: ID_1, label: { 'zh-CN': '首页' }, order: 0 }],
    addresses: { 'zh-CN': { [ID_1]: 'index' }, 'en-US': { [ID_1]: 'index' } },
  };
}

function basePageV2() {
  return {
    id: ID_1,
    kind: 'home' as const,
    parentId: null,
    title: 'Home',
    intro: { 'zh-CN': '首页导语' },
    inNavigation: true,
    order: 0,
    withdrawn: false,
    layout: {
      mode: 'blocks' as const,
      chrome: { navigation: 'auto' as const, footer: 'auto' as const },
      blocks: [
        {
          source: 'design' as const,
          instanceId: ID_2,
          blockId: 'hero-split',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindings: {
            works: {
              type: 'collection' as const,
              collectionId: ID_3,
              includeDescendants: false,
              selection: 'all' as const,
            },
          },
        },
      ],
    },
  };
}

function baseSiteManifestV2() {
  return {
    schemaVersion: 2 as const,
    renderContractVersion: 3 as const,
    purpose: 'production' as const,
    toolVersion: '0.1.0',
    buildId: ID_1,
    builtAt: '2026-10-01T10:00:00.000Z',
    locale: 'zh-CN',
    sourceLocale: 'zh-CN',
    styleFamily: { id: 'folio-paper', version: '1.0.0', digest: SHA_A },
    site: { name: 'Studio Folio', author: 'Lin', basePath: '' },
    pages: [],
    assets: [],
    resources: [],
    sourceFingerprints: {
      content: SHA_A,
      project: SHA_A,
      templates: SHA_A,
      renderer: SHA_B,
      assets: SHA_A,
    },
    inputCounts: { works: 0, assets: 0, pages: 0, collections: 0 },
    warnings: {},
  };
}

describe('Stage 4 core-schema 契约与向后兼容（ADR-0095 / ADR-0096）', () => {
  it('既有 v2 project/assets/pages 与 v3 SiteManifestV2 无需新字段仍可通过解析', () => {
    expect(AssetSchema.safeParse(baseAsset()).success).toBe(true);
    expect(ProjectV2Schema.safeParse(baseProjectV2()).success).toBe(true);
    expect(PageV2Schema.safeParse(basePageV2()).success).toBe(true);
    expect(SiteManifestV2Schema.safeParse(baseSiteManifestV2()).success).toBe(true);
  });

  it('Asset.locationName 支持本地化地点名且不要求去掉原始 exif.location', () => {
    const parsed = AssetSchema.parse({
      ...baseAsset(),
      locationName: { 'zh-CN': '东京 · 涩谷', 'en-US': 'Tokyo · Shibuya' },
    });
    expect(parsed.locationName?.['zh-CN']).toBe('东京 · 涩谷');
    expect(parsed.exif?.location).toEqual({ lat: 35.6595, lon: 139.7004 });
  });

  it('SiteV2.theme 严格限定 5 个字段并拒绝多余字段（如 headerPreset）', () => {
    expect(
      SiteThemeSchema.safeParse({
        palette: 'cinema',
        fontPair: 'serif-editorial',
        radiusTier: 'soft',
        buttonKit: 'editorial-pill',
        scalePreset: 'display',
      }).success,
    ).toBe(true);

    expect(
      SiteThemeSchema.safeParse({
        palette: 'darkroom',
        headerPreset: 'lockup-editorial',
      }).success,
    ).toBe(false);

    const v2 = baseProjectV2();
    const withTheme = ProjectV2Schema.safeParse({
      ...v2,
      site: { ...v2.site, theme: { palette: 'paper', buttonKit: 'orb-arrow' } },
    });
    expect(withTheme.success).toBe(true);
  });

  it('枚举目录数量与分组严格闭合（4 配色 / 3 字体 / 3 圆角 / 40 按钮 / 3 字阶 / 32 章头 / 7 接缝 / 14 转场）', () => {
    expect(SITE_PALETTE_IDS).toHaveLength(4);
    expect(SITE_FONT_PAIR_IDS).toHaveLength(3);
    expect(SITE_RADIUS_TIER_IDS).toHaveLength(3);
    expect(SITE_BUTTON_KIT_IDS).toHaveLength(40);
    expect(new Set(SITE_BUTTON_KIT_IDS).size).toBe(40);
    for (const kitId of SITE_BUTTON_KIT_IDS) {
      expect(SiteThemeSchema.safeParse({ buttonKit: kitId }).success).toBe(true);
    }
    expect(SiteThemeSchema.safeParse({ buttonKit: 'nonexistent-kit' }).success).toBe(false);
    expect(SITE_SCALE_PRESET_IDS).toHaveLength(3);
    expect(HEADING_GROUP_IDS).toEqual(['minimal', 'editorial', 'poster', 'catalog']);
    expect(new Set(HEADING_PRESET_IDS).size).toBe(32);
    expect(SURFACE_SEAM_IDS).toHaveLength(7);
    expect(new Set(SCROLL_TRANSITION_IDS).size).toBe(14);
  });

  it('PageLayout.pageHeading 接受 auto / show / hide 并拒绝非法取值', () => {
    for (const mode of ['auto', 'show', 'hide'] as const) {
      const base = basePageV2();
      expect(
        PageV2Schema.safeParse({ ...base, layout: { ...base.layout, pageHeading: mode } }).success,
      ).toBe(true);
    }
    const base = basePageV2();
    expect(
      PageV2Schema.safeParse({ ...base, layout: { ...base.layout, pageHeading: 'never' } }).success,
    ).toBe(false);
  });

  it('BindingSchema 扩展：sortBy / limit / expand / itemOverrides / role / text.format', () => {
    expect(
      BindingSchema.safeParse({
        type: 'collection',
        collectionId: ID_1,
        includeDescendants: true,
        selection: 'all',
        sortBy: 'captured-desc',
        limit: 6,
        expand: 'members',
        itemOverrides: {
          [ID_2]: {
            title: { 'zh-CN': '覆写标题' },
            text: { 'zh-CN': '覆写图注' },
            locationName: { 'zh-CN': '东京' },
          },
        },
      }).success,
    ).toBe(true);

    expect(
      BindingSchema.safeParse({
        type: 'works',
        workIds: [ID_1],
        expand: 'cover',
        limit: 3,
        itemOverrides: { [ID_2]: { text: { 'zh-CN': '作品块覆写' } } },
      }).success,
    ).toBe(true);

    expect(
      BindingSchema.safeParse({
        type: 'assets',
        assetIds: [ID_1],
        limit: 1,
        itemOverrides: { [ID_1]: { locationName: { 'zh-CN': '京都' } } },
      }).success,
    ).toBe(true);

    expect(
      BindingSchema.safeParse({
        type: 'text',
        value: { 'zh-CN': '**加粗**与[链接](https://example.com)' },
        format: 'rich',
      }).success,
    ).toBe(true);

    expect(
      BindingSchema.safeParse({
        type: 'links',
        entries: [
          {
            label: { 'zh-CN': '主行动' },
            target: { type: 'page', pageId: ID_1 },
            role: 'primary',
          },
          {
            label: { 'zh-CN': '官网' },
            target: { type: 'external', url: 'https://example.com/about' },
            role: 'secondary',
          },
        ],
      }).success,
    ).toBe(true);

    // 负例：limit <= 0 / itemOverrides 多余键
    expect(
      BindingSchema.safeParse({
        type: 'collection',
        collectionId: ID_1,
        includeDescendants: false,
        selection: 'all',
        limit: 0,
      }).success,
    ).toBe(false);
    expect(
      BindingSchema.safeParse({
        type: 'assets',
        assetIds: [ID_1],
        itemOverrides: { [ID_1]: { filename: 'bad' } },
      }).success,
    ).toBe(false);
  });

  it('DesignBlockInstance / ProjectBlockInstance 支持 surface / clickAction / blockLink，拒绝危险外链', () => {
    const validDesign = {
      source: 'design',
      instanceId: ID_2,
      blockId: 'gallery-wall',
      blockVersion: '1.0.0',
      variantId: 'default',
      params: {},
      bindings: {},
      surface: {
        tone: 'darkroom',
        spacing: 'generous',
        width: 'wide',
        seam: 'soft-arc',
        scrollTransition: 'curtain-reveal',
      },
      clickAction: 'link',
      blockLink: { type: 'block-anchor', pageId: ID_3, instanceId: ID_4 },
    };
    expect(DesignBlockInstanceSchema.safeParse(validDesign).success).toBe(true);
    expect(
      ProjectBlockInstanceSchema.safeParse({ ...validDesign, source: 'project' }).success,
    ).toBe(true);

    expect(
      DesignBlockInstanceSchema.safeParse({
        ...validDesign,
        blockLink: { type: 'external', url: 'javascript:alert(1)' },
      }).success,
    ).toBe(false);
  });

  it('SiteManifestV2Schema 同时接收 renderContractVersion 3 与 4 并拒绝 2 或 5', () => {
    expect(
      SiteManifestV2Schema.safeParse({ ...baseSiteManifestV2(), renderContractVersion: 3 }).success,
    ).toBe(true);
    expect(
      SiteManifestV2Schema.safeParse({ ...baseSiteManifestV2(), renderContractVersion: 4 }).success,
    ).toBe(true);
    expect(
      SiteManifestV2Schema.safeParse({ ...baseSiteManifestV2(), renderContractVersion: 2 }).success,
    ).toBe(false);
    expect(
      SiteManifestV2Schema.safeParse({ ...baseSiteManifestV2(), renderContractVersion: 5 }).success,
    ).toBe(false);
  });
});
