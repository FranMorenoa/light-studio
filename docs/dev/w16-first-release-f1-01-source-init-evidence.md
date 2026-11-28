---
title: W16 F1-01 源码直接新建：首败与复跑证据
summary: 记录改 init 前用真实源码命令复现的首败、改后空目录首写 v2、原样复跑不覆盖、四类拒写文件不变、check 与独立读取器交叉验证，以及门禁、保护面、锁与回滚边界
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-first-release-f1-01-source-init-execution-prompt.md
  - docs/dev/w16-first-release-f1-01-old-dependency-inventory.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/adr/0082-w16-first-release-entry-and-compat-retirement.md
---

# W16 F1-01 源码直接新建：首败与复跑证据

## 0. 交付结论

- **旧依赖清单**：[W16 F1-01 旧格式依赖清单](w16-first-release-f1-01-old-dependency-inventory.md)。
- **源码新建候选（本批实测可用）**：

  ```bash
  pnpm install
  pnpm psb init --root <空目录的绝对路径> --name <站点名>
  ```

  实测结果：空目录第一次写出 `schemaVersion: 2`、引用真实风格族 `black-gold@0.1.0`、建立独立 Git 历史（1 次提交）、写出 `content/`、`assets/` 与 17 个随站 Skill 文件；原样复跑为 noop；v1 / v3 / 坏 JSON / 无族四种输入均整目录不变。
- **不改生产登记、不覆盖旧证据、不提交、不合并、不推送、不发布**。

## 1. 环境与基线

| 项 | 值 |
| --- | --- |
| 分支 | `codex/w16-first-release-roadmap`（不是计划草稿里写的 `main`，按实际记录） |
| HEAD | `ef29e08581c124ae2ff48f40c2bfced289c624a0` |
| 工作树（本批开始前） | 649 条已存在改动；本批只改 §3 列出的路径，其余为继承改动 |
| `pnpm-lock.yaml` | `b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad`（本批未变） |
| `apps/site-runtime/style-families/black-gold/family.json` | `cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6`（本批未变） |
| 保护资产四棵树 | 693 文件 / 6,678,906 字节 / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（本批前后一致） |
| 基线 `pnpm check` | 232 文件通过、1 文件失败（`tests/unit/media/local-photo-manifest.test.ts`，既有失败：期望 `dist/zh-CN/index.html`） |

