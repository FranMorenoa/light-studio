---
title: ADR-0019 P4 skill-cli 工作树交付的契约裁定
summary: P4 工作树（`feat/e-skill-cli`，6 提交 / 32 文件 / 779 用例）交付后手记列了 E-01～E-24 二十四个待裁点。本 ADR 逐条裁定并归成四类：实现与冻结正文互斥（D-085 首页豁免 CHK-01、D-086 skill-cli 零第三方依赖、D-087 公开面用自有类型、D-093 YAML frontmatter 归 `project-io`、D-098 `locked` 载荷可空并带 `lockReadable`、D-099 产物图片路径规范化）；归属转移（D-088 结论装配归 `skill-cli`、D-089 规则时机进 `checks`、D-090 `inputs` 口径、D-091 产物事实由读盘层注入）；契约未写处的补全（D-092 `force-unlock` 回显口径、D-094 `assetFiles` 未接、D-095 未声明语言走诊断、D-096 打包与验收脚本排阶段 2、D-097 `build-index.json` 字段）。契约优先，只有「实现证明契约自相矛盾」才订正正文。
status: accepted
date: 2026-10-18
deciders: 主会话（P4 汇流，手记 E-01～E-24 逐条）
sources:
  - docs/records/2026-10-18-E-工作树手记.md
  - docs/specs/skill-commands.md
  - docs/specs/project-layout.md
  - docs/specs/build-output.md
  - docs/specs/checks.md
  - docs/architecture/packages.md
  - docs/dev/testing.md
  - docs/dev/toolchain.md
  - docs/ARCHITECTURE.md
---

# ADR-0019 P4 skill-cli 工作树交付的契约裁定

## 1 背景

P4「Skill CLI」单工作树 `E:\project\code\Photography\skill-cli-E`（分支 `feat/e-skill-cli`，起点 `a8bbca5`）交付 6 个提交：渲染器数据面改 `ComposedPage` 全量 JSON（ADR-0018 / D-084）、信封与参数与锁语义、读盘层与检查装配、五条命令编排、74 条命令契约用例、工作树手记。提交后 `pnpm check` 62 文件 / 779 用例全绿，冻结正文零改动。

树交回时手记列了 E-01～E-24 二十四个待裁点。逐条核对源码与冻结正文后归成四类：

1. **实现与冻结正文互斥**：`content/**` 的 frontmatter 契约写 YAML 而树只认 JSON、首页地址 `index` 被 CHK-01 判成保留字、`.lock` 不可解析时退出码 2 而不是 3、产物里的派生图路径与 `build-output.md` §3.2 不一致。
2. **归属不清**：`Conclusion` 的 `inputs` / `inputDigest` 谁算、规则所属检查时机存哪儿、`CheckInput` 由谁装配、产物缺失时 CHK-12 的事实从哪来。
3. **依赖与公开面**：`commander` 与 zod 要不要进 `skill-cli`、`yaml` 归谁。
4. **契约未写**：`force-unlock` 的原文往哪回显、`build-index.json` 字段、`--locale` 未声明的退出码、`bin` 指向的 `dist/cli.js`、`check-skill-commands.mjs` 验收脚本。

裁定原则：**以契约为准**；契约没写时按 ADR-0001（`checks.md` §5 是 `Conclusion` 唯一权威）/ ADR-0002（失败可归因、警告不阻塞）/ ADR-0008（哈希原语由调用方注入）的既有取向补；**不为实现方便改契约**。用户已授权技术细节由智能体按长期最优决定。

## 2 决定

### D-085 首页（`kind: 'home'`）豁免 CHK-01 的保留字判定

`RESERVED_ADDRESSES` 的 12 个词是**路由占位**，首页恰恰占着 `index` 这个槽。CHK-01 改判：地址属于 `kind === 'home'` 的页面时，保留字检查跳过；其余页面照旧。实现取 `AddressUse.owner` 的 `kind`，不引入新字段。

理由：不豁免的话，任何项目只要首页地址是 `index`（契约默认写法）就必然报错，规则的第一次真实使用就会教用户关掉它。

### D-086 `skill-cli` 零第三方运行时依赖

