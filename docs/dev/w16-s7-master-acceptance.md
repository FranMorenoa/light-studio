---
title: W16 S7 工程终验最小闭环主对话独立验收
summary: 独立复核 S7 工程最小闭环并复跑关键门禁；只验收工程切片，不宣布 S7 整体完成或生产放行
status: living
updated: 2026-11-07
sources:
  - docs/dev/w16-s7-strong-evidence.md
  - docs/dev/w16-s7-acceptance-matrix.json
  - docs/dev/w16-s7-file-delta.json
  - docs/dev/w16-s7-strong-execution-plan.md
  - docs/dev/w16-s7-cost-execution-plan.md
  - docs/dev/w16-s7-cost-matrix.json
  - docs/dev/w16-s7-cost-evidence.md
  - docs/dev/w16-s7-cost-handoff.md
  - docs/dev/w16-s7-b02-verification-plan.md
  - docs/dev/w16-s7-b02-evidence.md
  - docs/dev/w16-s7-b02-handoff.md
  - docs/dev/w16-s7-watch-test-repair-plan.md
  - docs/dev/w16-s7-watch-test-repair-evidence.md
  - docs/records/2026-11-07-w16-s7-perf.md
  - docs/records/2026-11-07-w16-s7-desktop.md
---

# W16 S7 工程终验最小闭环主对话独立验收

## 裁定

**通过 S7 工程终验最小闭环强模型切片验收**，允许后续在明确工作树路径后开展仅测试与证据扩展的 S7 性价比切片。本裁定不表示 S7 全链路验收与退旧完成，不代表 W16 终验、生产准入、默认切换或发布放行。

## 基线与产物核验

- 工作树 `E:/project/code/Photography/w16-s7-acceptance`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，仍为 detached；本次未提交、合并、推送或改动业务实现。
- 16 项强模型增量中，15 个普通文件的终态 SHA 与 `w16-s7-file-delta.json` 匹配；该清单自身 SHA `22c474e549180993b9047e2e547adbac1ba4c01c95ee8a7ba5300f1d1359627c` 与仓库外 rollback manifest 一致。原 S7 回滚补丁 SHA 匹配，且在主对话文档更新前 `git apply --reverse --check` 通过；本次更新 ROADMAP、ARCHITECTURE 与 README 索引后，原补丁直接反向检查会在这三份文档冲突。若需回滚，须先精确撤销本次验收文档增量并重生成 README，再检查原补丁；本轮未执行任何回滚。
- 独立核验矩阵为 101 项：85 adapted、16 rejected（15 `html-reference`、1 `selector-global`）；12 项 cross-check 全部通过。生产准入仍为 0/101；人工源稿视觉 99 项未执行、2 项为既有抽样复用。
- 四棵保护树为 693/693 路径与 SHA 一致，聚合摘要 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`；正式 black-gold 仍为 quarantined、0 blocks / 0 compositions / 0 fonts。锁文件、TypeScript 版本与依赖边界未变。

## 独立复跑

日志保存在仓库外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-master-accept-20261107/`；入口重叠，不跨行相加。

| 命令 | 退出码 | 结果 |
| --- | ---: | --- |
| `pnpm check` | 0 | 200 文件，2950 通过、1 跳过；3 条既有 Studio warning、0 error |
| `pnpm docs:check` | 0 | 10 条规则通过 |
| `pnpm fixtures:verify` | 0 | 8 通过、1 跳过 |
| `git diff --check` | 0 | 通过 |
| `pnpm perf:measure` | 0 | 2 文件、8 项通过 |
| 迁移恢复 E2E | 0 | 1 项通过，临时迁移流程完成 |
| S6 成本 E2E / 视觉 | 0 / 0 | 4 / 2 项通过 |
| S6 编辑器 E2E / 视觉 | 0 / 0 | 2 项 / 1 场景通过 |
| S5 构建 E2E / 运行视觉 | 0 / 0 | 12 / 6 项通过 |
| `pnpm test:desktop` | 0 | 桌面壳 8 项通过 |
| 打包冒烟 | 0 | 指向版本化目录后通过；匿名健康检查 401、带令牌 200、界面 200 |

打包未由主对话重建；已有三件产物的大小与 SHA-256 均逐项匹配 `manifest.json`，签名状态均为 `NotSigned`。首次未设置 `PSB_SMOKE_DIR` 的冒烟尝试按脚本默认路径找不到版本化产物；设置为 `apps/desktop/release/0.0.0-ef29e08/win-unpacked` 后重跑通过。该次失败属于调用路径未配置，不是应用启动失败。

主对话重新测得 B-02 为 **1.962 秒/张**（三跑 1.962 / 1.673 / 1.969 秒）；此前记录的 1.884 秒与 1.94 秒分别保留为其对应运行的历史结果。该机器不是 `performance.md` 的基准机，且多轮方差未归因；本结果不作为稳定性能或发布判定，也未改变阈值。路线图只将最新观测更新为 1.962 秒，并保留未归因说明。

## 未放行边界与下一步

- S7 总项继续未勾选：P3（兼容窗口与 legacy 退场）、P4（官方组合名单）、来源/许可、字体与字形闭包、人工源稿视觉、生产准入、安装器实跑、SmartScreen 与人工开窗视觉仍未闭环。
- S7 性价比测试与证据扩展已于 2026-11-08 通过主对话独立验收：核对新增 6 文件、8 个既有文件的逐路径增量；测试、E2E、视觉、桌面、性能、fixtures、文档门禁与失败记录均按原始日志复核。阶段中的全量 `pnpm check` 曾因继承的 `watch.test.ts:97` flaky 失败，不回写成成本阶段全绿；该缺陷已在后续返修中修复，并由最终态全量 `pnpm check` 201 文件、2979 通过、1 跳过覆盖验证。
- B-02 波动核验文档已通过独立证据审阅：五轮退出码、原始 JSON 与日志一致，统计值可复算；但输入字节未固定、轮后快照缺失、配置与时间变化混杂，且没有合规基准机。因此只验收证据记录质量，**不判 B-02 达标或超预算，不作性能放行**。
- watch 自写抑制、原子写 EPERM 与资源闭包测试清理返修已通过主对话独立复核；S7 总项仍未勾选。
- 下一轮为 P3/P4 决策正式化：按站长已确认的方向准备 ADR 与受影响契约，P3 暂保留旧版只读和显式升级，兼容窗口明确前不退役；P4 在来源、许可和资产审核完成前不发布官方组合名单。不得据此扩大生产准入或删除旧入口。
- 本次验收只新增/更新验收和进度文档；未提交、合并、推送。验收会话自有 `.lock` 在文档及门禁复核后释放。
