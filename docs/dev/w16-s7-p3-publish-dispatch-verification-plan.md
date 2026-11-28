---
title: W16 S7 P3「发布分派边界事实核对」计划
summary: 只围绕 S27/C05 把 ADR-0078 D-227、冻结契约、Studio/CLI 发布分派与现存测试逐点对账；区分默认行为、显式操作与版本分派，产出事实材料而不改发布行为、不代裁决
status: draft
date: 2026-11-13
sources:
  - docs/ROADMAP.md
  - docs/specs/README.md
  - docs/specs/data-model.md
  - docs/specs/skill-commands.md
  - docs/specs/build-output.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-g01-final-verification-master-acceptance.md
  - docs/dev/w16-s7-p3-g01-final-verification-matrix.json
  - docs/dev/w16-s7-p3-g01-write-surface-audit-matrix.json
  - docs/dev/w16-s7-p3-compatibility-matrix.json
---

# W16 S7 P3「发布分派边界事实核对」计划

## 1. 目标与固定现场

**唯一目标**：只围绕原审计/覆盖表的 S27（`POST /api/publish`）与 C05（`psb publish`），
把「既定政策—契约—当前实现—既有测试」四层逐点对账，交出可复核的事实材料。

本片**不做什么**：不修改发布行为、不新开 ADR、不改冻结规格、不运行真实发布或网络任务、
不重复 65 条全入口审计、不代主对话裁决政策、不宣布 G01/S7/W16 关闭或生产放行。
P-A 是两条发布边界残余的内部编号，不是要求用户重选旧项目只读方向。

固定现场（开工已实核，见 [证据](w16-s7-p3-publish-dispatch-verification-evidence.md) §1）：

| 项 | 值 |
| --- | --- |
| 工作树 | `E:/project/code/Photography/w16-s7-p3-publish-dispatch-verification` |
| 分支 / HEAD | `feat/w16-s7-p3-publish-dispatch-verification` / `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 状态原字节 | 62859 B / 1201 项 / SHA-256 `ac5c0540913310fb439d119f5a54c5f20b1d076e085ef6f44a669131b3b31fcf` |
| 文件视图 | 1961 文件逐 bytes/SHA 零漂移、零缺失、零意外新增；索引 `diff --cached` 为空 |
| 保护面 | 四目录 693 文件 / 6678906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9` |
| 工具链 | Node 24.11.1 / pnpm 12.14.0 / TypeScript 6.0.3 / Vitest 5.0.5 |

