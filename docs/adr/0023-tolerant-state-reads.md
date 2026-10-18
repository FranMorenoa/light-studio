# ADR-0023：坏内容文件容错——总览不因一个坏文件挂掉

- 状态：已接受
- 日期：2026-10-18
- 决策者：夜间执行的智能体（据 `docs/dev/overnight-brief.md` 授权）、主会话复核
- 取代：ADR-0022 / D-117（「坏文件容错本轮不修」）

## 1. 背景

ADR-0022 把「一个坏文件拖垮整个总览」记成后续片：`/api/state` 用严格读盘（`loadLayers`），任一件作品 frontmatter 不合法就 `internal`，项目总览与列表全挂，只有编辑页还能打开修。夜间 Wave 3 的 S3 就做这一片。

约束两条：一是不改 `check` / `build` 的严格契约（`skill-commands.md`；坏文件在命令里仍必须报 schema 失败），二是界面层不碰 fs（`ARCHITECTURE.md` §11.1），容错只能落在读盘层与载荷。

## 2. 决定

### D-120 容错读盘单独一条通道，严格读盘原样保留

`@psb/skill-cli` 新增 `loadLayersTolerant(root)`：内部复用 `loadContentTolerant`，坏条目跳过并逐条记 `SchemaIssue`（含 `sourceFile`），其余照读；`issues` 非空时**不**返回失败。原 `loadLayers` 仍是它的薄包装——`issues` 非空即 `schemaError`，`check` / `build` / CLI 全部走严格版，行为不变。

**理由**：容错是界面读路径的策略，不是内核语义。把容错塞进 `loadLayers` 会让 `check` 静默漏检；另开一条通道则两边的意图都写在函数名里。

### D-121 `/api/state` 新增 `problems`，坏文件不进列表与计数

`state` 载荷增加 `problems: StateProblem[]`，形状 `{ path, expected }`：

- `path` 是相对项目根的源文件路径（`content/works/<id>.md`），直接可指给用户；
- `expected` 是「字段路径：期望」的短句，供界面拼提示，不构成第二份诊断文案（诊断仍只发 code，`ARCHITECTURE.md` §6）。

坏文件**不**出现在 `works` / `pages` 列表里，也不计入 `counts`——列表条数与计数必须对齐（`studio-http.md` §3）。`POST /api/open` 维持原载荷（只有 `root/project/counts`），`problems` 只从 `state` 出。

### D-122 坏文件仍可被 `GET /api/content/work/:id` 打开修补

内容路由本就**不**按 `WorkSchema` 校验（`content.ts` 文件头写明：编辑页要能打开有病文件去修），只有 frontmatter 连 YAML 映射都解析不出来时才拒。据此：

- 字段级坏（如 `title: 42`）→ 编辑页可打开，界面标题回退空串，用户补齐后保存；
- YAML 级坏（不可解析）→ 仍按 `schema` 拒，界面给路径让用户用外部编辑器改。

界面侧把 `problems` 渲染成总览页顶部一条提示条（语言目录已有 zh/en 文案），不弹窗、不阻断其余操作。

## 3. 影响

- `packages/skill-cli/src/project.ts` 新增 `loadContentTolerant` / `loadLayersTolerant`，并从包入口导出；`loadLayers` 改为严格包装，`check` / `build` 语义不变。
- `apps/studio/src/server/state.ts` 的 `state()` 载荷加 `problems`；`/api/open` 不变。
- `apps/studio/src/ui`：`StatePayload.problems` 进映射层，总览页加提示条；编辑页无需改动。
- 契约：`docs/architecture/studio-http.md` §3 的 `GET /api/state` 行补 `problems?`。
- 测试：`tests/unit/studio/server/tolerant-state.test.ts`（一个坏文件 + 四个好文件，断言计数、列表、`problems` 与编辑页可读）；全量 `pnpm check` 87 文件、960 通过 + 1 跳过。
