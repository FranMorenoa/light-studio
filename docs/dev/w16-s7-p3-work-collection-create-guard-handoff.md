---
title: W16 S7 P3「作品与合集创建只读防护」交接
summary: 交付范围、写域与逐文件职责、验证结果、真实/受控边界、继承白名单、保护面、回滚与开放项
status: draft
date: 2026-11-10
---

# W16 S7 P3「作品与合集创建只读防护」交接

## 1. 本片关闭了什么

只关闭盘点矩阵 G01 的两路 v1 创建写面：`POST /api/content/work` 与
`POST /api/content/collection`。两路 InsideLock 的**首个业务步骤**接既有局部
版本门 `contentWriteVersionGate`（按这次锁内读盘的当前 `project.json` 判版本），
v1 项目（或读不出有效文档）一律 `precondition / invalid-state` 拒写且全树零
副作用（ADR-0078 / D-227，data-model.md §11.3-5/6）。创建作品拒绝 path 用
`project.json`（新 id 尚未生成），合集创建用 `content/collections.json`。

**不宣布**：G01 全面关闭、S7/W16 完成、生产放行。真实 v2 创建仍被既有锁层
默认用途（supported=1）拒绝，Q03 不裁决。

## 2. 逐文件职责（本片全部写域）

| 文件 | 职责 |
| --- | --- |
| `apps/studio/src/server/content.ts` | 唯一产品改动：两处创建门（首个业务步骤，先于 v1-only loader）+ 门注释一句最小同步 |
| `tests/unit/studio/server/work-collection-create-guard.test.ts` | 新增：真实 HTTP 守卫（零产品 mock），24 用例（返修 R1 增非法 cover 一例）——v1 两路拒写七形、非法 cover 门先拒、空目录三例、usage 优先级、root 未 open、坏 JSON、未来版本、真实 v2、两路锁链三步 |
| `tests/unit/studio/server/work-collection-create-algorithm.test.ts` | 新增：双层受控创建算法回归（替身锁 + v1-only loader 版本适配），12 用例——作品五条 + 合集五条 + v1 对照锚两条 |
| `tests/unit/studio/server/content-write.test.ts` | 迁移：work 创建 5 业务用例移出（入受控），路由 usage 用例与 GET 页面读链路保留；文件头注释同步；4 个未用素材常量清理 |
| `tests/unit/studio/server/collection-write.test.ts` | 迁移：collection 创建 3 业务用例移出（入受控），name usage 与 delete confirm 保留；文件头注释同步；未用常量清理 |
| `tests/unit/studio/server/collection-tree.test.ts` | 迁移：连续创建用例移出（入受控）；随之清理只服务该用例的孤儿 v1 实例装配；头尾注释最小同步 |
| `tests/unit/studio/server/work-collection-delete-guard.test.ts` | 授权替换：仅两条 HTTP 创建数据准备（159/227 行附近）改直写合法对象（作品文件 / collections.json 追加）；删除请求、快照、manifest、空目录、计数与 path 断言逐条保持 |
| `docs/dev/w16-s7-p3-work-collection-create-guard-{plan,evidence,handoff}.md` | 计划 / 证据 / 交接 |
| `docs/records/2026-11-10-w16-s7-p3-work-collection-create-guard-工作树手记.md` | 手记 |
| `docs/ROADMAP.md` | §2 增一段本片交付、§4.5 S7 行尾最小接续句；措辞「已交付待主对话独立验收」 |
| `docs/README.md` | 仅 `node scripts/check-agent-docs.mjs --write-index` 机械重生成（+121 行索引） |

`helpers.ts` 零改动；`packages/*`（含 skill-cli 生产 loader）零改动；路由、
schema、原子写、事务、回收区、state.ts / import.ts 既有守卫零改动。

## 3. 验证与结果（真实命令与 EXIT）

显式 Node 入口 `E:/software/develop/envs/nodejs-24.11.1/node.exe`；pnpm 走
corepack pnpm.js。全部日志在仓外
`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/logs/`：

