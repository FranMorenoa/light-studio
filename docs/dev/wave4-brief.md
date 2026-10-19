---
status: active
---

# Wave 4 单树任务书：素材库、组照、合集树、页面编辑

> 这份文件是**一个智能体在一个工作树里连续工作到中午**的完整任务书。它不替代 `AGENTS.md`，只把这一轮的范围、顺序、验收和已知坑写死。冲突时按 `AGENTS.md` → 契约 → 本文件处理。

## 1. 使命

把 Studio 从「能导入、能编单张、能预览」推进到「能管理素材、能组照、能建合集树、能编辑页面」。

当前 Studio 只有：项目概览、作品列表、导入、页面列表、设置、预览、作品编辑、只读时间线。**缺**：素材库（导入之后没有地方看图和查引用）、组照编辑（`WorkSchema` 已支持 `series`，界面没有入口）、合集树（`collections.json` 有数据，界面只有列表）、页面编辑（页面只能看，不能改标题/简介/导航/撤下）。

四块都要落地，顺序见 §4。

## 2. 工作树与基线

| 项 | 值 |
| --- | --- |
| 仓库 | `E:\project\code\photography-site-builder` |
| 工作树 | `E:\project\code\Photography\studio-w4-solo` |
| 分支 | `feat/w4-solo` |
| 基线 | 本文件提交（`main` 上的最新提交，含 `7f2703e` 的契约） |
| 只改 | 本工作树内文件；**不动 `main`** |

开工第一步（在工作树里）：

```bash
pnpm install --frozen-lockfile
pnpm check        # 基线必须全绿，记下文件数/用例数
```

## 3. 硬规则

1. **不改 `status: frozen` 的 `docs/specs/*.md`**。要改先在本轮写 ADR（`docs/adr/0026-wave4-studio.md`），再改冻结正文；拿不准就在日志里记「待拍板」，不要就地改。
2. **不 push、不 merge、不 rebase `main`**。本轮只在自己的分支上提交。
3. **每完成一片，`pnpm check` 必须全绿才提交**；提交信息用英文关键字 + 中文摘要 + 中文正文（`-` 列改动/验证/风险）。别把两片混在一个提交里。
4. **不引新依赖**（除 `@psb/*` workspace 包）。确实需要就先写 ADR 说明理由，再动 `package.json`。
5. **读写一律走 `@psb/project-io`**（原子写、`.lock`、ULID），不要在 `apps/studio` 里手写 `fs.writeFile` 或自己生成 id。
6. **界面文案进 `apps/studio/src/ui/app/messages.ts` 的两张表**（`zhCNMessages` 与 `enMessages` 键集必须一致，en 不能有中文）——单测会咬住；新增键两边都加。
7. **同一件事只有一处权威**：字段看 `data-model.md`，路由看 `studio-http.md` §3，包边界看 `packages.md`。别在界面里重写一遍校验规则。
8. **发现契约与实现不一致**：以契约为准改实现；契约本身错了就写进 ADR + 日志「待拍板」，不要默默改契约。
9. **每片结束更新日志** `docs/records/2026-10-19-w4-log.md`（一段一片：做了什么、验证输出、偏差、待拍板）。

## 4. 切片与验收

### S1 服务端读写面（先做，其他片都依赖）

契约在 `docs/architecture/studio-http.md` §3，已写好六行，按行实现：

- `GET /api/library` —— 素材库视图：`assets` 全量 + `usage`（单图作品 / 组照），带 `sha256`、`width`/`height`、`mime`、`originalPath`；支持 `?kind=image|video`、`?q=` 过滤（服务端过滤或界面过滤都行，但契约要写清）。
- `GET /api/content/asset/:id` —— `{ id, path, mime, width, height, sha256, usage }`；不在 `assets.json` 给 `not-found`。
- `POST /api/content/work` —— `{ kind: 'single', assetId }` 或 `{ kind: 'series', members, coverAssetId? }`，回 `{ id }`；服务端生成 ULID 与 `createdAt`，写 `content/works/<id>.md`，**不自动提交 Git**；`series` 的 `coverAssetId` 必须属于 `members`。
- `POST /api/content/work/:id/delete` —— `{ confirm: true }`，只删 `content/works/<id>.md`；仍被页面引用给 `precondition` 并回 `paths`。
- `GET /api/content/page/:id` —— `{ id, frontmatter, body }`，找不到给 `precondition` / `not-found`。
- `POST /api/content/collection` / `POST /api/content/collection/:id/delete` —— 建/删合集；`order` 取同级最大值 +1；有子合集给 `precondition` 并回 `children`。

同时：`state` 载荷补 `assets` / `collections` 列表（形状照 `studio-http.md` §3 的 state 行），`counts` 已有四个数不用动。

验收：`tests/unit/studio/server/` 下每个路由至少一条契约测试（成功 + 一条失败），`pnpm check` 绿。

### S2 素材库界面

