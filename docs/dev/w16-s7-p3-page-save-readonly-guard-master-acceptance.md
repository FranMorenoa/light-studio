---
title: W16 S7 P3 v1 普通页面保存只读防护主对话独立验收
summary: 主对话独立复跑完整门禁并核验页面统一版本门，仅验收 G01 页面保存子集；下一切片收口页面生命周期五个写入口
status: living
updated: 2026-11-10
sources:
  - docs/ROADMAP.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
  - docs/dev/w16-s7-p3-page-save-readonly-guard-plan.md
  - docs/dev/w16-s7-p3-page-save-readonly-guard-evidence.md
  - docs/dev/w16-s7-p3-page-save-readonly-guard-handoff.md
  - docs/dev/w16-s7-p3-work-collection-write-guard-master-acceptance.md
  - apps/studio/src/server/state.ts
  - apps/studio/src/server/content.ts
  - tests/unit/studio/server/page-save-readonly-guard.test.ts
  - tests/unit/studio/server/save.test.ts
---

# W16 S7 P3 v1 普通页面保存只读防护主对话独立验收

## 1. 结论与基线

2026-11-10，G01 中 POST /api/save 的 kind=page 剩余 v1 写面通过主对话独立验收。project/work/collection 此前已分别验收，不改称全部待验收。四类保存的 v1 拒写均已有对应验收；其他生命周期、内容创建/删除与导入仍未全面关闭。S7 未整体完成，W16 未终验，生产未放行。

源树 E:/project/code/Photography/w16-s7-p3-page-save-readonly-guard，分支 feat/w16-s7-p3-page-save-readonly-guard，HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。交卷态实测 1136 项 = 122 modified + 1014 untracked，完整视图 1907 文件。相对上轮 1902 文件，恰有 7 个既有文件变化（含机械索引 README）、5 个新增、0 缺失、0 意外差异。helpers.ts、依赖、产品锁、schema 与读写器未变。

管理收尾只新增本记录、最小同步 ROADMAP §2/§4.5 和交接验收归属句、机械重建 README。终态应为 1137 项 = 122 modified + 1015 untracked、1908 文件；实际创建与复制以仓外回执为准。

## 2. 独立实跑

| 检查 | 结果 |
| --- | --- |
| pnpm check | EXIT 0；205 文件、3015 passed + 1 skipped；类型、lint、依赖、格式通过，保留 3 条继承 UI warning。 |
| pnpm docs:check | EXIT 0；规则 1～10 全绿。 |
| git diff --check | EXIT 0；无输出。 |
| 原 rollback.patch 逆向预检 | git apply --reverse --check EXIT 0，仅预检、未应用。 |
| 保护面 | 693 文件 / 6,678,906 字节，逐文件无差异；聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。 |
| registry | black-gold 的 provenance.status=quarantined、provenance.license.status=unknown；0 blocks / 0 compositions / 0 fonts。 |

仓外证据目录 C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-save-acceptance-20261110-cHj8ik，含交卷态完整 SHA/状态快照、产品差异、独立日志、保护面与回滚预检、原执行日志副本。主对话没有安装依赖；CODEBUDDY_SAFE_DELETE_ENABLED=0 仅作用于独立测试子进程，未修改系统环境或产品保护。管理编辑仅涉及文档，之后复跑索引、文档和空白门禁，不重复产品全量。未运行 E2E、桌面、视觉、构建/打包、性能或生成任务；未使用子代理，未提交/合并/推送。

## 3. 产品、测试与证据边界

产品唯一差异在 state.ts：applyEntityPatch 的 page 分支在页面 schema 成功后统一调既有 v2WriteGateFailure，锁内读当前项目，拒绝先于写盘与 recordSaved。旧带 layout 分支的内联版本门被等价复用，带 layout 时的 validateBlockPageDraft 保留。work/collection 调用点与语义、project 门、ULID/实体读取/frontmatter/body/schema 优先级保持。

新测试 9 例覆盖六组合法 v1 补丁拒写、七文件字节、schemaVersion、G02 与 strict 对照、非法格式区分、同服务显式准备 v2 后 revision=1、坏 JSON、未来版本、锁冲突和真实 v2/block 参数诊断。四个既有测试文件的夹具/探针迁移保留业务断言。v2 项目文档配 legacy 页形状仅保持既有保存分派，不裁决 G09/Q08。

外部升版测试证明不使用 open 缓存，锁内位置由调用链支持，未证明竞态时序；通知只有代码路径依据；读盘 I/O 抛错未实跑系统故障。坏 JSON 在锁外预读映射为 internal/stage=http；未来版本先由锁层拒绝，不能说成实跑命中门内 !ok。

save.test.ts 中“锁释放后同一保存”的迁移用例在另一 v2 实例作正向保存，不单独作为同实例恢复证据。本片新增守卫测试覆盖同服务经历锁冲突、释放后显式准备 v2 再成功，既有 work/collection 的 v2 锁恢复也在本次全量通过。分别陈述这些证据，不把另一实例成功夸大为原实例恢复。

## 4. 历史红绿与首败

已查阅并保留执行日志：red-run、red-run2 为 5 failed / 4 passed，其中含测试夹具不匹配；red-run3 为干净红基线 4 failed / 5 passed；green-run1 为 9 passed。迁移前 8 failed / 37 passed，迁移后五文件 54 passed；只读七文件 44 passed、Studio 30 文件 275 passed。执行阶段全量首败仅新测试格式，第二轮 205 文件 3015 passed + 1 skipped。

主对话没有切回旧实现重跑红线，不能将历史执行证据称为本轮复现。独立全量、文档、差异与回滚预检本次首次均 EXIT 0，不代表整个开发过程无失败。

## 5. 下一切片与未完成项

下一树 E:/project/code/Photography/w16-s7-p3-page-lifecycle-write-guard，分支 feat/w16-s7-p3-page-lifecycle-write-guard，同 HEAD 完整继承已验收未提交交付；用户手动开执行对话。

只按 D-227 收口 content.ts 的 createPage、duplicatePage、updatePageStructure、updatePageAddress、deletePage 五路 v1 写入。五路现用 pageWriteOptions 选择锁用途，在锁内通过 loadPageLayers 读取 v1/v2；下一片设当前版本门，保留 v2 创建/复制、结构/地址事务与删除/回收区语义。不改 state.ts 已验收保存门、产品锁、packages、作品/合集创建删除、导入和 UI。内容路由不会自动增加 save 的 revision，不能制造虚假的 revision 证据。

G01 其他内容写面及导入、v2 合集创建适配、G09/Q08、兼容窗口/退场条件、P4 来源/许可/字体/人工视觉与 B-02 基准机继续开放，不作性能或生产判定。

## 6. 管理回滚

仓外保留管理前完整文件视图、状态及 ROADMAP/README/交接前像。仅删除本记录、撤本轮 ROADMAP/交接 hunk 后机械重建索引；不能 reset/clean/checkout/restore 或 HEAD 覆盖继承文件。复制不删除源树成果。开发协调锁继续禁用，产品级项目锁、原子写和事务保护保留。
