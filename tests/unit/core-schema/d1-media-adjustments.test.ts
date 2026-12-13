import { describe, expect, it } from 'vitest';

import {
  AssetAmbientColorsSchema,
  AssetFocalPointSchema,
  AssetRotationSchema,
  AssetSchema,
  HexColorSchema,
  ProjectV2Schema,
  SettingsSchema,
  effectiveAssetDimensions,
  isDefaultFocalPoint,
  normalizeFocalPoint,
  type ComposedImage,
} from '../../../packages/core-schema/src/index.js';
import type { BlockRenderItem } from '../../../packages/templates/src/block-render.js';
import { assetFixture } from './fixtures.js';

describe('ADR-0104 / D-305 core-schema media adjustments & defaultLightbox contracts', () => {
  it('AssetSchema accepts legacy assets without rotation / focalPoint / ambientColors (zero migration)', () => {
    const parsed = AssetSchema.safeParse(assetFixture);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.rotation).toBeUndefined();
    expect(parsed.data.focalPoint).toBeUndefined();
    expect(parsed.data.ambientColors).toBeUndefined();
  });

  it('AssetSchema validates rotation (0 | 90 | 180 | 270), strict focalPoint (0..1), and hex ambientColors', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      expect(AssetRotationSchema.safeParse(rotation).success).toBe(true);
      const parsed = AssetSchema.safeParse({
        ...assetFixture,
        rotation,
        focalPoint: { x: 0.25, y: 0.75 },
        ambientColors: { top: '#A1B2C3', bottom: '#1e293b' },
      });
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.rotation).toBe(rotation);
        expect(parsed.data.focalPoint).toEqual({ x: 0.25, y: 0.75 });
        // HexColorSchema normalizes uppercase hex digits to lowercase
        expect(parsed.data.ambientColors).toEqual({ top: '#a1b2c3', bottom: '#1e293b' });
      }
    }

    for (const invalidRotation of [45, -90, 360, '90', null]) {
      expect(AssetRotationSchema.safeParse(invalidRotation).success).toBe(false);
      expect(AssetSchema.safeParse({ ...assetFixture, rotation: invalidRotation }).success).toBe(
        false,
      );
    }

    expect(AssetFocalPointSchema.safeParse({ x: 0, y: 1 }).success).toBe(true);
    expect(AssetFocalPointSchema.safeParse({ x: -0.01, y: 0.5 }).success).toBe(false);
    expect(AssetFocalPointSchema.safeParse({ x: 0.5, y: 1.01 }).success).toBe(false);
    expect(AssetFocalPointSchema.safeParse({ x: 0.5, y: 0.5, extra: 1 }).success).toBe(false);

    expect(HexColorSchema.safeParse('#00ffAA').data).toBe('#00ffaa');
    expect(HexColorSchema.safeParse('#fff').success).toBe(false);
    expect(HexColorSchema.safeParse('123456').success).toBe(false);
    expect(HexColorSchema.safeParse('#12345g').success).toBe(false);
    expect(
      AssetAmbientColorsSchema.safeParse({ top: '#112233', bottom: '#445566', mid: '#778899' })
        .success,
    ).toBe(false);
  });

  it('effectiveAssetDimensions swaps width and height only for 90 and 270', () => {
    const base = { width: 1200, height: 800 };
    expect(effectiveAssetDimensions(base)).toEqual({ width: 1200, height: 800 });
    expect(effectiveAssetDimensions({ ...base, rotation: 0 })).toEqual({
      width: 1200,
      height: 800,
    });
    expect(effectiveAssetDimensions({ ...base, rotation: 180 })).toEqual({
      width: 1200,
      height: 800,
    });
    expect(effectiveAssetDimensions({ ...base, rotation: 90 })).toEqual({
      width: 800,
      height: 1200,
    });
    expect(effectiveAssetDimensions({ ...base, rotation: 270 })).toEqual({
      width: 800,
      height: 1200,
    });
  });

  it('normalizeFocalPoint and isDefaultFocalPoint clamp bounds and round to at most 4 decimal places', () => {
    expect(normalizeFocalPoint()).toEqual({ x: 0.5, y: 0.5 });
    expect(normalizeFocalPoint(null)).toEqual({ x: 0.5, y: 0.5 });
    expect(normalizeFocalPoint({ x: Number.NaN, y: Number.POSITIVE_INFINITY })).toEqual({
      x: 0.5,
      y: 0.5,
    });
    expect(normalizeFocalPoint({ x: -0.4, y: 1.8 })).toEqual({ x: 0, y: 1 });
    expect(normalizeFocalPoint({ x: 0.123456, y: 0.876543 })).toEqual({ x: 0.1235, y: 0.8765 });

    expect(isDefaultFocalPoint()).toBe(true);
    expect(isDefaultFocalPoint(null)).toBe(true);
    expect(isDefaultFocalPoint({ x: 0.5, y: 0.5 })).toBe(true);
    expect(isDefaultFocalPoint({ x: 0.50001, y: 0.49999 })).toBe(true);
    expect(isDefaultFocalPoint({ x: 0.25, y: 0.5 })).toBe(false);
  });

  it('SettingsSchema and ProjectV2Schema accept optional defaultLightbox boolean', () => {
    expect(SettingsSchema.safeParse({ params: { enabled: true } }).success).toBe(true);
    const withTrue = SettingsSchema.safeParse({
      params: { enabled: true },
      defaultLightbox: true,
    });
    expect(withTrue.success).toBe(true);
    if (withTrue.success) {
      expect(withTrue.data.defaultLightbox).toBe(true);
    }
    expect(
      SettingsSchema.safeParse({ params: { enabled: true }, defaultLightbox: 'yes' }).success,
    ).toBe(false);

    const projectParsed = ProjectV2Schema.safeParse({
      schemaVersion: 2,
      site: {
        name: 'Lightbox Site',
        author: 'Lin',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: null,
        favicon: null,
        footer: {},
        basePath: '',
      },
      settings: { params: { enabled: true }, defaultLightbox: true },
      navigation: [],
      addresses: { 'zh-CN': {} },
    });
    expect(projectParsed.success).toBe(true);
  });

  it('ComposedImage and BlockRenderItem reserve optional rotation, focalPoint, ambientColors, and fullImage', () => {
    const composed: ComposedImage = {
      assetId: assetFixture.id,
      sha256: assetFixture.sha256,
      width: 800,
      height: 1200,
      alt: 'rotated portrait',
      files: [],
      rotation: 90,
      focalPoint: { x: 0.3, y: 0.4 },
      ambientColors: { top: '#223344', bottom: '#556677' },
      fullImage: 'assets/017f106070fc-1200.avif',
    };
    const renderItem: BlockRenderItem = {
      image: 'assets/017f106070fc-800.webp',
      alt: composed.alt,
      title: 'Portrait',
      rotation: composed.rotation,
      focalPoint: composed.focalPoint,
      ambientColors: composed.ambientColors,
      fullImage: composed.fullImage,
    };
    expect(renderItem.rotation).toBe(90);
    expect(renderItem.focalPoint).toEqual({ x: 0.3, y: 0.4 });
    expect(renderItem.ambientColors).toEqual({ top: '#223344', bottom: '#556677' });
    expect(renderItem.fullImage).toBe('assets/017f106070fc-1200.avif');
  });
});