- 新 `apps/studio/src/ui/features/library/LibraryPage.tsx`（网格、搜索框、类型筛选、空态、被引用标记）。
- 导航加「素材库」（`app/router.ts` + `messages.ts` 双语键）。
- 点素材打开详情侧栏（尺寸、sha256 前 8 位、被哪些作品/组照引用）。

验收：组件测试覆盖「空库」「有图」「筛选后为空」三态；`pnpm check` 绿。

### S3 组照

- 素材库多选 →「建组照」（`POST /api/content/work` kind series，members 为选中 id）；成功后跳转编辑。
- 组照编辑：成员缩略图有序列表、上移/下移、设封面、移出成员、解散整组（delete）。
- 作品列表把 `kind: 'series'` 显示成「组照 · N 张」。

验收：至少 3 条契约/组件测试（建组、换封面、移出到最后一张时的处理）；`pnpm check` 绿。

### S4 合集树

- 左栏树（或合集页内的树）：根 → 子合集缩进；点节点显示该合集的 `workIds` 作品。
- 建合集（可指定父）、改名、换父（拦截「移到自己的子孙下」）、删除（有子合集回显 `children`）。
- 顺序：`order` 同级 +1；上移/下移只交换相邻两条。

验收：契约测试覆盖建/改名/换父/删四类 + 拒绝子合集删除；`pnpm check` 绿。

### S5 页面编辑

- 页面列表点开 → 编辑标题 / 简介（body）/ 是否进导航 / 是否撤下；保存走已有 `POST /api/save`，预览页能读到新标题。
- 撤下的页面在列表里标「已撤下」，不删文件。

验收：组件测试改标题后保存再读回；`pnpm check` 绿。

### S6 收尾（时间不够就只做 ADR 与日志）

- `pnpm test:e2e` 加一条素材库冒烟（导航进素材库、看到 5 张图、点开一张看到引用信息）；端口用 4319/4320，**不要用 4317**（用户自己的进程占着）。
- 写 `docs/adr/0026-wave4-studio.md`：本轮所有判断（至少覆盖：为什么素材库只读、组照成员顺序的语义、合集删除的级联边界、页面编辑不碰 `inNavigation` 之外的字段）。
- 写 `docs/records/2026-10-19-w4-report.md` 午间报告：每片的实测输出（`pnpm check` 的 Test Files/Tests 数字、e2e 结果）、偏差、未覆盖项、待拍板。
- 全量门禁：`pnpm check` + `pnpm docs:check` + `pnpm test:e2e`，三条都贴真实输出。

## 5. 已知坑（省时间的）

1. **e2e 配置**：`playwright.config.ts` 的 `webServer` 是两条命令链，`tests/e2e/prepare-project.mjs` 必须在命令链里跑——配置会在 worker 里再求值一次，放顶层会把 `.studio/session.json` 删掉。
2. **端口**：API 服务 4319、界面 4320；4317 被用户进程占用，不要杀。
3. **开发期自动 open**：`apps/studio/vite.config.mjs` 会注入 `VITE_STUDIO_PROJECT`，界面首屏据此先 `POST /api/open`；生产构建里置空，由壳自己 open。不要改这个语义。
4. **坏文件容错**：`state` 已有 `problems` 通道，坏文件不进 `works`/`pages` 列表；新增路由要沿用同一条容错读（`loadLayersTolerant`），别让一条坏 YAML 把整页打挂。
5. **`state.ts` 已有读改写助手**（`readEntry` / `saveValue` / `readCollection` 一带），先复用，不要在 `routes.ts` 里新写一套。
6. **`.tsx` 测试**：`vitest.config.ts` 的 include 已含 `tests/**/*.test.tsx`；组件测试用 `@testing-library/react`（已是 devDependency）。
7. **文案单测**：`tests/unit/studio/ui/messages.test.ts` 会比对两张表键集和「en 无中文」；新增键必须两边同时加。
8. **工作树里跑命令**：一切 `pnpm` 都在工作树目录；`pnpm studio --project <项目>` 的相对路径按 `INIT_CWD` 解析。

## 6. 时间与交付

- 时间盒：**13:00 前收工**。11:30 还没做完 S3，就砍 S4/S5 的锦上添花部分，保 S6（ADR + 报告 + 门禁）。
- 中止条件：`pnpm check` 连续两轮修不绿、或需要改冻结契约但拿不到决定——停下来写报告，说明卡点，不要硬改。
- 交付物：
  1. 本分支的提交（每片一笔，三段落式）；
  2. `docs/records/2026-10-19-w4-log.md`（逐片日志）；
  3. `docs/records/2026-10-19-w4-report.md`（午间报告，含实测数字）；
  4. `docs/adr/0026-wave4-studio.md`（判断记录）。
- 收尾回答里必须给：`git log --oneline` 的提交列表、`pnpm check` 的 Test Files/Tests 实测行、`pnpm test:e2e` 结果、`pnpm docs:check` 结果、以及「没做什么、为什么」。
