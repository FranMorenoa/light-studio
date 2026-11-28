---
title: W16 S6 主对话独立验收
summary: 保留阶段历史，补记多变体返修独立复核、S6 工程收口与 S7 放行边界
status: living
updated: 2026-11-06
sources:
  - docs/dev/w16-s6-strong-execution-plan.md
  - docs/dev/w16-s6-strong-evidence.md
  - docs/dev/w16-s6-files.json
  - docs/dev/w16-s6-cost-evidence.md
  - docs/dev/w16-s6-variant-catalog-repair-plan.md
  - docs/records/2026-11-05-w16-s6-工作树手记.md
  - docs/adr/0073-w16-s6-studio-catalog-api.md
  - docs/adr/0074-w16-s6-shared-read-surfaces.md
  - docs/adr/0075-w16-s6-editor-write-and-resource-boundary.md
  - docs/adr/0076-w16-s6-compositions-and-migration-surface.md
  - docs/adr/0077-w16-s6-preview-resource-mount.md
---

# W16 S6 主对话独立验收

> 当前结论（2026-11-06）：强模型、性价比阶段及多变体返修均通过主对话独立复核，S6 Studio 工程范围收口。仅放行 S7 强模型的工程终验切片；生产准入、生产默认切换、发布及旧资源删除仍受既有门禁约束。下文原强模型验收保留当时范围，最新回执见文末。

**验收结论：通过 S6 强模型阶段。** 本结论只放行同一 S6 工作树上的性价比阶段测试扩展，不表示 S6 整体完成、生产资产准入完成或可以进入 S7。

## 独立核验

- 工作树 `E:/project/code/Photography/w16-s6-studio`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，detached；验收时执行锁归本对话，结束后释放。未提交、合并或推送。
- 执行计划、111 文件清单（47 新增、64 修改）、阶段证据、ADR-0073～0077 / D-222～D-226 与 ROADMAP / Round 68 相互核对；111 项回滚清单逐文件 SHA 与外部回滚 manifest 全部一致，反向 `git apply --reverse --check` 退出 0，未执行回滚。
- 单一 PageDraft、生产目录 quarantined 隔离、严格保存校验、复制 ID/锚点隔离、v1 读取/v2 保存、真实构建预览的关键单测包含在全量 check，浏览器/Electron 关键闭环另行复跑。
- 四棵保护树共 693 文件与 S5 继承树逐路径 SHA 一致。black-gold registry 为 0 blocks / 0 compositions / 0 fonts，状态 `quarantined`；`pnpm-lock.yaml` SHA 未变，TypeScript 6.0.3。

## 主对话实跑

| 命令 | 退出码 | 实际结果 |
| --- | ---: | --- |
| `pnpm check` | 0 | 195 文件，2912 通过、1 跳过；0 lint error，保留 3 条既有 Studio warning |
| `pnpm docs:check` | 0 | 10 条规则通过 |
| `pnpm test:e2e -c playwright.block-editor.config.ts` | 0 | 2 条通过，含组合安装编辑/保存重开/真实预览和浏览器后退未保存保护 |
| `pnpm test:visual -c playwright.block-editor.visual.config.ts` | 0 | 1 场景、4 张截图比对通过 |
| `pnpm test:desktop` | 0 | Electron 开发壳 8 条通过；不等于安装包/签名/SmartScreen 验收 |
| `pnpm fixtures:verify` | 0 | 2 文件，8 通过、1 跳过 |
| S5 `pnpm test:e2e` 定向渲染回归 | 0 | 12 条通过 |
| S5 `pnpm test:visual` 定向渲染回归 | 0 | 6 条通过，未更新旧基线 |
| `git diff --check` | 0 | 通过 |

未运行全量 E2E、全量视觉、性能测量、安装包与 SmartScreen 人工验收；这些不在本次强模型最小验收范围。

## 决策与后续

无新增阻断 S6 的待拍板项。P3 仍只归属旧项目最终发布/兼容窗口与 legacy 退出；P4 仍只归属官方组合上架。来源许可、原字体、人工视觉与生产准入继续留在后续资产/发布验收，不把它们提升为本次或 S6 编辑器机制的前置。

**下一步：S6 性价比阶段测试扩展。** 只在已验收强模型契约上补批量矩阵与互不重叠的测试域，复核真实 E2E/视觉/服务边界并收敛证据；不得改变核心业务实现、ADR 决策或 production registry。该阶段通过后再由主对话验收，之后才评估 S7 的正式放行条件。

## 2026-11-06 性价比及多变体返修独立复核

