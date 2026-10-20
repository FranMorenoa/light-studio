# ADR-0037：命令面 5 → 18——内容读、结构写、撤下取回与打包导出

- 状态：已接受（2026-10-20 站长拍板；`docs/specs/skill-commands.md` 正文的修订列为 §7 落地项）
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：ADR-0032（本文承接其命令面条数）、ADR-0038（删除语义与回收区）、ADR-0039（交卷清单）、`docs/specs/skill-commands.md`（冻结）、`docs/specs/data-model.md`（I-01～I-12）、`docs/records/2026-10-20-skill-cli-规划清单.md`（输入，下称「规划清单」）

## 1. 背景

ADR-0032（D-167）把命令面从 5 条扩到 15 条，但留了三件待定名：撤下 / 取回（三样东西 × 两个动作）与打包导出（规划清单 §1.4「ADR-0037 定名后计入」）。B8 口径合计 18 条。本文逐条定名、定参、定退出码与信封字段，作为后续实现批的**唯一参数权威**；`skill-commands.md` 的修订（§7）只承载命令面总表与验收断言，不复制本表——实现轮把本表并入该文 §5 逐命令后，以 §5 为准。

## 2. 决定（D-172）

### 2.1 总口径

1. 既有 5 条业务命令（`init` / `check` / `build` / `publish` / `verify`）**语义一个字不改**；`session` 组不变。
2. 新增 13 条：**2 读 + 8 结构写 + 2 撤下/取回 + 1 打包**。命令面合计 **18 条业务命令**。
3. 承 ADR-0032 §2.2 三条判据不变：命令不产生会印在站上的字；命令写的语义必须已存在于 Studio 写路径（命令是同一写路径的另一个入口，不是新能力）；一次调用 = 一个意图 = 一次提交。
4. 所有写入类新命令取 `.lock`（`skill-commands.md` §4 语义不变）；读命令与 `export` 不取锁、不写项目内容文件。
5. 未实现的新命令沿用既有纪律：退出码 2 + `errorKind: 'precondition'`、`reason: 'not-implemented'`，不许静默返回 0。

### 2.2 铁律：参数零文本

**除 id、枚举、数字、路径外，13 条新命令不接受任何自由文本。** 不存在 `--title` / `--text` / `--description` / `--name`，也没有任何等价物；会印在站上的字（标题、正文、介绍、alt、合集名、导航标签）只能改项目文件——那里有 diff 审批、有人看得见。缺省值由 CLI 补的只有占位：新合集名「未命名合集」（补的是占位不是文案）。

### 2.3 逐条参数表

通用前提：`--root` 校验通过（`skill-commands.md` §3.1）；除 `init` 外要求 `project.json` 存在。信封顶层四字段（`schemaVersion` / `cli` / `command` / `exitCode`）按该文 §3.2，不再复述。

**① `psb content list`（读）**

| 参数 | 类型 | 必填 | 缺省 | 校验 |
| --- | --- | --- | --- | --- |
| `--type <kind>` | 枚举 `work\|collection\|page\|series` | 否 | 全部四类 | 取值越界即 `usage` |
| `--limit <n>` | 整数 | 否 | `10` | `1`–`50` |
| `--cursor <s>` | 字符串 | 否 | 无 | 不透明游标，仅原样回传给下一页 |

- `value`：`{ items, broken, brokenCount, nextCursor? }`；目录卡每项 `{ id, kind, title, ownership, status, path }`（`status` ∈ `normal` / `withdrawn` / `hidden`）。**坏文件列末尾并计数**（读盘层容错，ADR-0023 口径，不产诊断 code，`reason` 是机器 key）。
- 输出预算 ≤4KB（规划清单 §5.2）；读命令只给索引不是真相，落笔必须开原文件。退出码 `0` / `2` / `4`。**永不**产生 Git 记录。

**② `psb content show`（读）**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--type <kind>` | 同上（不含省缺） | 是 | 同上 |
| `--id <ulid>` | ULID | 是 | 不存在 → `precondition` `not-found`、退出码 2 |

- `value`：`{ entity, sourcePath, referencedBy }`——单实体完整 JSON + 源文件路径 + 引用它的页面清单（`{ pageId, moduleIndex }[]`）。退出码 `0` / `2` / `4`。**永不**产生 Git 记录。

**③ `psb content work create`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--collection <id>` | ULID | 是 | 合集必须存在 |
| `--assets <id,id,…>` | ULID 列表 | 否 | 每个 asset 必须存在；1 个 = `single`，多个 = `series` 且顺序即参数顺序 |

- 成功：写 `content/works/<新ULID>.md` 骨架并把新 id 加入目标合集 `workIds`；`value` = `{ id, path, collectionId }`。骨架 `title` 占位以 `data-model.md` 的 `zTitle` 为准（必填非空则落「未命名作品」，同占位逻辑，见 §8 未决）。
- 退出码 `0` / `1` / `2` / `3` / `4` / `6`。提交 subject `psb content work create`。

