---
title: 工具链与版本锁定（G-10）
summary: 这家仓库用哪个运行时、哪个包管理器、每个关键依赖锁在哪个版本、为什么锁在这里，以及什么条件下才允许升
status: frozen
updated: 2026-12-09
sources:
  - docs/ARCHITECTURE.md
  - docs/dev/testing.md
  - docs/architecture/packages.md
  - CONTRIBUTING.md
  - docs/adr/0005-command-surface-and-asset-import.md
  - docs/adr/0098-heic-and-raw-lightweight-import.md
---

# 工具链与版本锁定

## 1. 这份文件定什么

它是**版本的单点**。下面这些问题的答案只在这里查：

- 用哪个 Node、哪个包管理器，装错了会怎样；
- 每个关键依赖锁在哪个版本，为什么是它而不是更高那个；
- 什么条件下允许升级，升之前要动哪些文件；
- 一个新依赖能不能进来，判据是什么。

本文不回答「怎么写代码」（看 `docs/contributing/style.md`）、不回答「怎么测」（看 `docs/dev/testing.md`）、不回答「命令怎么用」（看 `AGENTS.md` §6）。

**改本文要开 ADR**。因为它和 `data-model.md`、`project-layout.md` 一类冻结件不同——它冻结的是**工具**，而工具会过期；每次换版本都要留下「为什么换、换了什么、验证到哪一步」的记录，否则半年后没人敢动这份清单。

## 2. 运行时：Node 24 LTS

| 项 | 值 | 位置 |
| --- | --- | --- |
| 运行时大版本 | Node **24**（LTS 线） | `package.json` 的 `engines.node` |
| 允许区间 | `>=24.11.0 <25` | 同上 |
| 开发机实际版本 | **v24.11.1** | `.node-version`（nvm / fnm 读这个文件） |
| 类型定义 | `@types/node` **24.11.2** | 根 `package.json` 的 devDependencies |

**为什么是 24 而不是 26**：24 是当前 LTS 线，26 是 Current 线。这个项目的使用者是摄影师，Studio 会是双击打开的桌面应用——打包进去的运行时必须是 LTS，不能用半年就换一次大版本的东西。

**为什么下限写 24.11.0 而不是 24.0.0**：`node:util` 的 `styleText`、`fs.glob`（24.0 起）之外，`worker_threads` 的 `resourceLimits` 修正、`crypto.hash` 都是在 24.x 的补丁线里补齐的。写 24.11.0 是「这台开发机实测通过的最低版本」，比拍一个 24.0.0 诚实。

**为什么 `@types/node` 只到 24.11.2 而不是 latest 的 26.6.5**：类型包的大版本必须跟运行时对齐，否则 `@types/node@26` 里有 `node:sqlite` 的新签名、而 24.11 跑不起来，TS 编过、运行时炸。这是本项目踩过的最典型的一类「CI 绿、本机崩」。

**为什么也不追 24.19 这种更高的 24.x**：`@types/node` 的 minor 表示它描述的是哪个 Node minor。装 24.19 的类型、跑 24.11 的运行时，等于允许调用 24.12–24.19 才有的 API。规则：**`@types/node` 的 minor 不得超过 `.node-version` 的 minor**。

## 3. 包管理器：pnpm 12

| 项 | 值 | 位置 |
| --- | --- | --- |
| 包管理器 | **pnpm 12.14.0** | `package.json` 的 `packageManager` |
| 工作区定义 | `pnpm-workspace.yaml` | 仓库根 |
| 锁文件 | `pnpm-lock.yaml`（**进 Git**） | 仓库根 |
| 本机已装 | 12.4.2 | 由 corepack 按 `packageManager` 自动切到 12.14.0 |

**为什么是 pnpm 而不是 npm workspaces**：三条实测理由。

