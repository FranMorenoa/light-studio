# ADR-0020：阶段 1 收尾——典型/坏样本夹具、G-12 测量脚本与三处正文订正

- 状态：已接受
- 日期：2026-10-18
- 决策者：站长（用户）、主会话

## 1. 背景

阶段 1「内核最小闭环」的验收清单（`docs/dev/testing.md` §10）里还剩两项没落地：

1. **三份样本项目**（`minimal` / `typical` / `broken/*`）：`minimal` 已被内核单测在临时目录里复制使用，`typical` 与 `broken/*` 只有规格文字（testing.md §4.3 / §4.4），仓库里没有文件；`pnpm fixtures:verify`（testing.md §10 第 2 条）这条入口也不存在。
2. **G-12 性能预算**：`docs/specs/performance.md` 在 Round 18 冻结了四个预算数字，但测量脚本一直没有落地（当时明确「脚本排 P3 之后」）。

本轮按用户要求「先把阶段 1 收完再进 Studio」补齐这两项。过程中发现 testing.md 有两处与已实现内核不一致，一并订正。

## 2. 决定

### D-100（1）`typical` 的源语言是 `zh-CN`，订正 testing.md 两处 `zh-Hans`

`docs/dev/testing.md` §4.3 与 §4.4 的 `E2E-09` 把典型样本的源语言写成 `zh-Hans`，但仓库里已经是 `zh-CN`：

- `packages/i18n/src/locales.ts:10`：`export const SOURCE_LOCALE = 'zh-CN';`
- `docs/architecture/packages.md` §5.13 的公开面注释：`SOURCE_LOCALE: Locale; // 'zh-CN'，缺键回退目标`
- i18n 的消息目录是 `packages/i18n/src/messages/{zh-CN,en}/`
- ADR-0016 与 ADR-0017 的文案键也都按 `zh-CN` 记

一个语言标签只有一处权威，所以改正文不改实现：testing.md §4.3 的「源语言 zh-Hans」改为「源语言 zh-CN」，§4.4 的 `E2E-09` 里 `dist/zh-Hans` 改为 `dist/zh-CN`。

### （2）`broken/*` 按 testing.md §4.4 的六个 case 落地，`sha-mismatch` 推迟、`readonly-acl` 维持人工

已落地的六个坏样本（`tests/fixtures/broken/<case>/`，每个目录只坏一处，直接进 Git，目录名与 §4.4 表逐条对齐；为什么没有生成脚本见第（5）条）：

| case | 造的故障 | 期望命中 | 验收断言 |
| --- | --- | --- | --- |
| `missing-original/` | 删掉一张被引用的原图 | `media.missing_original`（error） | check / build 退出码 1；不写 `dist/`；`project.json` 不变 |
| `dup-slug/` | 两个页面同语言同地址 | `address.duplicate`（error） | 同上 |
| `cover-not-in-members/` | 组照封面指向非成员素材 | `work.cover_not_in_members`（error） | 同上 |
| `missing-layout/` | 用户模板缺一类页面 kind 的版式 | `template.missing_layout`（error） | 同上；构建拒绝后 `dist/` 根本不存在 |
| `schema-too-new/` | `project.json.schemaVersion` 高于程序支持 | 版本门（不进 `diagnostics[]`） | `errorKind: 'version'`、`exitCode: 6`、`state` 带 `found`/`supported`；不写 `dist/`、不改 `project.json` |
| `sha-mismatch/` | 同尺寸不同内容覆盖原图（文件名不变） | `media.sha256_mismatch`（error） | **`it.skip`**：样本本身有效，等检查输入补上哈希通道再打开 |

`readonly-acl/` 不做自动化样本：testing.md §9 已经规定「常规回归注入 `EPERM`，真 ACL 只保留一条人工验证」，在自动化里做 `icacls /deny` 受 CI 账户权限影响、清理失败还会污染后续用例。

推迟的一项（不删规格，写进 testing.md §4.4 的注记）：

- **`sha-mismatch`**：`packages/checks/src/index.ts` 的哈希比对要求 `assetFileFacts()[].sha256 !== undefined`，而 `packages/skill-cli/src/check-input.ts` 的资产事实只有 `{ exists, readable, bytes }`；要支持得先给检查输入加哈希通道（与 D-066 同类问题：附加事实不进 `Result`），属于契约改动，不在收尾轮做。

### （3）G-12 测量脚本落地为 `pnpm perf:measure`，基线随本轮记录

新增：

