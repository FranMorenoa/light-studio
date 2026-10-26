# ADR-0052：M04-R05「曾公开一图组照」发布级升级——按 D-038 既有设计在 validation 装配层实现，不新增 code

- 状态：已接受（2026-10-26 主会话落定；纠正停工手记 §5 的「新 code」路线，采用 C-Q01 既有拍板路线）
- 日期：2026-10-26
- 决策者：主会话（授权依据：波次 3 S3 停工手记「交主会话开 ADR」；产品语义本身 ADR-0002 §30 C-Q01 已拍板，本文只定实现路径）
- 关联：`docs/records/2026-10-26-chk08-发布级-手记.md`（本文关闭其 §4 待拍板项、纠正其 §5 建议路线）、ADR-0002 §30 C-Q01（双级语义与「不新增 code」的唯一权威拍板）、D-038（validation 拥有 `reason: 'previously-published'` 升级与 `wouldBlock` 的既有登记）、`docs/specs/checks.md` C-Q01（:252）与 CHK-08 行、`docs/architecture/packages.md` §5.7（validation 拥有阻塞语义）/ T7（`reason` 只在 publish 出现）、`docs/specs/build-output.md` §10（`blocking[]` 逐件阻塞留档）、ADR-0048（`prevManifest` 注入先例，本文的读盘注入同构）、ADR-0027 §3-2（「未实现」登记的出处）

## 1. 背景

M04-R05（data-model.md I-08）：组照 `members` 长度为 1 时可保存、可排除出站，**若曾公开则发布级阻塞**（不静默沿用旧图）。产品语义 ADR-0002 §30 C-Q01 早已拍板：「保存级保持 `warning`；发布级把同一条结论升级成阻塞，并在结论里带 `reason: 'previously-published'`。**不新增 code**」——D-038 同步把该升级语义登记为 `validation` 包的拥有项（packages.md §5.7），T7 契约测试预留了「`reason: 'previously-published'` 只在 publish 出现」的断言点。但实现一直缺席（ADR-0027 §3-2 登记）。

波次 3 S3 停工手记从 `emit` 入口论证「无法在不改冻结契约的前提下实现」：`emit` 的 severity 取自冻结码表（`work.series_single_member` 是 `warning`），规则造不出第二条 blocking 结论；且 `CheckInput` 没有「曾公开」事实源。**手记的论证对 `emit` 路线成立，但漏了 D-038 的原设计路径**：升级不发生在规则发射层，而发生在 `validation` 的报告装配层——`assembleReport` 本来就拥有 `blocking[]` / `excluded[]` 的分派逻辑与「`reason: 'previously-published'` 升级」的既有登记，码表、params 键集、`emit` 一概不用动。本文按原拍板路线定实现。

## 2. 决定（D-191）

### 2.1 原结论

发布级检查对「曾公开的一图组照」只会给出与保存级相同的 `work.series_single_member` warning（不拦），M04-R05 的「曾公开则阻塞」在发布链上不成立；升级语义（D-038）有登记无实现。

### 2.2 新结论

**不新增 code、不改码表、不改 `emit`、不改任何诊断冻结契约**。实现分三段：

1. **事实注入（skill-cli）**：`CheckInput` 装配新增可选 `prevPublishRecord`（或其投影——上一版发布清单中出现的作品 id 集）。发布级检查链（`psb check --level publish` / `psb verify` / `runPublish` 的前置校验、Studio 发布面板同链）在装配输入时读上一版 `dist/<locale>/publish-record.json`（`build-output.md` §10），从中取「上一版进了产物的作品 id」注入；保存级 / 关系级不注入。记录缺失、JSON 损坏或形状不对 → 一律不注入、不升级、不报错（「缓存不是真相」口径，与 ADR-0048 `readPrevManifest` 同构）。checks 包保持纯函数，不读盘。
2. **升级装配（validation）**：`assembleReport` 输入随之扩展；`level === 'publish'` 且诊断 code 为 `work.series_single_member` 且 `params.workId` ∈ 注入的已公开 id 集时，该结论**不入 `excluded[]` 的常规 warning 路径**，改记入 `blocking[]`：`{ code: 'work.series_single_member', target: <work>, gate: 'publish', scope: 'entity', blocked: !readOnly, wouldBlock: readOnly, reason: 'previously-published' }`——`BlockingItem` 新增可选 `reason` 字段（`'previously-published'` 单值 union；T7 断言它只在 publish 级出现）。`readOnly` 模式照 §2.3 C-14：`wouldBlock: true`、不降级显示。发布产物写档时按 build-output.md §10 把该条落进 `publish-record.json` 的 `blocking[]`（逐件阻塞留档、M07-R08 决策工作流：排除 / 修复后重发）。
3. **拦截语义（发布链）**：被升级的组照作品**不进本次产物**；发布对其余内容照常进行（§2.2「整站拒绝发布只有一种情形」口径不动——逐件阻塞、逐件留档，不是整站中止）。保存级行为零变化：从未公开的一图组照仍可保存、可在发布级以 warning 排除出站。

