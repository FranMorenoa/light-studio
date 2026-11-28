---
title: W16 F1-01 定向返修：源码新建只选已准入风格
summary: 记录默认环境用隔离族也能新建的首败、修后退出 4 且零落盘、隔离受控 approved 族的成功路径与复跑、定向测试与门禁、保护面、回滚材料与未验证项
status: living
updated: 2026-11-19
sources:
  - docs/dev/w16-first-release-f1-01-source-init-execution-prompt.md
  - docs/dev/w16-first-release-f1-01-old-dependency-inventory.md
  - docs/dev/w16-first-release-f1-01-source-init-evidence.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0062-w16-s2-resource-contract-registration.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/adr/0082-w16-first-release-entry-and-compat-retirement.md
---

# W16 F1-01 定向返修：源码新建只选已准入风格

## 0. 结论

上一批的 `init` 在没有任何 `approved` 风格族时会退回「全部合法族」，于是默认环境（只有 `black-gold`，状态 `quarantined`）也能新建出一个引用隔离族的站点。本批把这个回退删掉：**只选恰好一个 `approved` 族**，0 个（含只有隔离族）或多于 1 个都在建目录、取写锁、`git init` 之前退出 4，并用 stderr 说清 approved / quarantined 计数。

- 默认环境修后实测：退出 4，目标目录不创建；已有空目录保持 0 文件、无 `.git` / `.lock`。
- 成功路径实测：在仓外隔离目录放一个来源可查的受控 `approved` 族，用 README 同一条源码命令首写 v2；现行读取器可读，风格 ID / 版本 / 完整摘要与清单一致，站点目录、17 个 AI 协作文件、独立 Git 历史齐全；原样重跑 noop、整树哈希不变。
- 旧依赖清单、旧证据、旧首败日志与样本全部按原样保留；本报告只补充「风格准入」这一条的新结论。
- 未提交、未合并、未推送、未发布；生产登记 `black-gold/family.json` 与 `pnpm-lock.yaml` 未变。

## 1. 本轮差异

| 文件 | 差异 |
| --- | --- |
| `packages/skill-cli/src/commands/init.ts` | `resolveInitialStyleFamily` 删除「无 approved 时退回全部合法族」；只保留 approved 池，0 个 / 多于 1 个都退出 4；stderr 区分「没有可用族」「全部 quarantined」「多个 approved」 |
| `tests/unit/skill-cli/helpers.ts` | 新增 `setupQuarantinedFamily()`（真实清单 + 真实 digest，状态 quarantined） |
| `tests/unit/skill-cli/main.test.ts` | 新增 4 个用例：只有 quarantined 且目标不存在、只有 quarantined 且目录已存在、approved + quarantined 混合、既有 v2 在无族时重跑；强化「无族」用例的 `.git` / `.lock` 断言 |
| `README.md` | 源码新建段补充「当前正式风格族尚未就绪及其影响」：同一命令会在创建任何文件前退出 4 |
| `docs/dev/w16-first-release-f1-01-style-admission-rework-evidence.md` | 本报告 |
| `docs/README.md` | 由 `node scripts/check-agent-docs.mjs --write-index` 重生成，收录本报告 |

工作树里其余改动（如 `docs/specs/README.md`、`tests/unit/studio/server/helpers.ts` 与几个未跟踪 helper）都是上一批继承改动，不在本轮差异与回滚集合里。

## 2. 首败（修前，默认环境）

