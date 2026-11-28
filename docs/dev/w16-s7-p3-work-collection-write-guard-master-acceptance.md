---
title: W16 S7 P3 作品与合集保存防护主对话独立验收
summary: 主对话复跑完整门禁并核验 work 与 collection 锁内拒写及 v2 行为，只验收 G01 两个保存子集；下一切片收口 v1 普通页面保存，S7 与生产仍未放行
status: living
updated: 2026-11-10
sources:
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-plan.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-evidence.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-handoff.md
  - docs/dev/w16-s7-p3-project-write-guard-master-acceptance.md
  - apps/studio/src/server/state.ts
  - tests/unit/studio/server/work-collection-write-guard.test.ts
  - tests/unit/studio/server/collection-tree.test.ts
  - tests/unit/studio/server/watch.test.ts
---

# W16 S7 P3 作品与合集保存防护主对话独立验收

## 1. 结论与基线

2026-11-10，G01 中 POST /api/save 的 kind=work 与 kind=collection 保存子集通过主对话独立验收。产品差异限 state.ts：新增 v2WriteGateFailure，并分别在 applyEntityPatch 的 work 分支、applyCollectionPatch 中调用。版本判定读取锁内当前 project.json，拒绝先于读实体/读表、写盘与 recordSaved；page/project 分支、产品锁、读写器、schema 与路由保持本轮开工状态。

源树 E:/project/code/Photography/w16-s7-p3-work-collection-write-guard，分支 feat/w16-s7-p3-work-collection-write-guard，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。交卷态实测 1,130 项 = 122 modified + 1,008 untracked、完整视图 1,901 文件。本次管理收尾仅新增本记录、修改 ROADMAP 两处状态及机械索引；收尾应为 1,131 项 = 122 modified + 1,009 untracked、1,902 文件。

本次不验收 G01 全部写面。v1 普通页面保存当前仍可成功，除内容创建/删除、导入和页面生命周期外，它也是明确剩余入口；下一切片先收口这一保存缺口。G09/Q08、兼容窗口及退场条件、P4 材料与生产准入继续开放。S7 未整体完成，W16 未终验，生产未放行。

## 2. 主对话独立验证

| 检查 | 结果与证据边界 |
| --- | --- |
| 产品逐 hunk 核验 | 对照上一已验收树，变化仅为私有 helper 与 work/collection 两个调用点；没有扩大到全部 save 或修改既有 page/project 产品行为。 |
| pnpm check | 主对话独立执行 CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm check，EXIT 0，204 文件、3,006 passed + 1 skipped；类型、lint、依赖和格式环节均通过，保留 3 条继承 UI warning。 |
| pnpm docs:check | 主对话独立复跑 EXIT 0，规则 1～10 全绿。 |
| git diff --check | 主对话独立复跑 EXIT 0，无输出。 |
| 红绿与迁移历史 | 检查执行阶段原始日志：红测 6 failed / 5 passed，新实现 11 passed；迁移前 23 failed / 38 passed，迁移后六文件 73 passed；Studio 定向 29 文件 266 passed。主对话本轮没有重新运行旧产品红线，不把历史日志写成当轮复现。 |
| 回滚预检 | 仓外 rollback.patch 经主对话 git apply --reverse --check 实际退出 0，仅预检、未应用。 |

仓外证据目录 C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-work-collection-acceptance-20261110-HpmgKU，包含 check-independent.log、docs-independent.log、diff-independent.log、执行阶段原始日志副本、回滚预检与完整开工 SHA 视图。主对话本轮三道门禁首次均退出 0，没有安装依赖。

safe-delete 环境变量仅作用于独立测试子进程；系统配置、产品删除保护、测试断言与门禁规则未修改。原执行阶段红线、lint 无主 helper 和格式失败继续留档；预期红测是旧实现缺门的回归证据，不能概括成整个过程没有失败。

## 3. 行为与覆盖边界

