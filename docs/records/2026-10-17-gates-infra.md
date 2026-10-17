---
title: 阶段 0 门禁补完：文档门禁 3/4/6 与 F5/F8
summary: 2026-10-17 把阶段 0 留下的八条门禁补满：文档门禁实现 frontmatter sources、README 地图生成与编号连续性；包边界门禁补 F5 分层矩阵与 F8 型别造假检测；两条门禁各带能在 CI 里证明会失败的负例；文末登记三处待拍板（只登记、未执行）
status: living
updated: 2026-10-17
sources:
  - docs/ROADMAP.md
  - docs/ARCHITECTURE.md
  - docs/architecture/packages.md
  - scripts/check-agent-docs.mjs
  - packages/.dependency-cruiser.js
---

# 阶段 0 门禁补完（2026-10-17）

本记录只记事实：这一轮补了什么、跑了什么、哪些没做。规则原文见 `docs/ARCHITECTURE.md` §8.4 与 `docs/architecture/packages.md` §3；进度以 `docs/ROADMAP.md` §4.2 为准。

## 1. 范围与起点

- 起点：分支 `feat/f-gates-infra`，HEAD `a1f41dc`，工作区干净；阶段 0 记录（`docs/records/2026-10-18-stage-0.md`）里留下的 TODO 是文档门禁第 3、4、6 条与包边界门禁 F5、F8。
- 约束：不写业务代码、不新增依赖、不改冻结件（`docs/specs/*`、`docs/architecture/packages.md`、`docs/dev/testing.md`、`docs/dev/toolchain.md`）、不改 `packages/*/src/**` 与 `apps/**`、只保留一个 `ci.yml`。
- 本分支两个提交：`f1b8874`（文档门禁 + 生成的 `docs/README.md`）、`1379f37`（F5/F8 + 负例）。

## 2. 文档门禁第 3/4/6 条（scripts/check-agent-docs.mjs）

| 条目 | 实现 | 报错形态（示例） |
| --- | --- | --- |
| 第 3 条 sources | 解析 `docs/**/*.md` 的 frontmatter；`sources:` 必须是「每行一个 `- 路径`」的非空列表，仓内路径逐条 `existsSync` | `docs/x.md 的 frontmatter sources 里写了 docs/GONE.md，但仓库里没有这个文件。` |
| 第 4 条 README 地图 | `docs/README.md` 由 frontmatter 生成：`--write-index` 重新生成，默认模式逐行比对并报第一处差异 | `docs/README.md 与 frontmatter 生成结果不一致：第 16 行应为「…」，实际是「…」。运行 … --write-index 重新生成。` |
| 第 6 条 编号 | ADR 看文件名 `NNNN-标题.md`（唯一 + 从 0001 连续），规格看 `docs/specs/README.md` §2 登记表的 `| G-NN |` 行（唯一 + 连续） | `docs/adr/ 的 ADR 编号不连续：缺 0002（现有 0001、0003）。` |

实现取舍：

1. **仓外 sources 跳过**：`data-model.md` / `project-layout.md` / `skill-commands.md` / `template-contract.md` 共 5 条 sources 指向 `E:\project\code\lnsylight-planning\…`（Windows 绝对路径或 `../../`）。它们是开发机上的只读权威资料（ARCHITECTURE §5），CI（ubuntu）没有；第 3 条只校验仓内路径，仓外路径跳过并保留在 frontmatter 里。预扫描确认：仓内 sources 全部存在，缺失 0 条。
2. **生成物必须同时过 prettier**：`docs/README.md` 是生成文件，但 `format:check` 也会检查它；生成器按 prettier 的 markdown 规范输出（单层 `-` 列表、块前空行、EOF 单个换行），本轮实测 `prettier --check` 通过。
3. **地图收录范围**：`docs/**/*.md` 全部收录（`docs/README.md` 自己除外），分根目录 / specs / architecture / adr / dev / contributing / records 七组；题名与摘要取 frontmatter，没有 frontmatter 的取文内一级标题。当前收录 27 篇。
4. **规则 5 与生成器是同一份白名单**：脚本里的 `ALLOWED_DOC_DIRS` 决定地图分组里哪些目录「合法」；新增 docs 子目录要同时改脚本白名单，否则第 5 条先红。

## 3. 包边界门禁 F5/F8（packages/.dependency-cruiser.js）

- **F5 分层矩阵**：按 `packages.md` §3 生成 14 条规则（13 个包各一条 + `apps/site-runtime` 一条；`apps/studio` 允许全部 13 包，不生成永不命中的空规则）。允许集合就是分层表的逐行转录；`to` 同时匹配解析后的 `packages/<name>/…` 与未解析的 `@psb/<name>`，解析得到一条边、裸包名得到另一条，单拦一种会被绕过去。违规信息带 `F5` 与允许集合。
- **F8 型别造假**：`import type` + `as unknown as` 的意图是「声明无依赖、运行时靠注入」。dependency-cruiser 读不到源码文本，匹配不到 `as unknown as` 字样；可检测的形态是 **type-only 边指向没写进本 workspace `package.json` 的内部包**（配置加载时从 `process.cwd()` 下的 `packages/*` / `apps/*` 读 `dependencies` / `devDependencies` / `peerDependencies`）。规则名 `F8-<workspace>-must-not-type-only-import-undeclared`，违规信息带 `F8`。
- **局限（如实记录）**：F8 只覆盖类型边这一半；运行时注入本身（例如测试里塞假对象）仍需评审兜底。`as unknown as` 不是被直接识别的，别把这条规则当「字样扫描器」。第二个盲区：依赖解析不到时 dependency-cruiser 会把 `dependencyTypes` 记成 `unknown`，`type-only` 匹配失效（「未安装且未声明」的包名形态），此时由既有的 `internal-imports-must-be-declared` 兜住——覆盖不缺失，但报的是另一条规则名。另：`no-relative-path-out-of-workspace` 已禁止所有跨包相对导入，F5/F8 的相对路径分支因此是纵深防御，不是唯一防线。
- F1–F4、F6、F7、F9 与「内部包必须声明依赖」「不许相对路径跨出本包」原样保留，规则名与编号未变。