1. **严格 node_modules**：pnpm 的依赖树不平铺，包 `import` 了没在 `package.json` 里声明的依赖会**当场报错**。npm 会从上层 `node_modules` 里「借」到，本地跑得好、CI 换台机器就挂。13 个包的边界门禁需要一个会当场报错的包管理器配合。
2. **workspace 协议**：包之间互相引用写 `workspace:*`，版本永远指向仓内，不会出现「装到了 npm 上同名包」的经典事故。这个项目**不发 npm**，所有内部引用都应该是 `workspace:*`。
3. **安装体积与速度**：13 个包 + 两个 app 的重复依赖由 store 硬链接共享，Windows 上尤其明显。

**为什么不需要 yarn**：没有 PnP 需求，也没有 legacy 包袱。选型只做一次，别在同一个仓里混。

**本机注意**：开发机装的是 pnpm 12.4.2，低于 `packageManager` 声明的 12.14.0。**不要手动升全局 pnpm**——用 `corepack enable` 之后，进目录执行 `pnpm` 会自动按 `packageManager` 取 12.14.0；CI 里用 `pnpm/action-setup` 读同一个字段。手动装全局包管理器是「本机与 CI 版本悄悄分叉」的头号来源。

## 4. 版本清单

全部**精确版本**（`save-exact=true`，见 §10）。下表是 2026-10-18 的实测值，不是回忆值。

### 4.1 语言与检查工具

| 包 | 锁定版本 | 为什么是这个版本 |
| --- | --- | --- |
| `typescript` | **6.0.3** | 见 §8.1：`typescript-eslint@8` 的 peer 是 `<6.1.0`，latest 已是 7.0.2。**这是全仓唯一被上游卡住的版本** |
| `typescript-eslint` | 8.71.2 | 唯一的稳定线，无 9.x（只有 canary）。它同时提供 parser 与 type-aware 规则集 |
| `eslint` | 10.13.0 | flat config 稳定线；与 `typescript-eslint@8` 已验证搭配 |
| `@eslint/js` | 10.0.1 | 与 eslint 同批发布，版本号独立于 eslint，别按 eslint 号去猜 |
| `eslint-config-prettier` | 10.1.8 | 关掉与 Prettier 冲突的格式类规则。**必须有**，否则两套格式化器互相改 |
| `eslint-plugin-react-hooks` | 7.1.1 | 只对 `apps/studio` 生效，`packages/*` 不用 React |
| `eslint-plugin-react-refresh` | 0.5.7 | 同上，只约束 HMR 边界 |
| `prettier` | 3.9.10 | 唯一格式化器。**不装** `@stylistic/eslint-plugin`（理由见 §8.2） |
| `dependency-cruiser` | 18.6.0 | 包边界门禁的第二个执行点（第一层是 `exports` 白名单） |
| `vitest` | 5.0.5 | 单测与契约测试 |
| `@playwright/test` | 1.64.1 | e2e；只测 `apps/site-runtime` 与本机 HTTP 表面 |
| `husky` | 9.1.7 | pre-commit 钩子 |
| `lint-staged` | 17.6.0 | 只对暂存文件跑 eslint --fix + prettier |
| `@changesets/cli` | 3.0.3 | 版本与变更记录；`fixed` 组下 13 包同号（D-026） |

### 4.2 内核运行时依赖

内核包（`packages/*`，除 `ui-*`）是纯 Node，**不得有 React / Next 依赖**——唯一例外是 `site-runtime`：渲染内核用 `react` + `react-dom/server` 的 `renderToStaticMarkup` 把 `ComposedSite` 渲成 html 字符串（ADR-0016 / D-072，版本见 §4.3）；禁用 `react-dom/client`、`next` 与任何浏览器端 React 能力。

