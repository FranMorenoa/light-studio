---
title: W16 S6 强模型执行计划
summary: 单一 Studio 搭建器、v2 保存与真实构建预览的实施、验证和回滚
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-s5-handoff-checklist.md
  - docs/dev/w16-s5-master-acceptance.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
---

# W16 S6 强模型执行计划

## 目标

在同一 `PageDraft` 闭合组合安装、自由搭建、编辑、v2 保存/重开、复制隔离及 D-198 真实构建预览。正式 black-gold registry 保持 0 blocks / 0 compositions / 0 fonts、quarantined；空库如实呈现，非空测试只用隔离 fixture。

## 架构取舍

- 继续使用 `core-schema` 的 `PageV2`、`BlockInstance`、`PageComposition` 和 block manifest 参数/输入声明，不另造参数契约；共享校验放既有 `packages/validation` / `packages/checks`，供 Studio 与 CLI 共用，保持包依赖方向。
- 页面读写复用 `project-io` v1/v2 读取、组合读取、锁与原子写。v1 兼容读但不隐式升级；v2 保存只写 `layout.blocks` / `layout.chrome`，不混回 `modules` / `layoutId`。
- 复用 `/api/save`、页面复制、`/api/build`、SSE、预览路由；按已选方案 1 新增只读 `GET /api/blocks` 与 `GET /api/compositions`，先以 ADR-0073 / D-222 登记再实现。目录只来自显式注入的生产 `style-families` 根；族 `provenance.status` 非 `approved` 时两表为空，且用同一已校验 `BlockManifest` / `PageComposition` 契约。UI 按当前族和 page kind 过滤。不做假 renderer、不把排序即时态冒充构建结果。
- 复制时重建实例 ID，仅重映射本页锚点；外部与跨页引用不变。沿用一次在途 + 一次最新待构，旧 buildId 不得更新预览。
- 仅呈现正式黑金生产来源；不暴露 review/quarantined，不造第二风格、官方组合或全局皮肤层。无契约变化不为形式新增 ADR；改冻结契约须先 ADR 再登记决策编号。
- 不增依赖、不升 TypeScript、不改资产/准入、不运行原始脚本；不提交、合并、推送或建分支。

## 文件范围

- Studio：`apps/studio/src/ui/features/page-editor/` 增加块库、列表、检查器、组合选择与 draft 模型；修改 `app/{StudioApp,router}.ts(x)`（导航前草稿保护）、`PageEditorPage.tsx`、`PageEditorView.tsx`、`page-editor-model.ts`、`builder-narrow.css`、页面创建与模板换版入口。服务侧按真实缺口改 `apps/studio/src/server/{content,state,routes,types}.ts` 并新增 blocks/compositions/migration 服务，及 `apps/studio/src/ui/data/client.ts`；从宿主显式传入生产 `style-families` 根，不让 Studio/包扫描隔离资产目录。
- 共享逻辑：按真实接口缺口改 `packages/validation`、`packages/checks`、`packages/project-io`、`packages/skill-cli` 与 `packages/templates`；由 CLI 公共门面向 Studio 提供声明/配方读取和共享校验，不得从 packages 导入 apps。仅在用户侧 Skill 真源确需变化时运行既有生成器与版本校验。
- 测试/文档：新增或扩展 `tests/unit/studio/`、`tests/e2e/block-editor.spec.ts`、必要的 `tests/visual/` 与隔离 fixture；完工后更新本文件验收状态、`docs/ROADMAP.md` §2/§4、必要的 `docs/ARCHITECTURE.md` §13 及阶段证据。具体改动随接口核查收窄，不机械新增 ADR。

## 原子步骤

