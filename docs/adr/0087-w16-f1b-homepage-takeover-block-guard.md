---
title: W16 首发首页接任的板块兼容预校验与站点入口地址写面守卫
summary: 接任首页在写入前按站点样式族的同一份板块声明（manifest.pageKinds，与构建链同判据）预校验两页已挂板块在新页面类型下仍可渲染，任一不兼容即拒绝并逐页指名页面与板块、零写盘；改址路由对「该页该语言现持 index」的站点入口地址拒绝改走（专用原因标记），保留字校验不放宽、接任路由仍是唯一换绑写入口
status: accepted
date: 2026-11-22
deciders: 站长（返修指令与红线）、工程（判据来源与守卫落点）
sources:
  - docs/adr/0086-w16-f1b-homepage-default-and-succession.md
  - docs/adr/0056-page-lifecycle-routes.md
  - docs/architecture/studio-http.md
  - apps/site-runtime/review-assets/w16-f1b-homepage-rework-1/red/1-blocks-takeover/red-report.md
  - apps/site-runtime/review-assets/w16-f1b-homepage-rework-1/red/2-address-hollow/red-report.md
---

# ADR-0087：首页接任的板块兼容预校验与站点入口地址写面守卫

## 0. 状态与编号

ADR 末号为 0086、D 末号为 D-242；本 ADR 取 0087，登记 **D-243**（接任板块兼容预校验）与 **D-244**（站点入口地址写面守卫）。本决策是对 ADR-0086 / D-242「候选与拒绝面」的两条增补与一条写面守卫，不推翻 kind 交换语义本身。

本决策不覆盖：删板块/改通用板块/放宽构建校验/绕过正常保存（站长红线，全禁）；构建期占位页；保留字校验的任何放宽（含「首页改回 index 放行」——那会开出第二个换绑写入口）；撤下/恢复/删除/旧格式能力扩展；新的 CLI 命令与诊断 code；发布排除、删除保护、复制禁令等既有消费面（判定键不变）。

## 1. 原结论与缺口（两条首败）

1. **接任成功但构建必挂**：受控双语站实测（红 1，`w16-f1b-homepage-rework-1/red/1-blocks-takeover/`）——原首页挂仅 home 支持的板块、关于页挂仅 about 支持的板块，接任前构建成功且两板块渲染；`set-home` 返回成功后构建退出 1，两条 `block.incompatible`（reason=page-kind）。根因：接任只互换两页 frontmatter 的 `kind`、不动板块，而构建按「板块声明支持的页面类型是否含该页类型」拦停（`packages/compose/src/resolve-blocks.ts:296-297`，声明在样式族 block manifest 的 `pageKinds`）——接任对板块完全失明。
2. **正常改址掏空语言首页**：受控双语站实测（红 2，`red/2-address-hollow/`）——接任后经改址路由把当前首页 en 的 `index` 改走，保存与构建都成功但 `dist/en/index.html` 缺失（跳转存根救不回根入口，`compose-site.ts:856` 显式不套根特例）；改回 `index` 又被保留字校验拦下（`content.ts:1636-1638`），形成无修复入口的盘面。根因：改址路由整条校验链不识别「站点入口地址」（studio-http.md §5 已登记「接任路由是唯一换绑写入口」，写面未兜住）。

## 2. D-243：接任板块兼容预校验（写入前，零写盘拒绝）

**结论：`set-home` 在既有预校验链中增补一步——按站点样式族的 block manifest（与构建链同一份 `pageKinds` 声明，不另立第二判据）校验：目标页已挂板块在新 kind `'home'` 下、原首页已挂板块在新 kind `'custom'` 下是否全部可渲染；任一不兼容即拒绝，信封顶层 `incompatible` 逐页给出 `{ pageId, blocks[] }`，页面文件、`project.json`、导航、站点 Git 一概不动。**

具体含义：

1. 判据来源唯一：家族定位与 `saveUserComposition` 同口径（`site.styleFamily` 三元组匹配 `readProductionCatalog` 的家族）；板块实例按 `blockId + blockVersion` 对应家族内声明的 `manifest.pageKinds`（`resolve-blocks.ts` 同判据）。
2. 无法证明兼容即不放行：家族目录加载失败按既有失败信封透传（env 口径）；`site.styleFamily` 在家族目录中找不到（脏盘面/环境漂移）按 `precondition/invalid-state` 拒绝——宁可拒绝也不制造「接任成功、构建必挂」的盘面。
3. 板块实例在家族中无声明（直接改文件造成的脏盘面）计为不兼容并列入拒绝清单，同口径。
4. 兼容双页照常放行：D-242 的 kind 交换与地址换联原样执行，两页板块与全部内容字节不动，「接任成功后两页仍能使用原有内容」由此保证。
5. 拒绝信封沿用「顶层机器字段、界面翻译」先例（`children` 同形）：`incompatible` 是机器数据（pageId + 板块类型 id），成句回显在界面。

