---
title: ADR-0009 阶段 1 六工作树汇流：十四处待拍板的裁定
summary: 六个并行分支各自把越界处写成待拍板项；本轮把纯技术项按「长期最优」一次裁定成 D-045～D-058，并同步五处冻结正文（派生档位、令牌计数、诊断参数命名、模板地址诊断 code、门禁盲区）与两处契约缺口的下次修订时间点
status: accepted
date: 2026-10-18
deciders: 站长（本轮直接指令：纯技术细节的待拍板项由主会话选长期最优方案，其余留档）
sources:
  - docs/specs/build-output.md
  - docs/specs/diagnostics.md
  - docs/specs/template-contract.md
  - docs/specs/data-model.md
  - docs/architecture/packages.md
  - docs/dev/testing.md
  - docs/ARCHITECTURE.md
---

# ADR-0009 阶段 1 六工作树汇流：十四处待拍板的裁定

## 1. 背景

阶段 1 的第一批实现分六个工作树并行做完（`core-schema` / `i18n`+`ui-tokens` / `media` / `project-io`+`git-service` / `checks`+`validation` / 门禁补全）。六个分支按约束**只写自己负责的目录**，凡是遇到「契约没写清」「冻结正文自相矛盾」「需要动别人目录」的地方，一律不猜、写进自己分支的文档。汇流时共收到 29 条待拍板，其中 6 条是同一个问题（令牌与类型的跨包重复），4 条互相牵连（诊断参数口径）。

本轮把**纯技术项**一次裁定，理由是它们都有明确的「长期更便宜」解，且越晚改成本越高（跨包类型副本一旦铺开，改签名要动五个包）。**产品取舍项**（哪些目录、默认保留期、是否允许用户自定义保留字）不在本轮裁定范围，继续留给站长。

## 2. 裁定一览

| 编号 | 事项 | 裁定 |
| --- | --- | --- |
| D-045 | 派生图档位 | 固定档 + 封顶档组成阶梯，每张图最多 4 档、永不放大 |
| D-046 | 诊断参数命名与 code 复用 | 参数名以 §6 表为准（lowerCamelCase）；模板硬拼地址复用 `build.link_policy_mixed` |
| D-047 | 模板令牌计数 | 以 `template-contract.md` §7.1 的 11 类 36 个为准，`packages.md` 的「12 类」改掉 |
| D-048 | i18n 文案目录与缺键行为 | `src/messages/<locale>/<ns>.json`；缺键返回 key 本身、不打印、不抛错 |
| D-049 | 跨包引用方式 | 只走包名 + `exports` 白名单，禁止相对路径跨包 |
| D-050 | `core-schema` 的职责边界 | 只管形状，跨字段不变量归 `checks` |
| D-051 | 失败模型 | 有 code 的失败返回 `Result`，无 code 的抛类型化异常；缺 code 的判定先不做 |
| D-052 | 跨包类型唯一来源 | 共享形状只能来自 `core-schema`；现有五处副本限期回填 |
| D-053 | 门禁盲区 | 把 F8 与「解析失败退化」两处盲区写进 `packages.md` §3 |
| D-054 | 保留字地址 | 暂定 12 词的 canonical 集合，完整性留 data-model 下次修订 |
| D-055 | 测试分层 | 真实 Git 用例迁夹具层，`testing.md` §3.1 的时间预算不动 |
| D-056 | `CheckInput` 不足 | 口头扩展为「必填 + 可选扩展」，阶段 2 走 ADR 修订正式字段 |
| D-057 | 导航项地址覆盖 | 阶段 2 修订 `data-model` 允许可选 `slug`，当前按「不可覆盖」实现 |
| D-058 | 日期与轮次口径 | 全部文档统一写 2026-10-18；本轮为 Round 16 |

## 3. 逐条说明

### 3.1 派生图：固定档 + 封顶档（D-045）

**问题**：`build-output.md` §4.2 写「档位 `480 / 960 / 1440 / 2160`，外加不超过原宽的原尺寸档」，两半怎么组合没写。1440 宽的图，实现甲产出 `[480, 960, 1440]`，实现乙产出 `[480, 960, 1500]`（照 3000 宽的缩放表线性插值），产物文件名（内容寻址，带 `-<w>`）从此不能跨实现复用。

**裁定**：

```text
cap = min(origWidth, preset.maxWidth, 2560)      # 默认 maxWidth = 2560（B-Q02）
widths = (固定档中所有 < cap 的档) ∪ {cap}，去重升序
if cap >= origWidth: 不生成派生图（永不放大）
每张图最多 4 档（build-output §4.2「最多 4 档」的硬上限）
```

例：1440 → `[480, 960, 1440]`；3000 → `[480, 960, 1440, 2560]`；400 → `[400]`；600 → `[480, 600]`。

