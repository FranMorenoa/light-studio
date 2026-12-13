---
title: 并行工作树
summary: 什么时候值得拆工作树、目录与分支怎么命名、每个树的硬边界、一轮结束必须写什么、主会话怎么汇流并删树
status: living
updated: 2026-10-26
sources:
  - AGENTS.md
  - docs/ROADMAP.md
  - docs/contributing/commits.md
  - docs/ARCHITECTURE.md
---

# 并行工作树

一个主会话带多个工作树同时开发，是本仓已经跑通过一次的做法（2026-10-18，六个树做出八个包，见 `docs/ARCHITECTURE.md` §13 Round 16）。它省时间的部分是真的，但它把「越界」和「待拍板」从一次性对话变成六份并行事实——这一页规定的就是怎么让那六份事实不丢。

## 1. 什么时候值得拆

**值：**

- 写范围**完全不相交**：每个树改的目录互不重叠，`git merge` 时除根配置外没有同文件冲突。
- 每个树都能**独立跑绿** `pnpm check`，不依赖另一个树先落地。
- 接口已经冻住，或者主链能先按冻结签名写好再回填。

**不值（这些情况拆了会更慢）：**

- 要改同一份 `tsconfig`、同一份 `pnpm-lock.yaml`、同一组 import 面——例如跨包类型副本回填，五个包的 `import` 同时改，拆成几个树等于制造冲突。
- 后一个树必须看到前一个树的**函数签名**才能动手：此时正确做法是先在主树把签名冻住，再拆。
- 只有一个树有活，其余都在等：那叫串行，不叫并行。

## 2. 目录与分支怎么命名

| 项 | 约定 | 例 |
| --- | --- | --- |
| 工作树目录 | `E:\project\code\Photography\<包组>-<大写字母>` | `core-schema-A`、`checks-validation-E` |
| 分支 | `feat/<小写字母>-<主题>` | `feat/a-core-schema` |
| 起点 | `main` 或当前集成分支的最新提交 | `git worktree add` 时显式写提交号 |
| 字母 | 每个树唯一，汇流排序用 | A、B、C…… |

```bash
git worktree add E:\project\code\Photography\compose-D -b feat/d-compose <基线提交>
cd E:\project\code\Photography\compose-D
pnpm install --frozen-lockfile
```

字母一旦分配就不要再改：汇流时的合并顺序、手记文件名、对话里的称呼都用它对齐。

每个并行会话使用独立 Git worktree 作为开发隔离边界，每棵树只允许一个活跃写入会话；不创建、续期、等待或释放工作树协调用的 `.lock`、keeper 或 heartbeat。此约定不涉及产品运行时对用户项目数据的锁、事务或原子写保护。

## 3. 每个树的五条硬边界

1. **只改允许的目录**。范围外的文件发现要改，写进手记（§4），不动手。
2. **不改根配置与冻结 docs**：`package.json` / `tsconfig*.json` / `eslint.config.mjs` / `pnpm-workspace.yaml` / `docs/specs/*` / `docs/architecture/packages.md` / `docs/dev/toolchain.md` / `docs/dev/testing.md` 一律不碰；真需要改，写手记等主会话开 ADR。
3. **不加白名单外的依赖**。要加先写手记停下；白名单在 `docs/dev/toolchain.md` §4。
4. **不 `push`、不 `merge`、不 `rebase` 到 `main`**。树的产出只提交在自己的分支上，合并由主会话做。
5. **单测放 `tests/unit/<包名>/`**，不改 `vitest.config.ts`；包自己的 `OPEN-QUESTIONS.md` 不算手记。

## 4. 一轮结束必须写手记（硬规则）

> 在工作树里开发时，**一轮工作结束前**，只要出现以下任一情况，就必须把内容写进本分支的文档并**提交**：
>
> - 需要改自己范围之外的文件（边界阻断）；
> - 冻结契约没写清、或两处契约互相矛盾；
> - 两个都说得通的实现方式，选哪个要人拍板；
> - 发现别的包/别的树有 bug，但修它越界。

