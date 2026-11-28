---
title: W16 S5 性价比阶段证据
summary: A/B/C 批量测试的实际命令、退出码、场景/用例计数、首次失败、保护复核与回滚清单
status: living
updated: 2026-11-05
sources:
  - docs/dev/w16-s5-cost-execution-plan.md
  - docs/dev/w16-s5-batch-matrix.json
  - docs/dev/w16-s5-batch-ssr-evidence.json
  - docs/dev/w16-s5-batch-resources-evidence.json
  - docs/dev/w16-s5-batch-browser-evidence.json
  - docs/dev/w16-s5-master-acceptance.md
---

# W16 S5 性价比阶段证据

> 本阶段只新增测试、视觉基线与证据，不改业务实现、共享运行时、稳定接口、契约、夹具或保护资产。结论仅为「性价比阶段具备交回主对话验收条件」，不宣布主对话验收、S5 整体完成或 S6 开工。

## 1. 工作树、锁与基线

- 工作树 `E:/project/code/Photography/w16-s5-block-runtime`，detached HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`；开工时 230 个继承未提交条目（67 M / 163 ??），全部保留。
- 锁：2026-11-05 排他创建 `.lock`，`mode=session`、`sessionId=w16-s5-cost-20261105-exec`、keeper PID 68484（`node.exe`，PowerShell `Get-Process` 与 `tasklist` 双渠道核验存活）、host `Full-champion`；子代理未创建/删除锁。收尾只在全部仓库写入完成后释放本对话锁与 keeper，释放结果见最终报告。
- 四棵保护树 693 文件，前后像逐文件 SHA-256 映射完全一致；聚合 SHA-256：
  - design-exports `289bf1a2de490502…`（315 文件）
  - block-drafts `40da260a100db8e4…`（101 文件）
  - block-adapted `5d60d9fd12bee44d…`（272 文件）
  - style-families `82aff56e246a9111…`（5 文件）
- `family.json` SHA-256 `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6` 不变；`pnpm-lock.yaml` SHA-256 `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad` 不变；TypeScript 6.0.3 不变；未新增依赖。

## 2. 写域与文件

| 写域 | 文件 | 内容 |
| --- | --- | --- |
| A | `tests/unit/site-runtime/s5-batch-ssr.test.ts`、`docs/dev/w16-s5-batch-ssr-evidence.json` | 85 个 review-only 声明的 SSR 矩阵 + 14 个横切场景 |
| B | `tests/unit/skill-cli/s5-batch-resources.test.ts`、`docs/dev/w16-s5-batch-resources-evidence.json` | 资源最小闭包、语言/页面隔离、五 scope、生产拒绝、两次 rename |
| C | `tests/e2e/block-runtime-batch.spec.ts`、`tests/visual/block-runtime-batch.spec.ts`、4 张 `tests/visual/baselines/s5-batch-*.png`、`docs/dev/w16-s5-batch-browser-evidence.json` | 浏览器批量场景与 4 张新基线 |
| 主线程 | `docs/dev/w16-s5-cost-execution-plan.md`、`docs/dev/w16-s5-batch-matrix.json`、本文 | 计划、总矩阵、总证据 |
| 主线程（精确改） | `playwright.visual.config.ts` | block-runtime `testMatch` 扩为 `block-(composed\|runtime-batch)`，仅让指定命令发现新 spec；阈值/视口/设备/workers 不变 |

## 3. 实际命令与结果

| 命令 | 退出码 | 结果 |
| --- | --- | --- |
| `pnpm exec vitest run tests/unit/site-runtime/s5-batch-ssr.test.ts` | 0 | 1 文件 / 383 用例通过 |
| `pnpm exec vitest run tests/unit/skill-cli/s5-batch-resources.test.ts` | 0 | 1 文件 / 7 用例通过 |
| 11 文件定向回归（boundaries、catalog、blocks、block-states、block-review-render、reinstance-block、block-output-safety、block-build、block-build-failures、block-admission、block-history） | 0 | 11 文件 / 199 用例通过 |
| `pnpm exec vitest run` A+B 两文件 | 0 | 2 文件 / 390 用例通过 |
| `pnpm typecheck` | 首次 2，修复后 0 | 首次 2 个类型错误位于 B 的 Work 夹具；补齐 `withdrawn:false` 后通过 |
| `pnpm check` | 0 | 183 文件 / 2879 通过 + 1 跳过；lint 0 error（3 个继承 warning）；依赖 307 模块 / 1200 依赖零违规；Prettier 全匹配 |
| `pnpm fixtures:verify` | 0 | 2 文件 / 8 通过 + 1 跳过 |
| `PSB_TEST_PORT_BASE=4640 pnpm test:e2e tests/e2e/block-build.spec.ts tests/e2e/block-runtime-batch.spec.ts` | 0 | 12 通过（既有 4 + 新增 8），2 workers |
| `PSB_VISUAL_SCOPE=block-runtime pnpm test:visual tests/visual/block-composed.spec.ts tests/visual/block-runtime-batch.spec.ts` | 0 | 6 通过（既有 2 + 新增 4），1 worker |
| `pnpm docs:check` | 0 | 10 条规则通过 |
| `git diff --check` | 0 | 0 个空白错误 |

- 子代理运行 `pnpm test -- <file>` 时，pnpm 12 将 `--` 原样转发，实际执行全量套件而非单文件；因此单文件计数以无 `--` 的 `pnpm exec vitest run <file>` 为准。主线程最终门禁另跑一次全量 `pnpm check`。
- 并行期间 A/B 的整包运行出现过与本阶段无关的 studio/server 临时目录瞬时失败；串行复跑全部通过，未改实现或用例断言。

## 4. 首次失败与修复

1. **视觉作用域未发现新 spec**：`PSB_VISUAL_SCOPE=block-runtime` 的 `testMatch` 只匹配 `block-composed.spec.ts`，显式命令得到 0 用例。主线程裁定为测试工程问题，仅扩正则加入 `block-runtime-batch.spec.ts`；复跑实际发现 6 个视觉用例。未提高阈值、未改设备。
2. **Typecheck 2 错**：B 的两个 Work 夹具缺 `withdrawn`。主线程集成时补齐 `withdrawn:false`，`pnpm typecheck` 恢复 0。
3. **A eslint 未使用常量**：删除 `TEST_FILE`，lint 通过；383 用例首次运行即全绿。
4. **B 语言独占资源假设过高**：画廊独占资源实际只有 A2 图片 1 个（样式跨语言共享），断言改为 `≥1` 并保留 A2 精确断言。
5. **B 漂移注入无效**：尾随换行触发 `build.stale`，但不改变重建后的语义指纹；改为修改作品标题，content scope 指纹真实变化。
6. **C 首次 E2E 环境瞬态**：`project.json` 原子写出现 Windows EPERM rename（0 通过 / 1 失败 / 7 未跑），原样重跑 8/8 通过，记为环境瞬态而非产品失败。
7. **C 标题选择器过宽**：`main h1` 同时命中页面标题与真实块内标题，改为 `main > .psb-page-heading h1` 后通过。

## 5. 覆盖与计数口径

- 总矩阵：`docs/dev/w16-s5-batch-matrix.json`，126 个稳定场景 / 402 个用例。
- A：99 场景（85 逐块 + 14 横切）/ 383 用例；85 声明 = 63 indexed + 22 repeat = 45 context + 40 works；S3 101 = 85 adapted + 16 rejected；16 拒收只读 S3 矩阵元数据，未读块文件、未进入成功输入。
- B：15 场景 / 7 用例；五 scope 各一个场景，资源闭包/语言/页面/拒绝/旧字节/两次 rename 分列。
- C：12 场景 / 12 用例（E2E 8 + 视觉 4）。
- 场景是行为覆盖单元，测试是参数化展开后的执行次数；同一测试可覆盖多个场景，矩阵不把 402 当覆盖量，也不与既有 S4/S5 覆盖重复相加。既有覆盖引用见矩阵 `existingCoverage`。

## 6. E2E、视觉证据与边界

- 新增 E2E 实际覆盖：三实例 DOM 顺序、真实重建后重排与重绑、无 JS（`javaScriptEnabled:false`）下 SSR/basePath/资源加载、增强同步/异步失败保留 SSR 与一次 cleanup、reduced-motion、loopback 请求清单与真实 MIME、真实 `fp-new-25` review 详情、状态页七页（empty/invalid/insufficient/withdrawn/moved 等）。
- 新增视觉基线（1366×900 视口，fullPage 高度按内容，DPR 1，dark，reduced-motion，zh-CN，阈值 `maxDiffPixelRatio=0.002` 不变）：
  - `s5-batch-synthetic.png` 1366×1046，sha256 `ca9ec83396be0563…`
  - `s5-batch-nojs.png` 1366×1046，与合成基线同字节，证明该页 SSR 视觉不依赖脚本
  - `s5-batch-review.png` 1366×1310，真实 review 块
  - `s5-batch-states.png` 1366×900，moved 旧地址中性页
- 基线创建只用 `--update-snapshots=missing` 生成缺失文件，随后不带更新参数复跑通过；未覆盖既有 `s5-synthetic-composition.png` / `s5-real-review-composition.png` 基线。
- 合成图只证明宿主机制；真实 review 图为 `fp-new-25` review-only，缺原字体/字形与来源许可，**不能**宣称源稿视觉等价或人工视觉验收。本批未产生 `.webp` / `.woff2` 请求，未虚构 MIME 覆盖；测试字体只用于 enhanced E2E，视觉页使用系统/fallback 字体。
- 实际截图另存 `test-results/...` 并在 C 证据 `screenshots` 中记录；人工核对确认三张基线非空白、结构正确、状态文案正确。

## 7. 保护资产、生产隔离与旧 dist 字节

- 四棵保护树 693/693 文件路径集合与逐文件 SHA-256 前后一致；聚合摘要见 §1。
- 正式 registry 仍 `0 blocks / 0 compositions / 0 fonts`，`provenance.status=quarantined`；85 项 review-only 仅用于测试，16 项拒收完全隔离；原始 12 份脚本未接入、未执行；未下载字体、未使用真实网络。
- B 的 `B-RES-PRESERVE`、`B-RES-RENAME-1`、`B-RES-RENAME-2` 对旧合法 dist 的双语言页面、manifest 原始文本、v2 resources/manifest 字节做逐文件 SHA 比较：失败前后完全一致，staging/trash 为空。详见 `docs/dev/w16-s5-batch-resources-evidence.json` 的 `protection`。
- 本阶段未修改 `packages/**`、`apps/**`、`docs/specs/**`、ADR、保护树、registry、lockfile 或 TypeScript 版本。

## 8. 未执行与未完成

- `pnpm test:desktop` 未运行：本阶段未修改桌面装配。
- 全量 E2E / 全量视觉未运行：只跑目标 2 个 E2E spec 与 2 个视觉 spec；`test:desktop`、部署、真实生产发布未执行。
- 85 个 review-only 块没有全部进入浏览器/视觉：A 做全量 SSR，C 只做合成机制与 `fp-new-25` 真实 review 代表块。
- 真实源稿配对视觉、原字体/字形、来源许可、人工视觉验收与生产准入仍开放；S3/S6/S7 不属于本阶段。
- `.webp` / `.woff2` 实际请求 MIME 未覆盖；本批夹具只产出 avif 与 test-only ttf。
- 原始 12 份脚本未执行；增强只验证宿主机制，不构成脚本安全沙箱或生产准入。

## 9. 回滚清单

新增文件（仅在内容 SHA 与本阶段交付一致且无后续编辑时删除）：

| 文件 | 写时 SHA-256 |
| --- | --- |
| `tests/unit/site-runtime/s5-batch-ssr.test.ts` | `b16a47a9675bb7af48bc935a99b5094e620c2b59ec7dfd23bc55d615cdbef591` |
| `tests/unit/skill-cli/s5-batch-resources.test.ts` | `588473921c1026b0980ee373f96cfa260bcb12652f926124fa6a57423e27fd61` |
| `tests/e2e/block-runtime-batch.spec.ts` | `19b342b5bff0eabd2a9804149987a183d24056595ad249530ea9b12a2420217e` |
| `tests/visual/block-runtime-batch.spec.ts` | `d54a54f15f4d1f43d58d679ffdb5700e3353e37d1e1526ad3b39b33416f91afd` |
| `tests/visual/baselines/s5-batch-synthetic.png` | `ca9ec83396be0563205c51ca9a763c613240367533e25f856dad497bded5b211` |
| `tests/visual/baselines/s5-batch-nojs.png` | `ca9ec83396be0563205c51ca9a763c613240367533e25f856dad497bded5b211` |
| `tests/visual/baselines/s5-batch-review.png` | `5b20f4ab65de586d14d4b39cb7ee589fa7a7acf67dec8a3685674ea136325ea3` |
| `tests/visual/baselines/s5-batch-states.png` | `936410d58d03fb385cdddf7ed3a1f72cd06f6dfe8773a816683bff89e6feb551` |
| `docs/dev/w16-s5-batch-matrix.json` | `5c794ee2e95a3c372ff130731abe9188e0f5ecf74467d82987f42c15686d3867` |
| `docs/dev/w16-s5-batch-ssr-evidence.json` | `77949f60105c8262a1db1fb325c76d87b36ed6f3d77ef4410ba0558a9ed7258c` |
| `docs/dev/w16-s5-batch-resources-evidence.json` | `345efe6bd6bbfa0bad9eb5cc59fc4f8ef87f3f4670892ab086ba1bb91e446101` |
| `docs/dev/w16-s5-batch-browser-evidence.json` | `4d5e7fa0a14d824d6abcd5026f33f6becf1d191abaa5b784a5401acfd9da96bc` |
| `docs/dev/w16-s5-cost-execution-plan.md`、本文 | 以最终交付时的文件 SHA 为准 |

精确反向编辑：`playwright.visual.config.ts` 的 block-runtime `testMatch` 恢复为仅 `block-composed.spec.ts`；`docs/ROADMAP.md` 仅删本阶段新增段与 S5 行增补；`docs/ARCHITECTURE.md` 仅删 Round 65；`docs/dev/w16-s5-handoff-checklist.md` 仅删执行结果与本阶段回滚小节；`docs/README.md` 用 `node scripts/check-agent-docs.mjs --write-index` 重新生成。

禁止：`reset`、`clean`、`checkout`、`restore`、整文件 HEAD 恢复、删除 S0–S5 继承成果或保护树、触碰其它工作树锁。

## 10. 最终串行门禁与锁释放

- 最终门禁已按 `pnpm check` → `pnpm fixtures:verify` → `pnpm docs:check` → E2E → visual → `git diff --check` 串行执行完毕：check 0（183 文件 / 2879 通过 + 1 跳过）、fixtures 0（8 通过 + 1 跳过）、docs 0（10 条）、目标 E2E 0（12 通过）、目标 visual 0（6 通过）、`git diff --check` 0（0 个空白错误）；`pnpm test:desktop` 未执行（本阶段未改桌面装配）。本文只在全部仓库写入完成后释放本对话 `.lock` 与 keeper，释放后不再写仓库。
- 未处理的产品/架构决策：0。视觉作用域正则扩展为测试工程裁定，已记录在计划与接力清单。
- 结论：**W16 S5 性价比阶段具备交回主对话验收条件**；不宣布主对话验收、S5 整体完成或 S6 开工。
