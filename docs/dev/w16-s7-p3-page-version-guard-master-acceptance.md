---
title: W16 S7 P3 页面保存版本防护主对话独立验收
summary: 主对话复跑完整门禁并核验两份矩阵的纯格式等价，验收 G02 残余保存防护；下一切片收口 G01 的项目设置与导航写入口，S7 与生产仍未放行
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-page-version-guard-plan.md
  - docs/dev/w16-s7-p3-page-version-guard-evidence.md
  - docs/dev/w16-s7-p3-page-version-guard-handoff.md
  - docs/records/2026-11-09-w16-s7-p3-page-version-guard-工作树手记.md
  - docs/dev/w16-s7-p3-inventory-master-acceptance.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - apps/studio/src/server/state.ts
  - tests/unit/studio/server/page-version-guard.test.ts
---

# W16 S7 P3 页面保存版本防护主对话独立验收

## 1. 结论与范围

2026-11-09，G02 残余保存防护及收尾返修通过主对话独立验收。v1 项目里既有 v2 页不能再经 Studio 保存绕过 block 草稿校验；锁内核对项目版本，拒绝先于写盘与保存成功副作用。真实 v2 保存与既有 block 校验保留。

验收源树 E:/project/code/Photography/w16-s7-p3-page-version-guard，分支 feat/w16-s7-p3-page-version-guard，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。管理收尾前实测 1,115 项 = 119 modified + 996 untracked，完整文件视图 1,889 文件。新增本验收记录后应为 1,116 项 = 119 modified + 997 untracked，完整视图 1,890 文件；ROADMAP 与索引的管理修改不新增路径。

本次只验收 G02 切片。G01 其他 v1 写面、G09 读取不对称、Q08 修复策略、兼容窗口和退场条件均未因此关闭。

## 2. 独立验证证据

| 检查 | 结果与证据边界 |
| --- | --- |
| 最终产品差异 | 对照继承树，state.ts 产品 hunk 与首次交付一致；当前为锁内拒绝非 v2 项目，不再在校验跳过后写盘。 |
| 最终测试勘误 | 同一补丁先拒后过确实复用一个 patch 变量，最终落盘断言引用同一标题；真实 HTTP 测试由完整单测门禁执行。 |
| pnpm check | 主对话独立复跑 EXIT 0；202 文件、2,986 passed + 1 skipped；类型、lint、依赖与格式环节均通过。保留 3 条继承 lint warning。 |
| pnpm docs:check | 主对话独立复跑 EXIT 0，10 条规则全绿。 |
| git diff --check | 主对话独立复跑 EXIT 0。 |
| 定向 5 文件 30 项 | 上次主对话独立复跑 30/30；本次执行线程最终日志仍为 30/30，主对话最终全量门禁包含这些用例，不将不同入口计数相加。 |
| 失败类型 | v1 页拒写为 precondition/invalid-state；坏 JSON 当前用例在锁外先失败为 internal/stage=http；锁内抛错的 env/io-error 只有代码路径依据。 |
| 保存副作用 | 文件字节与 revision 是实跑断言；不调用 recordSaved/onFilesWritten 为代码路径依据，未将其写成额外观测。 |

本次独立完整门禁日志位于仓外 C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-guard-acceptance-20261109-LVXwGo/check-independent.log。收尾之前的红测和格式失败日志仍保留，不因最终通过删除或覆盖。

## 3. 两份历史矩阵格式与继承

主对话用继承来源文件独立核验 JSON 深比较、忽略字符串外空白的 token 序列与全部 64 位摘要序列；二者数据均完全相同。更改的是文件排版，旧文件 SHA 是历史时点，不再宣称文件字节未变。

| 文件 | 当前 SHA-256 | 内嵌摘要数 | canonical JSON SHA-256 |
| --- | --- | --- | --- |
| compatibility-matrix.json | 02981946f4c7acec2ad5c73284f722567beb4616e3e6ffbbf066de0f45d2d52b | 4 | 15ad353f8713a5c26cb839f258c05d4f391bfd9caf3470af14b07ab3d8b4edea |
| provenance-audit-matrix.json | db49cb6f296729a887332a2de5d0fc725dcb262657bfeb837403c70d7cd242f5 | 1467 | 309d93fac4ebe0397d90454f2353d13b53ef43f0606255ec13da429b795b5ccf |

相对 1,884 文件开工视图，缺失 0、意外差异 0；预期差异为 state.ts、save.test.ts、ROADMAP、README 与两份矩阵。新增恰为一个测试文件和四份交付文档。管理收尾另新增本验收记录，仅修改 ROADMAP 与机械索引。

693 保护文件、6,678,906 字节的聚合为 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9，逐文件不变。black-gold 保持 quarantined、license unknown、0 blocks / 0 compositions / 0 fonts；package.json 与 pnpm-lock.yaml 的既有摘要未变。

## 4. 下一切片

下一工作树为 E:/project/code/Photography/w16-s7-p3-project-write-guard，分支 feat/w16-s7-p3-project-write-guard，从同一 HEAD 创建并完整带入已验收未提交交付。创建成功、路径/分支/HEAD/继承核验以仓外 bootstrap 回执为准；不自动新建执行对话。

本切片只收口 G01 中 POST /api/save 的 kind=project 写面：v1 项目设置、导航、其他项目字段或空补丁均拒写。版本判断在现有产品写锁内、任何项目或导航镜像落盘之前完成；真实 v2 项目的设置保存、导航镜像与原有校验仍应成立。

不把门加在所有 save 请求前，从而误改 work/page/collection 的后续切片；不改变迁移、产品锁、原子写、诊断定义、v2 编辑范围或混合版本修复策略。项目文档这一入口关闭后，G01 仍有其余写面，不能宣布整项目只读完成。依据 D-227 的既定只读方向实现，不重开兼容窗口政策，也不隐式升版。

## 5. 管理增量与回滚

本次管理写域仅为本验收记录、ROADMAP 的验收及下一切片状态、README 机械索引。仓外保留管理前全部文件 SHA、路径状态与两份文档前像。精确回滚时先核当前终态，只删除本新增记录并反向本次 ROADMAP hunk，再重建索引，不使用 reset/clean/checkout/restore 或 HEAD 整文件覆盖。

主对话未使用子代理，未修改产品代码或测试，未运行 E2E、视觉、桌面、打包或性能测量，未安装依赖；未提交、合并或推送。开发工作树协调锁继续禁用，产品级并发与事务保护保持有效。

**G02 切片已独立验收；S7 未整体完成，W16 未终验，生产未放行。**
