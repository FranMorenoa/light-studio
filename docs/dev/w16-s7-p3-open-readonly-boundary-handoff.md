---
title: W16 S7 P3「G14 打开 / 状态 / 迁移计划只读边界」执行交接（含验收返修 R1–R3）
summary: 复跑命令与环境、13 例逐例索引、五轴与政策边界、八文件写域、仓外材料索引、未决归属与交回主对话事项；R1 逐入口基线、R2 problems 键存在、R3 助手独立基线均已落地并复跑，零产品改动，Q08 与恢复策略保持未决，仅交候选
status: draft
date: 2026-11-15
sources:
  - docs/dev/w16-s7-p3-open-readonly-boundary-plan.md
  - docs/dev/w16-s7-p3-open-readonly-boundary-evidence.md
  - tests/unit/project-io/open-readonly-boundary.test.ts
  - tests/unit/studio/server/open-readonly-boundary.test.ts
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-mixed-version-boundary-master-acceptance.md
  - docs/dev/w16-s7-p3-mixed-version-boundary-handoff.md
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/migration.ts
  - packages/project-io/src/migration.ts
---

# W16 S7 P3「G14 打开 / 状态 / 迁移计划只读边界」执行交接

本片只把 G14 缺的**文件元数据 / 目录 / 事务现场**保护补成当前实现回归证据，零产品源码修改，不做恢复
策略、隐式升级、风格族接入或生产准入。**仅交候选**，交回主对话独立验收；不自行宣布验收通过，不关闭
G14 / G09 整体 / G01 / S7 / W16，不作生产放行。

本版为**主对话验收返修后**版本：R1（L4 / L5 / L6 逐入口基线）、R2（state 的 `problems` 键存在）、
R3（L7 / S6 助手自证独立基线）均已落地，业务断言与用例数未变。

## 1. 固定现场

