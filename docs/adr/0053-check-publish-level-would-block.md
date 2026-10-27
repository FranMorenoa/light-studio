# ADR-0053：`psb check --level publish` / `psb verify` 呈现发布级升级——值契约增 `wouldBlock[]`（只增字段）

- 状态：已接受（2026-10-27 主会话落定；执行站长 2026-10-27 对收口批手记 §2.1 的拍板选项 2「只读链也必须可观测」）
- 日期：2026-10-27
- 决策者：主会话（授权依据：收口批工作树手记 §4.1「ADR 由主会话开（本树职权外）」；产品语义仍为 ADR-0002 §30 C-Q01 与 ADR-0052，本文只定只读链的呈现路径）
- 关联：`docs/records/2026-10-26-closeout-工作树手记.md` §2.1 / §4.1（本文关闭该拍板项）、ADR-0052 §2.2-1（四条链的字面出处，本文补齐其只读链）、ADR-0002 §30 C-Q01（双级语义与「不新增 code」）、D-038（validation 拥有升级语义与 `wouldBlock`）、`docs/specs/skill-commands.md` §3.2 第 5/6 条与 §5.2、§9 断言 5（别名等价）、`docs/specs/checks.md` §5（`Conclusion` 形状，本文不动）、ADR-0048（读盘注入同构先例）、`docs/architecture/packages.md` §5.7（validation 拥有阻塞语义）

## 1. 背景

ADR-0052 §2.2-1 字面点名四条发布级链要注入「曾公开」事实：`psb check --level publish`、`psb verify`、`runPublish` 的前置校验、Studio 发布面板。收口批（`feat/closeout-batch`，S3 `be200fe`）只接了后两条——Studio 发布面板与 `runPublish` 共用同一入口，注入落在 `build-shared.ts` 的 `publishInputCheck`。只读的 `psb check` 没接，工作树手记 §2.1 的理由是：升级条目是 `warning` 级，而 `check` 命令的每个合法出口（`diagnostics` / `counts` / `conclusions` / `exitCode`）都无法表达「这条 warning 在发布时会变成逐件阻塞」，注入了也是死代码；且值形状的键名被 `check.ts:56-63` 注为「契约的一部分……不能顺手改名或增删」。

站长 2026-10-27 拍板选项 2：**只读链也必须可观测**，路径为先开 ADR 改值契约、再按 ADR 接线。

**一处引用纠正**（本文同时销掉它，避免后续按错权威办事）：手记 §2.1 / §4.1 写的「`checks.md` §5.2 值形状」不存在——`checks.md` §5 是 `Conclusion` 的形状（无 §5.2 分节），命令的输出值归 `skill-commands.md` §5.2，信封的通用纪律归同文 §3.2。`check.ts:56-63` 那句「键名是契约的一部分」是**代码注释级的自我约束**，不是冻结文档条目。但本文仍然必要，原因不是「不能加字段」（§3.2 第 6 条明写 `schemaVersion: 1` 之内**只增字段**合法，`durationMs` 就是循此加入的），而是两条真约束：

1. **§3.2 第 5 条**：`value` 里的诊断不扁平化，`check` 的告警只出现在 `conclusions[].diagnostics`，「同一事实两处存放必分叉」。新字段若只是把诊断抄一份到顶层，就是这条的反例。
2. **§5.2 的「读」清单**：`--level publish` 目前只读 `dist/<locale>/site-manifest.json` 与产物字节；注入「曾公开」事实要读 `dist/<locale>/publish-record.json`，这是该命令的一项**新读盘**，必须落进冻结文档。

## 2. 决定（D-192）

### 2.1 原结论

`psb check --level publish` / `psb verify` 不读上一版发布记录、不注入「曾公开」事实；曾公开的一图组照在只读链上只呈现为一条普通 `work.series_single_member` warning，调用方（含用户侧编码智能体）无从得知「下一次发布它会被逐件挡下」。ADR-0052 §2.2-1 的四链字面与实现存在单链偏差，收口批手记 §4.1 登记为「已知偏差、待 ADR」。

### 2.2 新结论

只读链在**发布级**呈现升级判定，五条：

1. **注入面**：`--level publish`（含别名 `verify`）在装配 `CheckInput` 时注入与发布链**同一份投影**——复用 `readPrevPublishedWorkIds`（`packages/skill-cli/src/check-input.ts`），不另写第二套读盘逻辑。`save` / `relation` / `source` 三级**不注入、不读发布记录**（保存级语义零变化，C-Q01 双级分立）。
2. **新字段**：`check` 命令成功值（`CheckCommandValue`）增**可选**字段 `wouldBlock`，元素形状 `{ code, target, reason }`：
   - `code`：升级所依据的真 code（当前唯一取值 `work.series_single_member`）；
   - `target`：与诊断同形状的目标（`{ kind: 'work', id }`）；
   - `reason`：`'previously-published'`（与 validation `BlockingItem.reason` 同一 union，当前单值）。
   仅在 `--level publish` 且命中时出现且非空；其余情况**整个字段省略**（不是空数组），与既有可选字段 `session?` 同型。命名理由见 §2.3-3。
