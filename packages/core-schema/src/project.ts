/**
 * Project（project.json）：docs/specs/data-model.md §6.4。
 * 地址按 `{ [locale]: { [entityId]: slug } }` 分层存，不是平铺 slug 池（P-3、D-021）。
 */
import { z } from 'zod';
import { zBasePath, zId, zLocale, zLocalized } from './primitives.js';
import { BlockSlugSchema, ExactVersionSchema } from './block.js';

/** 导航项；pageId 必须存在是校验器规则 I-10，schema 不解析引用。 */
export const NavigationItemSchema = z.object({
  pageId: zId,
  label: zLocalized(z.string()),
  order: z.number().int(),
});
export type NavigationItem = z.infer<typeof NavigationItemSchema>;

/** 站点信息；locales 至少一种，缺语言内容回退 sourceLocale（D-021）。 */
export const SiteSchema = z.object({
  name: z.string(),
  author: z.string(),
  sourceLocale: zLocale,
  locales: z.array(zLocale).min(1),
  preset: z.string(),
  favicon: z.string().nullable(),
  footer: zLocalized(z.string()),
  /** 部署子路径前缀，缺省空串（ADR-0016 / D-068）。 */
  basePath: zBasePath.default(''),
});
export type Site = z.infer<typeof SiteSchema>;

/** 站点级设置；params.enabled=false 时渲染层不得输出空参数容器（I-12）。 */
export const SettingsSchema = z.object({
  params: z.object({ enabled: z.boolean() }),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** project.json 根；schemaVersion 目前只有 1。 */
export const ProjectSchema = z.object({
  schemaVersion: z.literal(1),
  site: SiteSchema,
  settings: SettingsSchema,
  navigation: z.array(NavigationItemSchema),
  addresses: z.record(zLocale, z.record(zId, z.string())),
});
export type Project = z.infer<typeof ProjectSchema>;

export const StyleFamilyReferenceSchema = z
  .object({
    id: BlockSlugSchema,
    version: ExactVersionSchema,
    digest: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict();
export type StyleFamilyReference = z.infer<typeof StyleFamilyReferenceSchema>;

export const SiteV2Schema = z
  .object({
    name: z.string(),
    author: z.string(),
    sourceLocale: zLocale,
    locales: z.array(zLocale).min(1),
    styleFamily: StyleFamilyReferenceSchema,
    favicon: z.string().nullable(),
    footer: zLocalized(z.string()),
    basePath: zBasePath.default(''),
  })
  .strict();
export type SiteV2 = z.infer<typeof SiteV2Schema>;

export const ProjectV2Schema = z
  .object({
    schemaVersion: z.literal(2),
    site: SiteV2Schema,
    settings: SettingsSchema,
    navigation: z.array(NavigationItemSchema),
    addresses: z.record(zLocale, z.record(zId, z.string())),
  })
  .strict();
export type ProjectV2 = z.infer<typeof ProjectV2Schema>;