| 步骤 | 命令 | EXIT | 例数 |
| --- | --- | --- | --- |
| 红测（旧实现） | vitest run work-collection-create-guard.test.ts | 1 | 13 failed / 10 passed |
| 绿测（实现后同命令） | 同上 | 0 | 23 passed |
| 受控算法 | vitest run work-collection-create-algorithm.test.ts | 0 | 12 passed（run1 首败 1 条为本测试计数口径缺陷，已修，日志保留） |
| 六文件定向 | 两新文件 + 三迁移文件 + delete-guard | 0 | 102 passed |
| server 目录 | vitest run tests/unit/studio/server | 0 | 37 文件 358 passed |
| `pnpm check` | 类型 + lint（含包边界）+ 格式 + 单测 | 0 | 212 文件 3098 passed + 1 skipped |
| `--write-index` | node scripts/check-agent-docs.mjs --write-index | 0 | 规则 1–10 |
| `pnpm docs:check` | 文档门禁 | 0 | 10 规则 |
| `git diff --check` | 空白差异 | 0 | 无输出 |

**验收返修轮（2026-11-10，R1/R2/R3，同树追加，原红绿历史不改写）**：

| 步骤 | 命令 | EXIT | 例数 |
| --- | --- | --- | --- |
| 守卫单文件（含 R1 新例） | vitest run work-collection-create-guard.test.ts | 0 | **24 passed**（23→24，新例为独立新增，不属于原 23 条同命令红绿） |
| 六文件定向 | 同上组合 | 0 | **103 passed** |
| server 目录 | vitest run tests/unit/studio/server | 0 | **37 文件 359 passed** |
| `pnpm check`（文档定稿后复跑） | 同上 | 0 | **212 文件 3099 passed + 1 skipped** |

计数对账（返修后）：3072 − 9（移出）+ 24（守卫）+ 12（受控）= **3099**；文件
仍 210 + 2 = 212。本片涉及文件无 it.each。交付轮红绿同命令：守卫
13 failed/10 passed → 23 passed（历史，不因 R1 改写）；R1 新例在当前树直接
新增运行，未切回旧实现重跑红线。

## 4. 证据边界（真实 / 双层受控 / 代码依据分列；返修 R2 收窄口径）

- **真实 HTTP（零 mock）**：v1 两路拒写信封与 path、非法 cover 门先拒
  （不回 cover-not-in-members）、空目录三路径不被创建、预置 manifest 字节
  保持、counts 不增长、**信封未返回 `value.id`**（HTTP 层没有 `newId` 调用
  计数或通知事件观测，未直接监听通知）、坏 JSON `env/io-error`、未来版本与
  真实 v2 锁层拒绝（`precondition` 恰 `{reason:'invalid-state'}` 无 path）、
  两路锁链三步（locked → 释放后新门带 path → 升 v2 同请求仍拒）、usage /
  root 未 open 优先级；
- **双层受控（仅算法文件，两层替身）**：`withWriteLock` 放行锁层 +
  `loadLayersTolerant` 版本适配（动态真实读盘 + 预备阶段真实 v1 项目元数据）；
  门、业务校验、schema、newId/now、原子写、通知全部真实；v1 对照锚**直接
  证明 idCalls/written 收集器与 loader 替身零调用**（受控运行证据）；不证明
  真实 HTTP / 真实 v2 创建可达；不裁决 Q03；不改生产 loader；
- **代码依据**：门先于 `newId` / `onFilesWritten`（content.ts 门为 InsideLock
  首个业务步骤）；受控锚 loader 替身零调用为门先于 loader 的运行时证据；
  OS 级读盘故障未模拟；通知顺序无直接事件观测。

## 5. 继承视图与保护面

