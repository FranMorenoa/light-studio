# ADR-0043：Studio 页面删除路由——契约先行授权与路由形状

- 状态：已接受（2026-10-21 站长第二批拍板）
- 日期：2026-10-21
- 决策者：站长（产品负责人）
- 关联：ADR-0038 §2.4 / §2.5 / §2.6（旧地址落点、界面文案硬要求、删与撤两条路）、ADR-0041 §2.3 / D-180（Studio 作品与合集删除接回收区）、ADR-0026 §3（先例：按 `studio-http.md` §5 规则先改契约再实现、ADR 作授权与追认记录；precondition reason 词表）、`docs/architecture/studio-http.md` §3 / §5、`docs/records/2026-10-21-skill-cli-夜间工作手记.md`（待拍板⑦原文）

## 1. 背景

Round 40 · 批次 C 把 Studio 的作品与合集删除端点接到 `project-io` 回收区写路径（D-180），但 Studio 至今**没有页面删除端点与界面入口**：`studio-http.md` §3 路由表本无此行（`apps/studio/src/server/routes.ts` 只有 work / collection 两条 delete），而写路径 `movePageToTrash`（提交 `d71a725`，`packages/project-io/src/trash.ts:562`）已就绪待接线。该文件 §5 明文「新增路由必须先改本文，再写实现」，故开路由必须契约先行——此缺口登记为上述手记追记节的待拍板⑦。站长 2026-10-21 第二批拍板：授权修订 `studio-http.md` 并补 Studio「删除页面」入口，本文承载授权与路由形状。先例是 ADR-0026 D-133 / D-136：按 §5 规则先改契约再实现，ADR 作授权载体与追认记录。

## 2. 决定（D-182）

### 2.1 原结论

`studio-http.md` §3 的删除路由只有 `POST /api/content/work/:id/delete` 与 `POST /api/content/collection/:id/delete` 两行；页面删除没有 HTTP 端点，界面也没有删除页面入口——页面的移除此前只存在于写路径层（`movePageToTrash` 为 Studio / 后续批次预留，ADR-0037 的 18 条命令面不含页面删除）。`studio-http.md` §5 规定「新增路由必须先改本文，再写实现——否则 C 树的 mock 会与 B 树漂移」。

### 2.2 新结论（站长 2026-10-21 拍板授权）

1. **`studio-http.md` §3 增页面删除端点 `POST /api/content/page/:id/delete`**：
   - 请求 `{ confirm: true }`（与既有两条 delete 同款 confirm 门）；写操作取项目 `.lock`（一次删除一把，锁语义不变）。
   - 删除 = 把 `content/pages/<id>.md` 移入项目根 `.trash/`，走 `project-io` 的 `movePageToTrash`——与 CLI / 既有两条 delete 同一写路径（ADR-0032 判据 2 反向：界面不另造第二份删除语义）；指向该页的导航条目同步移除（I-10），被移除的槽位下标与子页 id 记入牵连清单；`project.addresses` 条目保留（ADR-0038 §2.4）。页面删除没有「被引用先拒绝」前置（写路径只拦「不存在 / 读不了」；其它页面 catalog 指向它的失效目标交既有检查在下次 `check` 报告，与 ADR-0037 §6.5 同款）。
   - 成功载荷 `{ id, trashPath, detached }`：`detached` 即牵连清单（一并解除的导航槽位、子页等）。
   - 失败复用既有 precondition 信封形状（业务失败 HTTP 200 + `errorKind`）：找不到给 `precondition` / `not-found`；盘面读不了写不动、`project.json` 损坏或回收区清单损坏给 `env` / `io-error`（没有清单就没有取回依据，不伪造成功）。**零新增诊断 code**（红线 4）。
2. **界面补删除入口与确认文案**：页面列表（`apps/studio/src/ui/routes/PagesPage.tsx` 一线）补删除入口，两段式确认文案必须写明 ADR-0038 §2.5 的硬要求「回收区仅在本机项目文件夹完整时有效」（`messages.ts` 中英双份）；失败分支按 `errorKind` / reason token 展示，不拼成品句子。

### 2.3 为什么变

站长拍板；与已回收区化的作品 / 合集删除（D-180）对齐——三条删除入口（CLI、界面、文件管理器）里，界面这条不能只有两条走回收区。`movePageToTrash` 写路径与产物级落点（ADR-0041 §2.1 / D-178：删除页面旧地址落 `kind:'withdrawn'` 说明页）都已就位，缺的只是路由与入口这一层。

### 2.4 影响下游

`studio-http.md` §3 路由表（本批按 §5 规则先行收编路由行）；`apps/studio` 服务端（`routes.ts` 路由行、`content.ts` 接 `movePageToTrash`，失败映射复用 `trashFailureToEnvelope` 同款形状）与界面（页面列表删除入口、`messages.ts` 确认文案）——实现归本轮后续批（本轮开工）；端点级测试（删除进回收区、原位置消失、manifest 记账、`detached` 返回、人工取回后照常可读、失败信封形状）。

**本授权不含**：既有两条 delete 行（work / collection）成功载荷的收编——现文仍写 `{ id }`，D-180 实现已扩为 `{ id, trashPath, detached }`（向后兼容加字段），两行收编随本轮 ⑦ 执行项的实现批一并做（`ROADMAP.md` §4 执行条目已写明）；首页（`kind: 'home'`）删除是否在路由层拒绝，见 §4 未决。

## 3. 验收

1. `studio-http.md` §3 有该路由行，形状与本文 §2.2 一致；`pnpm docs:check` 全绿（ADR 编号连续、索引收编）。
2. 实现批：`POST /api/content/page/:id/delete` 删除进回收区——端点级测试钉住「移入 `.trash/`、原位置消失、manifest 记账、`detached` 返回、人工取回后照常可读」，失败信封与既有两条 delete 同形；界面入口与两段式确认文案含 ADR-0038 §2.5 硬要求原句。
3. 全程不新增诊断 code；`pnpm check` 全绿。

## 4. 未决

1. 首页（`kind: 'home'`）删除是否在路由层拒绝：写路径层未拦（`trash.ts` 头注明令「是否拒绝属产品判断」），命令面也没有页面删除可对照。实现批按最小改动取「不特判、交既有检查在下次 `check` 报告」（与 ADR-0037 §6.5 同款）；若站长要界面隐藏首页入口或路由层拒绝，属一行改动的后续拍板项。