| 包 | 锁定版本 | 用在哪 | 为什么不用内置能力 |
| --- | --- | --- | --- |
| `zod` | 4.6.7 | `core-schema`：契约实体 schema 与推断类型的唯一源；`templates`：`TemplateManifestSchema: z.ZodType` 出现在公开面（ADR-0015 / D-065） | Node 无 schema 校验；手写校验会让 TS 类型与磁盘格式各说各话 |
| `yaml` | 2.9.1 | `project-io`：frontmatter 与 `project.json` 的解析/序列化 | 手写 YAML 子集迟早遇到引号、多行折叠、锚点；这是唯一允许的解析器 |
| `sharp` | 0.35.5 | `media`：缩放、转码、取尺寸 | Node 无图像解码；纯 JS 解码器慢 10 倍以上且在 HEIC 上不可靠 |
| `exifr` | 7.1.3 | `media`：提取基础相机 EXIF 摘要并强制脱敏 GPS（ADR-0094 / D-283） | Node 无 EXIF/TIFF IFD 解析器，`sharp` 仅给原始二进制块；`exifr` 零依赖且覆盖 JPEG/PNG/WebP/TIFF/HEIC |
| `libheif-js` | 1.23.7 | `media`：HEIC（HEVC）纯 WASM 解码（ADR-0098 / D-294） | 预编译 `sharp@0.35.5` 因 HEVC 专利未编译 `libde265`（只含 AV1）；`libheif-js`（LGPL-3.0）零传递依赖、内嵌 WASM 直接提供 ESM 单文件且不新增原生 `.node` 构建风险 |
| `execa` | 10.1.1 | `git-service`：调用系统 `git` | `child_process` 手拼参数在 Windows 上会被空格与引号坑（路径里带中文与空格是常态） |
| `postcss` | 8.5.30 | `templates`：CSS 静态扫描只 parse、不装插件（ADR-0013 / D-062） | 正则扫 CSS 会在 `@media` 嵌套与注释上误判，误判在用户侧表现为「模板莫名其妙不可用」（`packages.md` §5.5） |
| `esbuild` | 0.28.2 | `apps/desktop/scripts/build-kernel.mjs`：把 Studio 服务端与内核包打成单文件（ADR-0029） | 安装包不能带 Vite 与 TS 源码；Node 无内置打包器，esbuild 是唯一新增的构建工具 |
| `electron-builder` | 26.15.3 | `apps/desktop/electron-builder.yml`：产出 win-unpacked、NSIS 安装包与 portable（ADR-0029） | 手写 asar/NSIS 脚本工作量与出错面都大；electron-builder 是事实标准，且直接复用已装的 Electron 版本 |

**`sha256File` 归 `media`**，`project-io` 不得 import `media`（P-Q04：哈希由调用方传入，见 `docs/architecture/packages.md`）。

### 4.3 界面层（`apps/studio`）

| 包 | 锁定版本 | 备注 |
| --- | --- | --- |
| `react` / `react-dom` | 19.3.1 | Studio 与 site-runtime 共用同一大版本 |
| `@types/react` / `@types/react-dom` | 19.3.0 | |
| `vite` | 8.3.4 | Studio 的构建与 dev server（D-012） |
| `@vitejs/plugin-react` | 6.1.2 | |
| `@base-ui/react` | 1.9.0 | 行为基元（D-007 三层分工的第一层）。**无表格/树/日期组件**，这几类不走它 |
| `@tanstack/react-table` | 9.3.1 | 数据列表（第二层） |
| `@tanstack/react-virtual` | 3.14.21 | 大列表虚拟化 |
| `react-hook-form` | 7.90.0 | 表单状态；校验仍然走 zod，不让它接管 schema |
| `zustand` | 5.0.15 | Studio 本地状态 |
| `@mantine/core` | 9.7.2 | **受控例外**（D-011）：只允许一个路由，且不得外溢到 `packages/ui-*`。理由与边界见 `ARCHITECTURE.md` §5 |

**`packages/ui-tokens` 与 `packages/ui-kit` 不依赖任何组件库**：外观是自研的（`--radius: 0` 的直角黑金），组件库只提供行为与可访问性。这条是 D-007 的落地检查点。