**为什么长期最优**：固定档保证「同一张原图在任何项目里得到同一组文件名」，缓存与内容寻址才成立；封顶档保证「大图不会只缩到 2160 就被截断」；4 档上限直接等于冻结正文里已有的数字，没有新开自由度。

### 3.2 诊断参数命名与既有 code 复用（D-046）

**问题**：`diagnostics.md` §7 规定参数名用 `snake_case`，但同一份文件的 §6（46 条 code 表）写的全是 `assetId` / `manifestPath` / `basePath` / `workId` / `manifestVersion`。实现按正文写就成了 `asset_id`，而 §6 是用户最终看到的唯一权威。

**裁定**：

1. 参数名以 §6 表为准（lowerCamelCase），`diagnostics.md` §7 那句改成新规矩；code 的 `name` 段仍用 `snake_case`（§4.2 不变）。
2. 集合型参数一律「排序后逗号串」+ 一个 `…Count` 数值参数，不塞数组——`{ code, severity, params, target }` 的 `params` 保持标量，日志、CLI 与文案插值三处都不必再处理数组。
3. `breakpoint` 保持字符串（实现侧 `String(breakpoint)`），因为 `ui-tokens` 的 `BREAKPOINTS` 是里数字、文档里是字符串，而参数类型不该为这一点分叉。
4. 模板硬拼 `href`/`src` 的校验复用 `build.link_policy_mixed`：`template-contract.md` §8 原文点的 `build.href_strategy_mismatch` 在 46 条 code 里不存在，为一个校验新造 code 要走 §11 的冻结流程，而 `link_policy_mixed` 的语义（产物链接与清单策略不一致）正好覆盖。若日后发现它承载不了「模板写死地址」这一种病例，再按 §11 加码。

**为什么长期最优**：参数名是「用户可见面」，一旦按 snake_case 铺进 46 条文案，回调成本是 46 条 ICU 文案 + 全部规则的断言；集合型参数收成标量串，则让 `params` 的类型永远是 `Record<string, string | number>`，不必在 `core-schema` 里引入可辨识联合。

### 3.3 模板令牌计数（D-047）

`packages.md` §5.10 写 `tokens.css` 覆盖「`template-contract.md` §7.1 的 12 类变量」，而 §7.1 的实际清单是 11 类 36 个（product 12、collection 7、site 3、navigation 2、asset 1、ui 3、format 1、build 2、permissions 1、diagnostics 2、i18n 2）。**以 §7.1 为准**：它是变量清单的唯一出处，`ui-tokens` 的测试按 36 个名字逐条断言，多一个少一个都红。`packages.md` 那句同步改正。

### 3.4 `i18n` 的文案目录与缺键行为（D-048）

**裁定**：

- 源文件 `packages/i18n/src/messages/<locale>/<namespace>.json`；构建后 `dist/messages/<locale>/<namespace>.json`。`namespace` = `ui` / `diagnostics` / `checks`，与 `diagnostics.md` §6 的段名、`checks.md` 的规则号对得上。
- `exports` 不追加子路径（否则每个 namespace 一条，白名单失控），读取走 `createTranslator(locale)`；用 `node:fs` 在调用时读 `dist` 目录——这是库代码里唯一允许的 I/O，理由与媒体读盘同类。
- **缺键**：`t()` 返回 key 本身（`diagnostics.asset.missing`），不打印日志、不抛错、不回退到中文。库代码里出现 `console.*` 会污染 skill-cli 的 JSON 输出（§skill-commands 的 stdout 契约）。缺键由 `missingKeys(locale)` 一次性暴露，CI 用一条「`zh-CN` 与 `en-US` 的键集合相等」的测试把关。

**为什么长期最优**：程序化键（`diagnostics.<seg>.<name>`）与人工键共用一个 `t()`，缺键静默回落会让「文案漏翻」变成线上中英混排；把缺键做成可查询集合，则既不打断渲染，又能在 CI 里一次性抓完。

### 3.5 跨包只走包名（D-049）

`packages/*` 与 `apps/*` 之间只允许经包名 + `exports` 白名单引用，**禁止相对路径跨包**（`../../checks/src/index.ts` 这类）。同包内部允许相对导入。理由：`exports` 白名单是第二层门禁，相对路径绕开它；而 TypeScript 会把跨包的 `src` 文件拉进同一个 program，`rootDir` 与声明文件输出随之错位。

### 3.6 `core-schema` 只管形状（D-050）

