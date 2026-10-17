# 贡献指南

本文件讲「怎么把一个改动交进来」：从切分支到被合并之间，你需要知道的环境、格式、门禁与流程。规则入口只有一处：根 `AGENTS.md`；进度只看 `docs/ROADMAP.md`。本文不复制它们，也不维护第二份进度表。

## 1. 这份文件管什么

- 管：环境版本、仓库形状、分支与 PR 流程、提交信息的格式要求、changeset、改冻结文件的流程、首次 PR 的期望、评审去向。
- 不管：测试分层与命令预算（`docs/dev/testing.md`）、代码风格细则（`docs/contributing/style.md`）、提交信息细则（`docs/contributing/commits.md`）、评审细则与自检清单（`docs/contributing/review.md`）、决策理由（`docs/adr/`）、治理与 CLA 条款（`GOVERNANCE.md`）。
- 同一个事实只在一处展开，其它地方只给指针。**重述即分叉**：两处说法不一致时，读的人没有办法判断哪个算数。

## 2. 环境

| 项 | 值 | 依据 |
| --- | --- | --- |
| 运行时 | Node 24 LTS | 根 `package.json` 的 `engines`；版本单点见 `docs/dev/toolchain.md` §2 |
| 包管理 | pnpm（workspace） | `pnpm-workspace.yaml`、`packageManager` |
| TypeScript | 6.0.3，锁死 | D-028：typescript-eslint 8 的 peer 上限是 `<6.1.0` |
| ESLint / Prettier | 10 / 3 | D-028 |
| 单元与契约测试 | vitest | `docs/dev/testing.md` §1 |
| 端到端 | Playwright，另跑 | `docs/dev/testing.md` §1、§5 |

一次性的准备是 `pnpm install`。环境齐全的判据不是「装完了」，而是 `pnpm check` 全绿。

版本不要手动钉：用 `corepack enable` 让 pnpm 按 `packageManager` 自动取版本；Node 版本用 `.node-version`（nvm / fnm 读它）。装错的表现是 `pnpm install` 直接失败——这是 `engine-strict` 在起作用，不要关掉它。完整的版本清单、依赖准入六问与升级纪律只看 `docs/dev/toolchain.md`，本文不复述。

## 3. 仓库形状

单仓 monorepo，pnpm workspace：

- `packages/*`：13 个包，内核与可复用能力。
- `apps/studio`：本地 Web 界面与界面宿主；Electron 是后置壳，不是新的代码层。
- `apps/site-runtime`：站点运行时入口，产出可部署静态站。
- `docs/`：规格、决策、架构、开发与贡献文档。
- `.agents/skills/`：给 AI 工具的高频流程说明（3–5 个起步，AGENTS.md 只写何时加载哪个）。
- `examples/`、`fixtures/`、`tests/`：可直接打开的完整样本、测试夹具、测试。内置模板预设随 `packages/templates` 发布；用户自己的模板是用户项目目录里的数据，不进本仓。

包边界有门禁：`packages/*` 不得 import `apps/*`，渲染内核不得 import 工作台，UI 包不得 import 业务包。动手前先确认改动落在哪一层；跨层引用会被 `pnpm check` 拦下，不要改门禁来放过它。

## 4. 一个改动的最小闭环

1. fork 仓库，或从 `main` 切出一条工作分支。
2. 改动，并补上必要的测试或定向回归验证。
3. 在仓库根跑 `pnpm check`，必须全绿。
4. 改了 `packages/*` 的行为，就在同一分支里加一条 changeset。
5. 推分支、开 PR：标题写成 `<类型>: <中文摘要>`，描述按 `.github/pull_request_template.md` 的四段填。
6. 站长（owner）审核并合并；合并后删除该分支。

`pnpm check` 是唯一必跑命令（类型 + lint（含包边界 `deps:check`） + 格式 + 单测），它之外还有夹具测试与 e2e，按 `docs/dev/testing.md` §10.2 的范围单独跑。**文档门禁是独立命令 `pnpm docs:check`**（八条检查见 `docs/ARCHITECTURE.md` §8.4），由 CI 按 `paths:` 触发，本地不强制。命令全表不进本文：`AGENTS.md` §6 已定「不要把命令散落到各文档」，这里只留必跑的那一条。

## 5. 分支与合并

主干分支是 `main`。**不允许直接 push `main`**，包括直接 commit、force push，以及「先推上去再补 PR」。所有改动都经由 PR 进入 `main`，由站长审核并合并。合并方式一律 squash：一条 PR 对应一条提交，评审单位与回滚单位一致。

分支名是 `<类型>/<主题>`，类型只取下列六个：

| 类型 | 用于 |
| --- | --- |
| `feat` | 新能力或新行为 |
| `fix` | 修缺陷 |
| `docs` | 只改文档 |
| `refactor` | 不改行为的结构调整 |
| `test` | 只改测试与夹具 |
| `chore` | 依赖、脚本、配置、杂务 |

主题用小写英文加短横线，例如 `feat/address-pool-naming`、`fix/import-dedupe-on-copy`。一个分支只做一件事，做完就合，不留长期分支。因为合并是 squash，PR 标题就是最终的历史标题，别在标题里写「若干修改」这种汇总词。

`release/*` 与 `hotfix/*` 只由 Owner 在发版与热修时创建，不属于贡献者可选的分支类型；发布步骤见 `docs/dev/release.md`。

## 6. 提交信息

一句标题加中文正文。标题是英文关键字加中文摘要，正文用中文无序列表写三段：