3. **形状约束（守 §3.2 第 5 条）**：`wouldBlock[]` 只承载**升级判定**，不承载诊断——每一项的 `(code, target)` 必须同时出现在本次 `conclusions[].diagnostics` 里，且**不得**复制 `params` / `evidence` / 文案。它是「诊断 + 一项诊断里没有的额外事实（上一版发布记录）」推出的结论，不是诊断的第二份存放。该约束由**契约测试**钉住（`tests/contracts/`，与 T7 同层、随 `pnpm check` 跑），不进 `skill-commands.md` §9 提到的 `scripts/check-skill-commands.mjs`——**该脚本在仓库里不存在**（§9 的七组断言是规划态门禁：`pnpm docs:check` 只跑 `check-agent-docs.mjs`，`pnpm commands:check` 跑的是另一件事——`.agents/skills/` 卡片 ↔ `args.ts` 的对账）。本轮不补该脚本，缺口另记 §4-4。
4. **退出码不变**：`wouldBlock[]` 非空**不**改退出码。§5.2 的退出码只由结论 `verdict` 决定（`0` 无阻塞 / `1` 有 `fail`），warning 永不改码（§3.3、`check-run.ts`）。语义依据：C-Q01 的双级分立——**阻塞发生在发布动作**，只读命令陈述的是「若现在发布，这些件会被逐件挡下」，不是「本次检查失败」；且 §9 断言 5 要求 `verify` 与 `check --level publish` 逐字节等价，改退出码会连带改 `verify` 的既有语义与全部消费方。
5. **读盘增项**：§5.2 的「读」增 `dist/<locale>/publish-record.json`（仅 `--level publish`）。缺失 / JSON 损坏 / 形状不对 → **不注入、不升级、不报错**（ADR-0048 `readPrevManifest` 同构，「缓存不是真相」）。`dist/` 不存在时既有口径不变（`artifactPresent: false` + `build.stale`，§5.2 末条），此时无记录可读，`wouldBlock` 自然省略。

**不动的东西**（逐条写明，避免实现时顺手扩面）：`packages/checks` 零改动（升级不在规则层，ADR-0052 §2.4）；`checks.md` §5 的 `Conclusion` 形状一字不动（新字段在**命令值层**，不在结论层——结论是「受检状态的判定」，升级是「发布门的处置」，两层不同物）；诊断码表、severity 词表、params 键集零改动（不新增 code，沿用 ADR-0052）；`--level` / `--only` / `--assert-writable` 三参数与校验规则不动；只读性质不动（仍一个字节都不写、不取锁、不 commit，§5.2 / §4.2）。

### 2.3 为什么这样

1. **为什么不在 `conclusions[]` 里标**：`Conclusion` 的形状冻结在 `checks.md` §5，且它描述的是「某条规则对某份受检输入的判定」，而升级依赖的额外事实（上一版发布记录）**不属于任何规则的受检输入**——把它塞进 conclusion 会让 `inputDigest` / `externalInputs` 的过期语义失真（记录变了，但受检输入没变，结论该不该 stale？无解）。放在命令值层，`Conclusion` 的过期语义保持干净。
2. **为什么不给 `work.series_single_member` 加 params 键**：`diagnostics.md` §6.3 冻结了该 code 的 params 键集（`workId` / `memberCount`），加键是诊断契约变更，且 ADR-0052 已定「不新增 code、不动码表」；把发布门的事实塞进保存级也会出现的诊断 params，正好破坏 C-Q01 的双级分立。
3. **为什么字段叫 `wouldBlock` 而不是 `publishBlocking`**：validation 的 `BlockingItem` 已有一对布尔 `blocked`（可写模式下真挡了）/ `wouldBlock`（只读模式下会挡但没挡），D-038 与 `packages.md` §5.7 都用这个词；`publish-record.json` 的 `blocking[]` 则是**已发生**的逐件留档。只读命令里没有任何东西被挡，用 `wouldBlock` 与既有词汇对齐，也与「已发生留档」区分开——避免 `publishBlocking` 与 `blocking[]` 两个名字指向两种时态。
4. **为什么不做成 Studio 界面呈现**：拍板 §4.1 的原文面是 CLI（`psb check --level publish` / `psb verify` / 输出值契约）。本文把字段送到 `POST /api/check` 的值里（服务端投影类型同步），界面呈现另列 §4 未决——它会牵动 i18n 双份文案与检查面板视觉基线，与本文的契约层决定不是一件事，混在一轮里会让「值契约是否合法」的验收被界面观感拖住。
5. **为什么用户侧 Skill 卡片本轮不改**：`.agents/skills/` 16 份卡片**没有**枚举 `check` 的值键名（`artifactPresent` / `conclusions` 等在卡片里零命中），加字段不造成卡片与实现漂移；改卡片等于改产品行为，要同步 ADR-0032～0035 并重算 `.agents/_shared/version.json` 的 sha256（AGENTS.md §9）。要不要教智能体主动读 `wouldBlock`，列 §4 未决，由站长按产品需要另开一轮。

