---
title: W16 S7 强模型工程终验执行计划
summary: 在 S6 继承基线上做工程终验最小闭环：101 矩阵重数、真实链路、迁移恢复、G-12 计量、桌面资源闭包；不做生产切换与退旧
status: living
updated: 2026-11-07
sources:
  - docs/dev/w16-s7-strong-prompt.md
  - docs/dev/w16-s7-inheritance.json
  - docs/dev/w16-s6-master-acceptance.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/dev/w16-block-page-style-design.md
  - docs/specs/performance.md
---

# W16 S7 强模型工程终验执行计划

> **历史任务，保留已执行范围与证据。** 不按下列顺序启动首发开发或扩大旧迁移；首发现行顺序读[任务书](w16-first-release-stage-brief.md)，格式裁决读 [ADR-0081](../adr/0081-w16-first-release-single-project-format.md)。

## 0. 开工核验回执（2026-11-07，只读完成）

- 工作树 `E:/project/code/Photography/w16-s7-acceptance`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，detached；不建分支、不提交。
- 继承基线：`docs/dev/w16-s7-inheritance.json` 1839 路径全部在场，逐文件 SHA-256 仅 `docs/README.md` 一处差异（主对话索引准备增量，提示词明示不计业务实现）；其余 1838/1838 一致。
- 保护树：四前缀提取 693/693 路径与逐文件 SHA 一致；聚合摘要按「路径排序后逐文件 SHA-256 十六进制串直接拼接再 SHA-256」复算 = `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`，匹配。
- `pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` 匹配；TypeScript 6.0.3；black-gold `family.json` SHA `cc5d0e81…3a6f6` 匹配，`provenance.status=quarantined`，0 blocks / 0 compositions / 0 fonts。
- 本树 `.lock` 开工前不存在；已以 `wx` 原子创建，keeper 为后台常驻 node（pid 33044，createdAt 2026-11-07T01:54:08.184Z，`process.kill(pid,0)` 存活核验通过）；会话 `w16-s7-strong-20261107-exec`。中断保留锁；收尾只释放自己的锁。
- 101 名单重数（`w16-s3-batch-matrix.json` 逐条计数）：101 = 85 `adapted` + 16 `adaptation-rejected`；拒收原因 15 `html-reference` + 1 `selector-global`（fp-new-15），与提示词一致。
- 已读：AGENTS.md、ROADMAP §2/§4.5、specs/README §3/§4、实施计划 S7、设计文档 I/J/K/L、S6 主对话验收全文。

## 1. 目标与不做的事

**目标**：交付提示词三-1～三-6 的工程终验最小闭环，全部结论建立在真实命令产物上；最终状态「待主对话独立验收」。

**明确不做**（授权外）：生产默认切换、生产准入/发布、官方组合上架（P4）、旧视觉运行资源删除与 legacy 退场（P3）、改 101 名单、动四棵保护树、执行 12 份原脚本、下载字体、新增/升级依赖、消耗生成额度、提交/推送。原字体缺失的视觉等价结论一律记 blocked，不用系统字体冒充。

## 2. 架构取舍