1. 记录 inherited 工作树、HEAD、锁、保护资产和 registry 基线；完成实际 schema、Studio/API、S4/S5、ADR 与包边界核查。
2. 先写失败测试：严格校验族/kind/实例/参数/绑定/组合；同 draft 安装后独立编辑；替换保 ID 与兼容绑定、可撤销删除、键盘排序；复制实例 ID/锚点隔离；v1 兼容读与 v2 无旧字段回混。
3. 实现共用声明式校验与锁内页面保存/组合安装/复制；先测并保证 quarantined 族的生产 API 返回空目录，再仅向 approved 族列出经摘要复核的块声明和组合配方。失败不留部分写入，诊断保持 `{ code, severity, params, target }`。需要升级 v1 时走明确入口，不在普通保存中隐式升级。
4. 接通单一编辑器、空生产库、按族和 page kind 过滤、声明驱动参数与绑定定位、窄屏和可访问操作；不把 recipe 留作安装页的运行时父级。
5. 接通 D-198 保存后真实构建、SSE ready 与 buildId 新旧竞争；验证 v2 页面重开与预览一致。仅最新构建完成后刷新 iframe。
6. 按实际需要更新旧入口语义、CLI/Skill 真源和生成物；同步路线图/阶段证据；运行必要门禁，记录命令、退出码、测试数、首败修复与未运行项。

## 验证命令

- 初始红测/增量：`pnpm test -- <测试文件>`；最终 `pnpm check`。
- 浏览器闭环：`$env:PSB_TEST_PORT_BASE='4740'; pnpm test:e2e -c playwright.block-editor.config.ts`。
- 视觉/窄屏：`$env:PSB_TEST_PORT_BASE='4740'; pnpm test:visual -c playwright.block-editor.visual.config.ts`。
- 文档/夹具：`pnpm docs:check`、`pnpm fixtures:verify`；末尾 `git diff --check`。完整 E2E/视觉按变更风险决定；桌面资源根装配有改动，运行 `pnpm test:desktop`。

## 逻辑提交切片

1. 共用校验、v1/v2 读写与复制测试。
2. Studio 路由/服务、锁内保存、组合安装和构建竞态。
3. 编辑器、访问性、空态、窄屏与视觉验证。
4. CLI/Skill（如有）、路线图、阶段证据与门禁。本轮不实际提交。

## 回滚与验收

- 只反向本轮精确 hunk；已有文件逐 hunk `git apply --check`，新增文件只有 SHA 仍匹配且无后续编辑才移除。严禁 `reset/clean/checkout/restore` 或整文件恢复；继承内容、用户项目数据和保护资产不动。
- 回滚次序：UI → Studio 路由/服务 → 共用校验/读写 → 文档。只释放本轮持有的锁；异常中断保留锁待人工核验。
- [x] 组合与自由搭建进入同一个 PageDraft，安装后可脱离配方增删/排序/替换/改参/重绑。
- [x] 保存重开、键盘操作、删除撤销、替换兼容绑定和窄屏通过；参数缺项可定位。
- [x] 空生产库无 review/quarantined 泄漏；registry 仍为 0/0/0 且 quarantined。
- [x] 服务端/CLI 共用严格校验；复制仅改本页 ID/锚点；v1 可读，v2 不写旧 modules。
- [x] 真实构建预览竞态覆盖；旧 buildId 不覆盖新预览；保护资产、依赖锁、TS、HEAD 无意外变化。
- [x] 本阶段待拍板项清零，强模型交付已通过主对话独立验收；这不代表性价比阶段或 S6 整体完成。

## 本轮实施自检记录

真实文件与职责落在 w16-s6-files.json；增量接口以ADR-0073～0077/D-222～D-226为准，不另建参数schema。共享保存校验实际放在skill-cli门面复用S4，而非重写validation规则；v2页面路由、锁与宿主生产根保持S4/S5边界。组合导出、明确升级与真实预览挂载均先登记ADR，再完成接线；Skill真源经既有生成器同步。

本地验收清单已逐项核验；补充红测暴露浏览器后退丢失未保存草稿后，改在根路由卸载前统一确认，后退/点击取消与明确放弃重开均经真实 E2E 覆盖。执行步骤按先失败测试再实现完成本轮最小机制，最终门禁、首败与回滚证据见w16-s6-strong-evidence.md。执行对话不进行独立验收，也不放行下一阶段。