**落在哪：** `docs/records/YYYY-MM-DD-<字母>-工作树手记.md`，一树一份，当天多轮就追加到同一份。

**每一条至少写四样：**

1. 卡在哪个文件、哪一行（给可直接跳转的路径）；
2. 试过什么、为什么不行；
3. 需要谁拍板（用户 / 主会话 / 契约作者）；
4. 你建议的解法，以及不选另外几种的理由。

**为什么要写进仓库：** 主会话汇流时逐条读手记，能裁定的当场写成 ADR，不能裁定的进 `docs/ROADMAP.md` §2 待拍板。手记写在仓库外或只留在对话里，等于下一轮由主会话重新推一遍——那样六个树并行的收益会被汇流成本吃掉。2026-10-18 那轮 29 条越界项就是靠这个办法一次收口的。

## 5. 主会话的汇流检查单

1. 逐树读手记；能裁定的写成 ADR 并在 `docs/ARCHITECTURE.md` §2 追加 D 编号，不能裁定的写进 `docs/ROADMAP.md` §2「待拍板」。
2. 每树在**自己目录里**跑 `pnpm check` 全绿；有未提交的收尾，先让该树补成一个提交。
3. 按层号从小到大合并；同文件冲突**取两边都要**，不许为了省事丢一边。
4. 合并后在本仓跑 `pnpm install --frozen-lockfile` → `pnpm check` → `pnpm docs:check`，三条都绿才算汇流完成。
5. 更新 `docs/ROADMAP.md` §2 / §4、`docs/ARCHITECTURE.md` §13 轮次、以及一条 `docs/records/` 记录。
6. **确认分支已并入之后**再删树：`git worktree remove <目录>`，然后 `git branch -d <分支>`；删之前 `git branch --no-merged HEAD` 必须为空。

## 6. 开工提示词模板

每个树一段，**全文替换尖括号里的内容**后直接粘给该会话。这一段就是它的边界，不要再口头补充。

```text
你在这个工作树里工作：<绝对路径>，分支 <feat/x-主题>，起点 <提交号>。
归属层：<L0/L1/…>；只允许改这些目录：<packages/a、packages/b>。
允许做：<这一批要交付什么，逐条写文件或行为，不用写实现步骤>。

硬边界：
1. 只改上面列出的目录；发现要改别处，停下写手记（见第 5 条），不要动手。
2. 不改根配置（package.json / tsconfig*.json / eslint.config.mjs / pnpm-workspace.yaml）与任何 status: frozen 的 docs。
3. 不加白名单外的依赖；要加先写手记停下。白名单在 docs/dev/toolchain.md §4。
4. 不 push、不 merge、不 rebase 到 main；做完只在自己的分支上提交。
5. 单测放 tests/unit/<包名>/，不改 vitest.config.ts。

一轮结束前，只要出现边界阻断、契约说不清、两处契约矛盾、或两个方案要人拍板，就写
docs/records/<YYYY-MM-DD>-<字母>-工作树手记.md 并提交，每条写清：卡在哪个文件哪一行、
试过什么、谁拍板、建议方案。

每做完一块跑 pnpm check，必须全绿才算做完。
提交信息使用英文 Conventional Commits「<type>[(scope)]: <English summary>」+ 三段英文正文（What / Verification / Risk，详见 docs/contributing/commits.md）。
```

## 7. 本轮实录（2026-10-18）

| 树 | 分支 | 拿到什么 |
| --- | --- | --- |
| A | `feat/a-core-schema` | zod 形状、地址纯函数、46 条诊断 code 常量 |
| B | `feat/b-i18n-ui-tokens` | 文案目录与插值器、36 个令牌与 `tokens.css` |
| C | `feat/c-media` | `sharp` 探测、派生档位、内容寻址命名 |
| D | `feat/d-project-io-git-service` | 注入式摘要与持锁、真实 Git 命令与错误映射 |
| E | `feat/e-checks-validation` | 12 条判定规则、诊断装配、两档校验器 |
| F | `feat/f-gates-infra` | 文档门禁第 3/4/6 条、F5 分层矩阵与 F8 检测、文档索引生成 |

