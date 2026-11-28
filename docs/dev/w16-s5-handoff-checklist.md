---
title: W16 S5 强模型接力与批量测试写域
summary: 稳定接口、输入输出、批量扩展任务、阶段决策归属与逐 hunk 回滚
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s5-strong-execution-plan.md
  - docs/dev/w16-s5-evidence.md
  - docs/adr/0072-w16-s5-runtime-and-manifest.md
---

# W16 S5 接力清单

S5 强模型最小交付已于 2026-11-05 通过主对话独立验收；S5 性价比批量测试扩展已于同日在同一工作树执行完成（A/B/C 三个互不重叠写域并行，主线程整合）。本清单记录稳定接口、执行结果、决策归属与逐 hunk 回滚；不表示 S5 整体完成、S6 开工或真实设计资产生产准入。全部改动未提交、未合并、未推送，HEAD 保持 ef29e08581c124ae2ff48f40c2bfced289c624a0。

## 稳定调用链与写域

| 层 | 入口 | 输入与输出 | 约束 |
| --- | --- | --- | --- |
| 内核分派 | runBuild / isBlockProject / runBlockBuild | 项目版本 1/2；返回既有 CommandOutcome | v1 保留；v2 不走旧固定 DOM；不涉及最终 P3 发布政策 |
| 源装配 | loadBlockSource | 解析后冻结 snapshot、资源束、sourceFiles、diagnostics | 正式 loader 只 production-approved；reviewBlockResourceView 独立测试子路径 |
| 规划 | planBlockLocale | 同一 snapshot/bundles/locale/purpose、旧 manifest/history、verifySourceSnapshot；返回 BlockLocalePlan | 纯内存 SSR 与清单，回调在 writer 提升前执行 |
| 页面 | createBlockPageView / renderBlockPage / renderBlock | S4 ResolvedPageBlocks/输入视图/已算 URL；输出 HTML、资源字节、blocks、imagePaths | 不临时读用户内容，文本转义，有限 items 标记 |
| 实例适配 | prepareBlockMarkup | bundle、instanceId、items、assetUrls、adapted；返回 HTML/CSS/实际 URL/style hash | S3 AST 复用；已适配束重定位，禁止二次 scope；不改保护树 |
| 中性历史 | blockHistoryViews / loadBlockHistory | 旧 manifest、回收元数据、当前视图；中性别名/撤下视图 | noindex、无照片正文；既有 §9 规则，历史也在快照复核内 |
| 写盘 | writeLocale | BlockLocalePlan、assetFiles、preview | staging 核验页面/资源摘要；review 只能 preview；旧合法 dist 失败保留 |
| 增强 | createEnhancementController（生成 ESM） | load、errorMessage、reducedMotion；mount/unmount/dispose | 模块缓存/实例挂载/abort/一次 cleanup；失败保留 SSR；不是安全沙箱 |
| 浏览器夹具 | blockBrowserFixture / prepareBrowserBuild | synthetic / enhanced / review / states | 临时测试项目、loopback、真实构建；合成字体/脚本不入正式 registry |

## 性价比阶段批量任务执行结果（2026-11-05）

强模型基础验收后，本工作树由主线程并行派发 A/B/C 三个互不重叠写域，已完成并整合；下表保留派发时的写域定义，并补充实际结果。

| 任务 | 唯一新增测试写域 | 只读输入/稳定接口 | 产出与验收 | 实际结果 |
| --- | --- | --- | --- | --- |
| A：85 项适用 SSR 组合扩展 | tests/unit/site-runtime/s5-batch-ssr.test.ts；docs/dev/w16-s5-batch-ssr-evidence.json | S4 batch-support、review 声明、resolvePageBlocks、renderBlockPage | 按真实声明填内容、变序/重复实例/背景 URL/ID/ARIA/SVG；63 固定槽与22循环分列；16拒收不碰；不得声称视觉通过 | 99 场景（85 逐块 + 14 横切）/ 383 用例；63 indexed / 22 repeat、45 context / 40 works；16 拒收仅读元数据 |
| B：资源与快照矩阵 | tests/unit/skill-cli/s5-batch-resources.test.ts；docs/dev/w16-s5-batch-resources-evidence.json | planBlockLocale/writeLocale、合法合成夹具、S4 freshness | 按页资源最小集、五 scope、语言/别名/回收元数据变化、生产拒绝、首次/二次 rename；逐文件旧产物摘要保护 | 15 场景 / 7 用例；真实 build/plan/write、五 scope freshness、两次 rename 旧 dist 逐字节不变 |
| C：浏览器与视觉扩展 | tests/e2e/block-runtime-batch.spec.ts；tests/visual/block-runtime-batch.spec.ts；tests/visual/baselines/s5-batch-*；docs/dev/w16-s5-batch-browser-evidence.json | blockBrowserFixture、新 runtime 接口、现有真实审查 loader | 离线仅 loopback、无 JS、失败增强/清理、reduced-motion、真实资源 MIME；合成与审查截图分列；保留阈值，不替代源稿配对 | 12 场景/用例（E2E 8 + 视觉 4）；4 张 s5-batch-* 新基线；无 JS/basePath/MIME/增强隔离/状态页 |

