---
title: W16 S7 P3 项目文档保存防护主对话独立验收
summary: 主对话独立复跑完整门禁并核验 kind=project 锁内版本防护与 v2 导航行为，仅验收 G01 项目文档保存子集；下一切片为作品与合集保存防护，S7 和生产仍未放行
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-project-write-guard-plan.md
  - docs/dev/w16-s7-p3-project-write-guard-evidence.md
  - docs/dev/w16-s7-p3-project-write-guard-handoff.md
  - docs/dev/w16-s7-p3-page-version-guard-master-acceptance.md
  - apps/studio/src/server/state.ts
  - tests/unit/studio/server/save.test.ts
  - tests/unit/studio/server/project-write-guard.test.ts
  - tests/unit/studio/server/build.test.ts
---

# W16 S7 P3 项目文档保存防护主对话独立验收

## 1. 验收结论与基线

2026-11-09，G01 中 POST /api/save 的 kind=project 项目文档保存切片通过主对话独立验收。版本判断位于现有 withWriteLock 回调内的 applyProjectPatch：重读当前文档后拒绝非 v2 项目，先于导航槽位校验、schema、项目写盘、导航镜像和 recordSaved。保留真实 v2 项目设置保存、导航整表替换及既有失败语义。

源树 E:/project/code/Photography/w16-s7-p3-project-write-guard，分支 feat/w16-s7-p3-project-write-guard，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。交卷态实测 1,122 项 = 120 modified + 1,002 untracked，完整视图 1,895 文件。本次管理收尾只新增本记录、更新 ROADMAP 两个段落和机械索引；收尾后为 1,123 项 = 120 modified + 1,003 untracked、1,896 文件。

本结论不代表 G01 全部写入口关闭；合法 v1 页保存、作品/合集保存及其他内容生命周期/导入写面仍需后续切片。G02 原切片保持已验收，G09/Q08、兼容窗口和退场条件、P4 材料缺口继续开放。S7 未整体完成，W16 未终验，生产未放行。

## 2. 独立验证

| 检查 | 实际结果与边界 |
| --- | --- |
| 产品差异 | 对照上一已验收树逐 hunk 核查：新增项目版本门、收窄为 ProjectV2Schema/writeProjectV2、清理不可达导入；没有改产品锁、原子写、迁移或资源注册。另有注释修正，无额外产品行为。 |
| 真实 HTTP 回归 | 新测试静态声明 8 条；v1 各补丁和空补丁拒绝，project.json 与四页字节不变；revision 探针确认拒绝不计数；v2 设置、导航镜像、槽位/schema 失败、锁冲突恢复、外部升版重试均纳入主对话全量实跑。 |
| pnpm check | 主对话独立执行 CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm check，EXIT 0，203 文件、2,994 passed + 1 skipped；类型、lint、依赖和格式均通过，保留 3 条继承 UI lint warning。 |
| pnpm docs:check | 主对话独立执行，EXIT 0，规则 1～10 全绿。 |
| git diff --check | 主对话独立执行，EXIT 0，无输出。 |
| 历史红绿 | 仓外原始 red.log 为 8 failed / 25 passed，green.log 为 33 passed。主对话检查日志和用例对应，不把历史红线写成本轮重新复现。 |
| build 夹具 | 仅把地址准备改为 readProject + writeProjectLocked 直接准备夹具；构建、SSE、预览和 manifest.assets 断言保留。全量门禁包含此文件。 |

主对话证据目录：C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-project-guard-acceptance-20261109-aXtUws。独立全量日志 check-independent.log，文档与差异日志 docs-independent.log / diff-independent.log。Node v24.11.1；本轮主对话未安装依赖。

safe-delete 变量仅作用于本次测试子进程，沿用执行交接中的宿主隔离方式；不修改系统环境、产品删除保护、测试断言或门禁规则。本次独立门禁均首次退出 0。执行阶段已有的 shim 与残留 Markdown 首败继续作为历史事实保留，不扩大为产品根因。

## 3. 事实、证据与范围

拒绝响应后文件字节不变和 revision 不增长是实跑断言；recordSaved/onFilesWritten 未被单独替换观测，其不触发由返回位置和代码路径支持。外部升 v2 后同一补丁由拒转成功，实跑证明不依赖 open 缓存；判断确实处于锁内由代码调用链核验支持，不能把该用例单独写成锁内竞态时序证明。

坏 JSON 当前经锁外读取进入既有 internal/stage=http；不将其当作锁内异常的独立注入覆盖。未来版本与其他读取失败保持原有通道，本轮未声称所有分支均有独立故障注入。

上一片 1,890 文件视图与本轮 1,895 文件视图逐一核验，缺失 0、意外差异 0。预期改动恰为 state.ts、save.test.ts、build.test.ts、ROADMAP、README；新增恰为 project-write-guard.test.ts 与四份执行文档。1,116 项继承路径中 build.test.ts 原先为干净跟踪文件，所以继承路径仅 4 项修改，二者计数并不冲突。

四棵保护树共 693 文件 / 6,678,906 字节，逐文件摘要与上一验收清单一致，对应既有聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。black-gold 仍为 provenance.status=quarantined、license unknown、0 blocks / 0 compositions / 0 fonts；package.json、pnpm-lock.yaml、两份已格式整理的历史矩阵和 TypeScript 6.0.3 不变。

## 4. 下一切片

准备 E:/project/code/Photography/w16-s7-p3-work-collection-write-guard，分支 feat/w16-s7-p3-work-collection-write-guard，同一 HEAD，完整继承本次已验收未提交交付。工作树实际创建和复制验证以仓外 worktree-bootstrap-verification.json 为准；用户手动新开执行对话，主对话不创建或派生对话。

范围只限 kind=work / kind=collection 的保存：真实函数为 applyEntityPatch 的 work 分支和 applyCollectionPatch。两处在现有产品写锁内读当前项目版本，在任何写盘和成功保存副作用前拒绝 v1；合法 v2 的正文、frontmatter、合集树和原校验继续有效。不把门提升到整个 save 入口，不改变合法 v1 页保存、内容创建/删除/导入、迁移或混合版本策略。

已核到需关注的 v1 成功夹具为 save.test.ts、content.test.ts、collection-tree.test.ts、watch.test.ts，以及本片 project-write-guard.test.ts 的 revision 探针。下一轮仅调整受影响场景的夹具或合法保存探针，保留原业务断言与 watch 自写抑制的确定性回归。page-version-guard.test.ts 当前探针使用合法 v1 页，不必为了新片扩大修改。

## 5. 管理增量与回滚

主对话只新增本记录、最小同步 ROADMAP §2/§4.5 与机械生成 docs/README.md。仓外保留管理前完整路径状态、1,895 文件 SHA、ROADMAP/README 前像。精确回滚只删除本记录、撤本次 ROADMAP hunk 后机械重建索引；禁止 reset/clean/checkout/restore 或 HEAD 整文件覆盖。新树继承不删除或改写源树。

主对话未使用子代理，未运行 E2E、视觉、桌面、性能或打包，未提交、合并或推送。开发工作树协调锁继续禁用，产品级用户项目锁、原子写和事务保护保持有效。

**仅 G01 项目文档保存子集通过独立验收；S7 未整体完成，W16 未终验，生产未放行。**

