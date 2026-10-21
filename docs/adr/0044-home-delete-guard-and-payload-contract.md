# ADR-0044：首页禁止删除与删除载荷契约收编

- 状态：已接受（2026-10-21 站长第三批拍板）
- 日期：2026-10-21
- 决策者：站长（产品负责人）
- 关联：ADR-0043 §2.4 / §4（页面删除路由与其遗留两项）、ADR-0041 §2.3 / D-180（Studio 删除接回收区与成功载荷 `{ id, trashPath, detached }`）、ADR-0038（删除语义与回收区 `.trash/`）、ADR-0026 §3（precondition `reason` 词表与「新增 token 必须先进本表」纪律）、`docs/architecture/studio-http.md` §3 / §5、`docs/records/2026-10-21-skill-cli-夜间工作手记.md`（第二轮批次C 卡点 1/2）

## 1. 背景

第二轮批次C（提交 `0c87fed`）按 ADR-0043 落地了 `POST /api/content/page/:id/delete` 的服务端路由、界面删除入口与端点级测试，留下两处已登记的缺口：其一，`studio-http.md` §3 既有两条删除路由（work :44 / collection :47）的成功载荷仍写 `{ id }`，而 D-180 实现已扩为 `{ id, trashPath, detached }`（向后兼容加字段）——契约描述落后于实现（ADR-0043 §2.4「本授权不含」项）；其二，首页（`kind: 'home'`）删除是否在路由层拒绝属产品判断，ADR-0043 §4 按最小改动记未决，`apps/studio/src/server/content.ts` 的 `deletePage` 现按「不特判」实现。站长 2026-10-21 第三批拍板：载荷收编 + 首页禁止删除（路由层拒绝与界面拦截双层），本文承载授权。

## 2. 决定（D-183）

### 2.1 原结论

1. `studio-http.md` §3 第 44/47 行（`POST /api/content/work/:id/delete`、`POST /api/content/collection/:id/delete`）成功载荷写 `{ id }`；D-180 起实现返回 `{ id, trashPath, detached }`——`trashPath` 是回收区落点，`detached` 是一并解除的引用（work 为所属合集 id、collection 为脱管成员 id，`apps/studio/src/server/content.ts:66`、`:532`）。
2. 首页删除在路由层不拒绝：`deletePage` 按 ADR-0043 §4 最小改动不特判（`content.ts:711`），写路径层也未拦（`packages/project-io/src/trash.ts` 头注明令「是否拒绝属产品判断」）；首页被误删只能靠回收区人工取回，期间站点入口缺失。

### 2.2 新结论（站长 2026-10-21 拍板授权）

1. **载荷收编**：`studio-http.md` §3 第 44/47 行成功载荷从 `{ id }` 收编为 `{ id, trashPath, detached }`，与 D-180 已落地实现一致——纯契约描述对齐，实现与既有端点级测试（`tests/unit/studio/server/content-write.test.ts` / `collection-write.test.ts` 的 `trashPath` / `detached` 断言）零改动。
2. **首页禁止删除（双层）**：
   - **路由层拒绝**：`POST /api/content/page/:id/delete` 的目标页 `kind: 'home'` 时拒绝删除，复用既有 precondition 信封形状（业务失败 HTTP 200 + `{ ok: false, errorKind: 'precondition', precondition: { reason: 'home-protected', path } }`），`path` 记该页文件相对路径，与既有 reason 分支同形；reason 沿用既有 kebab 风格机器 token，新 token **`home-protected`** 由本文登记（ADR-0026 §3 词表原文要求「新增 token 必须先进本表再实现」，本批边界不改既有 ADR 正文，登记暂落在本文，词表回填一行表格行归后续批）。零新增诊断 code（红线 4）。
   - **界面拦截**：页面列表（`apps/studio/src/ui/routes/PagesPage.tsx` 一线）首页行**不提供删除入口**（隐藏或置灰，实现批取其一）并**保留兜底拦截**——客户端对 `kind: 'home'` 不发起删除请求；服务端拒绝分支按 `errorKind` / reason token 展示文案（`messages.ts` 中英双份按 token 查表，不拼成品句子）。
3. **暂不合流（延续）**：分支 `feat/skill-cli-night` 继续留在本地、不合并回 `main`（2026-10-21 第二批拍板的延续，落 `ROADMAP.md` §2 / §4，本文不另立决定）。

### 2.3 为什么变

站长拍板（2026-10-21 第三批）。首页是站点入口，误删首页会让全站导航失去落点，靠「删了再从回收区人工取回」兜底不合算；双层拦截里路由层是权威（界面绕不过）、界面层是引导，代价一行级别。契约描述必须与实现一致——载荷描述落后于实现即制造分叉（红线 2「同一件事只有一处权威」），收编后 `studio-http.md` §3 三条删除路由的载荷口径统一为 `{ id, trashPath, detached }`。

### 2.4 影响下游

`studio-http.md` §3（本批按 §5 规则先行修订三处：:44 载荷、:47 载荷、页面删除行补首页拒绝语义）；`apps/studio` 服务端（`content.ts` 的 `deletePage` 增首页拒绝分支）与界面（`PagesPage.tsx` 首页行删除入口隐藏/置灰 + 兜底拦截、`messages.ts` 增 `home-protected` 中英文案键）——实现归本轮后续批（本轮开工）；端点级测试（首页删除被拒且信封形状与既有 precondition 同形、非首页照常可删、界面断言首页行无删除入口）。`ROADMAP.md` §2 / §4、`ARCHITECTURE.md` §2 / §13、`docs/README.md` 索引随本批同步。

## 3. 验收

1. `studio-http.md` §3 三处修订与本文 §2.2 一致；`pnpm docs:check` 全绿（ADR 编号连续、索引收编）。
2. 实现批：`POST /api/content/page/:id/delete` 对 `kind: 'home'` 给 `precondition` / `home-protected`，非首页删除不受影响；界面首页行无删除入口且兜底拦截在位；端点级与界面测试钉住。
3. 全程不新增诊断 code；`pnpm check` 全绿。