实跑断言覆盖 v1 work 标题/正文/空补丁、collection 改名/换父/排序/workIds/空补丁的拒绝，project.json、目标与兄弟作品、collections.json、相关页面五个文件原始字节不变，revision 合法保存探针从 1 开始。真实 v2 作品正文替换、字段合并、省略正文保留、合集树操作与既有 usage/schema/invalid-parent/parent-cycle/locked 行为继续通过。

锁内位置由 save → withWriteLock → applyPatch → 分支的代码链支持；外部显式升 v2 后同补丁由拒转成功证明不依赖 open 缓存，不能单独证明锁内竞态时序。recordSaved/onFilesWritten 的不触发由返回位置支持，未单独观测成功事件。坏 JSON 当前经锁外读取落入 internal/stage=http；未来版本测试观察到的是既有锁层拦截，未虚构 helper 的独立可达故障注入。

保存正向用例按场景迁到 v2 项目文档夹具，typical 默认和读/生命周期场景保留。watch 自写抑制只替换一个场景的隔离夹具，观测、定时和断言保留；产品 watch 与确定性回归未改。collection-tree 将创建与保存交换拆成两个实例：v2 测保存换父与顺序，v1 保留创建和删除。不能把使用 v2 项目文档、沿用既有实体的夹具称为混合版本读取或修复政策已定。

## 4. 继承与保护面

相对上一轮 1,896 文件视图，恰有 8 个白名单既有文件变化、5 个新增文件，缺失和意外差异均为 0。新增 modified 恰为 content.test.ts 与 collection-tree.test.ts；其余写域早已处于继承变更。两份历史矩阵、package.json、pnpm-lock.yaml 与 HEAD 不变。

四棵保护树 693 文件 / 6,678,906 字节，逐文件 SHA 与上一验收清单一致；按路径排序拼接文件摘要后重算聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。black-gold 的 provenance.status=quarantined、license unknown、0 blocks / 0 compositions / 0 fonts 不变。

## 5. 下一切片

准备 E:/project/code/Photography/w16-s7-p3-page-save-readonly-guard，分支 feat/w16-s7-p3-page-save-readonly-guard，同 HEAD 完整继承已验收未提交交付。创建成功与复制完整性以仓外 worktree-bootstrap-verification.json 为准，用户手动新开执行对话。

范围只限 kind=page 的 v1 项目保存拒写，包括普通 legacy 页与既有 v2 页，不删除读取入口、不隐式升版。版本判断仍在产品写锁内、任何落盘前；尽量保留现有 ULID/body/schema 校验优先级与 G02 block 校验。不要提升为所有路由的统一拦截，也不改变 v2 项目下既有页形状分派或 G09/Q08 的混合版本政策。

需迁移 save.test.ts 的合法普通页/正文/modules 保存场景，并调整 page-version-guard、project-write-guard、work-collection-write-guard 中依赖合法 v1 page 的 revision 探针：先记录拒绝，再在隔离夹具中显式准备 v2 项目、同服务合法保存验证 revision=1，不能删除零增长断言。真实 v2 block 保存和既有 schema 拒收对照保留。内容创建/删除、导入、页面生命周期、v2 合集创建适配继续留到后续切片。

## 6. 管理增量与回滚

主对话仅新增本记录、最小同步 ROADMAP §2/§4.5 和机械生成 README 索引。仓外保留管理前全部文件 SHA、路径状态与两份文档前像。回滚仅删除本记录、撤本轮 ROADMAP hunk 后重建索引；不使用 reset/clean/checkout/restore 或 HEAD 整文件覆盖。新树复制保持源树完整。

本轮主对话未使用子代理，未运行 E2E、桌面、视觉、打包或性能，未提交、合并或推送。开发工作树协调锁继续禁用，产品级用户项目锁、原子写及事务保护继续有效。

**仅 G01 作品/合集保存子集通过独立验收；S7 未整体完成，W16 未终验，生产未放行。**