### 4.4 站点运行时（`apps/site-runtime`）

| 包 | 锁定版本 | 备注 |
| --- | --- | --- |
| `next` | 16.4.2 | App Router + `output: 'export'`（D-004）。**只在此 app 内**，内核包不得 import |
| `react` / `react-dom` | 19.3.1 | 与 Studio 同版本，避免两份 React 类型 |

**Next.js 版本注意事项**：这个项目的产物是静态站，不用 ISR、不用 middleware、不用 Server Actions。升级 Next 大版本时必须先确认 `output: 'export'` 仍支持本项目用到的全部特性——这是「框架升级把静态导出路径砍掉」的历史高发区。

### 4.5 后置依赖（现在不装）

| 包 | 版本（观测值） | 什么时候装 |
| --- | --- | --- |
| `electron` | 44.9.0 | 已启用（ADR-0028 / D-144）：`apps/desktop` 的 devDependency，根脚本 `pnpm desktop`；只做壳 v0，不做打包与签名 |
| `@mantine/*` 其余包 | 9.7.2 | 只有 D-011 那一个路由需要时才装 |

## 5. 单点在哪

同一个事实只允许出现在一个文件里。下表是「查什么去哪里」的映射，任何一处出现第二个来源都算缺陷。

| 事实 | 唯一位置 | 其它地方怎么引用 |
| --- | --- | --- |
| Node 允许区间 | `package.json` → `engines.node` | 本文 §2 复述，CI 读 `engines` |
| Node 开发机版本 | `.node-version` | `AGENTS.md` 只写「Node 24 LTS」 |
| 包管理器版本 | `package.json` → `packageManager` | CI 用 `pnpm/action-setup` 自动读 |
| 全部依赖版本 | 各 `package.json` + `pnpm-lock.yaml` | 本文 §4 的表格是**快照**，不是权威 |
| TS 编译选项 | `tsconfig.base.json` | 各包 `tsconfig.json` 只做 `extends` + `include` |
| Lint 规则 | `eslint.config.mjs`（flat config，单文件） | 不在各包内再造 `.eslintrc` |
| 格式化规则 | `prettier.config.mjs` | `.editorconfig` 只管缩进/换行/编码 |
| 包依赖方向禁令 | `docs/architecture/packages.md` §3 | `dependency-cruiser` 的配置从该表生成，不手写第二份 |

**`tsconfig.base.json` 的必选开关**：`strict`、`noUncheckedIndexedAccess`、`exactOptionalPropertyTypes`、`noImplicitOverride`、`verbatimModuleSyntax`、`isolatedModules`、`module: nodenext`、`moduleResolution: nodenext`、`target: es2023`。任何包不得单方面关掉其中任何一项（`docs/contributing/style.md` 已把这条列为红线）。

**为什么 `module: nodenext` 而不是 `bundler`**：13 个内核包由 Node 直接跑，不带打包器。用 `bundler` 解析会让「本地能跑、`node dist` 跑不起来」的 import 写法通过编译。`apps/studio` 自己覆盖成 `bundler`（它确实过 Vite）。

## 6. 依赖准入

新增一个依赖要回答六个问题，答案写进 PR 描述。**六问里任何一个答不上来，就不加。**

1. **能不能用 Node 内置**？`crypto.randomUUID`、`fetch`、`fs.glob`、`util.styleText`、`node:test` 都已经是内置的，别为了「用起来熟悉」再装一个。
2. **它进产物吗**？只有进 final bundle 的依赖需要严格审；devDependency 的审法不同（可以宽一点，但仍要活跃）。
3. **许可证**？AGPL-3.0 项目可以接受 MIT / Apache-2.0 / ISC / BSD；**不接受** GPL-2.0-only、SSPL、BUSL、以及任何「商用需付费」条款。
4. **还在维护吗**？看最近一次发布（> 12 个月要写理由）、未关 issue 数量级、以及是否只有一个人维护。`dnd-kit` 就是反例教材：核心包自 2024-12 冰封，仓库却仍在动。
5. **是纯 ESM 吗**？项目不做 CJS 双出口（`docs/contributing/style.md`）。CJS-only 的包等于要在 `apps/studio` 里给 Vite 加 interop 补丁，一律不加。
6. **有没有更小的替代**？一个 40KB 的工具函数包，抵得上手写 30 行，就不加。