`data-model.md` 的 12 条不变量里，I-01（作品至少一页）/ I-02（页面必须有归属）/ I-08（导航项地址必须在地址池里）需要跨字段甚至跨实体判断。**它们不写进 `core-schema`**：该包的公开面是 zod 形状与纯类型，跨字段判定归 `checks`（它才有「拿两个实体对比」的位置）。新增一条判据：**凡需要读写另一实体的判定，不得进 `core-schema`**。

### 3.7 失败模型两层（D-051）

- 有诊断 code 的失败：返回 `Result<T, Diagnostic[]>`（`core-schema` 的 `Diagnostic` 形状），不抛。已落地：`project-io`、`git-service`、`validation`、`checks`。
- 尚无 code 的失败：抛类型化异常（`GitServiceError` / `MediaError`），由 `skill-cli` 映射成 `errorKind` 与退出码（S-Q04 现行口径）。
- `core-schema` **不提供** `Result` 类型：它是跨包的类型来源，若 `Result` 也放进去，等于让 L0 规定所有包的失败容器，绑死未来改成别的形状的自由。各包自带 `Result` 别名（`{ ok: true; value: T } | { ok: false; error: E }`），形状一致但不共享。
- 缺 code 的两个判定（`template.slot_required_unused`、`repo.*` 四类）**在拿到 code 之前不实现**，只保留 `GitServiceError` 与 `errorKind`。

### 3.8 跨包类型唯一来源（D-052）

汇流时发现五处共享形状被各包各写一份：

| 形状 | 副本位置 | 唯一来源应当是 |
| --- | --- | --- |
| `MediaProfile` | `media`（本地类型）、`core-schema`（快照的 `profile`） | `core-schema` |
| `IndexEntry` | `core-schema`（`build-output` scope 用）、`project-io`（lock 用） | `core-schema` |
| `LockInfo` | `project-io` | `core-schema`（锁是项目文件之一） |
| `Diagnostic` / `Severity` | `core-schema`、`checks`、`validation` 各一份 | `core-schema` |
| `ResolvedConfig` | `ui-tokens`、`templates` | `core-schema` |

**裁定**：跨包出现的共享形状**只能来自 `@psb/core-schema`**。过渡期内 `media` / `project-io` / `checks` / `validation` / `ui-tokens` 的同构副本，文件头必须写「临时副本：`core-schema` 回填后删除」，并列入 `ROADMAP` §4.3 的阶段 2 第一批；回填完成时逐处改 `import type`，删副本。

为此加一条**开发期解析**（不影响运行时、不影响发布面，也不进 `tsc` 的主 program）：单独写一份 `tsconfig.lint.json`（`extends ./tsconfig.base.json` + `customConditions: ["@psb/source"]` + `noEmit`），`eslint.config.mjs` 的 `projectService` 只指向它；各包 `exports` 加 `"@psb/source": "./src/index.ts"`。`tsc -p tsconfig.json` 与 `vitest` 都不读这份配置，仍解析 `dist`——否则 `rootDir` 会把别的包 `src` 拉进同一个 program。这条接线与副本回填同属阶段 2 第一批（P1）；若 Node 24 下的解析器不认这个 condition，就退化为「只有 `apps/*` 享受源码解析」，并把回填提到该批第一条。

**为什么长期最优**：副本的代价不是今天多一份文件，而是「改字段要记得改五处」——这类错误只在运行时炸，且症状离原因很远。`customConditions` 是 TypeScript 官方支持的机制，不需要第二套构建。

### 3.9 门禁的两处盲区（D-053）

汇流时实测：

1. **F8 读不到写法**。`as unknown as` 是类型断言，dependency-cruiser 看见的是「`import type` 指向了一个未声明的内部包」，于是被「内部包必须声明依赖」那条抓住；如果包已经声明了依赖再 `as unknown as` 做注入，F8 的结构规则不会响。**门禁覆盖的是边，不是写法**。
2. **解析失败退化**。裸包名解析不到时，dependency-cruiser 把 `dependencyTypes` 记成 `unknown`，方向规则一并失效；此时由 `internal-imports-must-be-declared` 兜底（`to: { couldNotResolve: true }`）。

这两条改写进 `packages.md` §3 的「门禁实现」段，避免下一个人把 F8 当成「能抓 `as unknown as`」的规则。

### 3.10 保留字地址（D-054）

地址池要挡的保留字暂定 12 个：`index` / `about` / `works` / `work` / `collections` / `collection` / `contact` / `journal` / `posts` / `home` / `page` / `assets`。判定在 `core-schema` 的地址纯函数里（已落地），集合放在该模块的常量导出，**加词不需要改签名**。完整清单与「用户能否自定义」留给 `data-model.md` 的下一次修订（阶段 2 第一批），届时该常量改为引用契约原文。

### 3.11 测试分层（D-055）