全部未提交成果属继承基线，不以 HEAD 重建；不使用 `reset` / `clean` / `checkout` /
`restore` / `stash`。开工快照、两既有文件真前像、只读校验器、负向 runner、日志与回滚实验
一律放仓外新目录 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-publish-dispatch-20261113/`，
不修改管理交接包，不写 `.workbuddy/memory` 等写域外文件。

## 2. 架构取舍（先写清楚再动手）

1. **分层先于定性**：先登记权威原文位置与约束对象，再看实现。禁止仅凭按钮名、
   函数名或「默认行为」四字自行推出显式发布豁免，也禁止预设发布入口已被政策禁止。
2. **两入口不合并**：Studio 是「HTTP 202 接受任务 + SSE `task.done`」两层信封，CLI
   是「单层 JSON 信封 + 退出码」；Studio 在 `runPublish` 之前还有一次锁外 `readProject`，
   CLI 没有。失败阶段、退出码归属、Git 副作用因此不能写成「同一事实」。
3. **版本分派单独核**：`build.ts` 有 `isBlockProject → runBlockBuild` 的 v2 分派，
   `publish.ts` 全文没有；合法 v2 走 `loadLayers → versionGate(supported=1)`。
   不把 build 的分派套到 publish。
4. **失败层不合并**：读盘抛错（`ProjectFileError`）、`Result ok:false`、版本门失败
   是三条不同路径，各有首命中点；`versionGate` 先于 `readProject` 时，
   `loadLayers` 内 `ok:false → schemaError` 分支在 publish 链上静态不可达。
5. **五轴不等于「零写」**：源文件轴零写（`readonlyScope=source-only`）时，
   产物 / Git / 运行锁 / 运行痕迹轴仍可能有写；`mkdir` 建目录后失败也算副作用。
6. **证据层级显式标注**：`settled-policy` / `implementation-observation` /
   `existing-test` / `inference` / `unknown` 五档。OS 故障与竞态未实跑一律 `unknown`，
   附依据与缺口；代码观察不包装成新 HTTP/CLI 探针实跑。
7. **产出物零侵入**：仅新增 4 份 `.md` + 1 份 `.json`，既有 `ROADMAP.md` 只做 §2 一段
   与 §4.5 对应条目的最小同步，`docs/README.md` 只由官方索引脚本生成。旧矩阵、
   既有验收/证据文档、产品、测试、夹具、脚本、锁文件、冻结契约、ADR、ARCHITECTURE
   与保护资产全部零改动。

## 3. 涉及文件（唯一仓内写域）

新增（恰 5 份）：

| 文件 | 职责 |
| --- | --- |
| `docs/dev/w16-s7-p3-publish-dispatch-verification-plan.md` | 本文：目标、取舍、原子步骤、验证命令、验收清单、自检 |
| `docs/dev/w16-s7-p3-publish-dispatch-verification-matrix.json` | 新对账表：S27/C05、派生子分支、政策引用、测试映射、残余项 |
| `docs/dev/w16-s7-p3-publish-dispatch-verification-evidence.md` | 逐条证据：契约原文、调用叶行号、版本/失败层、五轴、命令实录 |
| `docs/dev/w16-s7-p3-publish-dispatch-verification-handoff.md` | 交接：结论分层、整改候选、最小政策差额、残余项归属 |
| `docs/records/2026-11-13-w16-s7-p3-publish-dispatch-verification-工作树手记.md` | 工作树手记（AGENTS.md §8） |

既有（仅 2 份，最小改动）：`docs/ROADMAP.md`（§2 追加一段、§4.5 S7 条目追加一句）、
`docs/README.md`（仅 `node scripts/check-agent-docs.mjs --write-index` 生成）。

**frontmatter 与链接口径**：`sources` 一律按**仓库根**解析（如 `docs/specs/data-model.md`）；
正文链接按**文档所在位置**解析（`docs/dev/` 下用同目录文件名或 `../specs/...`）。
本日交付，手记名固定为 `2026-11-13-...`；若跨日，改为实际日期并在本文 §8 追加一行记录。

## 4. 原子步骤

1. **开工闸门**（已完成）：核路径/分支/HEAD/状态原字节/1961 文件视图/索引/无协调锁；
   另存开工快照与两既有文件真前像。首败日志单独保留不覆盖。
2. **契约对账**（已完成）：登记 `ADR-0078` §2、`data-model.md` §11.3、
   `skill-commands.md` §3.3/§3.4/§4.2/§5.4/§7/§12.1、`build-output.md` §2/§6/§10/§15.1、
   `studio-http.md` §3 的原文位置、约束对象与已定/未定边界。
3. **Studio 发布链**（已完成）：UI 按钮/禁用/确认/自动触发 → `client.ts` →
   `routes.ts` → `state.ts startPublish` → `runPublish` → 锁 → 版本读取 → 发布级检查 →
   `publishToDist` → `writeLocale`/`promote`/`writeIndex` → `recordInputs` → `tasks.ts` SSE。
   逐段记锁外预检查、取锁、锁内读取/拒绝、首个可写点、失败回滚、异常捕获。
4. **CLI 发布链**（已完成）：`args.ts` 参数注册 → `program.ts` → `main.ts dispatch` →
   `runPublish`；核实 `publish` 无 v2 独立分派；区分 `main` 返回值、
   `EXIT_BY_ERROR_KIND` 静态表与 `cli.ts` 的 OS 进程观察。
5. **版本/失败层与五轴**（已完成）：两入口分别列合法 v1 / 合法 v2 / 未来版本 /
   坏 JSON / 非法结构 / locked / publish-in-progress，逐项记可达层、信封、阶段、
   退出码与首命中顺序；五轴逐分支登记，目录级副作用单列。
6. **既有测试证据**（已完成）：逐份说明真实/替身边界、覆盖版本、断言与空白。
7. **写 plan 并自检**（本步）：先完成本文，再编辑其余交付文件。
8. **写 matrix / evidence / handoff / 手记 / ROADMAP**：矩阵项含稳定 ID、
   当前文件与行号、调用顺序、五轴、证据层级、结论依据；统计由实际列表派生。
9. **仓外只读校验器 + 负向 runner**：核对两入口与派生子分支集合、证据引用存在、
   五轴完整、统计与实际列表一致；负向至少 5 类，每个非零退出，干净对照 0，
   保存输入/脚本 SHA/stdout/EXIT。
10. **验证顺序**（严格串行，文档扫描与测试不并行）：
    只读验证与负向对照 → 现有发布单测定向 → `pnpm check` → scoped 格式确认与官方索引
    → `pnpm docs:check` → `git diff --check` → 完整视图与保护面 → 回滚封存。
11. **精确回滚**：以开工真前像为基准，定稿后封仅含本片 7 文件的补丁；真树只跑
    `git apply --reverse --check`；仓外 `core.autocrlf=false` 普通实验仓实际逆向恢复
    两既有文件/移除五新增，再正向逐字节等终态。仓内只引用回执位置，不嵌含自身的补丁 SHA。
12. **收尾复核**：按 1961 清单确认白名单外零漂移、零缺失、意外新增 0、新增恰 5 文件、
    HEAD 与索引不变、无开发协调锁。

## 5. 验证命令（实际执行时逐一记录 EXIT 与首败）

```bash
# 定向既有单测（只复跑，不新增专项产品写入探针）
pnpm exec vitest run tests/unit/studio/server/publish.test.ts tests/unit/studio/ui/publish-panel.test.tsx tests/unit/skill-cli/publish.test.ts