**④ `psb content work delete`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--id <ulid>` | ULID | 是 | 不存在 → `precondition` `not-found`、退出码 2 |

- **前置（引用断链拒绝，退出码 1）**：作品仍被页面引用（模块 fixed `workIds`、catalog target）时拒绝，顶层 `diagnostics[]` 复用既有 `work.missing`（`field` 指明引用位置）——**这份 diagnostics 就是牵连清单**，解除引用后重试。若不先解除，删除后这些位置就是 `work.missing` 状态。
- **成功**：文件移入 `.trash/`（形状见 ADR-0038）；从所属合集 `workIds` 移除（`value.detached` 记录）；`project.addresses` 条目保留（旧链接落点，ADR-0038 §2.4）。`value` = `{ trashPath, title, detached }`。
- 提交 subject `psb content work delete: <标题>`——标题由程序从被删文件读出，**不是参数、不由 AI 提供**（与零文本铁律不冲突）。

**⑤ `psb content collection create`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--parent <id>` | ULID | 否 | 须存在且不是自己（建时无后代） |

- 缺省名「未命名合集」（唯一允许的 CLI 补缺省）。成功：`collections.json` 增条目；`value` = `{ id, path, parentId }`。提交 subject `psb content collection create`。

**⑥ `psb content collection delete`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--id <ulid>` | ULID | 是 | 不存在 → `precondition` `not-found`、退出码 2 |

- **前置（退出码 1，既有 CHK-07 码）**：仍被 `follow` 模块引用 → `collection.delete_blocked_by_page`；仍有子合集 → `collection.has_children`（`params.ids` 即牵连清单）。不级联（D-131 口径不变）。
- **成功**：`collections.json` 移除该条目并以单实体快照落 `.trash/content/collections/<id>.json`（整文件无法移动，见 ADR-0038 §2.1）；成员作品**原地保留**（脱管，`value.detached` 列出原 `workIds`）；从父合集 `workIds` 移除自己（若嵌套）。`value` = `{ trashPath, name, detached }`。提交 subject `psb content collection delete: <名称>`（名称由程序读出）。

**⑦ `psb link set --work`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--work <id>` | ULID | 是 | 作品必须存在 |
| `--collection <id>` | ULID | 是 | 合集必须存在 |

- 语义 = **挪**成员关系：从原所属合集移出、挪入目标合集；`value` = `{ before, after }` 成员表对照。退出码同写入命令通用表。

**⑧ `psb link set --collection`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--collection <id>` | ULID | 是 | 合集必须存在 |
| `--parent <id>` | ULID | 否 | **省略 = `parentId: null`，提到最外层**；给了则须存在且不是自己或自己的后代 |

- 换父校验复用 D-136 的服务端口径：`invalid-parent` / `parent-cycle`（`precondition`、退出码 2）。`value` = `{ before, after }` 父子表对照。

**⑨ `psb link set --nav`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--page <id>` | ULID | 是 | 页面必须存在、未撤下不是前置（撤下页可留在导航外也可设槽，见 ADR-0038） |
| `--slot <n>` | 整数 | 是 | `1` 起，上限 = 现有导航项数 + 1；越界 → `usage` |

- **槽位冲突（目标下标已有其他导航项，或该页已在导航中）拒绝**：退出码口径见 §2.4 注记。成功 `value` = `{ before, after }` 导航槽对照。

**⑩ `psb link set --page`**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--page <id>` | ULID | 是 | 页面必须存在 |
| `--modules <file>` | 路径 | 是 | 存在且可读的 `.json`；内容是 JSON 数组，每项只含 `source` 与顺序（出现其他键 → `usage`、退出码 2） |

- 语义 = 换该页模块的取材与顺序，不改模块内部字段（ADR-0032 §2.3 口径）。`value` = `{ before, after }` 模块对照。

**⑪ `psb content hide`（撤下）**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--type <kind>` | 枚举 `work\|collection\|page` | 是 | — |
| `--id <ulid>` | ULID | 是 | 必须存在；首页（`kind:'home'`）→ `usage`、退出码 2（同 §5.4 首页不可排除口径） |

- 语义：站点不出现，**文件保留、地址保留**。页面 → `Page.withdrawn = true`（ADR-0016 / D-069 既有机制，产物保留 `kind:'withdrawn'` 说明页）；作品 / 合集 → 同款语义，持久标记字段的 schema 落点不在本批授权内（§8 未决），实现前需补数据模型授权。
- `value` = `{ id, type, status: 'hidden' }`。提交 subject `psb content hide`。

**⑫ `psb content restore`（取回）**

参数同 ⑪（首页同拒）。语义：hide 的逆操作——页面 `withdrawn` 置回 `false`（地址不变，`build-output.md` §9 既有口径）；作品 / 合集逆操作。`value` = `{ id, type, status: 'normal' }`。**restore 不做回收区取回**（ADR-0038 §2.6）。

**⑬ `psb export`（打包导出）**