`git-service` 的 `F-GIT-01`～`04` 必须在真实临时仓里跑，单文件 6.7s / 3s，而 `testing.md` §3.1 给单元层定的是「无网络、无真实 Git、单文件 ≤2s」。**采用「搬」而不是「放宽」**：这几个用例迁到夹具层 `tests/fixtures/git-service/`，单元层只留纯函数与内存 IO；`testing.md` §3.1 一个字不改。搬运排在阶段 2 第一批，搬运时同步更新 §7.3 的指针（该节点名了这批断言）。

### 3.12 `CheckInput` 的三个缺字段（D-056）

`CHK-06`（模板引用不存在的资产）/ `CHK-10`（必填插槽未使用）/ `CHK-12`（跨语言链接不一致）需要上一步的 `prevManifest`、`indexEntries`、`linkTargets`，而 `packages.md` §5.6 冻结的 `CheckInput` 只有 `{ project, manifest?, locale? }`。实现先做成「冻结必填字段 + 可选扩展字段」，**不传即视为该判定跳过**。阶段 2 用一次 ADR 把 §5.6 与 `checks.md` 的输入描述一并修订成正式字段，在此之前调用方（`compose` / `skill-cli`）不得依赖扩展字段的行为。

### 3.13 导航项地址覆盖（D-057）

`template-contract.md` 的 `TemplateNavigationItem` 没有 `slug`，`data-model.md` 的 `NavigationItem` 有；实现按「模板不能覆盖地址段」处理。**阶段 2 修订 `data-model.md`**：`NavigationItem.slug` 改为可选覆盖，仅当「地址由导航项决定」的场景使用；修订前保持现状。

### 3.14 日期与轮次口径（D-058）

本轮跨六个工作树、若干天，文档里出现了 `2026-10-17` / `2026-10-18` 混写。**统一按实际日期**，历史文件不改；`docs/ARCHITECTURE.md` §13 的 Round 编号取现有最大值 +1，本轮为 **Round 16**，不按工作树拆号。

## 4. 对冻结正文的同步改动

按 D-043 的「状态槽」口径，本轮改动的是**正文**（不是验收槽），因此逐处记在这里：

| 文件 | 原句 | 新句 |
| --- | --- | --- |
| `docs/specs/build-output.md` §4.2 | 「档位 `480 / 960 / 1440 / 2160`，外加「不超过原宽的原尺寸档」」 | 固定档 + 封顶档的阶梯公式（D-045） |
| `docs/architecture/packages.md` §5.10 | 「`template-contract.md` §7.1 的 12 类变量」 | 「11 类 36 个变量」（D-047） |
| `docs/architecture/packages.md` §3 | 「门禁实现」段只讲规则一一对应 | 追加两处盲区（D-053） |
| `docs/specs/template-contract.md` §9 | 「（`build.href_strategy_mismatch`）」 | 「（`build.link_policy_mixed`，D-046）」 |
| `docs/specs/diagnostics.md` §7 | 「参数名用 `snake_case`」 | lowerCamelCase + 标量串规矩（D-046） |

## 5. 后果

1. **五处冻结正文与实现对上了**：`pnpm check` 不再需要任何「已知偏差」豁免；`docs:check` 的规则 3/4/6 也不会因为新增 ADR 而红（ADR 编号连续、索引已重生成）。
2. **跨包类型副本有明确死线**：阶段 2 第一批的第一件事。在那之前，副本与 `core-schema` 的 `export type` 双向存在，`pnpm check` 不会抓——这是**已知的**门禁盲区，不是遗漏。
3. **四条判定仍在等 code**：`template.slot_required_unused`、`repo.*`、`NavigationItem.slug`、`CheckInput` 的正式字段。它们都在本 ADR 里写明了「谁在什么阶段用什么流程补」，不会变成口头待办。
4. **`pnpm test:e2e` 仍然空跑**：`--pass-with-no-tests` 在 `apps/site-runtime` 有真实页面之前不会变绿为「真绿」，CI 里它只证明配置能加载。
5. **`toolchain.md` 的版本表未动**：本轮没有新增依赖，`@playwright/test` / `husky` / `lint-staged` 已在 ADR-0007 里登记过白名单依据。

## 6. 验证

1. `pnpm check` → typecheck + lint + deps:check + format:check + 全部单测通过（36 个测试文件，478 个测试）。
2. `pnpm docs:check` → 八条规则全绿；新增的 ADR 编号连续（`0001`～`0009`），`docs/README.md` 索引由 frontmatter 重新生成。
3. `git log --oneline` → 六个工作树分支各留独立提交，汇流提交与 ADR 提交分开。
4. 反例仍在：`packages/core-schema` 的 `exports` 改成 `"./*"` 会让契约测试红；在 `core-schema` 里 `import '@psb/checks'` 会让 `deps:check` 红。