1. **复用优先**：机制证明复用 `batch-adapt-101`/`block-registry`/`multi-variant-catalog` 等既有单测与 S5 构建 harness、S3 配对 harness（`tests/visual/block-pairing.spec.ts`）、S6 编辑器 E2E；本轮只补「名单重数 + 缺口红测 + 真实复跑」，不重建 harness。
2. **矩阵是生成物不是手抄**：`w16-s7-acceptance-matrix.json` 由脚本从 S3 矩阵 + 继承 JSON + 磁盘适配稿 SHA 重算生成，逐项带 source/draft/adapted 引用与四维状态（mechanism / reviewBuild / productionAdmission / humanVisual）；复用证据与新增证据分列字段，不相加。
3. **红测先行**：迁移恢复与桌面闭包先写断言现状契约的测试；只有真实红测指向的缺陷才做最小修复，修复文件逐个在本计划 §3 登记。预期大部分为绿（S1/S5/S6 已覆盖主干），缺口在：恢复后新编辑保护、恢复指纹/项目身份组合断言、过高版本拒写边界、桌面生产资源定位的打包侧断言。
4. **性能不新增命令**：G-12 走 `pnpm perf:measure`（`scripts/measure.vitest.config.mjs` include `tests/perf/**/*.test.ts`，新增样本文件自动被既有入口捞起）；板块按页资源/请求计量放 `tests/perf/block-resources.test.ts`，由同一入口执行；浏览器侧请求数复用既有 E2E 断言。测试字体结果只证机制。
5. **桌面分层记录**：开发壳（`pnpm test:desktop` 实跑）、打包产物资源闭包（`pnpm package` 后静态核对 + 打包壳 smoke，本机可执行则执行）、安装器/SmartScreen（人工，notExecuted）。发现旧用户名/绝对路径/MCP/密钥只登记迁移待办。

## 3. 准确文件边界

### 3.1 新增（测试与证据）

| 文件 | 职责 |
| --- | --- |
| `docs/dev/w16-s7-strong-execution-plan.md` | 本计划 |
| `docs/dev/w16-s7-acceptance-matrix.json` | 101 项重数矩阵（生成物，附生成脚本摘要于 evidence） |
| `docs/dev/w16-s7-strong-evidence.md` | 命令/退出码/数量/首败/阻断归属/写域交接 |
| `docs/dev/w16-s7-file-delta.json` | 本轮逐文件前像/终态 SHA 与回滚清单 |
| `docs/records/2026-11-07-w16-s7-工作树手记.md` | AGENTS §8 手记（边界阻断与待拍板） |
| `tests/unit/project-io/migration-recovery.test.ts` | v1 只读字节不变、显式 v2 升级、故障注入恢复、恢复指纹/项目身份、恢复后新编辑保护、地址/正文/章节链接/原图闭包、过高版本拒写（先核对 migration.test.ts/page-compat.test.ts 既有覆盖，只补缺口，不重复计数） |
| `tests/unit/compose/failed-build-preserves-dist.test.ts` | 失败构建保留旧合法 dist（若既有 compose 测试已覆盖则并入引用、不新建） |
| `tests/e2e/block-migration-recovery.spec.ts` | 真实 CLI/服务升级故障注入与恢复 E2E（实施计划 S7 指定路径） |
| `tests/unit/desktop/resource-closure.test.ts` | electron-builder extraResources 覆盖、生产模式资源定位（PSB_PRODUCTION_STYLE_FAMILIES/模板/UI/内核）、本地族/字体/预览保存路径、无机器绑定残留扫描 |
| `tests/unit/templates/legacy-catalog.test.ts` | 现状断言：旧模板 legacy 保留可读、16 拒收项不进任何成功输入（registry/resolve/compose 入口）、正式族 0/0/0 quarantined |
| `tests/perf/block-resources.test.ts` | 多实例页按页 CSS/字体/请求计量样本（测试字体，机制证明；生产字体项 blocked） |

### 3.2 修改（文档与登记）

`docs/ROADMAP.md` §2/§4.5、`docs/ARCHITECTURE.md` §13（新增轮次条，设计无变化则只记执行）、`docs/README.md`（既有生成入口 `--write-index`）、`docs/dev/testing.md` 不改（冻结）。

| 文件 | 改动 | 理由 |
| --- | --- | --- |
| `scripts/measure.vitest.config.mjs` | 增加 `fileParallelism: false` | `tests/perf` 现有两个样本文件（`measure.test.ts` + 新增 `block-resources.test.ts`），并发会互相抢 CPU 污染 B-01/B-02/B-03 原始数值；入口与命令不变 |

### 3.3 条件性最小修复（仅当红测直接指向，实施前在本节补登记行号）