### 2.4 影响下游

- **冻结契约**：`skill-commands.md` §5.2 两处（「读」增 `publish-record.json`；新增一条成功值字段说明与「不改退出码」口径），本文授权；`checks.md` / `diagnostics.md` / `build-output.md` / `data-model.md` / `packages.md` **零改动**。
- **代码**：`packages/skill-cli`（`commands/check.ts` 的 `CheckCommandValue` + 注入与装配接线，复用 `check-input.ts` 的 `readPrevPublishedWorkIds` 与 `build-shared.ts` 的 `publishInputCheck`）；`apps/studio/src/server/state.ts`（`CheckCommandValue` 的镜像类型「字段照抄」处同步 + `POST /api/check` 透传）。`packages/checks` / `packages/validation` 预期零改动（升级分支已在 ADR-0052 落地）。
- **测试**：契约测试一条（`tests/contracts/`，与 T7 同层，钉 §2.2-3 的两件事——每项 `(code, target)` 必在 `conclusions[].diagnostics` 中、非发布级不出现该键）；skill-cli 单测（发布级注入命中 → `wouldBlock` 一项；从未公开 → 省略；记录缺失 / 损坏 → 省略；缺省三级 → 省略且不读发布记录）；别名等价（`verify` 与 `check --level publish` 同时带该字段，逐字节等价口径不变，§9 断言 5）；Studio 端点测试（`POST /api/check` 值透传）。
- **决策表**：新增 D-192。
- **收口批工作树**：本文落地后 `feat/closeout-batch` 续轮按 §2.2 接线；手记 §2.1 的「已知偏差」状态由本文销项（ADR-0052 §2.2-1 的四链字面自此与实现一致）。

## 3. 验收

1. `pnpm check` 全绿（含 §2.2-3 的新契约测试与新增单测）。
2. `pnpm docs:check` 全绿；`git diff` 证明冻结文档改动仅 `skill-commands.md` §5.2 两处。
3. 实跑证据（留档进本轮报告，不以口头结果为准，M07-R04）：对「已发布 → 组照删到剩 1 张」的项目跑 `psb check --level publish`，stdout 的 `value.wouldBlock` 恰为一项、`exitCode` 为 `0`；同一项目跑 `psb verify`，stdout 除 `command` / `durationMs` 外逐字节相同（§9 断言 5）。
4. 保存级零变化：`psb check`（缺省三级）的 stdout 不含 `wouldBlock` 键，且**不产生对 `dist/` 的读**（`--level` 未含 publish 时不读发布记录）。

## 4. 未决

1. **Studio 检查面板是否呈现 `wouldBlock`**（本文只送到 `/api/check` 的值里）。建议：呈现一行「N 件曾公开的一图组照将在发布时被逐件挡下」，牵动 i18n 双份 + 检查面板视觉基线，另开一轮。
2. **`.agents/skills/` 是否教智能体读 `wouldBlock`**（`psb-audit` / `psb-publish` 两张卡最相关）。改卡片要同步 ADR-0032～0035 + 重算 `version.json`，按产品需要另开一轮。
3. **`wouldBlock[]` 将来是否承载 `previously-published` 以外的 reason**：`reason` 的 union 由 validation 的 `BlockingItem.reason` 单点持有，扩值时以那一处为准，本文不预留第二处词表。
4. **`skill-commands.md` §9 的七组断言没有实现物**（本文之前既有的脱节，不在本文范围内修）：§9 写明「一个只读脚本 + 七组断言，进 CI 的 `docs:check`，一条命令 `node scripts/check-skill-commands.mjs`」，但仓库里没有该脚本——`pnpm docs:check` 只跑 `check-agent-docs.mjs`（9 条规则），`pnpm commands:check` 跑的是 `.agents/skills/` 卡片 ↔ `args.ts` 的对账（另一件事）。补脚本等于实现七组断言，是一轮独立的活；或按 ADR-0051 同型勘误 §9 的措辞。**建议另开一轮，由站长定「补脚本」还是「改文档」**；在该轮之前，本文 §2.2-3 的约束一律落契约测试，不引用不存在的门禁。
