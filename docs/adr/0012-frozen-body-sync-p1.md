---
title: ADR-0012 第二批：把冻结正文对齐已经拍板的 D-051 / D-052 / D-055 / D-059
summary: P1 回填跨包形状时撞到六处「冻结正文与已拍决定或实现不一致」；逐处订正正文而不是让代码将就——Result 不进 core-schema、checkAddressFormat 返回 boolean、LockInfo 归 core-schema、DIAGNOSTIC_CODES 是 spec 行、夹具层目录入表、保留字举例改为路由词
status: accepted
date: 2026-10-18
deciders: 站长（授权「纯技术细节按长期最优方案定」）+ 主会话
sources:
  - docs/architecture/packages.md
  - docs/specs/checks.md
  - docs/dev/testing.md
  - docs/adr/0009-stage-1-integration-decisions.md
  - docs/adr/0010-reserved-address-home-and-lock.md
  - docs/ARCHITECTURE.md
---

# ADR-0012 第二批：冻结正文对齐已拍的 D

## 1 背景

P1 把跨包共享形状收进 `core-schema` 时，实现与冻结正文撞了六处。按「同一件事只有一处权威」，遇到这类冲突只有两条路：改代码去迁就旧正文，或订正正文让它与已拍的 D 一致。前一条会把已经想清楚的决定（D-051：L0 不该规定所有包的失败容器）重新推翻，所以本轮一律**订正正文**。

其中 A-02～A-06 由工作树 A 写进手记（`docs/records/2026-10-18-A-工作树手记.md`），主会话裁定后在这里一并落地；A-07 无需动作（`evidence.range` 已按契约统一为 `[start, end]`）；A-08 是包内过时记录文档，属本轮顺手清理，不在本 ADR 的冻结正文范围内。

## 2 决定（D-061）

逐处订正如下（左边是原句要点，右边是新正文，依据列写「凭什么」）：

| # | 文件与位置 | 原正文 | 订正为 | 依据 |
| --- | --- | --- | --- | --- |
| 1 | `packages.md` §2 G1 表 | `Result<T>` / `Diagnostic` / `Severity` / `DiagnosticTarget` / `Conclusion` **五个**形状定义在 `core-schema` | 四个形状（`Diagnostic` / `Severity` / `DiagnosticTarget` / `Conclusion`）在 `core-schema`；**`Result<T>` 不共享**，各包自带同形别名 | D-051：L0 若规定失败容器，就绑死了所有包改形状的自由 |
| 2 | `packages.md` §5.1「拥有」行 | 「…五个横切形状；`DIAGNOSTIC_CODES`…」 | 四个横切形状 + `DiagnosticCode` / `DiagnosticCodeSpec` / `DiagnosticCategory` + `LockInfo` / `LockMode` + `DIAGNOSTIC_CODES`（46 条 spec 行） | 与 P1 落地后的导出面一致 |
| 3 | `packages.md` §5.1「不拥有」行 | 未提 `Result` | 补一条：`Result<T>` 的具体形状（各包自带，D-051） | 同 #1 |
| 4 | `packages.md` §5.1 代码块 | `export type Result<T> = …` 一行；`DIAGNOSTIC_CODES: readonly DiagnosticCode[]`；`checkAddressFormat(slug): Result<string>`；没有 `LockInfo` | 删 `Result` 行；改为 `readonly DiagnosticCodeSpec[]` 并注明 `DiagnosticCode` 由它派生；`checkAddressFormat(slug): boolean`（长度与字符集；父前缀与唯一性在 `checks`）；补 `LockInfo` 一行（形状在这里，读写协议在 `project-io`）；`RESERVED_ADDRESSES` 的注释从「D-Q05 写死」改为「12 个路由词，见 D-054 / D-059」 | D-051（无 `Result`）+ D-050（跨字段判定归 `checks`）+ D-052（`LockInfo` 形状上收）+ D-059（清单口径） |
| 5 | `packages.md` §5.2 代码块 | `export interface LockInfo { … }`（形状定义在 `project-io`） | `export type { LockInfo } from '@psb/core-schema';`，并在「拥有」行注明形状在 `core-schema` | D-052：跨包共享形状只能来自 `core-schema` |
| 6 | `testing.md` §3.3 目录表 | 只有 `tests/unit/**` / `contract` / `fixtures/<样本>` / `e2e` | 增一行 `tests/fixtures/git-service/`：真实 Git 进程用例的夹具（`F-GIT-01`～`04`，从单元层迁入） | D-055：真实 Git 用例归夹具层 |
| 7 | `checks.md` §4「每条规则的绑定与后果」表 CHK-01 行 | 举例「存下保留字（`admin` / `api` / `sitemap`）」 | 改为固定页面路由词「（`works` / `index` / `assets`）」 | D-059 / ADR-0010：canonical 12 词是固定页面路由，不是系统目录 |
| 8 | `packages.md` §5.1 的 `Conclusion` 行 + `ARCHITECTURE.md` §11.5 的 `Conclusion` 代码块 | 两处各自重述一套字段（缺 `level`、`verdict` 少 `stale`/`unknown`、`inputs` 是 `{path,sha256}[]`），与 `checks.md` §5 的权威定义不一致 | 两处都改成**不重述字段**，只写「字段以 `checks.md` §5 为准」；`core-schema` 里的 `Conclusion` 类型按 `checks.md` §5 落地（同批补上，此前代码里根本没有这个类型） | ADR-0001：`Conclusion` 形状以 `checks.md` §5 为准，别处「重述即分叉」 |