参数解析、ULID、信封序列化都自己实现，不引 `commander` / `yargs` / `ulid`。理由：CLI 的公开面是**契约**（`skill-commands.md` §3），参数错误要报 `usage: { arg, expected, received }`，第三方解析器的错误消息与退出码语义跟契约对不上，包一层等于把解析器重写一遍；ULID 只有 26 个字符的编码规则，自写 40 行比引一个依赖更容易审。

### D-087 公开面用本包自有类型，`CommandSpec` 的参数表不用 zod

`KernelDeps` / `Program` / `CommandSpec` / `OptionSpec` / `CommandOutcome` 都是 `skill-cli` 自己导出的类型；参数校验在 `parseInvocation` 里手写，不引 zod。理由：这些形状不进磁盘、不进项目文件，没必要为它们引入 schema 依赖；`zod` 的职责是「磁盘格式」，两者混用会让 `core-schema` 的边界变模糊（D-051 的同一取向）。

### D-088 检查结论的装配归 `skill-cli`，`validation` 保持纯装配件

`runChecks`（选规则 → 跑规则 → 定 `verdict` → 拼 `Conclusion`）落在 `packages/skill-cli/src/check-run.ts`；`validation` 只保留 `assembleReport` / `aggregateDiagnostics` 这类纯函数。理由：`inputs` / `inputDigest` 需要「本次实际读到的文件集」，只有读盘层知道；把它塞进 `validation` 会让纯包获得 I/O 义务（`packages.md` §5.6 的边界）。

### D-089 规则所属的检查时机进 `checks` 的 `RuleDescriptor.level`

`RuleDescriptor` 增加 `level: DiagnosticCategory`（`save` / `relation` / `source` / `publish`），`skill-cli` 不再另存一张「规则 → 时机」表。理由：规则与其时机必须同源，两处维护必然漂移；`DiagnosticCategory` 已经是四值枚举，语义直接对应。

### D-090 `inputs` / `inputDigest` 由读盘层算

`runChecks` 接收调用方传入的 `inputs: { path, sha256 }[]`，用 `scopeDigest` 算 `inputDigest`，结论里 `inputs` 只放路径（排序后）。理由：摘要的字节口径（文本按 LF 归一、JSON 按 `canonicalJson`）由读盘层保证（`build-output.md` §4.1），规则层不重复实现。

### D-091 产物级事实由读盘层注入，规则不读盘

`CheckRunOptions` 增加 `artifactMissing?: boolean`：`--level publish` 且 `dist/<locale>/site-manifest.json` 一份都没有时为 `true`，CHK-12 据此产出 `build.stale`（`verdict: 'stale'`、退出码 1）。`checks.md` §8 第 6 条仍然成立——规则只吃别人给的事实。**一条命令一把锁**：写命令只在最外层取一次锁，命令内部不重复取，落盘前只做一次只读复查（`assertStillWritable`）。

### D-092 `force-unlock` 的原文回显口径：`value.contents` 是唯一副本，stderr 同步一份

`skill-commands.md` §4.3 约定 4 要求「原内容回显到 stdout 与 stderr」，但 §3.2 又规定 stdout 恒为一个 JSON 信封。两者合并后的口径：原文放在信封 `value.contents`（stdout），同一份原文原样写进 stderr；`--reason` 只进 stderr 的人读行，不进 `value`。实现已符合，本 ADR 只是把口径写下来。

### D-093 Markdown frontmatter 归 `project-io`，用 `yaml@2.9.1`

`project-layout.md` §4 写的是「YAML frontmatter + 正文」，`toolchain.md` §4.2 把 `yaml@2.9.1` 分配给 `project-io`。实现补齐：`project-io` 新增 `readFrontMatter` / `readFrontMatterBody` / `writeFrontMatter`，`skill-cli` 与测试夹具都调它，`tests/fixtures/minimal/content/**` 两份文件改成 YAML。

不选「把契约改成 JSON frontmatter」的理由：YAML 是 Markdown frontmatter 的既有约定，外部编辑器与人体工程都按它预期；`yaml` 已经在 `toolchain.md` §4.2 里、且只分配给 `project-io`，正好落在「唯一解析器」的位置。手写 YAML 子集被 §4.2 明确否掉。

### D-094 `assetFiles` 未接：`asset_missing` 在阶段 1 不触发

