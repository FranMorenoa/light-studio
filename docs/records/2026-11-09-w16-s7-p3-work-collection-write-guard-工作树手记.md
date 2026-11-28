---
title: W16 S7 P3 作品与合集保存防护工作树手记
summary: 记录 G01 中 kind=work / kind=collection 写面的锁内版本门、红绿证据、迁移取舍与保护面复核；明确其余 G01 写面、G09/Q08 与兼容窗口仍开放，本片待主对话独立验收
status: active
updated: 2026-11-09
sources:
  - AGENTS.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-plan.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-evidence.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-handoff.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
---

# 2026-11-09 W16 S7 P3 作品与合集保存防护 工作树手记

## 1. 本轮干了什么

关闭盘点矩阵 G01 的 `kind=work` / `kind=collection` 保存子集（ADR-0078 / D-227）：`apps/studio/src/server/state.ts` 新增 `v2WriteGateFailure` helper，`applyEntityPatch` work 分支（ULID 检查后、读实体前）与 `applyCollectionPatch`（读表前）各插一道锁内版本门；v1 项目下全部补丁（含空补丁）`precondition/invalid-state` 拒写，path 用实际受保护实体路径。page / project 分支与锁、读写器、schema、路由零改动。

红测在旧实现上 **6 failed / 5 passed（exit 1）**，实现后同一条命令 **11 passed（exit 0）**；受影响既有测试迁移（save 5 例、content 8 例、collection-tree 10 例 + 新增 1 例 v1 创建合法性、watch 1 例、project-write-guard 探针 1 例）；定向 `tests/unit/studio/server` 29 文件 266 例全绿；全量 `pnpm check` **204 文件 3006 passed + 1 skipped**（基线 203/2994，增量 +11 新文件例 +1 collection-tree 新例）；保护面 693 文件 / 6,678,906 B / 聚合 `e63840ce…` 复算一致；两份历史矩阵、registry、lockfile、HEAD 未漂移。

## 2. 关键取舍（写下来省下轮重推）

1. **门放分支最前而非 schema 后**：与 project-write-guard 片同款——v1 下合法/空/非法补丁一律同一个 invalid-state，行为确定；v2 下逐字节不变。代价是 v1 下 schema 失败被门遮蔽（这些校验由迁移到 v2 的既有用例继续证明）。
2. **ULID 形状检查在门之前**：路径安全优先级不变，且拒绝 path 需要合法 id 构造。
3. **不回改 page / project 分支**：两处已验收的内联门保持原样，宁留三处形态不一致也不碰已验收路径；helper 只服务 work/collection 两处。
4. **v1 成功用例迁 v2 夹具**（save/content/collection-tree），不全局升 typical——同文件里 v1 专属用例（G01 project 门、G02、合法 v1 page、创建/删除路由）必须留在 v1 实例上。
5. **v2 下创建路由不可用是现状**：`createCollectionInsideLock` 走 v1 容错读取（`loadLayersTolerant`），v2 项目下建合集失败——顺序交换用例因此改为「换父提级 + 相邻交换」纯 save 路径。这是 G01 其余写面的又一佐证，本轮不顺手收口，已写进交接 §6。
6. **未来版本的实际拒绝来自锁层**（`resolveWritePermission` → `blockedBy: version`），不是本片门——测试断言观察形状，门的 `!ok` 分支是纵深防御；「绕过锁层直抵门」在现有实现不可达，不构造假用例。

## 3. 首败与归因（全部非产品失败）

1. lint：content.test.ts 迁移后 `workFile` 无主——删 helper。
2. prettier：新测试文件格式——单文件 `--write`。
3. 红测的「负向对照」在红阶段失败：revision 探针收到 3（前两个红测的意外 v1 写入各计一次）——红测连带，绿测下拒绝不计数回落 1，符合设计。

## 4. 需要谁拍板 / 仍开放

- 本片结论只限 work/collection 保存子集，待主对话独立验收；不自行宣布主对话通过。
- G01 其余写面（内容创建/删除、导入、页面生命周期、v2 下创建路由适配）、G09 混合版本读取、Q08 修复策略、Q01/Q03～Q08 未决项与兼容窗口继续开放。
- v2 下 collection 创建不可用是否要在后续切片处理（走 v2 容错读取或显式拒），建议主对话排期时裁决；本轮只记录。

## 5. 回滚入口

仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-work-collection-write-guard-preimage-20261109/`：8 文件前像 + SHA 清单 + 仅含本轮 hunk 的 `rollback.patch`（先 `git apply --reverse --check`）。新增 5 文件直接删除后 `--write-index` 重生成 README。禁止 reset/clean/checkout/restore。