### 6.1 明确不加的依赖

| 依赖 | 为什么不加 |
| --- | --- |
| `moment` | 已停止维护；只需要格式化几个时间戳，用 `Intl.DateTimeFormat` |
| `lodash` | 用的那十几个函数，原生都有对应；整包 70KB+ |
| `axios` | `fetch` 足够，且多一层错误模型 |
| `uuid` | `crypto.randomUUID()` 内置 |
| `chalk` / `kleur` | `util.styleText`（Node 24）内置 |
| `dotenv` | 本项目不读 `.env`（配置来自 `project.json` 与 CLI 参数） |
| `@stylistic/eslint-plugin` | 见 §8.2 |
| 任何 CJS-only 包 | 见 §6 第 5 问 |
| 任何「上传下载云同步」SDK | 产品明确不做云端账号与云存储（`ARCHITECTURE.md` §1/C-01） |

### 6.2 每个包的依赖上限

- 内核包（`core-schema` / `project-io` / `media` / `git-service` / `validation` / `checks` / `compose` / `site-runtime` / `templates` / `skill-cli`）：**运行时依赖合计 ≤ 4**，且必须是 §4.2 白名单里的（当前 `media` 含 `sharp` + `exifr` + `libheif-js` 共 3 个运行时依赖，见 ADR-0094 / ADR-0098）。
- `ui-*`：运行时依赖 ≤ 6（React + Base UI + TanStack 两件 + 表单）。
- 超过上限要开 ADR——上限的意义不是「省体积」，是**强迫每次加依赖都过一遍六问**。

## 7. 升级纪律

| 类别 | 时限 | 怎么做 |
| --- | --- | --- |
| 安全公告（有 CVE 且影响本项目） | 7 天内 | 单独 PR，只升那一个包，附公告链接；不夹带其它改动 |
| patch | 随季度批量 | 一次 PR 升一批，跑 `pnpm check` + 契约测试 |
| minor | 随季度批量 | 同上，额外跑一遍 e2e |
| major（含 Node 大版本） | 单独评估 | **必须先开 ADR**，写清「新版本带来什么、旧版本卡在哪、迁移要动哪些文件」 |
| TypeScript | 由上游解锁驱动 | 见 §8.1，不给时间表 |

**Windows 优先的纪律**：升级后必须在这台 Windows 机器上跑一遍 `pnpm check`，不能只看 CI 绿。`sharp` 的预编译包、`execa` 的参数转义、路径大小写都只在 Windows 上暴露。

## 8. 已知的不兼容与坑

### 8.1 TypeScript 7 与 typescript-eslint

实测（2026-10-18）：`typescript-eslint@8.71.2` 的 peer 声明是 `typescript >=4.8.4 <6.1.0`，而 `typescript` 的 latest 已经是 **7.0.2**（原生 Go 编译器线）。typescript-eslint **没有 9.x 稳定版**。

结论：**TS 锁 6.0.3，升级触发条件是「typescript-eslint 发布 9.x 且 peer 声明支持 7」**。不是「等 TS 7 稳定」——TS 7 已经稳定了，卡住的是 lint。

代价要认：TS 7 的编译速度提升这个项目用不上。收益是 type-aware 规则（`no-floating-promises`、`await-thenable`、`no-misused-promises`）可用——对一个到处是异步文件 IO 的项目，这比编译快两秒值钱。

### 8.2 为什么只留一个格式化器

