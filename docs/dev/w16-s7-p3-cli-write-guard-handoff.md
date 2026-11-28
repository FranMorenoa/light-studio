---
title: W16 S7 P3「CLI 源文件写入口只读防护」交接
summary: 交主对话复验的 W03/W04 边界、两对同源红绿、27 例受控迁移、计数对账、精确回滚与开放项
status: draft
date: 2026-11-12
---

# W16 S7 P3「CLI 源文件写入口只读防护」交接

工作树 `w16-s7-p3-cli-write-guard`，分支 `feat/w16-s7-p3-cli-write-guard`，
HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，**未提交、未合并、未推送**。
本片只交卷，等待主对话独立验收；不宣布 G01 / S7 / W16 关闭或生产放行。

## 1. 交什么

- 政策实现：G01 审计矩阵 W03（`psb content` 六动作十一分支）与 W04（`psb link set` 四 mode）
  共 **7 动作 / 15 写子分支**，在合法 v1 项目上全部 `precondition / invalid-state` 拒写，
  `path: project.json`、退出码 2，且三层零副作用。详见
  [证据](w16-s7-p3-cli-write-guard-evidence.md) 与 [计划](w16-s7-p3-cli-write-guard-plan.md)。
- 产品只改 3 文件、5 个 `withWriteLock` 回调首步接共享门 `cliSourceWriteGate`；
  门读锁内当前盘面 `readProjectDocument`，不缓存、不提前到取锁前、不改 `locked` 优先级。
- 新增真实入口守卫 50 例（零产品模块 mock）+ 受控算法 31 例（四类局部替身）；
  `content-commands.test.ts` 16 例、`link-set.test.ts` 11 例写动作用例迁出，
  业务断言逐条保留；`lock-matrix.test.ts` 4 处只算夹具准备调整。
- 新增 plan / evidence / handoff / 工作树手记四份文档；`ROADMAP.md` 只动 §2 一段与
  §4.5 末句；`docs/README.md` 只由官方索引脚本生成。
- 仓外证据目录 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-cli-write-guard-work-20261112/`
  含全部首败日志、红绿冻结与回执、前像、实现副本、保护面脚本与回滚补丁 / 回执。

## 2. 验收建议口径

| 项 | 建议复跑 | 预期 |
| --- | --- | --- |
| 真实入口 | `vitest run tests/unit/skill-cli/cli-source-write-guard.test.ts --reporter=verbose` | 50 passed |
| 受控算法 | `vitest run tests/unit/skill-cli/cli-source-write-algorithm.test.ts --reporter=verbose` | 31 passed |
| 迁移 + 锁矩阵 | 三文件定向组合 | 34 passed（13 + 1 + 20） |
| CLI 目录 | `vitest run tests/unit/skill-cli` | 24 文件 / 285 passed |
| 全量门禁 | `CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm check` | 216 文件 / 3181 passed + 1 skipped |
| 文档 / 差异 | `node scripts/check-agent-docs.mjs --write-index`、`pnpm docs:check`、`git diff --check` | 全 EXIT 0 |

`PATH` 前置须用 MSYS 形式 `/e/software/develop/envs/nodejs-24.11.1:$PATH`；
`CODEBUDDY_SAFE_DELETE_ENABLED=0` 只关本机宿主 safe-delete shim 对产品 `.lock` 释放的
turn 阈值干预，不改产品。开工基线首跑 EXIT 1 的日志保留，不得抄成基线通过。

**红绿复验建议**：仓外 `red-command.txt` 是冻结命令；把三份产品文件临时换回
`preimages/` 前像（红态三文件 SHA 必须等于前像）跑出 29 failed / 21 passed，
再恢复 `implementation/` 副本跑出 50 passed。终态权威对是
`red-final2.log` / `green-final2.log`（测试源 `76e2137a…`）；
第一对 `red-final.log` / `green-final.log`（`0882eac0…`）是风格修复前的各自同源对，
两对**不拼接、不互相冒用**。

## 3. 已定事实与裁定

1. W03/W04 是既有 v1 只读政策的**实现偏差**，不是待重裁的豁免；`check/build` 不构成
   content / link 写入豁免，豁免只能走新 ADR。本片零裁决、零规格改动。
2. 合法 v2 与未来版本仍由上游 `versionGate(supported = 1)` 拒为 `version / 6`；
   真实 v2 CLI 写权限**未开放**，受控算法测试不构成反证。
3. 门位置固定在锁内回调首个业务步骤；删除两动作的 `isBlockProject` v2 引用预检查、
   hide / restore 的锁外 page 检查、link 取锁前 `versionGate` 全部保持原顺序。
4. `link set --nav` 受控正向仍会经产品既有 v1-only `writeProject` 落回
   `schemaVersion: 1`；用例显式断言、仅记录旧算法行为，不批准 v2 降版、不改生产写手。
5. 主对话独立复跑两组迁移测试 `27 failed / 14 passed` 与本地逐例映射
   （16 + 11 = 27；41 − 27 = 14）完全对账；`lock-matrix` 4 例属连锁，不算迁移用例。
6. 计数对账 3127 + 50 + 31 − 27 = 3181，214 + 2 = 216 文件，skipped 恒为 1。

## 4. 开放项（本片不动）

- P-A（v1 发布默认行为）、Q03（v2 权限与导入）、G09 / Q08（混合版本读取与修复策略）、
  Q01（兼容窗口与退场）、P4（来源 / 许可 / 生产准入）、B-02（性能基准机）。
- 主对话交接回执中的其余未决；G01 整体仍不可收口，S7 总项仍未勾选，
  W16 未终验，生产未放行。
- 未运行 E2E / 桌面 / 视觉 / 构建打包 / 性能 / 字体下载 / 导出发布 / 生成任务；
  未消耗真实额度；未起独立 OS 进程验证退出码；未做并发竞态实测；
  未对真实锁层在 v2 盘面上做直接实测（该层为静态代码依据）。

## 5. 回滚

- 仓外 `preimages/` 保存 8 份既有文件真前像与 SHA，`preimages-receipt.json` 声明
  6 份新增文件无前像；`implementation/` 保存产品三文件实现副本。
- 精确回滚补丁从**真实继承前像**生成，仅含本片文件：
  真树 `git apply --reverse --check` 预检；仓外 `core.autocrlf=false` 普通副本实际逆向
  逐字节恢复前像并移除新增；正向重放与最终态逐字节一致；回执含完整路径 / bytes /
  SHA / 生成时间 / EXIT / 最终源视图，**仓内不嵌自身 SHA**。
- 全部文档与索引定稿后才封存；封存后任何编辑另名重封，旧补丁 / 回执 / 日志不覆盖。
- 写域外 `.workbuddy/memory/2026-11-12.md` 已按「先仓外备份并记录 SHA」处置：
  `cp -p` 备份 + `mv` 原件到仓外 + 三份 SHA 实测相等，未删除 / 未覆盖 / 未改写，
  可恢复且不计入精确回滚补丁（`out-of-scope-workbuddy-memory/disposition-receipt.json`）。

## 6. 约束声明

本执行对话未提交、未合并、未推送、未新建工作树 / 分支 / 聊天、未调用子代理、
未新增依赖、未运行禁用任务、未覆盖继承成果；1948 文件完整继承视图与
693 文件 / 6678906 B / `e63840ce…` 保护面按计划 §9.2 开工与收尾各复核一次。
