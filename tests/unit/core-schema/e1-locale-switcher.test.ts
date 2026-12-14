import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LOCALE_SWITCHER_MODE,
  LocaleSwitcherModeSchema,
  ProjectSchema,
  ProjectV2Schema,
  SettingsSchema,
  resolveLocaleSwitcherMode,
  type LocaleSwitcherMode,
} from '../../../packages/core-schema/src/index.js';
import { createBlockPageView, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import { page, snapshot as baseSnapshot } from '../compose/block-helpers.js';

const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

describe('E1 LocaleSwitcherMode schema & resolve helpers', () => {
  it('validates the 4 supported modes and rejects unknown values', () => {
    const valid: readonly LocaleSwitcherMode[] = [
      'header-dropdown',
      'header-inline',
      'footer',
      'hidden',
    ];
    for (const mode of valid) {
      expect(LocaleSwitcherModeSchema.parse(mode)).toBe(mode);
    }
    expect(LocaleSwitcherModeSchema.safeParse('sidebar').success).toBe(false);
    expect(LocaleSwitcherModeSchema.safeParse('').success).toBe(false);
    expect(LocaleSwitcherModeSchema.safeParse(123).success).toBe(false);
  });

  it('provides DEFAULT_LOCALE_SWITCHER_MODE and resolveLocaleSwitcherMode fallback', () => {
    expect(DEFAULT_LOCALE_SWITCHER_MODE).toBe('header-dropdown');
    expect(resolveLocaleSwitcherMode()).toBe('header-dropdown');
    expect(resolveLocaleSwitcherMode({})).toBe('header-dropdown');
    expect(resolveLocaleSwitcherMode({ localeSwitcher: undefined })).toBe('header-dropdown');
    expect(resolveLocaleSwitcherMode({ localeSwitcher: 'header-inline' })).toBe('header-inline');
    expect(resolveLocaleSwitcherMode({ localeSwitcher: 'footer' })).toBe('footer');
    expect(resolveLocaleSwitcherMode({ localeSwitcher: 'hidden' })).toBe('hidden');
  });

  it('keeps SettingsSchema, ProjectSchema, and ProjectV2Schema backward compatible when omitted', () => {
    expect(SettingsSchema.parse({ params: { enabled: true } }).localeSwitcher).toBeUndefined();
    expect(
      SettingsSchema.parse({ params: { enabled: false }, localeSwitcher: 'footer' }).localeSwitcher,
    ).toBe('footer');
    expect(
      SettingsSchema.safeParse({ params: { enabled: true }, localeSwitcher: 'invalid' }).success,
    ).toBe(false);

    const v1 = ProjectSchema.parse({
      schemaVersion: 1,
      site: {
        name: 'V1 Site',
        author: 'A',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN', 'en'],
        preset: 'editorial-black',
        favicon: null,
        footer: { 'zh-CN': '©' },
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [],
      addresses: { 'zh-CN': {} },
    });
    expect(v1.settings.localeSwitcher).toBeUndefined();

    const v2 = ProjectV2Schema.parse({
      schemaVersion: 2,
      site: {
        name: 'V2 Site',
        author: 'A',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN', 'en'],
        styleFamily: null,
        favicon: null,
        footer: { 'zh-CN': '©' },
        basePath: '',
      },
      settings: { params: { enabled: true }, localeSwitcher: 'header-inline' },
      navigation: [],
      addresses: { 'zh-CN': {} },
    });
    expect(v2.settings.localeSwitcher).toBe('header-inline');
  });

  it('propagates locales and localeSwitcher into BlockPageView and project/site dependency digest', () => {
    const selected = page([]);
    const snapA = baseSnapshot([selected]);
    const snapB = {
      ...snapA,
      project: {
        ...snapA.project,
        settings: {
          ...snapA.project.settings,
          localeSwitcher: 'footer' as const,
        },
      },
    };
    const snapC = {
      ...snapA,
      project: {
        ...snapA.project,
        site: {
          ...snapA.project.site,
          locales: ['zh', 'en', 'ja'],
        },
      },
    };

    const resA = resolvePageBlocks(selected, snapA, { locale: 'zh', sha256Hex });
    const resB = resolvePageBlocks(selected, snapB, { locale: 'zh', sha256Hex });
    const resC = resolvePageBlocks(selected, snapC, { locale: 'zh', sha256Hex });

    const viewA = createBlockPageView(snapA, resA);
    const viewB = createBlockPageView(snapB, resB);

    expect(viewA.locales).toEqual(['zh', 'en']);
    expect(viewA.localeSwitcher).toBe('header-dropdown');
    expect(viewB.localeSwitcher).toBe('footer');

    expect(resB.dependencies.fingerprints.project).not.toBe(resA.dependencies.fingerprints.project);
    expect(resC.dependencies.fingerprints.project).not.toBe(resA.dependencies.fingerprints.project);
  });
});