证据根目录（仓库外）：`%TEMP%\w16-f1-01\20261119-f1-01\`。所有样本、日志、备份都在这里，未写进仓库。

## 2. 改动前的真实首败

启动器先建（`scripts/psb.mjs` + 根 `package.json` 的 `psb` 脚本），首败用它跑，不用 Vite 探针、不手写项目文件。

### A0：源码命令能跑

```
$ node scripts/psb.mjs --version
0.0.0
exit 0
```

注：`psb --version` 是纯文本，不是 JSON 信封（`scripts/psb.mjs` 直通 `cli.ts`，与契约 §3.2 一致）。

### A1a：`init` 首写旧格式（失败证据）

```
$ node scripts/psb.mjs init --root <TEMP>\legacy-site --name '首败样本'
psb: init 说明书 17 个文件 → .agents/skills/
psb: init 提交 9677c6b
psb: init 完成
{"schemaVersion":1,...,"command":"init","exitCode":0,"ok":true,...,"value":{"created":[...],"noop":false,...}}
exit 0
```

落盘 `legacy-site/project.json`：

```json
{
  "schemaVersion": 1,
  "site": { "name": "首败样本", "preset": "default", "sourceLocale": "zh", "locales": ["zh"], ... },
  ...
}
```

失败点不是「命令跑不起来」，而是「跑起来后第一次写的就是旧格式」：`schemaVersion: 1` + `site.preset`。

### A1b：旧格式新建后，内容写被上一阶段的安全门拒绝

```
$ node scripts/psb.mjs content collection create --root <TEMP>\legacy-site --session 01JD8Q2W3X4Y5Z6A7B8C9D0EFG
{"schemaVersion":1,...,"command":"content collection create","exitCode":2,"ok":false,"errorKind":"precondition","diagnostics":[],"precondition":{"reason":"invalid-state","path":"project.json"}}
exit 2
```

目录前后完全一致：

```
files=84
bytes=80848
aggregate=025593a8bffb977c8c5358a726038139b6d2a22d6c8bb45f15865eb45d032fdd
```

结论：旧路径已经不能承载「新建后继续编辑」。首败样本封存在 `legacy-site`，后续 A3 也用它做 v1 拒写输入，未改写。

## 3. 实现改动

| 文件 | 改什么 | 回滚 |
| --- | --- | --- |
| `packages/skill-cli/src/commands/init.ts` | 首写 `ProjectV2Schema`；`INIT_SCHEMA_VERSION = 2`、`gateInitVersion`、`resolveInitialStyleFamily`、`readStoredProject`、`buildProject`；既有 v2 重跑保持 noop | `backup/packages/skill-cli/src/commands/init.ts` |
| `packages/skill-cli/src/args.ts` | 只加 `presetExplicit?: boolean`；`--preset` 仍被接受但不写入项目 | `backup/packages/skill-cli/src/args.ts` |
| `scripts/psb.mjs` | 新增源码启动器：esbuild 打包 `cli.ts` → `packages/skill-cli/dist/cli.mjs`，再 `spawnSync(process.execPath, …)` | 删除该文件 |
| `package.json` | 新增 `"psb": "node scripts/psb.mjs"` | `backup/package.json` |
| `README.md` | 用可照做的 `pnpm install` + `pnpm psb init …` 替换「首发验收前要提供一条新建命令」 | `backup/README.md` |
| `AGENTS.md` | §6 命令清单加 `pnpm psb` 一行 | `backup/AGENTS.md` |
| `tests/unit/skill-cli/helpers.ts` | 新增 `setupApprovedFamily()` 与 `TestStyleFamily` | `backup/tests/unit/skill-cli/helpers.ts` |
| `tests/unit/skill-cli/main.test.ts` | init 组注入受控族；断言 v2；新增 v1/v3/坏 JSON/无族/多族/既有 v2 重跑用例 | `backup/tests/unit/skill-cli/main.test.ts` |
| `tests/unit/skill-cli/init-gitignore.test.ts` | 注入受控族 | `backup/.../init-gitignore.test.ts` |
| `tests/unit/skill-cli/init-skills.test.ts` | 注入受控族 | `backup/.../init-skills.test.ts` |
| `tests/perf/measure.test.ts` | `invoke` 注入受控族 | `backup/tests/perf/measure.test.ts` |
| `docs/dev/w16-first-release-f1-01-old-dependency-inventory.md` | 本批清单 | 删除 |
| `docs/dev/w16-first-release-f1-01-source-init-evidence.md` | 本文 | 删除 |
| `docs/README.md` | 文档门禁生成的索引 | 用 HEAD 版本覆盖（`git checkout -- docs/README.md` 会连同继承改动一起丢，建议只用备份） |

关键约束遵守情况：

- **没有改** `packages/project-io/src/project.ts:12` 的 `SUPPORTED_SCHEMA_VERSION`（仍为 1）。
- **没有先写 v1 再迁移**：`buildProject` 直接返回 `schemaVersion: 2`。
- **没有改生产登记**：`black-gold` 的 id/version/digest/status 未动；`init` 只是读取族清单。
- **没有改冻结规格**：`docs/specs/*` 零改动（ADR-0081 D-232.4 已授权新项目格式覆盖 `skill-commands.md §5.1`）。

## 4. A2：空目录首写就是 v2

```
$ pnpm psb init --root <TEMP>\created\v2-site --name "源码新建样本"
psb: init 风格族 black-gold@0.1.0（quarantined；真实内容编辑待 F2）
psb: init 说明书 17 个文件 → .agents/skills/
psb: init 提交 d2da35b
psb: init 完成
{"schemaVersion":1,...,"command":"init","exitCode":0,"ok":true,"value":{"created":["project.json",...,".agents/_shared/version.json"],"noop":false,...}}
exit 0
```

`project.json` 原文：

```json
{
  "addresses": {},
  "navigation": [],
  "schemaVersion": 2,
  "settings": { "params": { "enabled": true } },
  "site": {
    "author": "",
    "basePath": "",
    "favicon": null,
    "footer": {},
    "locales": ["zh"],
    "name": "源码新建样本",
    "sourceLocale": "zh",
    "styleFamily": {
      "digest": "ad2a12091d85a970ef3f7863f78e256d7190f73cf9f5ce74a46d7f0c322e9b47",
      "id": "black-gold",
      "version": "0.1.0"
    }
  }
}
```

逐项核验：

| 要求 | 证据 |
| --- | --- |
| 第一次写出的就是新版 | `schemaVersion: 2`，`site.preset` 不存在；引用 `black-gold@0.1.0` 与生产族 `family.json` 的 digest 逐字一致 |
| 独立本地历史 | `d2da35b07bbe2aaabb6b829f385e23c0336781fc`，提交信息 `psb init: 源码新建样本（zh）`；`git status --porcelain` 为空 |
| 内容目录 | `content/pages/`、`content/works/`、`assets/originals/`、`assets/public/` |
| 随站 Skill | 16 份 `SKILL.md` + `.agents/_shared/version.json`，共 17 个文件 |
| 不启动 EXE | 全程 `node scripts/psb.mjs` / `pnpm psb`，没有启动 Electron |
| 不手写项目文件 | `project.json`、目录骨架、`.gitignore`、`.gitattributes` 全部由 init 写出 |
| 不调用迁移 | 没有迁移命令、没有迁移代码路径 |

## 5. A2b：原样复跑不覆盖

```
$ pnpm psb init --root <TEMP>\created\v2-site --name "源码新建样本"
psb: init 目标已是本项目，未做任何改动
{"schemaVersion":1,...,"command":"init","exitCode":0,"ok":true,"value":{"created":[],"noop":true,...}}
exit 0
```

整棵目录（含 `.git`）复跑前后：

```
files=84
bytes=81140
aggregate=af530db3e9c309dc0bab6f154593af89c492c12e2c1035ad2424e9abf9745aaf
```

`identical=true`；`git log` 仍只有 `d2da35b`；`git status --porcelain` 为空。**没有新增提交、没有改写文件、没有重跑 git init。**

另有一个测试用例覆盖「既有 v2 项目 + 参数不同（`--name 别的名字`）」：仍返回 `noop: true`、`created: []`，`project.json` 字节不变。

## 6. A3–A6：拒写时文件不变

| 场景 | 命令退出码 | 错误信封 | 目录前后哈希 |
| --- | --- | --- | --- |
| A3 旧格式 v1（`legacy-site`） | 2 | `errorKind: "precondition"`，`precondition.reason: "invalid-state"`，`path: "project.json"` | `025593a8…` 不变（84 文件 / 80,848 字节） |
| A4 未来版本 v3 | 6 | `errorKind: "version"`，`state: { found: 3, supported: 2 }` | `d9229b8d…` 不变（1 文件 / 21 字节） |
| A5 坏 JSON | 2 | `errorKind: "schema"`，`issues[0].path: "project.json"` | 1 文件 / 21 字节，前后一致 |
| A6 没有可用风格族 | 4 | `errorKind: "env"`，`params.reason: "io-error"`，`stderrTail: "style-families: approved=0 valid=0 roots=0"` | 目标目录条目数 0（任何文件都没落） |

A6 用 `PSB_PRODUCTION_STYLE_FAMILIES` 指向一个空目录，确认 `init` 不会静默挑一个族、也不会先建目录再报错。A6 之后已清除该环境变量。

四个场景都在 `mkdir` / 写锁之前返回，配合既有 `rollback`，满足「失败不留半站」。

## 7. A7：新建项目能被现行检查读取

```
$ pnpm psb check --root <TEMP>\created\v2-site
{"command":"check","exitCode":0,"ok":true,"value":{"level":["save","relation","source"],"conclusions":[...12 条 CHK + 3 条 W16-BLOCK...],"diagnostics":[],"counts":{"error":0,"warning":0,"info":0},"readOnly":true,"readonly":false,"writable":true,"artifactPresent":false}}
exit 0
```

说明：新建出来的 v2 项目不是「只能写、不能读」的孤岛；`check` 的 block 分支能识别它并给出 0 诊断。

## 8. A8：独立读取器复核

用仓库真实的 `readProjectDocument` 临时打包一个读取器（`reader/entry.ts` → `reader/reader.mjs`），只读，不落盘。

v2 站点：

```json
{
  "ok": true,
  "kind": "v2",
  "schemaVersion": 2,
  "styleFamily": {
    "id": "black-gold",
    "version": "0.1.0",
    "digest": "ad2a12091d85a970ef3f7863f78e256d7190f73cf9f5ce74a46d7f0c322e9b47"
  },
  "hasPreset": false,
  "rawTextBytes": 480
}
```

v1 首败样本（对照）：

```json
{ "ok": true, "kind": "v1", "schemaVersion": 1, "styleFamily": null, "hasPreset": true, "rawTextBytes": 336 }
```

读取器不是手写 JSON 解析：它 import 的是 `packages/project-io/src/index.ts` 的 `readProjectDocument`，与 `check` / Studio 同一条读取链。

## 9. A9：用户可见帮助

```
$ pnpm psb init --help
psb —— 摄影建站工具的本地内核命令行
...
  init                          初始化项目（写 project.json / 目录骨架 / git）
...
```

帮助只列命令摘要，不逐项列 `--preset`；本批不需要改帮助文本。`--preset` 仍被接受，但 `init` 在 stderr 提示「现行项目格式不写 preset，已忽略 --preset」。

## 10. 测试与门禁

### 定向测试

```
pnpm exec vitest run tests/unit/skill-cli/main.test.ts tests/unit/skill-cli/init-gitignore.test.ts tests/unit/skill-cli/init-skills.test.ts tests/unit/skill-cli/lock-matrix.test.ts
Test Files  4 passed (4)
     Tests  47 passed (47)
exit 0
```

新增/更新的用例：

- init 首写 v2，`site.styleFamily` 逐字等于受控族的 id/version/digest，`site.preset` 为 `undefined`；
- 显式 locale 原样落盘；
- 第二次 init 幂等空跑、字节不变；
- 目标目录非空 → `target-not-empty`；
- `--locales` 不含 `--source-locale` → usage；
- v1 → 2 / invalid-state，文件不变；
- v3 → 6 / `{found:3,supported:2}`，文件不变；
- 坏 JSON → 2 / schema，文件不变；
- 无族根 → 4 / env，目录为空；
- 两个 approved 族 → 4 / env，不静默挑第一个；
- 既有 v2 + 风格族不同 → noop，字节不变。

### 全量门禁

| 命令 | 结果 |
| --- | --- |
| `pnpm typecheck` | 通过 |
| `pnpm check` | 232/233 文件通过；唯一失败是基线已存在的 `tests/unit/media/local-photo-manifest.test.ts`（期望 `dist/zh-CN/index.html`）；本批新增 6 个用例全部通过（3387 passed / 1 failed / 1 skipped） |
| `git diff --check` | 退出 0（无空白错误） |
| `pnpm docs:check` | 见下节；新增两份 docs 与索引重生成后运行 |

`pnpm check` 的失败与基线逐字一致（同一文件、同一用例、同一原因），不是本批引入。

## 11. 保护面与依赖锁复核

| 项 | 基线 | 本批结束 | 判定 |
| --- | --- | --- | --- |
| 保护资产 | 693 / 6,678,906 / `e63840ce…` | 693 / 6,678,906 / `e63840ce…` | 未变 |
| `pnpm-lock.yaml` | `b0433ec6…` | `b0433ec6…` | 未变（没有加依赖） |
| `black-gold/family.json` | `cc5d0e81…` | `cc5d0e81…` | 未变 |
| 根 `package.json` | `930155f1…` | `b76fda7d…` | 仅新增 `psb` 脚本，预期变化 |

## 12. 回滚

只回滚本批，不碰继承改动：

1. 用 `%TEMP%\w16-f1-01\20261119-f1-01\backup\` 覆盖 §3 表中的 12 个文件；
2. 删除 `scripts/psb.mjs` 与两份新 docs；
3. 重新生成 `docs/README.md`（或从 `backup` 恢复后再跑 `node scripts/check-agent-docs.mjs --write-index`）；
4. `packages/skill-cli/dist/cli.mjs` 是启动器每次运行重建的产物（`dist` 已在 `.gitignore`），无需回滚；
5. 临时样本在 `%TEMP%`，整目录删除即可。

**不要**用 `git checkout -- .` 或 `git reset --hard`：工作树里有 648 条继承改动，那会把别人的工作一起抹掉。

## 13. 未验证事项

1. **没有提交、没有合并、没有推送、没有发布**（按本批边界）。
2. **没有运行 `pnpm test:e2e`、`pnpm test:desktop`、`pnpm package`**；没有启动 EXE。
3. **没有跑 `pnpm perf:measure`**：`tests/perf/measure.test.ts` 已注入受控族，但 B-01 的完整测量未执行。
4. **`black-gold` 仍是 `quarantined` 且 0 blocks / 0 compositions / 0 fonts**：新建的站点只能通过 `check`（0 诊断），不能渲染真实内容；F2 前不声称可预览、可发布。
5. **v2 的 `content` 写、`link`、`export`、`publish` 仍被 `versionGate` 拒绝**：本批只接通「新建 + 读取 + 检查」，没有扩展写命令。
6. **Studio 换版「两版都不通」是静态推断**，没有用真实项目跑 `/api/template`。
7. **桌面壳打开 v2** 只验证了源码路径与 `readProjectDocument`，没有启动壳。
8. **`pnpm psb` 的 esbuild 打包耗时未计入性能预算**；每次调用都会重新打包（约 0.7 秒级），是否可接受留给后续决定。

## 14. 建议提交切片（未执行）

1. `feat(skill-cli): init 首写 schemaVersion 2`：init.ts、args.ts、测试。
2. `chore: 源码 psb 启动器与 README 命令`：scripts/psb.mjs、package.json、README、AGENTS。
3. `docs(w16): F1-01 旧依赖清单与源码新建证据`：两份 docs + `docs/README.md`。