ESLint 10 与 Prettier 3 的分工是硬边界：**格式只由 Prettier 决定**。`eslint-config-prettier` 关掉所有格式类规则。

不装 `@stylistic/eslint-plugin` 的理由：任何两套「能改文件内容」的工具都会打架——`eslint --fix` 与 `prettier --write` 互相改回对方刚改过的行，最后靠 `.prettierignore` 打补丁，补丁本身又会漏。这是最常见的假节省。

### 8.3 pnpm 的严格模式会当场揭穿「隐式依赖」

在 npm 下能跑的代码，换 pnpm 后会报 `Cannot find module 'X'`——这是**正确行为**，不是 pnpm 的毛病。修法是把 `X` 写进该包自己的 `package.json`，不是加 `.npmrc` 关掉严格模式。

反过来，`pnpm.overrides` 只用于**临时压制**一个已知有问题的传递依赖，且必须在 `pnpm-workspace.yaml` 的注释里写「为什么、什么时候能删」。没有出处的 override 是技术债。

### 8.4 sharp 与平台包

`sharp` 走可选依赖装平台二进制（`@img/sharp-win32-x64`）。三个后果：

1. `pnpm-lock.yaml` 里会出现与平台相关的条目，**不要手工删**，否则换机器装不上；
2. CI 与开发机必须是同一 OS 家族（都是 Windows 或都是 Linux），或者接受「两边各装一次」；
3. 打包 Electron 时 `sharp` 的 `.node` 文件要进 `asar` 之外，不能用纯前端假设处理。

### 8.5 路径里的中文与空格

这个项目的用户是摄影师，他们的摄影目录叫 `2026 春季 · 毕业照`。所有路径处理必须：

- 一律 `path.join`/`path.resolve`，不拼字符串；
- 传给 `git` 的参数走 `execa` 的数组形式，不过 shell；
- 在 Windows 上按 UTF-8 处理文件名，不依赖控制台代码页。

## 9. Windows 优先的约定

| 项 | 约定 | 为什么 |
| --- | --- | --- |
| 换行 | **LF**（`.gitattributes` 强制 `* text eol=lf`） | 混合换行会让 diff 全行变更，也会让「逐字节哈希」类判断在跨平台时失真 |
| 文件名大小写 | 视为不敏感 | Windows 上 `Work.md` 与 `work.md` 是同一个文件，而在 Linux 上是两个 |
| 路径预算 | 单文件路径 ≤ 240 字符 | Windows 默认上限 260，留 20 字符给临时后缀与 `.txn/` 目录 |
| 符号链接 | **不在仓库里用** | Windows 未开开发者模式时 symlink 会被检出成 0 字节文本（`ARCHITECTURE.md` §8.3 有实证） |
| OneDrive | 用户项目不要放在同步目录 | 同步客户端会在写入中间态抢文件，`.txn/` 的重命名可能被中止 |
| 控制台编码 | 代码里不读 `process.stdout.isTTY` 猜编码 | 中文输出按 UTF-8 走，CLI 强制 `chcp 65001` 是调用方的事 |

## 10. 落成哪些文件

阶段 0 建仓时，本文的结论落成下面这些文件。**空着的地方就是还没建的部分**。

```text
package.json              engines.node / packageManager / scripts
pnpm-workspace.yaml       packages/* + apps/*
.npmrc                    save-exact=true / engine-strict=true
.node-version             24.11.1
.gitattributes            * text eol=lf；*.png binary 等
.editorconfig             utf-8 / lf / 2 空格 / 末尾换行
tsconfig.base.json        §5 的必选开关
eslint.config.mjs         flat config 单文件
prettier.config.mjs       printWidth 100 / singleQuote / semi
.github/workflows/ci.yml  单 workflow，paths 分流
```