`compose` 的 `assetFiles` 入参由调用方装配，P4 的读盘层还没接 `media.planVariants`，所以构建与检查里的 `AssetArtifact.files` 为空数组。后果写明：`checks` 的 `asset_missing`（CHK-06）在阶段 1 不会触发，`build-output.md` 的图档检查留到阶段 2 与 `media` 接入一起做。不造假数据绕过去。

### D-095 `--locale` 未声明走诊断（退出码 1），不是用法错误（2）

`project.locale_not_declared` 是项目状态问题，不是参数形状问题：语言代码本身合法，只是这个项目没声明它。`build` 已经按诊断返回，`skill-commands.md` §5.3 的语义保持；`check` 不接 `--locale`。

### D-096 `bin` 与验收脚本排到阶段 2

`packages/skill-cli/package.json` 的 `bin` 指向 `dist/cli.js`，阶段 1 的包不构建 `dist`（`@psb/source` 直连 `src`，ADR-0011），所以 `bin` 暂时不可执行；`skill-commands.md` §9 提到的 `check-skill-commands.mjs` 验收脚本同理。两者都在阶段 2 打包与发布时补，`packages.md` §5.12 的公开面不变。

### D-097 `build-index.json` 字段取最小集

契约只钉了用途（「本机现存哪些语言的产物 + 各自清单摘要」）没钉字段。实现写 `{ schemaVersion, buildId, builtAt, formal, preview }`，每个语言记 `{ buildId, dir, pages, warnings, manifestDigest, builtAt }`。它是缓存不是真相：坏了就当没有，真相永远是各语言目录里的 `site-manifest.json`。

### D-098 `locked` 载荷允许 `lock: null`，并新增 `lockReadable`

`skill-commands.md` §4.2 第 4 步要求「`.lock` 不可解析也按被占用处理，退出码 3」，而 §3.4 又要求 `locked` 带「原始记录快照」——锁读不出来时这两条互斥。裁定：`LockedPayload` 改成 `{ lock: LockSnapshot | null; lockReadable: boolean }`；不可解析时 `lock: null`、`lockReadable: false`，**不伪造** pid/host。理由：Studio 要显示「谁持有」，假记录会让它显示成事实；而退出码必须守住 3，不能让「锁在但读不出来」退化成 precondition。

### D-099 产物里的派生图路径规范化，图片 URL 走 `resolveHref`

`build-output.md` §3.2 规定产物里是 `assets/<sha256 前 12 位>-<w>.<ext>`（内容寻址），项目里是 `assets/public/<sha>/<w>.webp`（`project-layout.md` §5）。实现补齐三处：

1. `compose` 把 `AssetArtifactFile.path` 与 `ComposedImage.files[].path` 映射成产物短名，清单与 HTML 同一口径；
2. `build` 搬文件时按 `assetId + w` 回查项目里的源文件，落盘到产物短名路径；
3. `site-runtime` 的 `<img src>` 与 `srcset` 走 `resolveHref`（`build-output.md` §8 的唯一实现），子目录页面自动得到 `../../assets/…`，`basePath` 非空时得到 `/<basePath>/assets/…`。

## 3 影响

- 冻结正文改动：`docs/specs/skill-commands.md` §3.4 的 `locked` 行、`docs/architecture/packages.md` §5.2 / §5.6 / §5.7 / §5.9 / §5.12（frontmatter、`level`、结论装配、`runRendererScript` 签名、`bin`）。
- 实现改动：`packages/checks`（`RuleDescriptor.level`、CHK-01 首页豁免）、`packages/project-io`（frontmatter + `yaml` 依赖）、`packages/skill-cli`（`locked` 载荷、检查装配、产物图路径）、`packages/compose`（产物短名）、`packages/site-runtime`（图片 URL）、`tests/fixtures/minimal`（YAML frontmatter）。
- 测试新增：frontmatter 9 条、不可解析锁 1 条、子目录图片路径 1 条、清单产物短名 1 条。
- 下游：Studio 读 `locked` 时要容忍 `lock: null`（显示「锁在但读不出来」），不要假设快照必存在。

## 4 未决

- `asset_missing` 与图档校验（D-094）随 `media` 接入在阶段 2 定。
- 打包与 `bin`（D-096）、`check-skill-commands.mjs` 验收脚本在阶段 2 的发布轮补。
- `publish` 仍是 `precondition: not-implemented`，命令面已冻结、实现留到阶段 3。
