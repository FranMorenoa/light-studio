---
title: 2026-10-18 阶段 1 六工作树并行与汇流
summary: 六个工作树并行做出八个包的实现，汇流到 feat/stage-0-baseline；记下各树产出、合并顺序、冲突解法、29 条越界项的收口口径与验证数字
status: final
updated: 2026-10-18
sources:
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
  - docs/adr/0009-stage-1-integration-decisions.md
  - docs/adr/0008-project-io-capability-injection.md
  - docs/architecture/packages.md
---

# 2026-10-18 阶段 1 六工作树并行与汇流

## 1. 为什么这么干

阶段 1 的八个包之间只有单向依赖，理论上可以并行。上一轮把方案拆成六个工作树，目录放在 `E:\project\code\Photography`，每个带一个大写字母后缀，各自一条分支、只写自己负责的目录，越界处写成文档而不是就地绕。这样做的代价是合并时必然有冲突，收益是六条线在同一周里把 L0–L5 全部铺出了实现。

## 2. 六棵树各自的产出

| 树 | 分支 | 交付 |
| --- | --- | --- |
| `core-schema-A` | `feat/core-schema` | zod 形状（`Project` / `Work` / `Page` / `Asset` / `Navigation` / `Diagnostic` 等）、地址纯函数与 12 词保留字、46 条诊断 code 常量、`Result` 别名；一次修复门禁误报（`packages/*/src/**` 的白名单） |
| `i18n-ui-tokens-B` | `feat/i18n-ui-tokens` | `createTranslator` / `missingKeys` / `has`、`src/messages/<locale>/<ns>.json` 目录、36 个令牌名与 `tokens.css`、断点白名单、一条「文案键集合相等」的测试 |
| `media-C` | `feat/media` | `sharp` 探测（`MediaProbe`）、档位阶梯、内容寻址命名、`sha256File` / `sha256Hex`、派生写入与跳过逻辑 |
| `project-io-git-service-D` | `feat/project-io-git-service` | `ADR-0008` 规定的注入式 `scopeDigest` / `withProjectLock`、原子写、索引与摘要、真实 Git 命令封装与 `GitServiceError` 映射；另修了一条 F8 规则的门禁误报 |
| `checks-validation-E` | `feat/checks-validation` | 12 条判定规则的骨架与诊断构造、校验器（pre-release / pre-build 两档）、诊断文案表 |
| `gates-infra-F` | `feat/gates-infra` | `check-agent-docs.mjs` 补齐第 3/4/6 条（frontmatter `sources`、`docs/README.md` 索引生成与 `--check`、编号唯一连续）、F5 分层矩阵与 F8 检测、`docs/README.md` 生成器 |

## 3. 汇流过程（事实）

1. **先看状态**：六条分支各自干净或有 1–2 个未提交的收尾文件；四条写了 handoff（`E:\project\code\Photography\_handoff\*.md`），F 把结论写在自己分支的 record 里。
2. **补提交**：B/C 两棵树的收尾文件（i18n 的文案表、media 的 `OPEN-QUESTIONS` 与测试）在主仓里各补一个提交，保持「一条分支一组完整改动」。
3. **合并顺序**：`A → D → F → E → B → C`。按依赖层号从小到大，冲突面最小。
4. **冲突**：`i18n` / `ui-tokens` 两处 `src/index.ts`（B 与已有空壳）、两份 `docs/records/*.md`（D 与 F 各写一份）。解法统一取「两边都要」——导出并列、记录各留一篇，没有取舍。
5. **合并后必做**：`pnpm install` 重链 workspace（C 新增 `sharp` 依赖）、`node scripts/check-agent-docs.mjs --write-index` 重生成 `docs/README.md`（F 的索引生成器要求索引与实际文件一致）。

## 4. 验证（合并后在主仓跑）

| 命令 | 结果 |
| --- | --- |
| `pnpm install` | 16 个 workspace 项目全部链接，`sharp` 原生包就位 |
| `pnpm check` | typecheck + lint + deps:check + format:check 全过；**36 个测试文件、478 个测试全绿** |
| `pnpm docs:check` | 八条规则全绿（规则 3/4/6 在 F 的分支补齐后首次全绿） |
| `git log --oneline` | 六条分支各自的提交都在，汇流提交与裁定提交分开 |

一次真实的反向证据：F 的门禁在 D 新增 `ADR-0008` 之后、索引重生成之前**拒绝过一次**（编号连续但索引过期），说明规则 4 不是摆设。

## 5. 29 条越界项的收口

六棵树留下的待拍板共 29 条，去重后是 6 类问题。因为用户授权「纯技术细节由主会话选长期最优方案」，本轮把 14 条裁定写进 `docs/adr/0009-stage-1-integration-decisions.md`（D-045～D-058），另外同步改了五处冻结正文：

1. `docs/specs/build-output.md` §7 档位一行（D-045）
2. `docs/architecture/packages.md` §5.10 令牌计数（D-047）
3. `docs/architecture/packages.md` §3 门禁盲区（D-053）
4. `docs/specs/template-contract.md` §9 诊断 code（D-046）
5. `docs/specs/diagnostics.md` §4.2 参数命名（D-046）

**没有裁定的**（属于产品或契约作者的决定）：地址保留字的完整清单与能否自定义（D-054 只给了 12 词暂定集合）、`NavigationItem.slug` 的正式修订（D-057 排到阶段 2）、`CheckInput` 三个字段转正（D-056 排到阶段 2）、`repo.*` 是否新增（D-051：不加）。

## 6. 遗留

1. 五处跨包类型副本（`MediaProfile` / `IndexEntry` / `LockInfo` / `Diagnostic` / `ResolvedConfig`）仍在各包各写一份，回填 `core-schema` 排在阶段 2 第一批第一条。
2. `git-service` 的真实 Git 用例仍在单元层（约 7.5s），迁夹具层排在阶段 2 第一批（D-055）。
3. 六个工作树目录 `E:\project\code\Photography\*-[A-F]` 未删除，等合并确认后再清。
4. `feat/stage-0-baseline` 仍未合入 `main`（D-042：走分支 + 验证，不直接 push）。
5. `.github/CODEOWNERS` 与 `ISSUE_TEMPLATE/config.yml` 的 `@OWNER` / `OWNER/REPO` 占位未换（缺真实账号与仓库地址）。

## 7. 教训

- **「只写自己目录」这条规矩值钱**：六棵树零回退、零互相覆盖，冲突只发生在两个 `index.ts` 和两份记录上，全是可以机械解决的。
- **索引类门禁会在新增文件时先红**：以后加 ADR/记录的那个提交里，记得同批跑 `--write-index`，否则 CI 会替你说。
- **合并前必须重装**：`sharp` 这类带原生二进制的依赖，不重跑 `pnpm install` 时 `vitest` 会以「模块找不到」而不是「断言失败」的样子挂掉，很容易误判成代码问题。