六个分支合并后 `pnpm check` 36 个测试文件 478 个测试全绿。教训：并行省下的时间，有一半会在汇流的冲突解法上花掉——所以§1 的「什么时候不值」比「什么时候值得」更值得先读。

## 8. 附：跨包引用怎么解析（D-060）

阶段 1 全仓**没有任何 `dist`**，跨包引用靠 `exports["."]` 里的 `@psb/source` 条件解析到源码（`ADR-0011` / D-060）。接线四处，全部是根级与包级的一次性动作，树里只读不改：

| 位置 | 接什么 |
| --- | --- |
| 13 个包的 `exports["."]` | `"@psb/source": "./src/index.ts"`，排在 `types` / `import` 之前 |
| 根 `tsconfig.json` | `"customConditions": ["@psb/source"]`（单 program、无 `rootDir`，不会把别的包 `src` 拽错位置） |
| `vitest.config.ts` | `resolve: { conditions: ['@psb/source', 'node', 'import'] }` |
| `eslint.config.mjs` | `projectService` 指向 `tsconfig.lint.json`（`customConditions` + `noEmit`） |

所以在树里：

- **报错以 `pnpm typecheck` 为准**。包级 `tsconfig.json` 仍按 `dist` 写，编辑器可能对跨包 import 报红——那是编辑器用了包级 program，不是代码错。
- **不要为了让编辑器变绿去加 `paths`、加 `main`、或给包级 tsconfig 加 `customConditions`**：那是第二套解析机制，会与 `exports` 白名单打架（D-060）。
- **不要为了让测试过而先 `build`**：阶段 1 没有构建步骤，测试跑的就是将来发布的那份源码。
- 反例自查：把根 `tsconfig.json` 的 `customConditions` 注释掉，`pnpm typecheck` 必须报 `TS2307`；不报说明这条条件没生效。

## 9. 工作树端口段（2026-10-26 起，ADR-0049 / D-188）

并行走树的第一条隐性共享资源是端口：几份检出带同一份 Playwright 配置、共用同一对端口时，任两会话的门禁重叠就有一方快速失败（`reuseExistingServer: false` 是刻意设计，不改）。规则（细节与碰撞论证见 `docs/adr/0049-worktree-port-segments.md`）：

- **主检出（含 CI 克隆与任何非链接克隆）不动**：e2e 4319/4320、视觉 4321/4322、公开站预设台账 4326-4333，与 2026-10-26 前完全一致。
- **链接工作树零配置**：`tests/ports.ts` 按 `git worktree list` 里链接树路径字典序的名次，把本树的 e2e / 视觉 / 预设三组端口自动派生进保留段 4520-4559（12 口一块共 3 块），与基准段 4317-4333 零交集——主检出、B1 树、B2 树并行跑门禁互不相撞，还没升级到这条规则的旧分支树（仍打 43xx）也不会被新树撞到。
- **容量与报错**：保留段容 3 棵链接树、单块容 8 套预设；超出、或 `worktree list` 里找不到本树，配置加载即报错。环境变量 `PSB_TEST_PORT_BASE=<段基址>` 可显式指定（1024-65524，占用 base…base+11），供第 4 棵树或名次漂移时人工错开。
- **已知边界**：门禁运行中 `git worktree add/remove/prune` 会让名次漂移（已起的服务持旧端口、重启方拿新段）；真撞上时 `reuseExistingServer: false` 快速失败——错峰、删树或临时设 `PSB_TEST_PORT_BASE`，**不要改 `reuseExistingServer` 口径**。