```
feat: 地址池按语言独立取名

- 改了什么：地址池按语言分组，地址冲突只在同一语言内判定。
- 怎么验证：pnpm check 全绿；手工导入两份同址的中英文作品，地址不互抢。
- 风险：旧项目里的冲突地址不会自动改名，发布时给一条 warning。
```

三段缺一段，评审就会让你补：没有验证的那一条，是后面所有人都要重新踩的坑。标题与正文之间空一行，标题结尾不加句号。类型全表、正文细化写法、`BREAKING CHANGE` 的触发条件见 `docs/contributing/commits.md`；本文只定「必须是这样」。

## 7. 改了行为就要带 changeset

发版用 changesets，`fixed` 组让 13 个包始终保持同一个版本号（D-020 / D-026）。只要你的改动会让 `packages/*` 的对外行为、类型或产物发生变化，就在 PR 里附一条 changeset：

```
pnpm changeset
```

changeset 条目要写清三件事：改了什么、对用户有什么影响、按 `patch` 还是 `minor` 定级。纯文档、纯 CI、纯注释改动不需要。版本号由 `fixed` 组统一决定，不要手改任何一个包的 `version`，也不要手改 `CHANGELOG.md`。

## 8. 改冻结文件：先开 ADR

仓库有 9 份冻结契约：`docs/specs/` 下带 `status: frozen` 的 7 份（data-model、project-layout、build-output、diagnostics、checks、template-contract、skill-commands），加上 `docs/architecture/packages.md` 与 `docs/dev/testing.md`。

**修改冻结文件的唯一路径是先写 ADR：**

1. 新增 `docs/adr/NNNN-标题.md`：写清原结论、新结论、为什么变、影响哪些下游，以及否决了哪个备选方案。ADR 自身的格式、编号与取代规则见 `GOVERNANCE.md` §5.1。
2. 在 `docs/ARCHITECTURE.md` §2 追加一条带 `D-NNN` 编号的决策——它才是当前结论的权威位置。
3. 在 PR 描述里链接那份 ADR。

没有 ADR 的冻结文件改动一律不合并，这是硬规则，不因「改动很小」豁免。也不要「顺手把规格改成和代码一致」：规格是基准，代码向规格对齐；确实要换基准，就走上面三步。

## 9. 文档写在哪

文档按「说什么」分目录，不按「谁写的」分：

| 目录 | 只管什么 |
| --- | --- |
| `docs/specs/` | 现行权威契约：字段、磁盘格式、诊断 code、模板与命令面 |
| `docs/adr/` | 判断：某个结论为什么是这样，以及为什么改过 |
| `docs/records/` | 事实记录：某天发生了什么、量到了什么，只增不改 |
| `docs/architecture/` | 架构：包边界、依赖方向、仓库树 |
| `docs/dev/` | 环境、工具链、测试与发布 |
| `docs/contributing/` | 本文件与三个细则文件 |
| `docs/ROADMAP.md` | 阶段、准备物、开放问题；进度只写在这里 |

`docs/` 的子目录是封闭集，门禁会查（`docs/ARCHITECTURE.md` §8.4 第 5 条）：不要新建子目录，也不要在 `docs/` 根上散放 `.md`。`docs/README.md` 由 frontmatter 生成，不要手写索引。四份贡献文档的分工：本文件讲流程，`docs/contributing/style.md` 讲代码约定，`docs/contributing/commits.md` 讲提交信息，`docs/contributing/review.md` 讲评审。后三份带 frontmatter（`title` / `summary` / `status: living` / `updated` / `sources`），内容改动时同步更新 `updated`；本文件在仓库根，按根文档惯例不带 frontmatter。

## 10. AI 协作

AI 编程工具的入口是根 `AGENTS.md`，它是唯一权威。`CLAUDE.md` 只有一行，转发到 `AGENTS.md`；`.cursor/rules/entry.mdc`、`.github/copilot-instructions.md` 同理，都是纯指针，不承载规则。

不要在其它位置新增规则文件，也不要用 symlink 做适配：链接在 Windows 上会退化或复制，两份规则一旦分叉，就没人知道哪份算数。你用的工具如果有私有记忆或项目规则，把它们当薄适配层，冲突时以 `AGENTS.md` 为准。

## 11. 许可证与 CLA

项目以 AGPL-3.0 分发（D-016）。按 AGPL-3.0 的默认条款，你的贡献同样以 AGPL-3.0 授权；外部贡献者还需要签 CLA，签署方式与条款见 `GOVERNANCE.md` §3。CLA 未签完之前 PR 可以走评审，但不会被合并。

## 12. 首次 PR 的期望

第一次 PR 的目的是让评审者看懂你的改动，不是把仓库变整齐：

- 不要顺手重排格式、改名、调整无关文件的空白。格式由 Prettier 决定，不由手写决定。
- 不要把无关改动混进同一个 PR。修一个缺陷就只修那个缺陷；顺手发现的问题写进描述，或另开 PR。
- 不要引入新依赖。确实需要时，在 PR 里说明体积、维护状况与替代方案，由站长决定。
- 不要在没有 ADR 的情况下改冻结文件。
- 不要提交生成物、依赖目录或本地状态文件。

## 13. 评审

评审看什么、什么算阻塞、作者自检五条与分歧处理，见 `docs/contributing/review.md`。这里只留一句时限期望：通常 3 个工作日内给出第一轮意见，这不是 SLA。

## 14. 提交前

```
pnpm check
git status
git diff
```

三条命令各看一眼：`check` 绿不绿、有没有顺手带进来的文件、diff 里有没有生成物和无关改动。自检清单五条在 `docs/contributing/review.md` §5。