- `scripts/measure-performance.mjs`：外壳。起 vitest 子进程跑 `tests/perf/measure.test.ts`（用独立的 `scripts/measure.vitest.config.mjs`，只跑这一个文件），读回 `PERF_RESULT` JSON，打印人读摘要与机器可读 JSON。
- `tests/perf/measure.test.ts`：实际测量。用 `tests/fixtures/typical` 的副本跑 `check` 与 `build` 各三次取中位数；设备信息、Node 版本一并记录。
- 默认 `vitest.config.ts` 明确 `exclude: ['tests/perf/**']`——性能测量不进 `pnpm check`（performance.md §3.4）。

**本机基线（2026-10-18，i9-14900HX / 32 核 / 32GB / Node v24.11.1）**：

| 预算项 | 上限 | 实测 | 状态 |
| --- | --- | --- | --- |
| B-01 导入 50 张 | ≤90s | — | 不可测：media 派生档未实现 |
| B-02 单图派生 | ≤2s/张 | — | 不可测：同上 |
| B-03 内存峰值（构建 typical） | ≤1GB | **137.3MB** | 通过 |
| B-04 预览首屏 | ≤1.5s | — | 不可测：Studio 未实现（阶段 2） |

信息项：`check` 中位数 15.5ms，`build` 中位数 141.2ms。

B-01 / B-02 / B-04 记为 `not-measurable` 而不是「通过」：预算在 `performance.md` 里已冻结，缺的是被测实现，等对应阶段落地后同一脚本直接补测。

### （4）三样本验收入口 `pnpm fixtures:verify`

`scripts/check-fixtures.mjs` 只做两件事：找出存在的 `tests/fixtures/verify-*.test.ts`、起 vitest 跑它们。断言全在测试文件里（纯 TS，经 `@psb/source` 解析，D-060），外壳不重复实现。`minimal` 没有独立 verify 文件（内核单测已在临时目录里复制使用），脚本按存在性跳过并打印实际跑了哪些。

### （5）夹具直接进 Git，不写生成脚本（订正 testing.md §4.1 与 §4.6）

testing.md §4.1 原写「`broken/*` 由生成脚本产出，脚本也进 Git」，§4.6 又要求「生成脚本 `tests/fixtures/generate.mjs` 必须幂等」。本轮决定**不引入生成脚本**，夹具文件直接进 Git，理由三条：

1. 夹具内容已经足够小且稳定（`typical` 27 个文件、`broken/*` 每个 5～9 个文件，占位图是 8×8 PNG）；生成器要做的事只是把同一份数据从代码里再写一遍，等于把内容维护两份，最容易发生的故障是「脚本改了、Git 里的夹具没重跑」。
2. 幂等要求真正想保证的是「产物字节稳定、可比对」，这件事现在由验收用例直接兜住：`verify-typical.test.ts` 逐张校验 `assets.json` 的 sha256 与真实字节、`verify-broken.test.ts` 校验每个 case 的 `codes`/`severity`/`target`/`params`，夹具改坏了测试立刻红。
3. 生成脚本只在「需要频繁重造大样本」时才划算；等阶段 2 出现更多样本、或占位图换成真实照片时再补，届时按 §4.6 的幂等要求写。

testing.md 的改法：§4.1 该行改为「是（直接进 Git；生成脚本见 §4.6 的说明）」，§4.6 第一条改为「若引入生成脚本（目前没有），必须幂等：连跑两次产物目录指纹相同」，其余稳定性要求（LF、无绝对路径、无 BOM）不变。

## 3. 影响

- `docs/dev/testing.md`：§4.3 / §4.4 两处 `zh-Hans` → `zh-CN`；§4.4 补「未落地两种」注记；§10 第 2 条的入口名与实际脚本对齐。
- `docs/specs/performance.md`：§3.4 补脚本名与「本机基线」引用（不改预算数字）。
- `docs/ROADMAP.md`：阶段 1 的剩余项清零，`typical` / `broken/*` / G-12 脚本从「未开始」移入「已完成」。
- 新增文件：`tests/fixtures/typical/**`、`tests/fixtures/broken/**`、`tests/fixtures/verify-{typical,broken}.test.ts`、`scripts/check-fixtures.mjs`、`scripts/measure-performance.mjs`、`scripts/measure.vitest.config.mjs`、`tests/perf/measure.test.ts`。
- `package.json`：新增 `fixtures:verify`、`test:fixtures`、`perf:measure`。

## 4. 风险与遗留

- **风险**：`typical` 的占位 PNG 是二进制，进 Git 会让仓库变大（11 张、每张几百字节的 1×1 PNG，总计不到 20KB，可接受）。
- **遗留**：`sha-mismatch` 与 `readonly-acl` 两个坏样本按上文推迟；`schemaVersion` 过高的 `exitCode: 6` 已由 `project-io` 的 `readSchemaVersion` + `skill-cli` 的 `version` 分支实现，本轮只补了坏样本覆盖不到的端到端断言，不改实现。