证据根目录（仓库外）：`%TEMP%\w16-f1-01\20261119-f1-01-rework\`。

| 项 | 值 |
| --- | --- |
| 命令 | `pnpm psb init --root <空目录> --name 返修首败`（未设 `PSB_PRODUCTION_STYLE_FAMILIES`） |
| 退出码 | `0`（缺陷：本应拒绝） |
| 样本 | `first-fail\site-before-fix`，84 文件 / 81,100 字节 / 聚合 `ad6fcbdd5ce29404bdd772fd9e543bd377e3bcd5d8d2a75b0cfc4ea876cad434` |
| `project.json` | `schemaVersion: 2`；`site.styleFamily = black-gold@0.1.0`，digest `ad2a1209…e9b47`；无 `preset` |
| 根因 | 旧解析器在 `approved.length === 0` 时把 `pool` 换成全部合法族，于是 `quarantined` 的 `black-gold` 被写进新项目 |
| 日志 | `logs\first-fail-before-fix.log` |

该样本与日志保持原样，作为「修前行为」的封存材料，不参与修后断言。

## 3. 修后：默认环境拒写

| 场景 | 修前 | 修后 |
| --- | --- | --- |
| 目标目录不存在 | 退出 0，建出站点 | 退出 4；stderr `现有 1 个风格族均未通过现行准入（全部 quarantined）`；目标仍不存在 |
| 已有空目录 | 退出 0，写满站点 | 退出 4；目录仍为 0 文件 / 0 字节 / `e3b0c442…b855`（空树）；无 `.git` / `.lock` |

修后日志：`logs\reject-default-missing.log`、`logs\reject-default-empty.log`。失败发生在 `mkdir`、`withWriteLock`、`git init` 之前，因此不存在「失败留半站」。

## 4. 成功路径：隔离受控 approved 族

受控族放在仓外 `family\style-families\rework-controlled\`，不写入仓库生产登记：

| 项 | 值 |
| --- | --- |
| ID / 版本 | `rework-controlled@1.0.0` |
| 清单摘要 | `b84555299a2902003cef85c9161e2d3c529b8c3e71aec09e59f91739fd45129d`（由真实 `computeManifestDigest` 计算） |
| 来源证据 | `provenance.status=approved`；`archiveBatch=w16-f1-01-rework-20261119`；`archiveKey=controlled/rework-family`；`sourceSha256` 指向 `source/README.txt`（sha256 `ebce833a…b43d`）；`license.status=confirmed`；`reviewedBy/reviewedAt` 已填 |
| 加载校验 | 真实 `loadStyleFamily` 返回 `ok: true`，digest 与上表一致（`logs\family-build.log`） |

运行方式与 README 完全相同，只把 `PSB_PRODUCTION_STYLE_FAMILIES` 指向仓外隔离目录：

```bash
PSB_PRODUCTION_STYLE_FAMILIES=<仓外隔离目录> pnpm psb init --root <空目录的绝对路径> --name 返修受控站点
```

实测结果：

| 断言 | 证据 |
| --- | --- |
| 空目录首写 v2 | `project.json`：`schemaVersion: 2`；`site.styleFamily = rework-controlled@1.0.0`，digest `b8455529…5129d`；无 `preset` 字段 |
| 现行读取器可读 | `readProjectDocument` 返回 `kind: "v2"`、`schemaVersion: 2`、`hasPreset: false`（`logs\reader-v2.log`） |
| 风格 ID / 版本 / 完整摘要 | `project.json` 三项与受控族清单逐字一致；摘要为 64 位十六进制 |
| 站点目录与 AI 协作说明 | `content/`、`assets/`、`.agents/` 齐全；`.agents` 下 17 个文件（16 份 Skill + `_shared/version.json`） |
| 独立 Git 历史 | 1 次提交 `fe2c45a psb init: 返修受控站点（zh）`，工作区干净 |
| 现行检查 | `pnpm psb check` 退出 0，14 条规则全部 pass，0 诊断（`logs\check-v2.log`） |
| 原样重跑 | `noop: true`、`created: []`；整树 84 文件 / 81,172 字节 / `0cd44f6e…d017` 前后一致；仍 1 次提交、工作区干净（`logs\success-rerun.log`） |

旧样本仍可读：修前默认环境样本按 v2 读出 `black-gold@0.1.0`（`logs\reader-prefix.log`）；上一批 v1 样本按 v1 读出 `preset: default`（`logs\reader-v1.log`）。

## 5. 测试与门禁

| 项 | 结果 |
| --- | --- |
| 定向测试（`skill-cli` 4 文件） | 51/51 通过（上一批 47，本轮 +4） |
| `pnpm typecheck` | 通过 |
| `pnpm check` | 232 文件通过、1 文件失败；3391 用例通过 / 1 失败 / 1 跳过。唯一失败仍是既有媒体基线 `tests/unit/media/local-photo-manifest.test.ts`（期望 `dist/zh-CN/index.html`），与本轮无关 |
| `pnpm docs:check` | 通过 |
| `pnpm format:check` | 通过 |
| `git diff --check` | 通过（退出 0） |

## 6. 保护面、依赖锁与生产登记

| 项 | 开工前 | 收工 |
| --- | --- | --- |
| 保护资产四棵树 | 693 文件 / 6,678,906 字节 / `e63840ce…` | 一致 |
| `pnpm-lock.yaml` | `b0433ec6…` | 一致 |
| `black-gold/family.json` | `cc5d0e81…`，`quarantined` | 一致，未改准入 |
| 根 `package.json` | 上一批的 `b76fda7d…` | 本轮未改 |

## 7. 回滚材料与验证

- 开工前备份（仓外）：`%TEMP%\w16-f1-01\20261119-f1-01-rework\backup\`，含 `packages/skill-cli/src/commands/init.ts`、`README.md`、`tests/unit/skill-cli/main.test.ts`、`tests/unit/skill-cli/helpers.ts`、`docs/README.md`。
- 逐文件哈希（备份 → 当前）：见 `logs\hashes-before.json` 与 `logs\hashes-after.json`。
- 回滚步骤（只针对本批）：用备份覆盖上述 4 个代码/文档文件；删除本报告；重跑 `node scripts/check-agent-docs.mjs --write-index`。
- 回滚验证：在仓外 `rollback-copy\` 复制当前文件，再用备份覆盖，逐文件比对哈希与备份一致；**未在原树执行回滚**，未使用 `git checkout -- .` / `git reset --hard` / `git stash`，HEAD 始终为 `ef29e08581c124ae2ff48f40c2bfced289c624a0`。
- 继承文件（旧依赖清单、旧证据、旧日志、旧样本）不在回滚集合里，保持原样。

## 8. 未验证事项

- **生产环境仍没有 approved 风格族**：`black-gold` 仍是 `quarantined`，所以 README 命令在默认环境会按设计退出 4，尚不能用真实生产族建站；受控族只证明代码路径与读取规则，不构成生产准入。
- 桌面「新建站点」、免预装 Git、导图搭页、预览导出与 F1-B 的写路径（content 建删 / link / export / publish）不在本批范围，未实跑。
- Studio 大界面路径对 v2 的写入仍受既有门限制（见旧依赖清单 §4），本轮未改变。
- 未在真实用户机器上验证 Git 可用性与路径长度等环境差异。

## 9. 保留的旧材料

- [旧格式依赖清单](w16-first-release-f1-01-old-dependency-inventory.md) 未改。
- [上一批源码新建证据](w16-first-release-f1-01-source-init-evidence.md) 未改；其中用 `black-gold` 成功的样本已被本报告的准入结论取代，但按「保留旧证据」要求原样封存。
- 上一批证据根目录 `%TEMP%\w16-f1-01\20261119-f1-01\` 下的首败日志、v1/v2 样本与备份均未动。
