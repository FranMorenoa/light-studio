---
title: W16 首发源码命令接通 v2 内容创建
summary: 仅放行 content collection create 与 content work create 在严格合法 v2 项目上写内容文件；读命令 content list/show 读 v2；默认写入上限、其他写动作与冻结规格原文不变
status: accepted
date: 2026-11-19
deciders: 站长（首发方向，ADR-0081 / D-232）、工程（范围限定与验证）
sources:
  - docs/adr/0075-w16-s6-editor-write-and-resource-boundary.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/specs/skill-commands.md
  - docs/specs/data-model.md
  - docs/specs/project-layout.md
  - docs/dev/w16-first-release-f1-02-content-write-execution-prompt.md
---

# ADR-0083：W16 首发源码命令接通 v2 内容创建

## 0. 状态与编号

ADR 末号为 0082、D 末号为 D-233；本 ADR 取 0083，登记 D-234。

本轮只接替源码 CLI（`packages/skill-cli`）的两个创建动作与两个读回动作，不改数据格式、不新增诊断 code、不改默认写入上限。删除、撤下、取回、`link`、导入、Studio 写入、桌面新建、切站、预览导出与安装包均不在本决策内。

## 1. 原结论与缺口

1. ADR-0075 / D-220 规定：v2 项目写入只经显式 `block-project` 用途（服务于 Studio 页面编辑保存），**普通写入仍以 `schemaVersion 1` 为上限**；`SUPPORTED_SCHEMA_VERSION=1`、`versionGate` 与 `resolveWritePermission` 的默认用途保持不变。
2. ADR-0081 / D-232 第 4 条要求 F1 明确现行项目的**内容编辑入口**，并维持文件安全、Git 历史边界与失败回滚；首发新建已是 v2，但源码 CLI 的 `content` 写动作仍在版本门前退出 6，新站无法用命令建合集与作品。
3. 缺口不是数据模型或目录契约：v2 的 `Work` / `Collection` 文件形状与 v1 相同，页面用 `layout.blocks`；缺的是「哪两个写动作、在什么前置下、允许碰哪些文件」的授权边界。

## 2. D-234：两个 v2 内容创建动作的限定授权

**结论：仅 `content collection create` 与 `content work create` 在严格合法 v2 项目上获准写入；`content list` / `content show` 获准读取 v2。其余写动作、默认写入上限与冻结规格原文不变。**

具体含义：

1. **放行范围（白名单）**：只此两个写动作。动作进入写分支前必须同时满足：`project.json.schemaVersion === 2`、`project.json` 按现行严格 v2 schema（含 `site.styleFamily`）解析通过、项目根成立、写锁可用。写锁沿用既有产品锁语义，用途为 `block-project`（ADR-0075 已定义的显式 v2 用途），不新增用途、不绕过锁。
2. **写入面**：只写 `content/works/<id>.md`（作品创建）与 `content/collections.json`（合集创建/追加归属）。`project.json` 必须逐字节不变；不建页面、不写 `dist/`、不迁移、不写 `.txn/` 或草稿。合集归属采用「先写作品文件、再追加合集；追加失败即删除刚写作品文件并返回原失败」的补偿顺序，避免半条关系与孤儿文件。
3. **读回**：`content list` / `content show` 在 v2 上按 `layout.blocks` 的绑定收集引用（复用 `collectBlockReferences`），成员顺序、合集归属与 `referencedBy` 与盘面一致；只读命令仍一个字节都不写。
4. **仍拒写的输入**：`schemaVersion` 高于 2 → 退出码 6（`supported: 2`，写本命令支持的 2，**不抬高全局常量**）；`schemaVersion` 缺失或其他非 2 值不获得新路径；坏 JSON → 退出码 4 且零写入；非项目根 → 退出码 2；他人锁 → 退出码 3 且锁字节原样。v1 维持原只读兼容路径；不得让旧格式或未知格式经本决策获得可写性。
5. **不改变的上限**：`SUPPORTED_SCHEMA_VERSION` 仍为 1；`versionGate`、`resolveWritePermission` 默认用途、`cliSourceWriteGate` 对其他动作的判定均不改。本决策不构成「v2 默认写入已完成」，不覆盖 ADR-0078 / D-227 的 v1 只读与显式升级要求。
6. **冻结原文保留**：`skill-commands.md`、`data-model.md`、`project-layout.md` 与既有 ADR 一律不改写；本 ADR 与 §2 决策表是本轮两个动作的授权落点，冻结正文保持原样。

## 3. 为什么变

- 首发新建已是 v2（ADR-0081 / D-232），若源码 CLI 继续按 v1 上限拒写，F1-B 的「AI 接手」主流程不成立；这不是兼容窗口问题，而是新用户路径的实际缺口。
- 两个动作只写已经存在于 v2 目录契约内的内容文件，格式零新增、页面零改写、`project.json` 零改动，风险面最小；把它限定在严格 v2 校验之后，可以避免坏项目与未知版本被顺手写坏。
- 其余写动作各自涉及页面、模板、产物或删除语义，需要单独证据与决策，不能借本片一次性放开。

## 4. 下游影响

| 文件 | 变化 |
| --- | --- |
| `docs/ARCHITECTURE.md` §2 | 追加 D-234 |
| `docs/ARCHITECTURE.md` §13 | 追加 Round 78 |
| `docs/ROADMAP.md` §2 / §4.5 | 记录 F1-02 候选已交付、范围与未验证项 |
| `docs/dev/w16-first-release-f1-02-content-write-evidence.md` | 本轮实现、真实命令链路、门禁与回滚证据 |

明确不动的文件与面：`docs/specs/*.md` 冻结原文、`docs/dev/toolchain.md`、`pnpm-lock.yaml`、`package.json`、四棵保护树、生产登记与素材准入、`.agents/skills/` 文案。不新增诊断 code，不新增依赖，不改 TypeScript 版本。

## 5. 验证与回滚

**验证**：真实 `pnpm psb` 在隔离 v2 新站完成 collection → single → series → list/show → 重开 → check 链路；只读命令零写入快照；`--no-commit` 不产生提交；旧/未知/坏格式、锁冲突、非项目根与无效引用逐项拒写且零文件变化；跨文件写入中途失败（只读位模拟）不留半条关系、孤儿文件或错误历史；`pnpm check` 仅保留既有媒体产物失败，`pnpm docs:check` 与 `git diff --check` 通过。

**回滚**：撤销本 ADR 对应的代码 hunk（`packages/skill-cli` 的 v2 读盘层与两个动作的门内分支、`scripts/psb.mjs` 的 `--assets` 参数判定）与测试/文档增量；保留用户 v2 文件、已写入的作品与合集、既有 v1 路径、四棵保护树与全部继承交付。回滚不使用 `git reset` / `git checkout` / `git restore` 覆盖工作区，按补丁反向应用并逐文件 SHA 复核。

**取代方式**：未来扩大或缩小 v2 命令写入面，新增 ADR 并在本 ADR 标注 `superseded by D-0xx`，不就地改写 D-234 的历史。

> 状态更新（2026-11-22）：init 默认首页骨架与页面接任首页的语义见 ADR-0086 / D-241～D-242。
