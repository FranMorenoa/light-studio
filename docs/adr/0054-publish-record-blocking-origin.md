# ADR-0054：`publish-record.json` 的 `blocking[]` 增 `origin` 字段——区分「用户排除」与「规则升级排除」

- 状态：已接受（2026-10-27 主会话落定；执行站长同日对收口批手记 §2.3 的拍板选项 2「显式区分」，并按查证结果把形状从「扩 `decision` 词表」改为「加独立字段」，站长二次拍板确认）
- 日期：2026-10-27
- 决策者：主会话（授权依据：收口批手记 §4.3「执行时若发现 `build-output.md` §10 对 decision 词表有钉死表述，先开 ADR 再扩」——查证为钉死，故开本文）
- 关联：`docs/records/2026-10-26-closeout-工作树手记.md` §2.3 / §4.3（本文关闭该拍板项）、ADR-0052 §2.2-2/3（升级条目写档的出处）、`docs/specs/build-output.md` §10（`blocking[]` / `excluded[]` 字段表，本文改两行）、`docs/specs/skill-commands.md` §5.4（`--exclude` 行与「形状不变」句，本文改两处）、§3.2 第 5 条（同一事实两处存放必分叉）、D-162（排除语义）、上游 `MODULES.md` M07-R08（「发布结论逐件定位留档」，不规定字段含义）

## 1. 背景

ADR-0052 落地后，`publish-record.json` 的 `blocking[]` 里有两类来源的条目：用户 `--exclude` 主动排除的（`code` 为空串），与「曾公开的一图组照」被规则升级后逐件排除的（`code` 为真 code `work.series_single_member`）。两类共用 `decision: 'exclude'`，区分只能靠 `code` 空 / 非空**隐式**判别。

收口批手记 §2.3 建议维持现状（理由：真 code 已能区分，不扩值则 Studio 侧联合类型与文案零改动）。站长 2026-10-27 拍板选项 2：要**显式**区分，建议给 `decision` 加新值 `'previously-published'`，并附前置条件「若发现 `build-output.md` §10 对 decision 词表有钉死表述，先开 ADR 再扩」。

**查证结果：钉死了。** `build-output.md` §10 第 327 行把该字段定义为「**用户选择**（排除 / 修复后重发）」——既钉了两值词表，也钉了字段语义是「用户的选择」。上游 `MODULES.md` M07-R08 原文只要求「发布结论逐件定位留档」，不规定字段含义，所以扩是可行的，但扩法有两种，主会话据此回报站长，站长 2026-10-27 二次拍板选**加独立字段**（不扩 `decision` 词表）。

## 2. 决定（D-193）

### 2.1 原结论

`blocking[]` 为 `{code, pageId, target, decision}` 四键；`decision` = 用户选择，词表 `exclude`（排除）/ `revalidate`（修复后重发）。规则升级排除的条目写 `decision: 'exclude'` + 真 code，与用户排除的差别只体现在 `code` 空 / 非空上，消费方要自己知道这条隐含规则才能分辨。

### 2.2 新结论

1. **`blocking[]` 增第 5 键 `origin`**，词表 `'user' | 'rule'`：
   - `'user'`：用户 `--exclude` 主动排除（`code` 仍为空串，D-162 口径不动）；
   - `'rule'`：规则升级导致的逐件排除（`code` 仍为真 code，当前唯一取值 `work.series_single_member`，ADR-0052 §2.2-3）。
   纯增键，**既有四键的名字、类型、语义一字不动**。
2. **`decision` 的词表与语义不动**：仍是「用户选择（排除 / 修复后重发）」。规则升级排除的条目 `decision` 继续写 `'exclude'`——该作品确实被逐件排除出本次产物，这是它的**处置**；「谁决定的」由 `origin` 回答。**不新增 `'previously-published'` 这个 decision 值。**
3. **`excluded[]` 不加 `origin`**：它是「实际未进入本次产物的实体」的事实清单（`{kind, id, code}`），不是决策留档；「谁决定的」这件事的权威处是 `blocking[]`（M07-R08 逐件定位留档）。加在两边就是同一事实两处存放（`skill-commands.md` §3.2 第 5 条的同款错误）。
4. **旧记录的读取兼容**：`origin` 缺失时按 `code === '' ? 'user' : 'rule'` 推断。该推断对三种记录都成立——本 ADR 之前的用户排除记录（`code` 空）、ADR-0052 之后至本 ADR 之前写出的升级记录（`code` 非空）、以及本 ADR 之后的记录（字段自带，不走推断）。读取方（Studio 投影、`readPrevPublishedWorkIds`）一律经这一个推断函数，不在各处散落同一条规则。
5. **投影与文案**：`readPrevPublishedWorkIds` 的补集口径**不变**（`excluded[]` / `blocking[]` 两类条目都算「未进产物」，`origin` 不参与判定，手记 §4.2 定案不动）。Studio 的发布留档展示按 `origin` 分文案：`'rule'` 说清「系统因这件曾公开、组照只剩一张图而挡下」，`'user'` 维持既有「你排除了这件」。