# 完整门禁（本命令环境设 CODEBUDDY_SAFE_DELETE_ENABLED=0，不改机器配置）
pnpm check

# 官方索引（唯一允许生成 docs/README.md 的方式）
node scripts/check-agent-docs.mjs --write-index

# 文档与差异
pnpm docs:check
git diff --check
```

工具链入口已核实：Node `E:/software/develop/envs/nodejs-24.11.1/node.exe`，
pnpm 经 `E:/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js` 调用
（Git Bash 下若 `pnpm exec` 找不到工具，改用本树 `node_modules/.bin/vitest` 官方 CLI，
并在证据中记录实际命令）。禁止全仓 `format --write`；格式问题只做 scoped 确认与修复，
首败日志单独保留，不改测试以迎合结论。

不跑 E2E、桌面、视觉、构建打包、性能、字体下载、导出部署/发布、生成任务，不消耗真实额度。
`pnpm check` 的既有单测允许运行，但报告不得据此宣称「没有运行产品测试」。

## 6. 提交切片

**本轮不提交、不合并、不推送**。全部成果留在工作树未提交视图中，由用户带回主对话独立验收。
提交切片仅作说明：若主对话日后接受，本片 7 文件构成一个原子提交；`docs/README.md`
必须与其余 6 文件同批，否则官方索引门禁必然漂移。

## 7. 验收清单（交主对话，本片不自行宣布通过）

| # | 检查 | 判据 |
| --- | --- | --- |
| A1 | 开工闸门 | 路径/分支/HEAD/状态原字节/1961 视图/索引/无锁全吻合；真前像与快照在仓外 |
| A2 | 写域 | 新增恰 5 份；既有仅 ROADMAP §2/§4.5 与 README 索引；其余零改动 |
| A3 | 契约对账 | 每条政策有原文位置、约束对象、已定/未定标注 |
| A4 | 两入口 | S27/C05 各自完整调用链、锁外预检/取锁/锁内/首写点/回滚/异常捕获 |
| A5 | 版本分层 | v1/v2/未来/坏 JSON/非法结构/locked 逐项可达层与首命中；三类失败不合并 |
| A6 | 五轴 | 每分支五轴齐全，目录级副作用单列，source-only 未写成全轴零写 |
| A7 | 测试证据 | 四份既有测试映射（其中三份定向复跑）的真实/替身边界、项目夹具与版本覆盖、断言与空白逐一说明；TM-03 无项目夹具与版本维度 |
| A8 | 校验器与负向 | ≥5 类坏输入全部非零、干净对照 0；输入/脚本 SHA/stdout/EXIT 落盘 |
| A9 | 验证顺序 | 6 步串行、命令与实际 EXIT/计数/首败归因如实记录 |
| A10 | 保护面 | 693 文件 / 6678906 B / `e63840ce…`；black-gold 0/0/0 quarantined；四矩阵 SHA 不变 |
| A11 | 回滚 | 真树 reverse --check 0；仓外实验仓逆向+正向逐字节等终态 |
| A12 | 收尾 | 1961 清单白名单外零漂移、零缺失、意外新增 0、新增恰 5、HEAD/索引不变、无锁 |
| A13 | 归属 | Q03、G09/Q08、Q01、P4、B-02、兼容退场保持原归属；不宣布验收/关闭/放行 |

## 8. 自检（写其他交付文件前完成）

- [x] 目标是否只覆盖 S27/C05，未扩写产品、未重复 65 条审计 —— 是（§1）。
- [x] 是否已区分「默认行为 / 显式操作 / 版本分派」三个不同问题 —— 是（§2.1、§2.3）。
- [x] 是否明确「不得从默认行为推出豁免」与「不得预设入口已被禁」 —— 是（§2.1、§1）。
- [x] 两入口是否被写成同一事实 —— 否，已按 HTTP/SSE 与 CLI 信封分列（§2.2）。
- [x] build 的 v2 分派是否可能被误套到 publish —— 已单列核实项（§2.3、§4.4）。
- [x] 三类失败是否被合并 —— 已单列不可合并原则（§2.4）。
- [x] 五轴是否可能写成「零写」 —— 已明确 source-only 不等于全轴零写（§2.5）。
- [x] 证据层级是否含 unknown 说明 —— 是（§2.6）。
- [x] frontmatter sources 是否按仓库根、正文链接是否按文档位置 —— 是（§3）。
- [x] 手记跨日命名规则是否已记录 —— 是（§3 末段）。
- [x] 验证命令、切片、验收清单是否齐备 —— 是（§5、§6、§7）。
- [x] 是否包含提交、合并、推送或 HEAD 重建动作 —— 否（§1、§6）。

自检结论：计划可交付，进入其余文件编辑。若后续任一步骤实际结果与计划不符，
以实际结果为准并在 [证据](w16-s7-p3-publish-dispatch-verification-evidence.md) 与
[交接](w16-s7-p3-publish-dispatch-verification-handoff.md) 中如实记录偏差，不回改计划掩盖。

---

## 9. 追加：R1～R4 独立验收返修轮计划（2026-11-14）

主对话独立验收结论为 `repair-required`：发布定向 3 文件 58 passed、全量门禁
216 文件 3181 passed + 1 skipped、索引/文档/差异检查、原七负向、补丁独立往返、
1966 视图与保护面均已复跑通过，主对话未改仓内文件；仅需 R1～R4 四项**材料返修**。
本轮在原执行对话、原工作树、原分支、原 HEAD 完成，不新建树/分支/对话/子代理，
不提交/合并/推送，不建协调锁，不新增产品发布探针，不裁决 PR-01/PR-02，
不要求用户重选旧项目只读方向（该方向已由 ADR-0078 / §11.3 固定）。

### 9.1 目标与固定现场

只修事实材料表述与校验器覆盖，不改产品代码/测试/夹具/冻结契约/ADR/旧矩阵，
不补写已验过的门禁结论。基准改为**管理验收 1966 文件快照**
（`acceptance-snapshot.json`）与 `acceptance-status.z`（63196 B / 1206 项 /
SHA `eb22e54378b958c93d6c2842c0508bf70077c0d99aec4d4360d5212f54211442`）；
`preimages/` 是七文件管理验收真前像。开工门以仓外
`repair-r1-r4/validators/repair-opening-gate.cjs` 逐文件核 1966 bytes/SHA、
状态原字节、索引（空 cached diff + stage SHA `70161ab9…`）、保护面
693 / 6678906 B / `e63840ce…`、black-gold、根协调锁，并把七文件真前像另存
`repair-r1-r4/preimages/`。**status 指纹只代表状态原字节，不代表内容指纹**，
内容另按 1966 逐文件 SHA 核对，二者分列记录。任何漂移停写并报差异，不覆盖。
不使用 `reset`/`clean`/`checkout`/`restore`/`stash`，不以 HEAD 重建继承成果。

### 9.2 架构取舍（先写清楚再动手）

1. **R1 保持解释未定**：权威原文只写「不得把未升级 v1 的发布、默认写入或旧资产删除
   实现为默认行为」，没有把「显式用户操作」排除在适用范围外，也没有给出判定口径。
   返修只还原「原文可证明的约束 + 真正未定的解释」，把「不违反」「政策未覆盖此情形」
   「不是显式用户操作」等提前下结论的措辞改为「现有权威不足以判定该情形的允许/禁止」。
   两种读法与候选方案可保留，但必须显式标注为**建议**、附条件与影响，且在有裁决前
   不写合规/违规/显式豁免。不开 ADR、不裁决政策、不向用户重问已定路线。
2. **R2 按实际路径分列锁轴**：`publish.ts:227-235` 把 `global.session` 传入
   `withWriteLock`；`skill-cli/lock.ts:114-125` 在 `permission.lock !== null` 时
   直接执行 `fn`，不取也不放；`project-io/lock.ts:286-291` 对匹配的自有 session
   返回该锁。故 C05 的 `runtimeLock` 必须分列「普通 process：创建并按模式释放」与
   「合法自有 session：复用、不创建/不改写/不释放、离开回调后仍保持」。
   产物/Git 语义不因此变成零写；`recordInputs` 在锁回调之外、产物已落盘之后。
   Studio 的 `global` 无 `session`（`state.ts:555`），保持既有 process 口径。
   仅代码观察，不冒称本轮 session 发布实跑。
3. **R3 精确分列测试与代码观察**：TM-03 是纯 `renderToStaticMarkup` + 纯状态机，
   `versionsCovered=[]`，无项目夹具、无版本维度、无真实点击；只 TM-01/02/04 有
   v1 项目。按钮「点击→确认框」归**代码观察层**（`PublishPanel.tsx:124-148`），
   不是测试断言。补齐前置检查链 `runCheck('publish')` → `client.ts:382` →
   `routes.ts:592-599` → `state.ts:452-484` → `commands/check.ts:113`（v2 走
   `:232-281 runBlockProjectCheck`）→ `precheckFromPayload`（`publish-state.ts:133-165`）
   → `canPublish`（`:67-74`）；v2 检查若产生 error 诊断或失败信封会禁用按钮，
   因此 DS-01 只能表述为**有条件事实**：仅当发布级前置检查通过且确实提交
   `POST /api/publish` 时，才会到 `runPublish` 才失败。真实 UI/服务端联动未验证。
4. **R4 独立预期集合**：原七负向真实有效但只让 `scope` 与 `entries` 互相对齐，
   对「联动替换假 ID」「联动整项删除并改统计」漏检。另名校验器把
   `scope.derivedSubBranches` 与 `entries` **分别**对齐一份与被测输入独立的、
   人工沿代码/证据复核固化的 21 个派生 ID 完整预期清单（不从待测 scope 派生），
   不要求通用 AST 或无限源码穷举。历史七项不追认成九项，旧脚本/输入/日志不覆盖。
5. **两套互斥回滚**：A 仅撤返修（基准 = 管理 1966 快照七文件真前像，只有实际改动
   的文件入 patch），B 撤整片（基准 = 原 1961 继承基线，两既有文件原前像 +
   五新增文件原本不存在）。两套都在真树只做 `git apply --reverse --check`，
   实际逆向/正向往返在新仓外 `core.autocrlf=false` 普通目录完成，旧原补丁/回执保留。

### 9.3 唯一仓内写域（恰 7 文件，与前片相同）

| # | 文件 | 本轮动作 |
| --- | --- | --- |
| 1 | `docs/dev/…-plan.md` | 本文：追加 §9 返修计划并自检 |
| 2 | `docs/dev/…-matrix.json` | R1（PA-03/PR-02/S27 结论依据）、R2（C05 及派生的锁轴与 lockFacts、MM 位置）、R3（TM-03/U-03/DS-01/S27-V2）、词表 lock 定义 |
| 3 | `docs/dev/…-evidence.md` | R1（§3 关键原文/PR-02）、R2（§5.4/§6 五轴与首写点）、R3（§4.2 前置链、§7 测试结论）、§9 追加本轮命令实录 |
| 4 | `docs/dev/…-handoff.md` | R1（§2.1/§3.1/§3.2 推荐方案去结论化）、R2（§2.2 锁轴摘要）、R3（§2/§4 DS-01/§5 测试）、§9 追加返修回执 |
| 5 | `docs/records/2026-11-13-…-工作树手记.md` | 追加 R1～R4 返修记录（不改文件名，沿用已索引的当日手记） |
| 6 | `docs/ROADMAP.md` | 若返修结论需同步，仅本片在 §2/§4.5 的原有文字最小改写；否则零改动 |
| 7 | `docs/README.md` | 仅官方索引 `--write-index` 重生成，幂等则零改动 |

`frontmatter sources` 仍按仓库根解析、正文链接按文档位置解析；本轮不新增
frontmatter 条目（避免引入仓外路径）。产品、测试、夹具、仓内脚本、依赖锁、
ADR、冻结契约、旧矩阵、覆盖表、兼容矩阵、S7P4 provenance、既有验收材料与
保护资产全部零改动；不写 `.workbuddy/memory`。仓外新脚本/回执/日志/补丁
一律放 `repair-r1-r4/`，旧记录原样保留。

### 9.4 原子步骤（严格顺序）

1. **开工门只读核验**（已完成）：`repair-opening-gate.cjs` 逐项比对 1966 快照，
   保存七文件真前像；首败日志单独保留（black-gold license 字段路径假设错误，
   修正为 `provenance.license.status` 后 EXIT 0）。
2. **追加本文并自检**（本步）：先完成 §9，自检通过后才编辑其余材料。
3. **R1 返修**：按 §9.2.1 逐处复核原文（`ADR-0078:41`、`data-model.md:398`），
   改 PA-03.constraintObject、S27.conclusionBasis、PR-02.openGap 与全片摘要；
   候选方案显式标「建议」且不写合规结论。
4. **R2 返修**：按 §9.2.2 复核三处锁代码，改 C05 主入口与 C05-V1/MM/GT 的
   `axes.runtimeLock` / `lockFacts` / `sideEffectAxes.runtimeLock` / 首写点，
   MM 的 `manifestMismatchFailure` 改指 `commands/publish.ts:468-470`；
   同步 evidence §5.4/§6 与 handoff §2.2。
5. **R3 返修**：按 §9.2.3 复核 TM-03 断言与前置检查链，改 TM-03.assertions、
   U-03.basis、evidence §4.2/§7、handoff §2/§4/§5、DS-01 与 S27-V2 的条件化，
   补齐前置链代码观察，保留联动未知。
6. **R4 复现与补齐**：先用现有 `verify-matrix.cjs` 复现两项联动坏输入
   （保留 `EXIT 0 / ok:true` 日志），再另名 `verify-branch-set.cjs` +
   独立预期清单 + 另名 runner（原 7 + 新 2 = 9 项 + 干净对照）。
7. **定稿与验证**（§9.5 串行）：全部文档先定稿，索引/门禁通过后才封补丁。
8. **两套互斥回滚重封**（§9.2.5）：A、B 各自真树预检 + 仓外实验仓往返。
9. **收尾复核**：对管理 1966 快照核零缺失/零意外新增/白名单外零漂移、
   HEAD/分支/索引/status 条目集不变、无协调锁；封存后零编辑。

### 9.5 验证命令（串行，逐项记录 EXIT 与首败）

```bash
# Node 24.11.1 目录前置 PATH（POSIX 风格 /e/...，不改机器配置）
export PATH=/e/software/develop/envs/nodejs-24.11.1:$PATH

