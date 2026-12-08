---
title: ADR-0095 Stage 4 数据模型、内容绑定与全站外观扩展
summary: 登记 D-286～D-288：新增全站五字段主题 SiteTheme（并解锁 POST /api/save 对 site.theme 的保存）、Asset.locationName 与四级图文绑定扩展（sortBy/limit/expand/itemOverrides/link.role/text.format）、PageLayout.pageHeading 与 BlockInstance 通用表面/接缝/滚动转场/整区点击字段
status: accepted
updated: 2026-12-08
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - docs/adr/0094-stage4-render-plumbing-and-exifr.md
---

# ADR-0095 Stage 4 数据模型、内容绑定与全站外观扩展

- 状态：已接受（2026-12-08，阶段四 · 阶段 2）
- 影响：`packages/core-schema`、`packages/compose`、`apps/studio/src/server/state.ts`、`docs/specs/data-model.md`、`docs/architecture/studio-http.md`、`docs/ARCHITECTURE.md`

## 1. 背景

ADR-0094（`D-283`～`D-285`）已打通 EXIF 相机参数自动提取、多档响应图与基础元数据投影，但进入阶段四双风格板块体系（瑞士风与柔弧极简风）与三层外观配置体系时，现有 v2 数据模型仍有五处结构性缺口：

1. **全站统一外观缺字段与写入口**：`SiteV2Schema` 没有配色、字体配对、圆角、按钮套件与字阶比例配置，且 `state.ts` 仅允许保存 `site.name` / `site.author` / `site.basePath`。
2. **拍摄地点可读文本缺口**：`ExifSummary.location` 为 GPS 经纬度且严禁出表，模型缺少作者手填的人类可读地点文本（如 `"Tokyo · Shibuya"`）。
3. **内容绑定缺少排序、截断、展开与局部覆写**：`BindingSchema` 的 `collection` 只能全量按合集顺序读取，无法按拍摄时间或标题排序、截取数量或切换 `cover`/`members`；也无法在单个板块内局部覆写单张照片的标题、说明或地点而不回写照片库原档案；单条链接缺少语义角色 `role`。
4. **系统页头与整块交互缺控制**：`renderBlockPage` 强制在顶部注入 `.psb-page-heading`，首块为开场大幕或自带大标题时会造成双标题重叠；卡片/目录类板块缺少受控整区点击动作与可选整区链接目标。
5. **跨板块通用表面与转场衔接缺字段**：`BlockInstance` 缺少统一的底色阶梯、留白、版心宽度、静态接缝与跨块滚动切换转场配置。

## 2. 决策

### D-286 · 全站五字段主题 `SiteTheme` 与 `POST /api/save` 解锁

1. 在 `packages/core-schema/src/theme.ts` 定义受控主题枚举与严格五字段 `SiteThemeSchema`（均可选，向后兼容既有 v2 站点）：
   - `palette?: 'darkroom' | 'cinema' | 'paper' | 'pure'`
   - `fontPair?: 'sans-modern' | 'serif-editorial' | 'mono-catalog'`
   - `radiusTier?: 'sharp' | 'soft' | 'round'`
   - `buttonKit?: 'minimal-rail' | 'serif-underline' | 'editorial-pill' | 'orb-arrow' | 'curtain-fill' | 'gallery-tag' | 'monolith-slab' | 'signal-dot-link'`
   - `scalePreset?: 'compact' | 'standard' | 'display'`
   - 注：`headerPreset` 属于板块参数与变体默认头部配置，不放入全站 `SiteTheme`。
2. 在 `SiteV2Schema`（`packages/core-schema/src/project.ts`）增加可选 `theme?: SiteTheme`。
3. 解锁 `apps/studio/src/server/state.ts` 中 `POST /api/save`（`kind: 'project'`）对 `site.theme` 的保存：对传入纯对象执行浅合并并过滤 `undefined` 键，经 `ProjectV2Schema` 校验后原子落盘；同时保持 `sourceLocale`、`locales`、`styleFamily`、`favicon`、`footer` 的只读保护不变。

**否决方案与理由**：
- 否决在每个 `BlockInstance` 各自保存全站色板/字体/按钮风格：会导致切换全站基调时需逐块修改且跨块混排撞色。
- 否决开放任意 Hex 色值或像素输入滑块：违背摄影作品集防改丑与受控令牌护栏。

### D-287 · 拍摄地点文本、链接角色与 `Binding` 扩展

1. **拍摄地点文本 `Asset.locationName`**：`AssetSchema` 增加可选 `locationName?: Localized<string>`。`ExifSummary.location`（GPS 经纬度）继续强制不出表，公开 `ComposedImage` 与派生图仍不写入任何 GPS 坐标。
2. **链接角色 `LinkEntry.role`**：`links` 绑定条目增加可选 `role?: 'primary' | 'secondary' | 'link'`，用于控制每块主/次按钮及文字链接表现，向后兼容省略该字段的已有链接。
3. **`BindingSchema` 扩展**（全量保持对已有 v2 站点与 fixtures 的 100% 向后兼容）：
   - `collection` 分支增加可选 `sortBy?: 'collection' | 'captured-desc' | 'captured-asc' | 'title-asc'`、正整数 `limit?: number`、`expand?: 'cover' | 'members'`、`itemOverrides?: Record<zId, BindingItemOverride>`。
   - `works` 分支增加可选 `expand?: 'cover' | 'members'`、正整数 `limit?: number`、`itemOverrides?: Record<zId, BindingItemOverride>`。
   - `assets` 分支增加可选正整数 `limit?: number`、`itemOverrides?: Record<zId, BindingItemOverride>`。
   - `text` 分支增加可选 `format?: 'plain' | 'rich'`。
   - `BindingItemOverrideSchema` 严格定义 `{ title?: Localized<string>, text?: Localized<string>, locationName?: Localized<string> }`，按 `assetId`（或 `workId`）仅在当前板块实例内生效，绝不回写作品库原档案。
