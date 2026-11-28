---
title: W16 S7 P3「G01 全入口写面事实复核」交接
summary: 覆盖汇总、四组新发现（W01-W04 实现偏差 + P-A 政策待决）、G01 候选结论、后续最小切片建议、写域与逐文件职责、继承与保护面、两套回滚与开放项（含 R1-R6 返修）
status: draft
date: 2026-11-10
---

# W16 S7 P3「G01 全入口写面事实复核」交接

## 1. 本片做了什么（与没做什么）

只写文档的事实审计：从真实路由注册（routes.ts 全 1092 行）、服务层磁盘写
调用点穷举、CLI 命令注册表、桌面调用链与 project-io 导出面反向检索，把
当前树全部写面重新归类，逐项映射到原 24 行历史矩阵，新发现独立编号。
R1～R6 返修轮（2026-11-10）已按主对话验收 findings 修正统计口径、政策归属、
CLI 写分支穷举、v2 拒绝层顺序、历史映射与逐入口副作用档案。
H1～H3 返修轮（2026-11-11 第二次）已修正 S07/S19 共享 loader 版本门事实（合法 v2/未来在 loader 版本门 version 失败，域函数探针实跑）、session status 三分层（默认成功陈述/显式可写断言失败/坏 JSON internal）与整项缺子分支校验缺口（新校验器真源推导预期集合 + 5 项负向）。
F1～F6 返修轮（2026-11-11）已按第二次验收 findings 修正坏 JSON 信封分层
（抛 ProjectFileError vs Result not-ok）、CLI 逐动作前置读取、门控档案按锁
用途拆分（GATED-DEFAULT/GATED-PURPOSED）、导出双路径目录副作用、端点/动作/
档案计数（40 逻辑/37=22+15 物理/36 模式；13=3+7+3；22 profiles）与校验器
读真源派生（负向探针 4/4）。

**没做**：不实现新门、不开放真实 v2 权限、不改 loader/schema/锁用途/原子写/
事务/回收区、不删 legacy、不裁 Q03 / G09/Q08 / Q01 兼容窗口与退场、
不新增专项写面运行探针、不提交。（`pnpm check` 既有单测已在新树实跑；
代码观察、仓内用例存在、本轮运行三类证据分开记录。）

## 2. 覆盖汇总（细节见矩阵 `coverageSummary`，数字由完整性脚本自动对账）

- studio-http **40 条逻辑条目**（物理端点按 method+path 去重 37 = 22 POST + 15 GET；唯一 URL 模式 36）：**14 条写面已受门保护**（save 四
  kind、页面生命周期五路含建页 S39、导入 apply、作品/合集建删四路），对应
  **8 份**防护实现的主对话独立验收记录（page-version、project、
  work-collection-write、page-save、page-lifecycle、import、delete、create；
  只读盘点是事实审计，不计入防护实现）；**2 条无版本门的 v1 源写面**
  （换版、复制模板）；1 条政策待决（v1 发布）；1 条按契约显式（迁移 apply）；
  其余只读/既有拒绝层。
- CLI 9 命令 / 13 动作：**7 个写动作在 v1 无 v2 式版本门**（content 6：
  work create/delete、collection create/delete、hide、restore + link set 1），
  共 **15 个写子分支**（content 11 + link 四 mode），每个动作/分支附带
  Git 记录（契约默认开）。
- 桌面壳：0 项目写面。
- 库面：写入类导出不构成入口；`recoverProjectMigration` 仍无产品入口。
- 运行痕迹：`.studio/session.json`（契约内，所有版本一致）；`.lock` 运行锁；
  产物轴（dist/.preview、exports、publish-record）与源文件轴全程经
  profiles 分开记录。

## 3. 新发现（矩阵 `newFindings`，均 code-observed；R2 后政策归属已定）

| ID | 事实 | 政策归属 | 归属 |
| --- | --- | --- | --- |
| W01 | `POST /api/template` 在 v1 项目写 `project.json` 的 `site.preset`（template.ts:197），无版本门 | doc-policy：v1 只读已定（D-227/§11.3-5）；code-observed：当前实现可写 = 实现偏差 | 主对话 |
| W02 | `POST /api/templates/duplicate` 在 v1 项目写 `templates/<to>/` 整目录（template.ts:283-307），无版本门；原 24 行未单列该端点 | 同上 | 主对话 |
| W03 | `psb content` 写动作族 **6 动作 / 11 写子分支**（work create/delete、collection create/delete、hide、restore）在 v1 写源文件 + Git，`versionGate` 只拒 >1 | doc-policy 已定只读（skill-commands.md:483 前半即政策，后半点名不构成豁免）；code-observed = 实现偏差 | 主对话 |
| W04 | `psb link set` **四 mode**（work/collection 写 collections.json、nav 写 project.json、page 写页面文件）在 v1 全部可写 + Git | 同上 | 主对话 |
| P-A | v1 可发布（Studio 一键 + CLI）：源文件零写、产物+记录+Git 写；「未升级 v1 的发布是否算默认行为」未裁决 | 真实政策待决（P3 发布分派归属） | 主对话 |

历史对照说明：原 E15/E17 行都已如实记录 v1 `writesSource: true`，但缺口
引用只挂了 G03/G04（v2 侧），未升入 G01——是**历史映射遗漏**，不是本轮
新出现的行为；原 24 行与 14 缺口的历史不作任何改写。

## 4. G01 候选结论（关闭权在主对话）

