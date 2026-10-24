# ADR-0048：`prevManifest` 接线——`skill-cli` 构建链读上一版产物清单，使 `moved-alias` 旧地址页按既有契约生效

- 状态：已接受（2026-10-24 站长拍板，B2 工作树 R1 修复片）
- 日期：2026-10-24
- 决策者：站长（产品负责人）
- 关联：ADR-0016 §2 D-069（旧地址页语义与「旧 slug 从上一次产物 manifest 来」的原始裁定）、ADR-0017 / `docs/specs/build-output.md` §9（旧地址页与撤下页的产物形态；本文**不改**该契约一字）、`packages/core-schema/src/artifacts.ts`（`ComposeSiteInput.prevManifest`、`PageArtifactSchema`）、`packages/compose/src/compose-site.ts`（`prevManifest` 消费端）、`packages/skill-cli/src/commands/build-shared.ts`（接线点：`planLocale` 新增 `prevLocaleDir` 与上一版清单读点）、`packages/skill-cli/src/commands/build.ts` / `packages/skill-cli/src/commands/publish.ts`（调用点传参——`build` 传正式 `dist/<locale>/`、`build --preview` 传 `dist/.preview/<locale>/`、`publish` 传正式目录；**2026-10-25 review 修复补登**：原文此处只点名 `build-shared.ts`，两个调用点文件按 `git show 449a9e4 --stat` 补全，决策内容不变）、`docs/records/2026-10-23-b2-工作树手记.md` §4.1（G-9 待拍板项，本文将其关闭）、`docs/records/2026-10-23-b2-report.md` §5（S5 实测第 2 条，本文使其可 PASS）、`docs/records/2026-10-23-b2-竞品深挖.md` §4.5 / §5.1（G-9 三轮复现实录）、B2 任务书 `docs/dev/b2-templates-brief.md` §1.4「`skill-cli` 任何改动」不动条的授权例外

## 1. 背景

契约（`build-output.md` §9:298、ADR-0016 D-069）承诺：页面/作品改地址后重建，旧 slug 落 `kind: 'moved-alias'` 说明页，旧 slug 从上一次产物 `dist/<locale>/site-manifest.json` 里同 `id` 条目的 `address` 读出；首次构建、`dist` 被删或无可用清单时不生成、也不报错。compose 侧按契约实现了消费端：`ComposeSiteInput.prevManifest`（`artifacts.ts:351`）与旧地址生成/结转逻辑（`compose-site.ts:766` 起）。

但 compose 的唯一调用方 `skill-cli` 的 `planLocale` 从未传过该字段（`build-shared.ts:145-161` 的 `composeSite({...})` 实参清单没有 `prevManifest`），可选链静默吞掉，旧地址页分支成为死代码。B2 S4/S5 两轮实测（`tests/.tmp/s4-alias.mjs`、`s5-swap.mjs`，竞品手记 §4.5 / §5.1）复现：改地址重建后旧地址 404、manifest 零 `moved-alias`——S5 换版式实测第 2 条「旧地址页可达」因此做不出 PASS 证据。B2 工作树手记 §4.1（G-9）如实登记：补接线属 `skill-cli` 包源码改动，超出 B2 任务书 §4.3 授权改动面（且 §1.4 明列「`skill-cli` 任何改动」不做），待主会话拍板。

站长 2026-10-24 拍板：为 G-9 开 ADR 修复。本文记录的是**实现层接线决定**——契约语义零改动（§9 / D-069 原文照旧成立），变的是「调用方没有兑现契约」这一实现缺口。

## 2. 决定（D-187）

### 2.1 原结论

`build-output.md` §9 / ADR-0016 D-069：改地址后旧 slug 落 `moved-alias` 页，旧 slug 读上一次产物清单，无上一版则退化不生成。实现层：`composeSite` 具备 `prevManifest` 入参；`skill-cli` 的 `planLocale`（`build` / `publish` / Studio `runBuild` 的共同流水线）不传该字段，契约在构建链上不成立（G-9，S5 实测第 2 条无法 PASS）。

### 2.2 新结论（站长 2026-10-24 拍板授权）

`planLocale` 新增可选参数 `prevLocaleDir`（上一版该语言产物目录），构建前读其中的 `site-manifest.json` 传给 `composeSite` 的 `prevManifest`（**落地落点共三个文件**：`build-shared.ts` 承载 `planLocale` 的读点与传参，`build.ts` / `publish.ts` 两个调用点各自传入目录；2026-10-25 review 修复补全改动面申报，决策本身零变化）：