总矩阵 `docs/dev/w16-s5-batch-matrix.json` 汇总 126 个稳定场景 / 402 个用例，并记录既有 S4/S5 覆盖引用、notApplicable、notExecuted 与生产隔离口径。三份证据、命令、首次失败和修复见 `docs/dev/w16-s5-cost-evidence.md`。本阶段未改业务实现、未新增依赖；视觉作用域由主线程对 `playwright.visual.config.ts` 的 block-runtime `testMatch` 做单行扩展（仅加入 `block-runtime-batch.spec.ts`），C 未改根配置，阈值/视口/设备/workers 不变。

三个写域互不冲突；不改运行时、共享 helper、根配置、四棵保护树、registry 或现有基线。若发现接口缺陷，返回具体失败、影响和最小 hunk，由同一实现写域处理，不能各自复制算法。最终接力汇总和根门禁由单一整合者维护。

## 决策及边界核对

- P2-A、S4-B1、D-209 按已定语义消费；本阶段新增决定均落 ADR-0072 / D-220、D-221，无待用户处理的 S5 阶段决策。
- 性价比阶段无新增产品/架构待拍板项；视觉作用域正则扩展属于测试工程裁定，只让指定命令实际发现新 spec，不改变阈值、视口、设备、workers 或基线策略。
- P3：仅保留旧 v1 回归和新 v2 构建机制，最终旧项目发布/兼容退出政策仍由相应产品/发布阶段收口；当前不开放 v2 publish/export 专用产品通路。
- P4：官方组合名单仍开放，仅阻官方组合上架；不阻通用页面编排或合成测试组合。
- S3：16 rejected、101 来源许可 unknown、原字体/许可/字形、人工视觉/生产准入、原始12脚本执行准入仍开放。当前没有原脚本接线，也没有可用于证明真实源稿一致的字体。
- S6：Studio 板块库/排序/变体/参数/组合 UI、v2 默认编辑、宿主发布/导出装配归 S6，未实现。没有新增 HTTP 行为。
- S7：真实资产生产准入、全套真实源稿视觉/人工验收、部署与旧资产退场归后续；不能拿本轮绿色机制测试替代。

## 逐 hunk 回滚

本机准备目录 strong-execution/final 中保存增量文件 SHA、继承原字节来源和每文件逆向补丁；以 w16-s5-file-delta.json 为索引。继承 S4 源树只读复核 887/887 与准备摘要一致后才生成补丁，未将旧路径用作产品配置。

1. 先在本树取得新的真实活进程 .lock，核对 HEAD 和目标文件当前 SHA 等于交付索引；不满足就停，不能覆盖后续编辑。
2. 对修改已有文件的每个 S5 hunk 检查逆向补丁，先 git apply --check，再按 hunk 应用；继承文件绝不从 HEAD 整文件恢复。
3. 对 S5 新文件，仅在内容 SHA 匹配索引且不含后续编辑时移除；保留继承887路径、693保护文件和所有旧模板。
4. 代码按 build分派→SSR/增强→清单/类型→公开面→测试/文档的依赖逆序处理；只回滚 S5，不能使用 reset/clean/checkout/restore。
5. 根测试和保护摘要复验，索引/文档按最终范围机械生成；仅释放回滚会话自有锁。

本轮未执行回滚、提交或分支操作。实际路径、逐文件列表和快照见证据文档与增量 JSON。

### 本阶段（性价比）增量回滚

本阶段只新增测试、证据与索引，并做一处测试配置最小扩展；回滚不得触碰上节强模型增量或 S0–S5 继承成果。

1. 新增文件（仅在内容 SHA 与本阶段交付一致且无后续编辑时删除）：
   - `tests/unit/site-runtime/s5-batch-ssr.test.ts`
   - `tests/unit/skill-cli/s5-batch-resources.test.ts`
   - `tests/e2e/block-runtime-batch.spec.ts`
   - `tests/visual/block-runtime-batch.spec.ts`
   - `tests/visual/baselines/s5-batch-synthetic.png`、`s5-batch-nojs.png`、`s5-batch-review.png`、`s5-batch-states.png`
   - `docs/dev/w16-s5-batch-ssr-evidence.json`、`w16-s5-batch-resources-evidence.json`、`w16-s5-batch-browser-evidence.json`
   - `docs/dev/w16-s5-batch-matrix.json`、`docs/dev/w16-s5-cost-evidence.md`、`docs/dev/w16-s5-cost-execution-plan.md`
2. 精确反向编辑：`playwright.visual.config.ts` 的 block-runtime `testMatch` 恢复为仅 `block-composed.spec.ts`；`docs/ROADMAP.md` 仅删本阶段新增段与 S5 行增补；`docs/ARCHITECTURE.md` 仅删 Round 65；本清单仅删“执行结果”与“本阶段增量回滚”；`docs/README.md` 用 `node scripts/check-agent-docs.mjs --write-index` 重新生成。
3. 回滚后重跑 `pnpm docs:check`、受影响的定向测试与保护摘要；不使用 `reset`/`clean`/`checkout`/`restore`，不整文件恢复，不碰其它工作树锁。
