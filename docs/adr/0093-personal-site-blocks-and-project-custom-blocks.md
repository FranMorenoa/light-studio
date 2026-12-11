---
title: ADR-0093 完整个人站基础拼图与站点私有自定义板块
summary: 登记 D-277～D-282：安全外部链接、三个个人站基础随包板块、设置页编辑与空白站升级提示修复，以及留待阶段 2 的站点私有自定义板块方案
status: accepted
updated: 2026-11-30
---

# ADR-0093 完整个人站基础拼图与站点私有自定义板块

- 状态：已实现（2026-11-30；D-277～D-279 已在阶段 1 实现，D-280～D-282 已在阶段 2 实现）
- 影响：安全外部链接能力、官方随包个人站基础板块、摄影作品集默认「关于与联系」页、Studio 设置与编辑体验修复；站点私有自定义板块目录（`blocks/`）、轻量脚本 `script.mjs` AST 安全检查与运行保护，以及用户侧 17 份 Skill 手册（含 `psb-custom-block`）

## 1. 背景

整站搭配（ADR-0091 / ADR-0092）已跑通空白站与摄影作品集的首页、主题展列与作品详情，但面向学生摄影师的完整个人作品集仍缺四类核心拼图：

1. 链接槽（`links`）只支持站内页面、作品与本页板块锚点，无法填写外部网址、邮箱或电话；
2. 随包板块只有开场、专题入口、作品网格与作品详情，缺少「作者介绍」「报价与服务」「联系方式」板块，新建「摄影作品集」也默认没有「关于与联系」页；
3. Studio 设置页把网站名称与作者署名锁成只读展示，且 `BlocksStyleCard` 把空白站（`schemaVersion === 2` 且 `styleFamily === null`）误判为需要旧版迁移升级；
4. 后续需要开放站点项目内可选的私有自定义板块目录（支持受静态安全检查与运行时异常隔离保护的轻量交互脚本），并配套更新用户侧 AI 手册。

用户已确认采用「先补齐官方完整个人站基础拼图（阶段 1）+ 再开放站点私有自定义板块与轻量交互脚本（阶段 2）」的两阶段路线。

## 2. 决策

### 阶段 1 实施项（D-277～D-279）

- **D-277 · 安全外部链接目标**：
  1. 在 `packages/core-schema` 中扩展 `LinkTarget` 判别联合，新增 `{ type: 'external', url: SafeExternalUrlSchema }`。
  2. 提供单点纯校验函数 `isSafeExternalUrl(raw)`：大小写不敏感解析协议，仅放行 `https://`、`http://`、`mailto:`、`tel:` 四类外部链接，严格拒绝空串、超长串、控制字符/空白注入及 `javascript:`、`vbscript:`、`data:`、`file:`、`blob:` 等任何危险或未允许前缀。
  3. 贯通解析与渲染链：`compose` 跳过站内 `addresses` 查表与实体引用登记（二次复核协议合法）；`templates` 支持 `{{#links.<name>}}...{{/links.<name>}}` 多条链接迭代渲染、安全换行/分段（`{{text.*}}` 与 `{{paragraphs.*}}`）、空容器按 `data-psb-omit-empty` 省略；`site-runtime` 原样输出合法外链并自动为 `http://` / `https://` 链接补齐 `target="_blank"` 与 `rel="noopener noreferrer"`（`mailto:` / `tel:` 不加新窗口属性）；`skill-cli` 导出检查放行合法四类外链，遇到危险前缀时报告 `unsafe-external-url` finding。
- **D-278 · 三个原创个人站基础板块与作品集默认「关于与联系」页**（其中 `folio-paper` 三块及 `photography-portfolio` 默认页已于 2026-12-11 superseded by D-302 / [ADR-0101](0101-retire-v1-templates-and-folio-families.md)）：
  1. 在 `apps/site-runtime/style-families/folio-paper` 下新增 `folio-author`（作者介绍）、`folio-pricing`（报价与服务，3 档套餐、空档位不渲染）、`folio-contact`（联系方式，支持说明、可选二维码图与多条外链/邮箱/电话）3 个原创静态随包板块，仅使用系统字体与站内照片，零外网依赖，开放给 `pageKinds: ["home", "about", "custom"]`，并按 §16.4 登记各 `block.json` 与 `family.json` 的 SHA-256 摘要。
  2. `packages/skill-cli/src/site-templates.ts` 中，`photography-portfolio` 初始化时默认生成一张 `kind: 'about'` 的「关于与联系（About & Contact）」页面（挂载上述 3 个板块），为各声明语言分配合法地址 `about-contact`（避开 `RESERVED_ADDRESSES` 中的保留字 `about` / `contact`）并加入顶部导航末尾。