## 3. D-244：站点入口地址写面守卫

**结论：改址路由（`POST /api/content/page/:id/address`）在既有校验链中增补一步——该页在该语言当前持有 `index`（即当前首页的语言根）时，本次改址拒绝，`precondition` / 专用原因 `entry-address-protected`；界面按专用文案说明「这是站点入口地址，要更换首页请用设为首页」。保留字校验、其余地址的全部既有规则不变；普通页与已让位地址（`index-2` 系）照常可改。**

具体含义：

1. 守卫只拦「把现持 `index` 改走/清空」这一个动作；持 `index` 的页面在守卫生效后不可能再经改址路由失去根地址，红 2 的无修复盘面不再可达。
2. 不放宽保留字校验：`index` 仍不可经改址路由**改为**任何页面的地址；唯一合法换绑入口仍是 `set-home`（studio-http.md §5 原口径）；接任前遗留的「首页地址已改走」脏盘面走接任路由既有的入口语言集合回退分支修复（D-242 §3.1）。
3. 守卫在版本门、locale/格式/保留字校验之后、占用与 I-07 校验之前，全部在锁内、零写盘。

## 4. 为什么变

1. 红 1/红 2 是站长验收退回的两条实跑缺陷，修复方向在返修指令中已给出边界（不删板块、不改通用、不放宽构建校验、不绕保存；无法安全接任必须写入前拒绝并指名）。
2. 预校验判据必须与构建链同源：另立一份「板块支持类型」清单就是同一件事两处权威（仓库红线 2）；样式族 block manifest 的 `pageKinds` 是构建拦停的唯一判据（`resolve-blocks.ts:296-297`），服务端直接复用。
3. 入口地址守卫是写面对 studio-http.md §5 既有登记的落实，不是新决策面；不采纳「首页改回 index 放行」是因为它制造第二个换绑入口，与唯一写入口口径矛盾。

## 5. 影响下游

| 文件 | 变化 |
| --- | --- |
| `docs/ARCHITECTURE.md` §2 / §13 | 追加 D-243 / D-244 与本轮轮次记录（只追加） |
| `docs/architecture/studio-http.md` | §3 set-home 行补板块不兼容拒绝信封；address 行补入口地址守卫；§5 补一句守卫口径 |
| `docs/README.md` | 决策记录段补本 ADR 索引行（规则 4） |
| `apps/studio/src/server/content.ts` | D-243 预校验 + D-244 守卫（服务层唯一写入口） |
| `apps/studio/src/server/import.ts` | `ImportDeps` 增可选 `productionStyleFamilyRoots`（样式族目录注入，结构兼容） |
| `apps/studio/src/server/state.ts` | `importDeps` 透传样式族根（与构造参数同源） |
| `apps/studio/src/ui/**` / `messages.ts` | `incompatible` 透传与成句回显；`entry-address-protected` 专用文案（zh/en） |
| 冻结规格与 checks/diagnostics/compose | 零改动：零新增诊断 code、零 schema 变化、判据读自既有声明 |
| `.agents/skills/` | 零改动（接任与改址的用户口径不变，拒绝面更严不与说明书冲突） |

## 6. 保留的既有边界

1. D-241 init 默认首页骨架、D-242 kind 交换与地址换联、导航一概不动、v1 零变化、detail-preset 与合集不可接任——全部原样。
2. 零新增诊断 code；「home 至多一个」检查链盲区（E9）原样保留不扩大。
3. 拒绝一律零写盘保留原状态；`confirm` 门不变。

## 7. 验证概要

兼容双页实测成功接任并渲染两板块；不兼容双页实测写入前拒绝并逐页指名（页面/地址/导航/站点 HEAD 与暂存字节不变）；入口地址守卫拒绝后字节不变、双语构建导出齐全、普通页改址照常——由本批定向测试与终验链实跑登记（REPORT），不回改本文。