### 2.3 为什么不扩 `decision` 词表（对拍板建议值的修正）

1. **会把两种含义混装进一个字段**：§10 定义 `decision` 是「用户选择」。`'previously-published'` 不是选择，是**原因**——写进去等于把字段语义从「用户怎么处置」改成「这件为什么没进产物」，那是对既有冻结字段的**语义改写**，比「加一个值」的动静大，且改完之后 `exclude` / `revalidate`（用户选择）与 `previously-published`（规则原因）不在同一个维度上。
2. **原因已经有权威处**：`code` 就是「原因 code」（§10 原文），升级条目已经写着真 code。再往 `decision` 里塞一份原因，是同一事实两处存放——`skill-commands.md` §3.2 第 5 条反对的正是这个（「同一事实两处存放必分叉」）。
3. **将来会打架**：`revalidate`（修复后重发）尚未实现（D-162 / ADR-0052 都登记为后续）。等它接上，一条「曾公开被挡下、用户选择修复后重发」的条目需要同时表达**原因**与**处置**——单字段混装时无值可写，双字段（`decision` 处置 + `origin` 来源）天然可组合。

**为什么不维持现状**（手记 §2.3 的推荐）：站长拍板要显式区分，且隐式判别有实际代价——「`code` 空串代表用户排除」这条契约知识会散落到每个消费方（Studio 投影、UI 文案、将来读留档的智能体），任何一处忘了就显示错。一个自解释的字段比一条口口相传的隐含规则便宜。

### 2.4 影响下游

- **冻结契约**：`build-output.md` §10 两行（`blocking[]` 的类型与说明；`excluded[]` 说明补一句「`origin` 只在 `blocking[]`」的口径）、`skill-commands.md` §5.4 两处（`--exclude` 行的留档说明、D-162 段「形状不变」句改为「增 `origin` 键，`decision` 词表不变」），本文授权；`diagnostics.md` / `checks.md` / `data-model.md` / `packages.md` / `studio-http.md` **零改动**（`/api/publish-record` 的值形状随 `blocking[]` 自然多一个键，路由与信封纪律不变）。
- **代码**：`packages/skill-cli`（`PublishRecord` 接口 + `excludeArchive` 写档值 + 旧记录推断函数）；`apps/studio`（`server/publish.ts` 的 `PublishRecordValue.blocking[].origin` + 解析容错走同一推断、`ui/features/publish/PublishPanel.tsx` 留档文案分支、`ui/app/messages.ts` 中英双份）。
- **测试**：skill-cli 单测（两类条目各自的 `origin`；旧记录缺字段时的推断）；Studio 端点测试（`/api/publish-record` 透传 `origin`）；UI 单测（两种文案分支）；既有 `publish.test.ts` 的「blocking[]/excluded[] 条目精确等于」断言随键集扩展。
- **决策表**：新增 D-193。
- **上游**：M07-R08「发布结论逐件定位留档」不规定字段含义，无冲突；不需要回补 `TRACEABILITY.md`。

## 3. 验收

1. `pnpm check` 全绿（含扩展后的精确断言）。
2. `pnpm docs:check` 全绿；`git diff` 证明冻结文档改动仅 `build-output.md` §10 与 `skill-commands.md` §5.4 的授权处。
3. 实跑证据（M07-R04，不以口头结果为准）：对「已发布 → 组照删到剩 1 张 → 带一个 `--exclude page:<id>` 再发布」的项目跑 `psb publish`，读 `dist/<locale>/publish-record.json`，`blocking[]` 恰为两条——一条 `{code: '', decision: 'exclude', origin: 'user'}`、一条 `{code: 'work.series_single_member', decision: 'exclude', origin: 'rule'}`；`excluded[]` 两条且不含 `origin` 键。
4. 旧记录可读：把一份 ADR-0052 时期写出的记录（升级条目无 `origin`）喂给 Studio 的 `/api/publish-record`，投影按推断给出 `'rule'`，界面文案走「系统挡下」分支。

## 4. 未决

1. **`revalidate`（修复后重发）仍未实现**：D-162 / ADR-0052 均登记为后续逐件修复流程。届时 `decision` 取 `'revalidate'` 且 `origin` 取 `'user'`（用户选择修复后重发），组合语义由本文 §2.3-3 预留，不需要再开 ADR 扩字段——但需要一轮实现与其验收。
2. **`origin` 是否要进 `psb publish` 的 stdout 值**：本轮只落盘到 `publish-record.json`（留档）与 Studio 投影；发布命令的成功值是否也带逐件 `origin`，等发布链的逐件修复流程一并定，避免先加一个没人消费的字段。