**`save-exact=true`**：`package.json` 里的版本号与锁文件永远同步，不会出现「加依赖时写 `^1.2.3`、锁到 1.5.0、半年后重装变成 1.9.0」的漂移。代价是安全补丁要显式开 PR——对这个规模的项目，显式比自动好。

**`engine-strict=true`**：Node 版本不对时 `pnpm install` 直接失败，而不是装完跑一半才发现。摄影师的机器上可能同时装着三四个 Node，静默失败是最坏的体验。

## 11. CI 与本地必须一致

| 命令 | 内容 | 谁跑 |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | 按锁文件装，不改锁文件 | 本地首次、CI |
| `pnpm check` | `typecheck` + `lint`（含 `deps:check` 包边界）+ `format:check` + `test` | 每次提交前、CI |
| `pnpm docs:check` | 文档门禁八条（`ARCHITECTURE.md` §8.4） | CI 按 `paths:` 触发；本地可选 |
| `pnpm test:e2e` | Playwright | 改动站点渲染时 |
| `pnpm deps:check` | `dependency-cruiser` 跑 `packages` → `apps` 等禁止边 | 包含在 `check` 内，也可单独跑 |

**`pnpm check` 不含文档门禁**，这一点在 `AGENTS.md`、`README.md`、`CONTRIBUTING.md` 与 `docs/dev/testing.md` 四处已对齐。CI 只有**一个** workflow 文件，用 `paths:` 决定跑哪些 job，而不是每个关注点一个 workflow——23 个 workflow 的项目（Cherry Studio）是这个反面的教材。

## 12. 不做什么

1. **不切换到 Biome**：它的格式化很强，但没有等价于 `typescript-eslint` 的 type-aware 规则集，也没有 `dependency-cruiser`。将来真的嫌慢，应该先量 ESLint 在 CI 里的耗时，再谈换。
2. **不使用 npm / yarn**：混用包管理器会生成两份锁文件，第二份永远没人更新。
3. **不发 npm**：13 个包是内部结构，不是公共库。`fixed` 版本组只用于 `changeset` 与 CHANGELOG，不需要 registry。
4. **不在包里写 `postinstall`**：任何安装期脚本都是供应链风险面。需要生成的东西由 `pnpm generate` 显式跑。
5. **不锁死到 `pnpm.overrides` 里逃避问题**：见 §8.3。

## 13. 改动流程

改本文（含升任何一个 major）：

1. 开 `docs/adr/NNNN-*.md`，写「旧值、新值、为什么现在换、验证到哪一步、回滚办法」；
2. 改 `package.json` / 配置文件（只改单点，不改 §4 的表）；
3. 跑 `pnpm install`、`pnpm check`、必要时 `pnpm test:e2e`；
4. 回到本文更新 §4 表格与 §8 的已知坑；
5. PR 描述里贴 ADR 链接与验证输出。

只改 patch / minor 时不强制 ADR，但仍然要走 PR，且必须在 PR 描述里写清「升了哪几个包、为什么这一批」。

## 14. 验证清单（阶段 0 建仓后逐条打勾）

> 验收状态（2026-10-18）：第 1–5 条已在 Windows 本机逐条复验通过，第 6 条要等首次 CI 在两台 runner 上跑完；逐条证据见 `docs/records/2026-10-18-stage-0.md` §8。本行按 ADR-0007 / D-043 追加，下方六条正文未改。

1. `pnpm install --frozen-lockfile` 在干净目录通过，`node -v` 与 `.node-version` 一致。
2. `pnpm check` 在 13 个空壳包上通过（此时测试为空但必须能跑）。
3. `pnpm deps:check` 对一条故意的违规 import（`packages/core-schema` → `apps/studio`）报错。
4. 版本不对时 `pnpm install` 明确失败（`engine-strict` 生效）。
5. `pnpm docs:check` 报出的第一条错误是可理解的整句，不是 `undefined`。
6. CI 在 Windows 与 Linux 两个 runner 上的 `pnpm check` 结果一致。
