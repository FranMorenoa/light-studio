# ADR-0038：删除语义与回收区——可恢复删除、旧链接落点与界面告知

- 状态：已接受（2026-10-20 站长拍板）
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：ADR-0037（`content work delete` / `content collection delete` / `content hide` 的宿主）、ADR-0026（D-131 删除不级联、D-132 撤下只改 `withdrawn`）、`docs/specs/build-output.md` §9（旧地址页与撤下页）、`docs/specs/data-model.md`（地址池保留）、`docs/records/2026-10-20-skill-cli-规划清单.md`

## 1. 背景

规划清单 §7 把「删除可恢复」排为第一片：改动小，马上兑现「删错了还能救」。既有语义里删与撤是两件事——页面撤下走 `Page.withdrawn`（文件保留、地址保留、产物保留说明页，D-069 / D-132），而删除是移出内容集；删除一旦没有去处，误删就只能靠 Git 手工捞。本文给删除一个确定去处（回收区）、给旧链接一个确定落点、给界面一句必须说清的话。

## 2. 决定（D-173）

### 2.1 回收区位置与形状

- 回收区在**项目根 `.trash/`**（与 `dist/.trash/` 的发布回滚目录互不相干：位置不同、读写方不同、生命周期不同）。
- 删除把实体按**原相对路径**移入：
  - work → `.trash/content/works/<id>.md`；
  - page → `.trash/content/pages/<id>.md`；
  - collection 是 `content/collections.json` 里的**条目**、无法整文件移动——以单实体快照落 `.trash/content/collections/<id>.json`，manifest 记录原载体文件与被删条目位置。
- 顶层 `.trash/manifest.json`：每次删除追加一条 `{ deletedAt, command, commit, kind, id, title, originalPath, trashPath, detached }`。它是旧链接落点（§2.4）与人工取回的事实源。

### 2.2 不进 Git、永不自动清理

- `.trash/` **不进 Git**：`psb init` 写 `.gitignore` 时加 `.trash/` 一行；既有项目由任何写入 `.trash/` 的命令幂等补该行（补行随本次删除提交）。
- CLI **永不自动清理**回收区；**永久清空只在界面由人点**（规划清单 §4-6）。命令面拒绝一切清空与绕过形态（`skill-commands.md` §2.3 修订）。
- 删除是移入回收区，不是销毁：被删实体在 `.trash/` 里原样可读，人随时可以在文件管理器里搬回，搬回后跑 `psb check` 复查。

### 2.3 删除的提交

- 一次删除 = 一笔提交（与 ADR-0037 §2.1 判据 3 一致）。
- 提交标题**带被删标题**，格式 `psb content work delete: <标题>`（collection 同款）——标题由程序从被删文件 / 条目读出，**不是参数、不由 AI 提供**，与零文本铁律不冲突。正文按 `skill-commands.md` §7 的 `- <key>: <value>` 格式记录回收区路径与牵连清单。

### 2.4 旧链接落点

- 删除后该实体的地址条目**保留**在 `project.addresses`（同「撤下保留地址」口径，`data-model.md` §addresses）。
- 产物在旧地址上的落点：
  - **作品** → 回其**原归属**：曾是组照成员则指向组照页，否则指向所属合集页；
  - **合集** → 回其**父合集**页；
  - **页面** → 保留一个「此页已撤下」说明页（复用既有 `kind:'withdrawn'` 说明页语义，`build-output.md` §9，无去向按钮）。
- 回收区缺失（项目拷到新机、或只同步了 Git 内容）或 manifest 无该记录时，退化为**无去向**的说明页——这正是 §2.5 必须写明的边界。
- 产物级细节（artifact kind、manifest 字段、与 `moved-alias` 的互斥）在实现轮与 `build-output.md` §9 对齐；该文件冻结，修订另行开 ADR（本批未授权）。

### 2.5 界面文案硬要求

回收区相关的界面**必须写清：「回收区仅在本机项目文件夹完整时有效」**——把项目拷到新电脑、或把项目文件夹发给朋友时，回收区可能不在（它不进 Git），界面不得让用户以为到处都能恢复。具体措辞在实现轮定稿（产品文案，属待拍板项，但「必须写明本机有效」这一点本身是硬要求，不是建议）。

### 2.6 与 hide（撤下）的边界

| | hide（撤下） | delete（删除） |
| --- | --- | --- |
| 文件 | 保留原位 | 移入 `.trash/` |
| 地址 | 保留 | 保留（落点见 §2.4） |
| 站点 | 不出现 | 不出现（旧地址为说明页） |
| 回来 | `content restore`（命令面内） | 人工取回（**不在 13 条命令面内**），取回后跑 `psb check` |

撤下与删除是两条路：撤下的可恢复性靠 `withdrawn` 翻回，删除的可恢复性靠回收区——两者不互相承担。

## 3. 影响

1. `docs/specs/project-layout.md` 的项目树需要收编 `.trash/` 目录契约；`docs/specs/build-output.md` §9 需要收编「旧地址去向说明页」。两份均为冻结契约，本批未授权修订——已列为本 ADR 的后续授权点，未补之前以本文为准。
2. `content work delete` / `content collection delete` 的信封、提交与前置检查以 ADR-0037 §2.3 ④⑥ 为准，本文不复制。
3. compose / site-runtime 需要在构建期读 `.trash/manifest.json` 计算旧地址落点；回收区不可用时按 §2.4 退化，不报错。
4. 永久清空入口归 Studio 界面（人工、二次确认），CLI 永不提供。

## 4. 未决

1. 「回收区仅在本机有效」的最终措辞（产品文案，实现轮定稿）。
2. 从回收区取回是否在未来加命令面形态（当前明确不加，人工路径已够）。
3. `moved-alias` 与删除去向说明页在同一地址上的优先级（改地址后又删除的复合场景）留实现轮与 `build-output.md` 修订一起定。