## 3 后果

1. `packages.md` §5.1 从此与 `core-schema` 的实际导出面一一对应；下游再读到 `Result<T>` 时，正文会明确告诉它「各包自带」。
2. `checkAddressFormat` 的契约变成 `boolean`：它只回答「格式合法吗」，`reason` 由 `checks` 的 `inspectSlug` 给（那里才有诊断参数）。若将来需要把原因下沉到 L0，另开 ADR 并连着 `checks` 一起迁。
3. `LockInfo` 的**形状**与 `.lock` **协议**分开记：形状在 `core-schema`，协议（四必填 + 三可选、取锁语义）仍在 `project-io`，两者不冲突（D-052 + ADR-0003）。
4. `tests/fixtures/git-service/` 进目录表之后，下一棵树不会再把它当「无主目录」而在单元层复制一遍。
5. 冻结正文的这次改动全部是「删/改句子使其与已拍 D 一致」，没有新增产品决定；`packages.md` 的 frontmatter 与 `checks.md` / `testing.md` 的冻结状态不变。

## 4 验证

1. `pnpm check` 全绿；`core-schema` 的导出面与 `packages.md` §5.1 逐条对得上（`Diagnostic` / `Severity` / `DiagnosticTarget` / `Conclusion` / `DiagnosticCode` / `DiagnosticCodeSpec` / `DiagnosticCategory` / `DIAGNOSTIC_CODES` / `LockInfo` / `LockMode` / `RESERVED_ADDRESSES` / `ADDRESS_MAX_LENGTH` / `graphemeCount` / `checkAddressFormat` / 六类 schema）。
2. `pnpm docs:check` 八条全绿（新增 ADR 后索引由 `--write-index` 重生成、编号连续）。
3. `git diff` 对三份冻结文件只有 §2 表列出的八处，没有顺手改别的句子。
4. `Conclusion` 类型的字段与 `checks.md` §5 逐字一致（`level` 四值、`verdict` 含 `stale`/`unknown`、`inputs` 是 `string[]`）；`tests/unit/core-schema/conclusion.test.ts` 固定这四条。

## 5 被否决方案

- **让代码迁就正文**：在 `core-schema` 里加 `Result<T>` 并让 `checkAddressFormat` 返回它——与 D-051 正面冲突，等于用一个刚拍板的决定换一份旧签名；而且会把「失败容器」绑死在 L0。
- **只改 `checkAddressFormat`、不动 G1**：G1 是「五个形状都归 L0」的源头，改一半会让下一个人照着 G1 继续找 `Result`。
- **把夹具层目录留在正文之外**：目录表是测试分层的唯一落点，缺一行就会有人重新在单元层起一个 `git-service` 夹具。