### 2.3 为什么走这条路（对手记 §5 的纠正）

手记推荐「新增发布级专用 code（`publish.work_previously_published_series`，severity blocking）」，本会话复核后**不采纳**，三个理由：

1. **与既有拍板正面冲突**：C-Q01 原文「不新增 code」；且 diagnostics.md §3.2 段清单没有 `publish` 段，新增该 code 要么违反 §9 反例 5（第 11 段），要么再开 ADR 扩段清单——为一条已拍板「不新增 code」的规则扩段清单，方向反了。
2. **「blocking」不是 severity 词表值**：diagnostics.md §2.1 severity 三级是 `error` / `warning` / `info`；发布级阻塞的表达物是报告装配层的 `blocking[]`（D-038、build-output.md §10），不是码表 severity。手记把两层概念混在了「新 code + blocking severity」里。
3. **改动面更小且全在已授权区**：本路线零冻结文档改动（checks.md C-Q01 原文就是权威；packages.md §5.7 已把升级语义登记为 validation 拥有项；build-output.md §10 的 `blocking[]` 已有位）；新增的只有 skill-cli 的一处读盘注入（ADR-0048 同构先例）与 `BlockingItem.reason` 一个可选字段（T7 预留的断言点）。手记的备选路线（码表改 error + 保存级另立 code）同样不采纳，理由同手记（保存级消费方全动）。

### 2.4 影响下游

- **冻结契约：零改动**。diagnostics.md / checks.md / data-model.md / build-output.md / packages.md 全部一字不动——本文本身就是「既有拍板的实现层兑现」记录。
- **代码**：`packages/skill-cli`（check-input 装配 + `runPublish` / check `--level publish` 链读上一版发布记录）；`packages/validation`（`AssembleReportInput` 扩展 + 升级分支 + `BlockingItem.reason`）；`packages/checks` 预期零改动（升级不在规则层）。
- **测试**：validation 单测（升级命中 / 未公开不升级 / 记录缺失退化 / readOnly wouldBlock / `reason` 仅 publish）；skill-cli 单测（记录读取与投影、损坏退化）；T7 契约测试扩展（`reason: 'previously-published'` 只在 publish 出现）；e2e 一条（发布 → 组照删到剩 1 张 → 再发布 → 作品被阻塞留档、其余内容正常）。
- **夹具约束**：`typical` 夹具必须维持「零诊断」口径——如需历史发布记录样本，放单测内联夹具或 `tests/.tmp` 驱动，不改 `tests/fixtures/normal` 的零诊断事实。

## 3. 验收

1. `pnpm check` 全绿（含 T7 扩展后的契约测试）。
2. `pnpm test:e2e` 新增发布阻塞用例通过。
3. `pnpm docs:check` 全绿；`diagnostics.md` §6 恰为 50 条（`git diff` 证明本文零冻结契约改动）。
4. 手记 §4 待拍板项关闭；ADR-0027 §3-2 的「未实现」登记在 Round 记录中销项。

## 4. 未决

无。「上一版发布清单」取 `published[]` 还是排除 `excluded[]` 的字段细节，实现时以 build-output.md §10 的字段语义为准（进了产物才算「曾公开」）；判断不超出本文 §2.2-1 的口径。