主对话在同一工作树 `E:/project/code/Photography/w16-s6-studio` 亲自复核实现与差异，并重新执行以下命令；没有调用子代理、改变业务实现或更新视觉基线。日志目录为 `C:/Users/fzp/AppData/Local/Temp/w16-s6-master-20261106-2309/`。

多变体枚举通过共享 `loadBlockVariants` 校验全部声明变体；实际实例继续显式选择 `variantId`，缺失/无效变体不回退。生产投影先排除非 approved 声明，再验证 approved 全变体资源；损坏 quarantined 变体不泄漏诊断，approved 坏资源保留结构化失败。注册表保持单块失败隔离，快照覆盖各变体完整文件闭包并去重。这符合既有契约，无新增 ADR、诊断或依赖。

| 独立执行命令 | 退出码 | 实际结果 |
| --- | ---: | --- |
| `pnpm exec vitest run` + 返修计划的六个测试文件 | 0 | 6 文件、63 项通过，见 `focused-direct.log`。 |
| `pnpm check` | 0 | 198 文件、2938 通过、1 跳过；类型、依赖边界、格式通过，仅 3 条既存 Studio lint warning。 |
| `pnpm test:e2e -c playwright.block-editor-cost.config.ts` | 0 | 4 项通过。 |
| `pnpm test:visual -c playwright.block-editor-cost.visual.config.ts` | 0 | 2 场景、既有 3 张基线比对通过。 |
| `pnpm test:e2e -c playwright.block-editor.config.ts` | 0 | 2 项通过，含浏览器后退草稿保护。 |
| `pnpm test:visual -c playwright.block-editor.visual.config.ts` | 0 | 1 场景、既有 4 个界面状态比对通过。 |
| `pnpm test:e2e -c playwright.config.ts tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts` | 0 | S5 渲染回归 12 项通过。 |
| `pnpm test:visual tests/visual/block-runtime-batch.spec.ts tests/visual/block-composed.spec.ts` | 0 | S5 视觉回归 6 项通过。 |
| `pnpm fixtures:verify` | 0 | 2 文件、8 通过、1 跳过。 |
| `pnpm docs:check` / `git diff --check` | 0 / 0 | 10 条文档规则及空白检查通过；收口文档与机械索引更新后再检查。 |

全部浏览器命令串行执行，`PSB_TEST_PORT_BASE=4780`；S5 视觉另设 `PSB_VISUAL_SCOPE=block-runtime`。首次沿用报告的 `pnpm test -- <六文件>` 实际跑全量 198 文件、2938 通过、1 跳过，不能算六文件定向回执；随后用 `pnpm exec vitest run <六文件>` 确认真实定向 6/63。两次日志分别保留，不改写执行线程历史。

开工核验返修的 13 文件终态摘要均与 `verification.json` 匹配，补丁 SHA-256 为 `41c74650e70d07cf84b754f9ba267349b1293cf061ed9f224749313de8ef16eb`。四棵保护树 693/693 路径及 SHA-256 一致，无缺失、变化或新增；原基线聚合摘要 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`。正式族 `0 blocks / 0 compositions / 0 fonts`、`quarantined`，family SHA `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`；lockfile SHA `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`，TypeScript 6.0.3、detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0` 不变。收口只改验收、进度、计划和生成索引；原返修补丁的文档终态因新增记录而变化，后续回滚须先反向本次文档增量，不能覆盖新记录。

本次未重复运行桌面壳（返修未触及桌面装配）、全量旧 E2E/视觉、性能及安装包验收；2026-11-05 的桌面 8 项仅作为历史证据。截图比对证明机制回归，不证明缺失原字体的源稿视觉或生产准入。

**验收裁定：多变体返修通过，S6 Studio 工程范围收口。** 成本矩阵原五条观察中，多变体拒载已解决；其余 CLI 单级检查、失效配方整表失败、混合旧页严格拒绝和旧页摘要排版作为现状/后续改进保留，不在本次改契约。无需要用户先拍板的 S6 实现问题。

**下一阶段入口：仅进入 S7 强模型工程终验。** 先做真实链路盘点、迁移恢复、性能计量与桌面资源闭包；不得将 review-only 转为生产准入、切换默认或删除旧资源。P3 控制旧项目发布/兼容窗口及 legacy 退场，P4 控制官方组合名单；来源、许可、原字体、字形闭包与人工视觉分别阻断对应资产准入和生产终验。遇到局部决策，先形成具体选择及影响交用户裁决；不阻断独立工程验证。