# 新校验器干净对照 0 → 原 7 + 新增 2 项全部非零（另名 runner）
node repair-r1-r4/validators/verify-branch-set.cjs <matrix.json>
node repair-r1-r4/validators/run-negative-r1r4.cjs

# scoped 格式确认（*.md 由 prettier 忽略，仅 matrix.json 受管辖）
node node_modules/prettier/bin/prettier.cjs --check docs/dev/…-matrix.json

# 官方索引（唯一允许生成 docs/README.md 的方式）
node scripts/check-agent-docs.mjs --write-index
pnpm docs:check
git diff --check

# 全量门禁（本命令环境设 CODEBUDDY_SAFE_DELETE_ENABLED=0）
pnpm check
```

文档扫描与测试不并发；禁止全仓 `format --write`；定向产品测试本轮不强制额外
重跑（主对话已实跑 3 文件 58 passed，源码不改），全量按仓库必跑一次，
预期 216 文件 / 3181 passed + 1 skipped，以实际为准。不跑新增产品写探针、
真实发布/部署、E2E、桌面、视觉、打包、性能、字体/导出/生成任务或真实额度。

### 9.6 验收清单（交主对话复验，本片不自行宣布通过）

| # | 检查 | 判据 |
| --- | --- | --- |
| B1 | 开工门 | 1966 快照逐文件零漂移、状态原字节一致、索引/保护面/black-gold/无锁；真前像另存 |
| B2 | R1 | 无「不违反」「政策未覆盖」「不是显式用户操作」等提前结论；候选方案均标建议且保持未定 |
| B3 | R2 | C05 锁轴按 process / 自有 session 分列，首写点与「锁外」含义同步；Studio 保持 process；MM 位置正确 |
| B4 | R3 | 无「四份/三份全 v1」表述；TM-03 断言精确；前置检查链补齐；DS-01/S27-V2 条件化；联动未知保留 |
| B5 | R4 | 独立预期集合校验两项联动坏输入非零；原 7 + 新 2 全部非零、干净对照 0；历史记录不覆盖 |
| B6 | 写域 | 仍恰 7 文件；ROADMAP/README 按需最小同步且索引幂等；其余零改动 |
| B7 | 验证 | §9.5 串行命令全部 EXIT 0，实际计数与首败如实记录 |
| B8 | 保护面/收尾 | 693 / 6678906 B / `e63840ce…`；对 1966 快照零漂移；HEAD/分支/索引/status 条目集不变 |
| B9 | 两套回滚 | A/B 真树 `--reverse --check` 0；仓外实验仓逆向+正向逐 bytes/SHA 等终态；旧件保留 |
| B10 | 边界 | 不宣布验收通过/G01/S7/W16 关闭/生产放行；PR-01/PR-02 保持原归属 |

### 9.7 自检（写其他交付文件前完成）

- [x] 是否只在原树/原对话、七文件写域内返修 —— 是（§9.1、§9.3）。
- [x] 基准是否为管理 1966 快照与原 1961 继承基线，而非 HEAD 当前像 —— 是（§9.1、§9.2.5）。
- [x] R1 是否只还原原文约束与未定解释、候选标建议、不写合规结论 —— 是（§9.2.1）。
- [x] R2 是否按 process / 自有 session 分列且不改其他轴语义 —— 是（§9.2.2）。
- [x] R3 是否区分测试断言与代码观察、补齐前置链、收窄 DS-01 —— 是（§9.2.3）。
- [x] R4 预期集合是否独立于待测 scope 且有代码/证据来源 —— 是（§9.2.4）。
- [x] 历史七负向、旧脚本/输入/日志是否原样保留、不追认 —— 是（§9.2.4、§9.4.6）。
- [x] 两套回滚是否互斥、真树只预检、旧补丁保留 —— 是（§9.2.5、§9.4.8）。
- [x] 是否包含提交/合并/推送/HEAD 重建/新建树/协调锁/真实发布 —— 否（§9.1）。
- [x] status 指纹与内容指纹是否分列、frontmatter 是否不引仓外路径 —— 是（§9.1、§9.3）。
- [x] 验证顺序、切片、验收清单是否齐备 —— 是（§9.4～§9.6）。

返修轮自检结论：计划可交付，进入其余材料编辑。任何一步实际结果与本计划不符，
以实际为准并在 evidence / handoff 追加记录，不回改计划掩盖。

### 9.8 执行实录（2026-11-14，追加）

- 开工门 `repair-opening-gate.cjs`：首跑仅 `blackGold.licenseUnknown` 失败
  （license 实际在 `provenance.license.status` 而非顶层），保留首败日志并修正字段
  路径后复跑 `EXIT=0`；管理 1966 快照逐 bytes/SHA 零漂移、状态原字节
  63196 B / 1206 项一致，七文件真前像另存 `repair-r1-r4/preimages/`。
- matrix 由 `apply-matrix-repairs.cjs` 做 35 项带旧值断言的结构化修改
  （R1 8 / R2 19 / R3 8），格式化回写后 `prettier --check` 0、旧校验器
  `EXIT=0 / errorCount:0`，统计 / ID / 分类 / 证据层级均不变。
- md 由 `apply-md-repairs.cjs` 两批原子替换（批次 A 25 处、批次 B 5 处），
  每片段命中数恰 1 才统一回写，候选与回执落 `snapshot/` 与 `receipts/`。
  另修正 §9.2.2 一处行号 `state.ts:554` → `state.ts:555`。
- R4：旧校验器复现两项联动坏输入均 `EXIT=0`；新 `verify-branch-set.cjs`
  干净对照 `EXIT=0`，两项联动坏输入 `EXIT=1`；`run-negative-r1r4.cjs`
  9 项负向 9/9、干净对照新旧均 0。历史 7 项不追认。
- 实际验证顺序、各命令 EXIT 与计数、七文件终态差异、保护面与两套回滚回执，
  以 [证据](w16-s7-p3-publish-dispatch-verification-evidence.md) §8.1 / §9
  与 `repair-r1-r4/` 仓外回执为准；本节只记执行落点，不回改 §9.1～§9.7 计划。
