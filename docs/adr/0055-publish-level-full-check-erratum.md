# ADR-0055：ADR-0053 勘误——显式 `--level publish` 展开为完整检查（`--level` 语义的唯一改动点）

- 状态：已接受（2026-10-27 主会话落定；站长 2026-10-27 对 R2 复验结论拍板「接受，补 ADR 后汇流」）
- 日期：2026-10-27
- 决策者：主会话（授权依据：站长 2026-10-27 拍板；执行依据：收口批续轮 R2 工作树手记 §5.1 的登记）
- 关联：ADR-0053（被勘误方——其 §2.2 五条决定与 §2.3 五条理由**全部不变**，本文只勘误其「不动的东西」一条对既有行为的错误假设）、`docs/records/2026-10-26-closeout-工作树手记.md` §5.1、`docs/records/2026-10-26-closeout-report.md` §8.3 / §8.5-1、`docs/specs/checks.md` §2 与 §3.4、`docs/specs/skill-commands.md` §5.2 与 §9 断言 5、`docs/specs/build-output.md` §11、`apps/studio/src/server/state.ts` 的发布面板同链口径

## 1. 背景

ADR-0053 §2.2 定「只读链在发布级呈现升级判定」，其中第 3 条要求 `wouldBlock[]` 每一项的 `(code, target)` 必须同时出现在本次 `conclusions[].diagnostics` 里（守 `skill-commands.md` §3.2 第 5 条），第 4 条要求退出码不变；同节「不动的东西」写「`--level` / `--only` / `--assert-writable` 三参数与校验规则不动」，§2.4 也只把 `apps/studio/src/server/state.ts` 列为接线点。

R2 实现轮核出这三者在改动前的命令行为下**不可能同时成立**：

1. 改动前 `--level publish` 只选中发布级规则——`packages/checks` 的 `RULE_LEVELS` 里只有 CHK-12 是 `publish` 级；而升级依据的 `work.series_single_member` 由关系级 CHK-08 发出。
2. 因此窄口径下 `check --level publish` 的 `conclusions[].diagnostics` 永远不含该 code，`wouldBlock` 永远只能为空——ADR-0053 §3-3 的验收（该命令上 `wouldBlock` 恰一项）无法达成，§2.2-3 的形状约束与 §3-3 的验收互斥。
3. `checks.md` §2 写的是「发布是独立的一轮完整检查，不继承预览结论」「每次发布重跑完整检查」；`apps/studio/src/server/state.ts` 的发布面板链（`POST /api/check`，`level: 'publish'`）从接线起就传 save+relation+source+publish 四级。CLI 侧的窄口径属于与产品口径不一致的旧行为，而非有意设计。

## 2. 决定（D-194）

**显式含 `publish` 的 `--level` 请求展开为完整检查：`save` / `relation` / `source` / `publish` 四级全部运行。** 细则：

1. `psb check --level publish` 与别名 `psb verify` 的规则集为全四级；`value.level` 报告展开后的实际级别集 `['save','relation','source','publish']`，`conclusions[]` 含 12 条规则（此前仅 CHK-12 一条）。任何显式含 `publish` 的组合（如 `--level save,publish`）同样展开。
2. 未给 `--level` 的缺省三级（`save,relation,source`）不变；`--only` 仍赢过级别选择（`runChecks` 内部既有语义）；参数取值校验规则（必须来自 `checks.md` §2 四级、可重复）不变。
3. **退出码契约不变**：仍只由结论 `verdict` 决定（`0` 无阻塞 / `1` 存在 `fail`）。变化只在「哪些规则参与判定」——保存 / 关系 / 源码级的既有错误现在也进发布级检查的结论集，并按其 `verdict` 影响退出码。
4. ADR-0053 §2.2 的五条决定与三条约束（只增字段、不复制诊断、不改退出码）**全部不变**；`wouldBlock` 仍只在发布级、仅命中时出现且非空。本文只把 §2.2「不动的东西」里对 `--level` 既有行为的错误假设改正为「参数面与校验规则不动，`publish` 的规则集按 `checks.md` §2 展开」。
5. `packages/checks` 零改动（`RULE_LEVELS` 仍是 CHK-12 唯一 `publish` 级）；不新增 code；不改 `Conclusion` 形状。展开发生在 `packages/skill-cli/src/commands/check.ts` 的 `resolveLevels`。

## 3. 为什么

1. **ADR-0053 自身的形状约束要求它**：`wouldBlock` 不是诊断的第二份存放，必须与依据的诊断同框；让依据的诊断进结论集的唯一诚实方式是让发出它的规则参与这一轮检查。「内部跑但不报」等于对 stdout 撒谎，且同样违反「`value.level` 陈述实际跑了什么」。
2. **`checks.md` §2 的冻结文本即此口径**：发布是「完整的一轮检查」——§3.4「发布级（1 条聚合规则）」说的是**该级新增**规则只有 CHK-12，不是「发布级只跑 CHK-12」。窄读法把「级」当成了「轮」。
3. **Studio 早已是宽口径**：`state.ts` 的 `check('publish')` 自接线起传四级；本勘误把 CLI 与产品链对齐，不是新造语义。
4. **代价与收益**：`psb verify` / `check --level publish` 变慢、变严，可能报出改动前看不到的保存 / 关系 / 源码问题——这正是「发布前自检」应有的样子（`build-output.md` §11 的八项仍逐项在内，只是不再穷尽）。`verify` 与 `check --level publish` 的逐字节等价（`skill-commands.md` §9 断言 5）不受影响：两条命令走同一路径。
5. **为什么不要求调用方写 `--level publish,relation`**：站长 2026-10-27 的拍板原文是「`psb check --level publish` / `psb verify` 必须能呈现升级信息」；要求调用方再补一个级别，等于把可观测性退回给「知道内情的人」，与拍板目的相反。

## 4. 影响下游

- **冻结契约**：`skill-commands.md` §5.2 的 `--level` 行补一句「显式含 `publish` 时展开为四级完整检查（ADR-0055 / D-194），`value.level` 报告展开后的级别集」——本 ADR 授权，本批唯一冻结改动。`checks.md` / `build-output.md` / `diagnostics.md` / `data-model.md` / `packages.md` 零改动。
- **代码**：`packages/skill-cli/src/commands/check.ts` 的 `resolveLevels`（已在 R2-1 `83253d6` 落地，本 ADR 追认其为契约行为而非局部实现细节）；无其他源码改动。
- **测试**：`tests/unit/skill-cli/lock-matrix.test.ts` 的 verify 级别断言已随之为四级（`83253d6`）；`tests/contracts/check--would-block.test.ts` 与 `tests/unit/skill-cli/check.test.ts` 的 `wouldBlock` 用例不变。
- **决策表**：新增 D-194。

## 5. 验收

1. `pnpm check` 全绿。
2. `pnpm docs:check` 全绿。
3. 实跑 `psb check --level publish` 的 `value.level` 为四级，且与 `psb verify` 除 `command` / `durationMs` 外逐字节相同（R2 报告 §8.3 的 stdout 证据可复用，见 `tests/.tmp/r2-evidence/`）。
4. `git diff` 证明冻结文档改动仅 `skill-commands.md` §5.2 一处。

## 6. 未决

无。