候选范围：`packages/project-io/src/migration.ts` 及恢复/写协议装配、`packages/compose/src` 构建失败保护、`packages/templates/src` registry/resolve 拒收隔离、`apps/desktop/src/services.ts` 资源定位、`apps/studio/src/server` 现有装配。**未发生红测则零改动**。冻结语义/接口/诊断/依赖变化一律先停下交用户裁决（ADR→D→契约顺序），不自行修改。

### 3.4 禁写

四棵保护树 693 文件、`pnpm-lock.yaml`、`package.json` 依赖面、`.agents/skills/**`（除非红测指向且走既有生成器 `scripts/gen-skills.mjs` + 版本摘要）、其它工作树、源 S6/W14 树。

## 4. 原子步骤

1. ✅ 开工核验（§0）；取锁。
2. 写本计划并自检（§9）。
3. **矩阵**：写生成脚本（外部暂存目录执行，输出落 `docs/dev/w16-s7-acceptance-matrix.json`）：逐条核对 101 的 sourcePath/draftPath/adaptedPath 在场与 SHA（adapted 85 对磁盘重算；rejected 16 确认无 adapted 成功产物）；挂既有证据引用（S3 矩阵、S5 构建证据、batch-adapt-101 单测）；四维状态初始化。
4. **机制与链路复跑**（真实执行，日志落外部暂存目录 `C:/Users/fzp/AppData/Local/Temp/w16-s7-strong-20261107/`）：
   - 定向单测：`pnpm exec vitest run tests/unit/templates/batch-adapt-101.test.ts tests/unit/templates/block-registry.test.ts tests/unit/templates/multi-variant-catalog.test.ts tests/unit/project-io/migration.test.ts tests/unit/project-io/page-compat.test.ts`
   - 六组浏览器回归串行，`PSB_TEST_PORT_BASE=4820`（提示词六-清单原样）；S5 visual 另设 `PSB_VISUAL_SCOPE=block-runtime` 并在该组结束后清除。
   - 根 visual 配对/组合入口按现有配置真实跑；原字体缺失的源稿等价结论记 blocked。
5. **迁移恢复**：先写 §3.1 新单测/E2E → 定向跑（保留首败日志）→ 红则最小修复（§3.3 登记）→ 复跑至绿；过高版本拒写与失败构建保 dist 必须有真实断言。
6. **性能**：`pnpm perf:measure` 全量（B-01～B-04 + 新 block-resources 样本）；记录平台/样本/方法/原始数值；库原始体积（S2 已档 2,045,289B CSS 等）与按页资源/请求/桌面资源分列；生产字体缺失项明示 blocked。
7. **桌面**：`pnpm test:desktop`；新 resource-closure 单测定向跑；`pnpm package`（本机工程验证，产物未签名）→ 静态核对 win-unpacked 资源闭包（style-families/templates/ui/kernel 在场、family.json SHA 一致）→ 打包壳 smoke 若入口支持则跑；安装器/SmartScreen 记 notExecuted（人工）。扫描机器绑定残留只登记。
8. **收口**：矩阵终态回填 → evidence/手记/file-delta → ROADMAP/ARCHITECTURE/README 索引 → `pnpm check`、`pnpm docs:check`、`pnpm fixtures:verify`、`git diff --check` → 回滚补丁 `git apply --reverse --check`（不执行回滚）→ 保护树/lockfile/TS 终核 → 释放锁、核 keeper 退出。

## 5. 测试命令（唯一入口白名单）

```bash
pnpm exec vitest run <准确文件…>        # 定向；不用 pnpm test -- <文件>
pnpm check                              # 终验必跑
pnpm docs:check                         # 文档更新后重跑
pnpm fixtures:verify
git diff --check
PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.block-editor-cost.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:visual -c playwright.block-editor-cost.visual.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.block-editor.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:visual -c playwright.block-editor.visual.config.ts
PSB_TEST_PORT_BASE=4820 pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts
PSB_TEST_PORT_BASE=4820 PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts   # 结束后清除 PSB_VISUAL_SCOPE
pnpm test:desktop
pnpm perf:measure
pnpm package                            # 桌面打包工程验证（未签名，不发布）
```