4. **`compose` 解析与指纹规则**：
   - `collection` 排序先过滤 `withdrawn` 与被排除作品再截取 `limit`；`captured-desc`/`captured-asc` 按封面 `exif.capturedAt`（回退 `work.createdAt`，无日期条目确定性排后并以 `work.id` 稳定打破平局）；`title-asc` 按当前语言 `localeCompare` 并以 `work.id` 打破平局。
   - `works` 与 `collection` 共用 `binding.expand ?? contract.expand ?? 'cover'` 展开策略；`ComposedImage` 携带可选 `locationName`、`titleOverride`、`textOverride`、`locationNameOverride`；`ResolvedBlockLink` 透传 `role`。
   - 依赖指纹显式纳入 `locationName`、`itemOverrides`、`sortBy`、`limit`、`expand`、`role` 与 `site.theme`，确保改动任一新字段立即触发对应页面 `inputDigest` 失效。

**否决方案与理由**：
- 否决取消合集跟随绑定而全改手选：会导致向合集新增照片时页面不会自动同步。
- 否决仅允许共享档案而禁止板块内局部覆写：同一照片在首页墙与专题展的短/长图注诉求冲突时会诱发重复导入照片。

### D-288 · `PageLayout.pageHeading`、`BlockInstance.surface` 与整区点击 `clickAction`

1. **`PageLayoutSchema.pageHeading`**：新增可选 `pageHeading?: 'auto' | 'show' | 'hide'`（缺省视为 `'auto'`），允许按页面显式控制或由渲染层自动抑制系统强制 `.psb-page-heading`。
2. **`BlockInstance.surface`**（应用于 `DesignBlockInstanceSchema` 与 `ProjectBlockInstanceSchema`，`SystemBlockInstanceSchema` 不变）：
   ```ts
   surface?: {
     tone?: 'follow' | 'base' | 'alt' | 'darkroom' | 'paper';
     spacing?: 'follow' | 'compact' | 'standard' | 'generous';
     width?: 'follow' | 'standard' | 'wide' | 'full';
     seam?: 'follow' | 'whitespace' | 'hairline' | 'tone-shift' | 'soft-arc' | 'slant-cut' | 'paper-mist';
     scrollTransition?:
       | 'none'
       | 'stack-cover' | 'curtain-reveal' | 'soft-glow' | 'micro-parallax'
       | 'iris-open' | 'diagonal-blade' | 'louver-blinds' | 'split-doors'
       | 'focus-dissolve' | 'horizon-wash' | 'concentric-ripple' | 'prism-diamond' | 'film-advance';
   }
   ```
3. **`BlockInstance.clickAction` 与 `blockLink`**：增加可选 `clickAction?: 'lightbox' | 'work-detail' | 'link' | 'none'` 与可选 `blockLink?: LinkTarget`（支持 `page`/`work`/`block-anchor`/`external`），供无按钮整区/整卡/整行点击跳转使用。
4. **`compose` 与指纹**：`resolveInstance` 解析 `blockLink` 目标链接、合并 `instance.clickAction ?? resource?.defaultClickAction` 并传递 `surface`，同时把 `pageHeading`、`surface`、`clickAction` 与 `blockLink` 纳入页级依赖指纹；`BlockPageView` 携带可选 `theme` 与 `pageHeading`。

**否决方案与理由**：
- 否决将标题与导语全部拆成独立标题块、禁止画廊板块自带头部：会翻倍操作步骤并制造连续大标题与移动脱节问题。
- 否决将滚屏转场能力仅封闭在专门滚屏板块内：普通相邻板块交界（如开场图接瀑布流）同样需要通用衔接与可选滚动切换能力。

## 3. 契约影响与回滚

- 同步更新：[数据模型](../specs/data-model.md) §12、[Studio HTTP 接口](../architecture/studio-http.md) §5、[架构总览](../ARCHITECTURE.md) §2/§11/§13、[包接口清单](../architecture/packages.md) §5.1/§5.8。
- 兼容承诺：所有新增字段均设为可选，既有一切 v2 站点、`folio-paper`/`folio-gallery` 与 `fixtures/typical`、`fixtures/broken` 保持 100% 向后兼容；既有 12 条不变量 `I-01`～`I-12` 全部保留。
- 回滚：移除 `packages/core-schema/src/theme.ts` 与本 ADR 新增字段及 `compose`/`state.ts` 对应处理逻辑即可退回 `2b82a1f`。