- **D-279 · 设置页编辑修复、空白站误弹升级修复与外链编辑**：
  1. 放开 Studio 设置页对网站名称（`site.name`）与作者署名（`site.author`）的编辑与保存，服务端 `POST /api/save`（`kind: 'project'`）在写锁内浅合并并按 `ProjectV2Schema` 校验，同时保护只读字段（`sourceLocale`、`locales`、`styleFamily`、`favicon`、`footer`）不被设置保存改写；网站名称不得为空。
  2. `BlocksStyleCard` 的旧版迁移升级提示与按钮改为仅当 `schemaVersion === 1` 时显示，v2 空白站（`styleFamily === null`）不再误弹升级提示。
  3. 页面编辑器 `BlockInspector` 补齐外部链接增改与即时协议合法性提示（复用已有错误展示机制，不新增诊断 code）。

### 阶段 2 实施项（D-280～D-282，已在阶段 2 实现）

- **D-280 · 站点根目录私有自定义板块（`blocks/<板块名>/`）**：允许用户在站点根目录可选维护 `blocks/<板块名>/<版本>/` 私有自定义板块目录（纳入用户项目 Git 历史），严禁与任何官方随包板块重名（大小写不敏感拒绝并返回 `official-name-conflict`）；加载期执行防路径逃逸校验、清单/摘要核验、HTML 标签/属性/外链校验与 `scopeCss` 局部样式隔离（拒绝 `@import`、远程字体与外网 `url(...)`）；页面实例使用 `source: 'project'`，页面构建过期指纹将自定义板块文件纳入 `templates` scope；Studio 页面编辑器区分「官方板块」与「本站自定义」标签并对单个坏自定义板块提供可读错误提示且隔离不影响其他板块。
- **D-281 · 私有板块轻量交互脚本与安全保护（`script.mjs`）**：基于仓库已安装的 TypeScript 编译器 AST 对 `script.mjs` 做静态安全检查（UTF-8 合法性、32 KB 上限、仅允许单文件标准 ESM 导出 `init(...)` 函数，禁止 `import`/`export ... from`/`import()`/`require`、联网接口、`eval`/`Function`、存储读写、高危 DOM/跨页操作及下标/解构/别名绕过）；通过校验的脚本在构建时以 `'project-guarded'` 准入输出到 `assets/<sha256>.mjs` 并复用 `createEnhancementController` 挂载（初始化或运行抛错时自动恢复完整静态渲染画面并显示中性提示），保持严格 CSP 不放宽。
- **D-282 · 用户侧 Skill 手册与制作卡扩展**：同步更新 `.agents/skills/psb-site/SKILL.md`、`psb-skin/SKILL.md`、`psb-protect/SKILL.md`、`psb-detail/SKILL.md`，新增 `.agents/skills/psb-custom-block/SKILL.md`（共 17 份手册），并更新 `.agents/_shared/version.json` 与 `packages/skill-cli/src/skills.generated.ts`。

## 3. 契约影响

- 阶段 1 同步更新：[数据模型](../specs/data-model.md)、[模板契约](../specs/template-contract.md)、[产物契约](../specs/build-output.md)、[Studio HTTP 接口](../architecture/studio-http.md)、[架构总览](../ARCHITECTURE.md) 与 [路线图](../ROADMAP.md)。
- 阶段 2 同步更新：[项目目录契约](../specs/project-layout.md)、[数据模型](../specs/data-model.md)、[模板契约](../specs/template-contract.md)、[产物契约](../specs/build-output.md)、[诊断码表](../specs/diagnostics.md)、[架构总览](../ARCHITECTURE.md)、[路线图](../ROADMAP.md) 与 `.agents/skills/`（及 `.agents/_shared/version.json`）。