| 项 | 值 |
| --- | --- |
| 工作树 | `E:/project/code/Photography/w16-s7-p3-open-readonly-boundary` |
| 分支 | `feat/w16-s7-p3-open-readonly-boundary` |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0`（未提交，暂存空） |
| 继承权威 | `inherited-manifest.json` 2000 文件；`inherited-status.z` 65371 B / 1240 项 / SHA-256 `25c16c75…` |
| 返修基准 | 交卷候选冻结视图 2006 文件 / 聚合 `1bd588eb…`，`--verify` 三表全空；八文件返修前真前像存 `preimages-repair/`（8/8 自校验） |
| 依赖 | 已离线 frozen 安装，48 个 `@psb/*` 链接 realpath 全在本树，**不重装** |

## 2. 复跑命令与环境

```bash
export PATH="/e/software/develop/envs/nodejs-24.11.1:$PATH"   # 必须 POSIX 形式
export CODEBUDDY_SAFE_DELETE_ENABLED=0
export PATHEXT='.COM;.EXE;.BAT;.CMD'
cd /e/project/code/Photography/w16-s7-p3-open-readonly-boundary
PNPM="node /e/software/develop/envs/nodejs/node_modules/corepack/dist/pnpm.js"

# ① 两新增定向（预期 2 文件 / 13 passed）
$PNPM exec vitest run \
  tests/unit/project-io/open-readonly-boundary.test.ts \
  tests/unit/studio/server/open-readonly-boundary.test.ts --reporter=verbose

# ② 原定六文件组合，不得替换（预期 6 文件 / 32 passed = 7+6+4+2+2+11）
$PNPM exec vitest run \
  tests/unit/project-io/open-readonly-boundary.test.ts \
  tests/unit/studio/server/open-readonly-boundary.test.ts \
  tests/unit/project-io/migration.test.ts \
  tests/unit/studio/server/migration.test.ts \
  tests/unit/studio/server/tolerant-state.test.ts \
  tests/unit/studio/server/mixed-version-boundary.test.ts --reporter=verbose

# ③ G09 库层 R1 防线单列（预期 1 文件 / 9 passed）
$PNPM exec vitest run tests/unit/project-io/mixed-version-boundary.test.ts --reporter=verbose

# ④ 仅本片文件，禁止全仓 format --write
$PNPM exec prettier --check \
  tests/unit/project-io/open-readonly-boundary.test.ts \
  tests/unit/studio/server/open-readonly-boundary.test.ts \
  docs/dev/w16-s7-p3-open-readonly-boundary-plan.md

# ⑤ 全量门禁（预期 226 文件 / 3261 passed + 1 skipped，lint 3 warnings）
$PNPM check

# ⑥ 单测结束后串行（禁止与 tests/.tmp 清理或文档扫描并行）
node scripts/check-agent-docs.mjs --write-index
$PNPM docs:check
git diff --check
```

环境实测：Node `v24.11.1`、pnpm `12.14.0`。`PATH` 写成 `E:/software/...` **不生效**（会回落到托管
Node 22 并报 `ERR_PNPM_BAD_RUNTIME_VERSION`），必须用 `/e/software/...`。

## 3. 逐例索引

库层 `tests/unit/project-io/open-readonly-boundary.test.ts`（7 例，真实 `@psb/project-io`）：

| 例 | 覆盖 | 一句话 |
| --- | --- | --- |
| L1 | A 干净 v1 读取 | `kind='v1'`、`rawText` 与磁盘字节相等；五轴零变化（含根 mtime） |
| L2 | A 干净 v1 计划 | `planned`、`from/to`、`summary` 四计数、`requiresLegacyStyleFamilyReview=true`；不断言两次 UUID 相等 |
| L3 | A 合法 v2 计划 | 真实 writer + reader 复核后 `already-v2`、无 `plan` 键 |
| L4 | A 拒绝盘面 | `project.schema_too_new`（`found:3, supported:2`）；**read 与 plan 各自「基线→调用→立即比较」**，plan 原样返回同一失败 |
| L5 | E 存量现场 | `.txn` / `migrations` 哨兵（明示非合法事务）**在每个入口后**都 bytes / mtime / 目录集合全等，`.lock` 不出现 |
| L6 | F Git 轴 | 真实 `init/config/add/commit` 后 **read / plan 分别**比较 `HEAD` / status 原字节 / index 与源快照 |
| L7 | G 助手自证 | 六项结构差分 + 文件 / 目录 / 根三层「仅 mtime 改变」；每项独立基线，差异恰为目标项 |

Studio `tests/unit/studio/server/open-readonly-boundary.test.ts`（6 例，真实 `createStudioServer` + 回环 HTTP）：

| 例 | 覆盖 | 一句话 |
| --- | --- | --- |
| S1 | B 典型 v1 三段 | open（键集合不含 `problems`）→ state（**`problems` 键存在且为 `[]`**）→ plan（`planned` + `planId`）各自独立取证 |
| S2 | B 合法 v2 三段 | open `schemaVersion=2`、`counts.pages=1`；state `problems` 键存在且 `[]`；plan `already-v2` 无 `planId` |
| S3 | B 拒绝盘面 | `schemaVersion:3` → HTTP 200 / `ok=false` / `errorKind='diagnostics'`；显式排除 `schema`/`precondition`/`env` |
| S4 | E 存量现场 | open→state→plan 三步后哨兵原样、无新增子项、`.lock` 不出现、未隐式 recover |
| S5 | F Git 轴 | 三步后 `HEAD` / status 原字节 / `ls-files -s` 全等 |
| S6 | G 助手自证 | 同 L7 口径，另记一次 Studio 未 freeze 场景 mtime 自然推进实测与限制 |

计数：业务 11 + 助手 2 = 13；助手例单独 `describe`，与业务例分列，不混入覆盖结论。

## 4. 证据边界

- 五轴：source（路径集合 / `kind` / `bytes` / 文件与目录 `mtimeMs`，含根）、artifact（`migrations` /
  `exports` / `dist` / `.trash` / `.txn` 不存在或原样）、Git（有真实基线才断言 `HEAD` / status / index）、
  runtime-lock（`.lock` 前后不存在；`.studio/session.json` 落在基线内）、traces（HTTP 响应即输出，不称
  「无痕迹」；未订阅 SSE，watcher 事件流未观察）。
- **逐入口基线**：一个用例内有两个入口时，第二个入口重新取自己的基线，不复用第一个入口的基线；
  禁止用「两个入口结束后的一次比较」冒充逐入口证据。
- **信封口径**：`state()` 一定返回 `problems`（`loaded.value.issues`），必须显式断言键存在且为 `[]`，
  禁止 `problems ?? []`；`open()` 返回 `layersPayload`，一定不含 `problems`，作为独立反例断言保留。
- **助手自证**：每项「恢复现场 → 重新取基线 → 单一变异」，并断言 `diffTrees` 差异恰为目标项；结构轴
  用 `{mtime:false}` 的结构视图，mtime 轴用完整视图——文件系统操作必然改写父目录 mtime，属 mtime 轴。
- `mtimeMs` **精确相等**，不加容差、不 `Math.round`；不纳入 `atime` / `ctime` / `birthtime`；不用 `sleep`
  猜时钟，助手自证用显式 `utimes`。库层 setup 把文件时间固定到 2020-01-01 后读回实际值作基线；目录
  `utimes` 被拒时记限制，仍按实际值比较。
- Studio 侧**不 freeze**：watcher 会把逐文件 `utimes` 放大成事件风暴，反过来干扰同批并发的既有 Studio
  测试（首败实测见证据 §5.2）。每例结束立即停服。S6 的 mtime 自然推进实测
  （`1794755390892.3481 → 1794755390893.3481`，`advanced=true`）只是单点观测，不写成普适保证。
- 合法 v2 一律由真实 `writeProjectV2` / `writeFrontMatter` 写入并经真实 reader 复核，禁止改数字冒充。
- 零产品模块 mock（无 `vi.mock` / `vi.fn` / `spyOn`），未新增运行时依赖。

## 5. 八文件写域

| # | 文件 | 动作 |
| --- | --- | --- |
| 1 | `tests/unit/project-io/open-readonly-boundary.test.ts` | 新增 |
| 2 | `tests/unit/studio/server/open-readonly-boundary.test.ts` | 新增 |
| 3 | `docs/dev/w16-s7-p3-open-readonly-boundary-plan.md` | 新增 |
| 4 | `docs/dev/w16-s7-p3-open-readonly-boundary-evidence.md` | 新增 |
| 5 | `docs/dev/w16-s7-p3-open-readonly-boundary-handoff.md` | 新增 |
| 6 | `docs/records/2026-11-15-w16-s7-p3-open-readonly-boundary-工作树手记.md` | 新增 |
| 7 | `docs/ROADMAP.md` | §2 一段 + §4.5 S7 项末一句 |
| 8 | `docs/README.md` | 仅官方 `--write-index` |

其余零写：产品源码、既有测试 / helpers / fixtures、仓内脚本、依赖与锁、ADR / 冻结规格 / `ARCHITECTURE.md`、
旧矩阵、保护资产、registry、`.workbuddy/memory`。未建新树 / 分支，未 `reset` / `clean` / `checkout` /
`restore` / `stash`，未创建或触碰开发协调锁。

## 6. 仓外材料索引

根目录 `C:/Users/fzp/AppData/Local/Temp/w16-g14-open-readonly-boundary-20261115/`（另名，旧管理包与上一片
R1 材料原样保留）：

| 子目录 | 内容 |
| --- | --- |
| `preimages/docs/` | `ROADMAP.md` / `README.md` 开工真前像（含 bytes / SHA 回执 `g14-bootstrap.json`） |
| `preimages-repair/` | 八文件「返修前」真前像（管理验收前像，回执 `g14-repair-preimages.json`，8/8 自校验） |
| `receipts/` | 开工闸门、计划自检、测试静态自检、返修计划 / 静态自检、终态审计、冻结与往返回执（JSON） |
| `logs/` | 环境、定向、组合、G09 单列、prettier、`pnpm check`（含首败原日志）、docs 串行、返修与封存日志 |
| `scripts/` | 闸门 / 计划自检 / 静态自检 / 返修自检 / 终态审计 / 补丁往返脚本 |
| `patches/` | A（撤返修，基准 2006）与 B（撤整片，基准 2000）互斥补丁，旧件另名 |
| `snapshots/` | 终态冻结基线清单 |
| `replica/` | 仓外 `core.autocrlf=false` 普通草稿仓与双向往返产物 |

## 7. 未决归属与交回事项

1. **Q08 混合版本修复策略与诊断归属（主对话 / 产品 / 架构）**：仍无政策许可。本片不实现隐式升级 /
   降版 / 修复入口，不新增诊断 code，不把 `diagnostics` 信封解释成已修复；S3 只记录当前拒绝形态。
2. **恢复（recover）语义（产品 / 架构）**：L5 / S4 只证明读取与计划不隐式 recover 存量现场，哨兵明示
   非合法事务；合法事务的 recover 语义、`.txn` 与冻结规格 `migrations/<id>/preimage` 的偏差（G05）不在本片。
3. **G14 / G09 整体 / G01 / S7 / W16 的关闭与生产放行（主对话）**：本片只交候选；请独立复跑三条单测
   命令与 `pnpm check`，复核八文件写域、2000 继承视图、693 保护面与 A/B 互斥补丁往返后再定。
4. **首败性质判定（主对话可复核）**：证据 §5.2 的两类首败已分别归因——G14 首版四条为既有测试 setup 的
   环境性失败；返修阶段唯一首败是自检脚本取块缺陷（4 项误判，修正后 38/38）。若复跑仍出现同类
   `UNKNOWN` / 子进程异常退出，请按环境问题另案处理，不要据此改写产品结论。
5. Q01 / Q03～Q07、PR-01 / PR-02、P4、B-02 保持原归属；P3 兼容窗口与退场条件仍待裁决。

## 8. 交回主对话的最小复验清单

1. 三条单测命令：13 / 32 / 9，逐文件计数与 §3 一致。
2. `pnpm check`：226 文件 / 3261 passed + 1 skipped，lint 3 warnings（不写成 0）。
3. `docs:check` 10 规则与 `git diff --check` EXIT 0；`docs/README.md` 由官方索引生成且幂等。
4. 八文件写域之外零改动；2000 继承视图白名单外零漂移；693 保护文件聚合不变；48 链接与包锁一致。
5. R1 / R2 / R3 逐项：L4 / L5 / L6 的逐入口基线与立即比较、S1 / S2 的 `problems` 键存在断言、
   L7 / S6 的独立基线与「差异恰为目标项」——可直接读源码或跑 `scripts/g14-repair-static-check.mjs`（38 项）。
6. 互斥补丁：真树仅 `git apply --reverse --check`；仓外草稿仓双向往返三表全空；A（撤返修，基准 2006）
   与 B（撤整片，基准 2000）互斥且各自基准正确。

**仅交候选，不宣布验收通过，不关闭任何切片，不放行生产。**