- 开工实测：1928 文件逐文件 bytes/SHA 与回执 0 缺失 0 漂移 0 多余；1161 项
  状态计数一致；HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`；
- 收尾复核：全树差异仅本片写域（§2 清单 7 改 + 6 新增）；保护面四树
  693 文件 / 6,678,906 字节 / 聚合 `e63840ce…add9` 开工收尾两次复算一致；
  `black-gold` family.json、兼容矩阵、provenance 矩阵、package.json、
  pnpm-lock.yaml SHA 全程不变（`pnpm install --frozen-lockfile` 装后字节
  逐字不变，零新增依赖）。

## 6. 回滚（仓外材料与预检）

- **前像路径勘误（验收返修 R3，2026-11-10）**：切片七份前像实际在
  `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-guard-exec/preimg/`
  （全量 SHA 见 `preimages-receipt.json`）；本文与旧回执原写 `…/preimages`
  系引用错误，该目录不存在——旧回执按验收要求保留不覆盖，前像未移动/
  重命名；返修轮前像另存 `…/repair-preimg/`（回执
  `repair-preimages-receipt.json`）；
- **切片完整最终补丁**（返修后另名重封）：
  `w16-s7-p3-work-collection-create-guard-rollback-final.patch`——以切片开工
  继承原貌（preimg 七文件 + 6 新文件不存在）为前像、当前最终树为后像生成，
  覆盖原 7 改 + 6 新范围内最终实际变化（含本次返修 hunk）；真实
  `git apply --reverse --check` 全量 EXIT 0 后交付；仓外副本
  `core.autocrlf=false` 实际逆向并核对原字节恢复/新增移除；旧
  `rollback.patch`（172,801 字节，仅交付轮）保留不覆盖，其逆向后需重跑
  `--write-index` 的说明以旧回执为准；
- **仅撤返修补丁**（独立选择）：`w16-s7-p3-create-guard-repair.patch`——只撤
  R1/R2/R3（返修前像七文件 → 返修后最终树），与完整最终补丁**互不串用**：
  先撤返修会改变完整补丁的目标基线，两者不可先后串接；
- 新回执（两补丁 SHA/bytes/生成时间/真实前像路径/预检与最终源文件视图）在
  仓外 `rollback-receipt-final.json`；仓内文档不嵌自身 SHA；若文档最后再
  编辑，重生成并复检；
- 撤销选择：逆向完整最终补丁一步回到继承原貌；或先撤管理收口再按需选其一。
  禁止 `git reset` / `git clean` / `git checkout --` / `git restore` 或 HEAD
  整文件覆盖，不得损害继承交付。

## 7. 仍开放（本片不代拍）

- G01 全面复核（作品/合集创建两路已收口，其余写面与整体复核开放）；
- G09/Q08（v2 页 schema 分派与兼容读取）、Q03（真实 v2 写权限裁决）；
- Q01 兼容窗口与退场条件（ADR-0078 发布阻断项）；
- P4 来源/许可/资产审核与官方组合名单；B-02 性能波动复核；
- S7 总项、W16 终验与生产放行均不由本片宣布。

## 8. 主对话独立验收与管理收口（2026-11-10）

本片两路及R1/R2/R3已通过主对话独立复验：六文件103 passed，pnpm check为212文件3099 passed+1 skipped，docs10条和diff均EXIT 0；产品、算法、迁移测试、删除守卫与固定保护面保持。见[主对话验收](w16-s7-p3-work-collection-create-guard-master-acceptance.md)。此结论只覆盖本片，不宣布G01全面关闭或生产放行。

§6所列两份执行补丁对应管理编辑前的执行终态，原回执按历史保留。当前管理最终树优先用 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-create-r123-acceptance-20261110-KcLHtT/accepted-full-rollback.patch` 一次撤完整创建片及管理；或用同目录management-rollback.patch只撤管理，回到执行终态后按需选择§6原补丁之一，不能串用两个完整/返修补丁。最终预检和仓外原字节恢复证明见同目录management-rollback-receipt.json。

下一工作树仅进行G01全入口事实复核，保留Q03、G09/Q08和兼容窗口待决，不改历史矩阵、产品/测试或权限。用户手动开执行对话；完整继承核验回执与提示词由主对话另行提供。