新增 E2E/visual 文件挂入既有配置（`playwright.config.ts` / 根 visual 配置）的 include 面，不新增命令入口；视觉阈值/设备/基线不改，新基线仅可能出现在全新场景且逐张人工核对后保存原始证据。

## 6. 逻辑提交切片（本轮不实际提交，仅供主对话汇流参考）

1. `test(w16): S7 资产矩阵重数与迁移恢复/桌面闭包红测补齐`（tests/* 新增 + 条件性最小修复）
2. `test(perf): 板块按页资源计量样本并入既有 perf 入口`
3. `docs(w16): S7 工程终验证据、手记与进度登记`（docs/dev、docs/records、ROADMAP、ARCHITECTURE、README 索引）

## 7. 回滚方案

- 本轮全部写入先记 `w16-s7-file-delta.json`：继承文件修改前像 SHA（取自继承 JSON 或开工实时 SHA）、终态 SHA；新增文件列全路径。
- 收尾生成净差异补丁（新增文件用 /dev/null），`git apply --reverse --check` 验证可反向；**不实际回滚**。
- 主对话若需回滚：先核 HEAD 与补丁 SHA、manifest 终态 SHA → 取锁 → `git apply --reverse` → 核前像与保护树 → 门禁 → 释放锁。不得以 HEAD 整文件覆盖继承成果（S0～S6 未提交交付不在 HEAD 里）。
- 文档增量与测试增量分片可独立反向；保护树与 lockfile 本轮零写入，无需回滚面。

## 8. 阻断与决策门（不替用户裁决）

| 项 | 归属 | 本轮处置 |
| --- | --- | --- |
| P3 旧项目发布/兼容窗口、legacy 退场 | 用户 | 不动旧入口，只断言现状 |
| P4 官方组合名单 | 用户 | 不上架 |
| 来源许可/原字体/字形闭包 | 资产验收 | 视觉等价与生产字体计量记 blocked |
| 人工源稿视觉/组合美感 | 站长 | notExecuted，不用自动绿替代 |
| 生产准入/发布/默认切换 | 发布验收 | 不做 |
| 安装器/SmartScreen 人工 | 人工验收 | notExecuted |
| 新发现冻结语义问题 | 用户裁决 | 停下整理选项，ADR→D→契约顺序 |

## 9. 计划自检

- [x] 目标、取舍、逐文件边界、原子步骤、命令、提交切片、回滚、验收表（§10）齐备。
- [x] 新增文件全部在允许写域；条件修复先登记后动手；保护树/依赖/名单零写入。
- [x] 复用与新增证据分列，数量重数不相加；未执行项如实 notExecuted/blocked。
- [x] 不新增性能命令、不放宽阈值、不改视觉基线过关。
- [x] 锁已取得且 keeper 存活；收尾释放流程明确。

## 10. 逐项验收表（交卷时回填实测）

| # | 交付 | 判据 | 状态 |
| --- | --- | --- | --- |
| 1 | 101 矩阵重数 | 101=85+16（15 html-reference/1 selector-global），逐项引用原档/适配/构建证据，四维状态分列 | 待执行 |
| 2 | 工程最小终验 | 真实构建/读取/组合编辑/换序/双实例/重绑/长中文/换图/1-3-18/桌面手机预览/无JS/零远程 全有真实日志 | 待执行 |
| 3 | 迁移恢复 | v1 字节不变、v2 显式升级、故障注入恢复、指纹/身份、恢复后编辑保护、闭包、过高版本拒写、失败保 dist | 待执行 |
| 4 | G-12 计量 | 四预算原始数值+平台/样本/方法；库/按页/请求/桌面分列；字体缺失 blocked | 待执行 |
| 5 | 桌面闭包 | 复制/打包/生产定位/族字体预览路径验证；开发壳/打包/人工分列 | 待执行 |
| 6 | 稳定入口与文档 | 门禁四条全跑、ROADMAP/ARCHITECTURE/索引更新、写域交接、回滚补丁反向检查 | 待执行 |