1. **来源按产物目标分系**：`build` 正式构建读 `dist/<locale>/`；`build --preview` 读 `dist/.preview/<locale>/`（预览与正式产物物理分离，C4，各自对照各自的上一版，不从正式清单结转）；`publish` 读 `dist/<locale>/`（发布只写正式目录）。读点在 `planLocale`（staging 落盘之前），读到的是 promote 替换前的上一版。
2. **退化口径照抄 §9**：文件缺失（首次构建、`dist` 被删）、JSON 损坏、形状不对（非对象 / 无 `pages` 数组）一律不传、不生成旧地址页、不报错——清单是缓存不是真相，坏清单不值得让构建失败（与 `readIndex` / `readTrashManifest` 同一口径）。不整表过 zod：compose 只消费 `pages`，清单由本工具 `serializeManifest` 写出。
3. **契约零改动**：`build-output.md`、`template-contract.md`、`data-model.md` 等冻结文档一字不动；`packages/compose`、`packages/core-schema`、`packages/site-runtime` 源码零改动；`planLocale` 之外的构建编排顺序不变；零新增依赖、零新增诊断 code、`pnpm check` 组成不变。
4. **测试**：`tests/unit/skill-cli/build.test.ts` 新增一组四条——改地址重建落别名页（noindex + 去向链接）、无上一版清单退化、坏清单退化、preview 不从正式清单结转；另以 `tests/.tmp` 副本项目实跑「改地址→重建」（S5 第 2 条同口径：`studio` → `studio-log`）留 PASS 证据。

### 2.3 为什么变

契约语义本就如此（D-069 三选三的裁定没有变），缺口纯粹是实现层漏接：`?.` 把「调用方没传」静默变成「功能不存在」。三个候选里：① 改冻结契约（把 §9 降级为「预留」）——推翻已拍板的产品行为（M06-R05 旧地址不跳转、改地址不丢旧链），否；② 在 compose 里自己读盘——破坏「compose 保持纯函数不读盘」的既定边界（同文件 `deletedPages`/`deletedWorks` 已确立「读盘输入由调用方注入」的模式），否；③ 调用方接线（本方案）——一处读盘 + 传参，与回收区清单注入完全同构，风险最小。站长据此拍板 ③，并授权越过任务书 §1.4「`skill-cli` 任何改动」不动条（该条约束的是 B2 模板施工片的默认边界，本修复是独立拍板的例外，不是模板工作夹带）。

### 2.4 影响下游

- **生效面**：`psb build`（含 `--preview`）、`psb publish`、Studio 界面构建（`apps/studio` 复用 `runBuild`，不经 HTTP）与视觉夹具构建（`prepare-site.entry.ts` 同走 `runBuild`）全部生效；不改任何命令的退出码、信封形状与诊断 code。
- **既有行为不变**：无地址变更的重建（含幂等重建、模板互换、多语言构建）因地址未变不产生别名页，产物与修复前逐字节同形；S5 四条实测的其余三条不受影响。
- **测试面**：`tests/unit/skill-cli/build.test.ts` 13→17 条；e2e / 视觉基线 / fixtures 零改动。
- **B2 记录对账**：手记 §4.1（G-9）关闭；S5 实测第 2 条由「无法 PASS」改判 PASS（报告 §5 同步更正）；竞品手记 §4.5 / §5.1 补追记指向本文。
- **后续可选项（不在本 ADR 范围）**：旧地址页/撤下页是否注入模板样式（G-2）仍是独立契约问题，本文不触及。

## 3. 验收

1. `pnpm exec vitest run tests/unit/skill-cli/build.test.ts` → 17 passed（含新增四条）。
2. `tests/.tmp/r1-alias.mjs` 实跑（不入库）：改 `studio` → `studio-log` 两趟构建后，旧地址 `GET /zh-CN/studio/index.html` → 200、manifest 恰 1 条 `moved-alias`（address=`studio`、path=`studio/index.html`）、页面 noindex + `tpl-title`/`tpl-lede` 钩子 + 去向链接指 `studio-log/index.html`、head 零 `<style>`（不走模板 CSS 是 ADR-0017 契约行为）——13 项断言 ALL PASS、exit=0。
3. 五条门禁（`pnpm run check` / `test:visual` / `docs:check` / `fixtures:verify` / `test:e2e`）由外部脚本代跑回传（本文不预写结论）。

## 4. 未决

无。