**候选：G01 仍不可整体收口。**

依据：8 份防护验收记录对应切片覆盖了原 G01 引用的全部 14 个 Studio HTTP 写面
（本轮逐门行号复核在位），但矩阵外新坐实 4 组 v1 源文件写面（W01-W04）无
版本门——按既定 v1 只读政策它们是实现偏差；另有 1 项发布「默认行为」边界
待政策裁决（P-A）。

收口条件（建议顺序）：

1. W03/W04 按 v1 只读政策收口为拒写（实现切片，不需要新的政策裁决——只读
   方向已由 D-227 与 data-model §11.3-5 确定）；如产品未来需要 CLI 豁免，
   必须先以新 ADR 修订只读政策，再实施。
2. W01/W02 合并为「模板面」一个最小切片（同文件 template.ts，避免两次
   返修）：在 `readProject` 成功后/锁内写点前接与 `v2WriteGateFailure`
   同语义的版本门，v1 一律拒绝。约束：合法 v2 在该路径被 v1-only
   readProject 锁外拒绝是真实权限现状，门与测试迁移不得以改
   readProject/loader/权限为前提。
3. P-A 随 P3 发布分派政策一并裁决，不单独开工程切片。
4. 全部完成后由主对话重跑本矩阵覆盖汇总再下 G01 结论；不得以本片或任一
   单独子片宣布 G01 关闭、S7/W16 完成、生产放行。

## 5. 写域与逐文件职责

新增恰 5 份：

| 文件 | 职责 |
| --- | --- |
| `docs/dev/w16-s7-p3-g01-write-surface-audit-plan.md` | 审计计划：目标/边界/方法/证据层级/分类词表/步骤/自检 |
| `docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json` | 65 条新矩阵：逐入口分类/链/行号/映射/计数/unknown/收口候选 |
| `docs/dev/w16-s7-p3-g01-write-surface-audit-evidence.md` | 证据说明：核验实录/方法来源/发现依据链/命令/边界 |
| `docs/dev/w16-s7-p3-g01-write-surface-audit-handoff.md` | 本文：汇总/发现/候选结论/切片建议/回滚 |
| `docs/records/2026-11-10-w16-s7-p3-g01-write-surface-audit-工作树手记.md` | 工作树手记 |

既有仅两处：`docs/ROADMAP.md` §2 追加一段 + §4.5 S7 条目内追加一句；
`docs/README.md` 仅由 `node scripts/check-agent-docs.mjs --write-index`
机械重生成。

产品代码、测试、夹具、apps/site-runtime、packages、冻结规格、ADR、AGENTS、
依赖、两份历史矩阵 JSON、先前切片文档与验收记录：**零改动**
（content.ts SHA `7ab5da3c…` 本片前后不变可作抽查锚）。

## 6. 继承与保护面

- 继承（交付轮）：1168 项 = 126 modified + 1042 untracked；1935 文件开工视图
  逐字节一致（status 原字节三份同哈希 `02df5d3e…`）。
- 继承（返修轮基线）：1940 文件；1173 项 = 126 modified + 1047 untracked；
  status 原字节 `e8d29a73…` 与验收快照一致、1940 文件零漂移。
- 本轮差异只允许出现在 7 个允许路径（五文档 + ROADMAP + README），Git
  状态变化逐项可解释，不以 HEAD 差异作本轮差异。
- 保护面：693 文件 / 6,678,906 B / 聚合 `e63840ce…` 不变；
  `black-gold` quarantined 0/0/0 不变；lockfile/package.json/TypeScript
  版本不变；D-227/D-228 政策面不变；content.ts SHA `7ab5da3c…` 不变。

## 7. 回滚

返修轮定稿后**新封两套独立回滚补丁**（仓外，互不可串用）：

1. 仅撤 R1～R6：回到 1940 文件返修基线（7 文件前像逐字节还原）。
2. 撤完整审计片含返修：回到上游 1935 文件继承原貌（ROADMAP 两 hunk + 5 新增
   文件移除 + README 机械重生成还原）。

两套均在真实树执行 `git apply --reverse --check`，并在仓外
`core.autocrlf=false` 实际逆向核对前像与应移除文件；回执记录 SHA/bytes/
时间/最终源视图。不使用 reset/clean/checkout/restore/HEAD 覆盖。

## 8. 开放项（本片零裁决）

G03/G04/G05/G06/G07/G08/G09/G10/G11/G12/G14、Q01/Q03/Q04-Q08、P-A、
W01-W04 的处置、兼容窗口与退场、生产放行——全部保持原状。


## 9. 主对话独立验收与管理终态（2026-11-11）

本审计片及三轮返修通过主对话独立复验，详见 [主对话验收](w16-s7-p3-g01-write-surface-audit-master-acceptance.md)。独立完整门禁 212 文件 3099 passed + 1 skipped、H 校验器及五负向/对照、补充整项删除/假替换、3 例域函数与 CLI 只读事实探针、两套执行回滚完整副本逆向/重放均已实跑。HTTP catch 与通用静态校验能力不超出验收记录所列证据边界；G01 仍未关闭。

§7 及执行 E/F 补丁均为对应历史终态材料，原样保留；管理文档落盘后改用验收根目录的两套管理终态互斥回滚及 management-rollback-receipt.json，不串用，不把历史预检冒称当前整树可逆。完整接受清单用于下一模板面工作树继承；不在本树实现模板或 CLI 防护。