## 4. 负例自测（tests/gates/）

文档门禁共 15 例，新增 8 例：sources 缺失（第 3 条红）/ sources 全存在且仓外绝对路径跳过（第 3 条绿）、README 被手改（第 4 条红）/ README 缺失（第 4 条红）、ADR 跳号 / ADR 撞号 / 规格跳号 / 规格撞号（第 6 条红）。

包边界门禁共 8 例，新增 3 例：`media`（L1）值引用 `project-io`（L2）→ F5 红；`site-runtime`（L7）用 `import type` 引用 `validation`（L5）→ F5 也红（证明「import type 也算边」）；`compose` 用 `import type` + `as unknown as` 引用未声明的 `project-io` → F8 红，并反向断言此刻 F5 不报（证明是 F8 独立生效）。

每个负例都先在本地看到对应规则真的失败（断言退出码非 0 + 规则名/整句报错），再跑干净样本确认不误报。

## 5. 验收输出

| 检查 | 命令 | 结果 |
| --- | --- | --- |
| 唯一必跑 | `pnpm check` | `✔ no dependency violations found (18 modules, 2 dependencies cruised)`；`All matched files use Prettier code style!`；`Test Files 3 passed (3)`、`Tests 43 passed (43)`；exit 0 |
| 文档门禁 | `pnpm docs:check` | 八条规则全 ✔；exit 0 |
| 生成地图 | `node scripts/check-agent-docs.mjs --write-index` | `已重新生成 docs/README.md（收录 27 篇文档）。`，随后八条全 ✔ |
| 文档负例 | `pnpm exec vitest run tests/gates/docs-gate.negative.test.ts` | 15 passed |
| 依赖负例 | `pnpm exec vitest run tests/gates/deps-gate.negative.test.ts` | 8 passed |

## 6. 没做、偏差与风险

- **`ci.yml` 未改**：仍是一个文件、仍按 `paths` 分流。核对过：`scope` job 之后 `docs` job **无条件**跑 `pnpm docs:check`（不装依赖），所以 `scripts/**`、`tests/gates/**` 的改动会自然触发文档门禁；`check` job 的 `if code == 'true'` 只排除纯 docs 变更。没有需要为新门禁额外加的分支。
- **没有在 GitHub 上真跑**：仓仍无远端，`ci.yml` 的验证止于本机命令。
- **未 push / merge / rebase**：只在本分支提交，合入方式留给用户。
- **F8 的检测面有限**（见 §3），**第 3 条对仓外 sources 只跳过不校验**（见 §2）；两条都是有意的降级，已在记录里写明而不是假装覆盖完整。
- **日期口径**：本机日期与全部提交日期都是 2026-10-17；上一份记录文件名与 ROADMAP 里的 `2026-10-18` 比本机日期晚一天，像是上一轮落笔时写错。记录只增不改，没去改旧文件；本轮新记录的日期用真实日期。`docs/ROADMAP.md` 的 §4.2 勾选已按本轮结果更新；§2 与 frontmatter 的日期不在本轮允许改动范围内，未动。

## 7. 待拍板（2026-10-17 登记，均未执行）

以下三项是收工时列出的开放决定。**只登记、不实施**：本轮没有为它们改动任何文件，也不在本轮做；拍板后另开一轮，按决定再动。

1. **跨包相对路径导入是否维持全禁**。现状：`no-relative-path-out-of-workspace` 会拦截所有 `packages/a → packages/b` 的相对导入，跨包只能走 `@psb/*` + exports 白名单；F5/F8 的相对路径分支因此是纵深防御，不是唯一防线。
   - 维持现状（推荐）：跨包只走包名 + exports，规则与测试都不动。
   - 放开相对路径：需弱化 `no-relative-path-out-of-workspace`，F5/F8 成为唯一防线，必须补更多层间负例（含合法层边不被误伤）。
2. **是否开 ADR，把 F8 的盲区写进冻结的 `docs/architecture/packages.md`**。盲区两条：dependency-cruiser 读不到源码，匹配不了 `as unknown as` 字样；依赖解析不到时 `dependencyTypes` 会退化成 `unknown`，`type-only` 匹配失效，由既有的 `internal-imports-must-be-declared` 兜底。另含「跨包走包名 + exports」的口径。
   - 开 ADR 后补写（推荐）：在 `docs/adr/` 新增编号，写清原结论、新结论、为什么变、影响哪些下游，再在 `docs/ARCHITECTURE.md` §2 追加 D 编号。
   - 暂不写：只保留在本记录 §3。
3. **旧文档日期口径**。本机日期与全部提交都是 2026-10-17；`docs/records/2026-10-18-stage-0.md` 与 `docs/ROADMAP.md` 等旧文字写 2026-10-18（晚一天，疑似上一轮落笔时写错）。记录只增不改，本轮新记录用真实日期。
   - 下一轮校正活文档日期（推荐）：只改 `ROADMAP.md`、`ARCHITECTURE.md` 这类活文档，`docs/records/` 的旧记录保持原样。
   - 保持现状：只在本记录里说明，不再动日期。