| 参数 | 类型 | 必填 | 校验 |
| --- | --- | --- | --- |
| `--out <file.zip>` | 路径 | 是 | 已存在 → `usage`、退出码 2（不静默覆盖） |

- 语义：把**既有** `dist/` 打包为 zip（`dist` 缺失 → `precondition`、退出码 2）；zip 内布局与 `dist/` 一致，解压即得可部署目录。**不联网、不要账号、不产生「已上线」状态**——不是代部署。不构建、不取锁、不写项目内容文件、不产生 Git 记录。`value` = `{ out, files, bytes }`。

### 2.4 退出码与诊断（零新增 code）

1. **参数错一律 `errorKind` + 退出码 2**：缺参、枚举越界、id / 路径不存在、`--modules` 文件非法，按冻结表落 `usage` / `precondition` / `schema`（`skill-commands.md` §3.3 / §3.4）。
2. **引用断链用既有诊断码 + 退出码 1**（承 ADR-0032 §2.4）：`work.missing` / `collection.delete_blocked_by_page` / `collection.has_children` / `page.nav_missing_page`。删除被拦时的顶层 `diagnostics[]` 即牵连清单。
3. **导航槽冲突的退出码注记**：任务书原文写「槽位冲突则拒绝，退出码 1」；冻结退出码表里退出码 1 必须携带诊断表内 code，而既有 46 条无「导航槽冲突」条目、本批边界禁止新增 code。故本契约按既有拦截惯例落为 `precondition` + reason token `nav-slot-occupied`（已增补进 ADR-0026 §3 词表）、**退出码 2**。若站长要 1，须先按 `diagnostics.md` §11 冻结条件补 code 再改本条。
4. 锁 `3`、环境 `4`、bug `5`、版本 `6` 不变；`warning` / `info` 永不改退出码。

### 2.5 与 §2.3 拒绝清单的关系

`content edit|add|rm`、`module`、`repair`、`import`、`deploy`、`serve` 维持拒绝（ADR-0032 §2.3）；本批新增拒绝形态（自由文本参数、批量 / 跨项目、永久清空回收区、`export` 的联网形态）见 `skill-commands.md` §2.3 修订。

## 3. 与冻结契约的冲突点

| 冻结位置 | 原文结论 | 本次变更 |
| --- | --- | --- |
| `skill-commands.md` §2.1 | 5 条业务命令，「没有第六条」 | 增 13 条，合计 18 条业务命令 |
| `skill-commands.md` §2.3 | 拒绝一切 `content` / `link` 形态 | 骨架 / 结构 / 撤下面放行；文字面与清空面维持拒绝 |
| `skill-commands.md` §7 | 三条命令默认产生 Git 记录 | 13 条新命令中 10 条写入命令加入；读命令与 `export` 不产生记录 |
| `skill-commands.md` §9 | 六组验收断言 | 增第七组（内容 / 结构命令契约） |

## 4. 落地清单

1. `packages/skill-cli`：`args.ts` 的 `COMMAND_NAMES`、`program.ts` 的 `COMMAND_SPECS`、`main.ts` 的 dispatch；新命令必须复用 `project-io` 既有写路径（Studio 与 CLI 同一写路径，ADR-0032 判据 2）。
2. `skill-commands.md` §2.1 / §2.2 / §2.3 / §7 / §9 按本文修订（frontmatter 保持 frozen）；实现轮把 §2.3 逐条表并入 §5 逐命令。
3. `.agents/skills/` 16 份说明书按新命令面复核（命令名出现处只引用、不抄参数）。
4. `docs/ROADMAP.md` G-06 的括注随正文一起改。

## 5. 验收

1. 13 条命令逐一有最小成功 / 失败用例：stdout 可解析、`exitCode === $?`、退出码落在 §3.3 七值内。
2. 对 13 条命令的 `argsSchema` 做静态断言：不存在 `title` / `text` / `description` / `name` 及任何自由文本型参数（§9 断言 7）。
3. 每条写入命令一次调用恰好产生一笔 `psb <command>: …` 提交（`--no-commit` 除外）；读命令与 `export` 零提交。
4. 删除命令被引用拦截时退出码 1 且 `diagnostics[].code` ∈ 既有表；成功时 `.trash/` 出现对应条目且 `manifest.json` 追加一行。

## 6. 未决

1. 「挪到第一张 / 最后一张」的排序命令（规划清单开放问题 2）：不进本批，待拍板补 `link set --work --position` 还是留给文件编辑。
2. 作品 / 合集 hide 的持久标记字段（schema 归属、是否进 `data-model.md`）需另行授权后实现；页面 hide 不受限（`withdrawn` 已冻结）。
3. `content list` 游标形状（承 ADR-0032 未决，实现轮定）。
4. `export` 的 zip 是否含 `publish-record.json`、`--out` 落在项目内时的 `.gitignore` 约定。
5. 删除唯一 `detail-preset` 页无特判，交既有检查在下次 `check` 报告。
6. 导航槽冲突退出码（2 vs 任务书原文 1）待站长复核（§2.4 注记）。
