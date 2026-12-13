---
title: ADR-0103 内置零依赖 MCP 服务与 Studio AI 建站连接中心
summary: 登记 D-304：在 packages/skill-cli 新增零重型第三方依赖的 stdio JSON-RPC 2.0 内置 MCP 服务（psb mcp），在 Studio 服务端提供带 .bak 备份的白名单客户端配置写入与 server 模式 403 隔离接口，并在工作台侧栏新增 #/ai「AI 建站助手」图形连接中心
status: accepted
updated: 2026-12-12
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/skill-commands.md
  - docs/adr/0097-self-hosted-single-admin-mode.md
  - docs/adr/0101-retire-v1-templates-and-folio-families.md
---

# ADR-0103 内置零依赖 MCP 服务与 Studio AI 建站连接中心

- 状态：已接受（2026-12-12，C3 并行线）
- 影响：`packages/skill-cli`、`packages/ui-kit`、`apps/studio`、`tests/`
- 说明：依双工作树并行隔离约定，本工作树不直接修改 `docs/ARCHITECTURE.md`、`docs/ROADMAP.md`、`docs/README.md` 与冻结规格原文，决策编号 `D-304` 与索引同步交由主控汇流时统一落地。

## 1. 背景

目标用户（学生摄影师及个人摄影创作者）不熟悉命令行、路径拼接与手工 JSON/TOML 编辑，同时产品硬边界明确「不提供云端账号、云存储、代部署，也不内置需要用户自配 API Key 的重型聊天侧栏」。为让用户电脑上已有的桌面 AI 客户端（Claude Desktop、Cursor、Windsurf、Codex CLI 等）安全、零门槛地接管当前摄影站点，需要一套标准化的本机连接方案。

## 2. 决策（D-304）

1. **Node 原生零重型依赖 `stdio` JSON-RPC 2.0 MCP 服务（`psb mcp`）**：
   - 在 `packages/skill-cli` 新增子命令 `psb mcp [--root <path>] [--quiet]`，不引入任何第三方重型 MCP SDK，不改动 `pnpm-lock.yaml`，满足 AGPL 合规、桌面安装包体积控制及纯本地离线边界。
   - 通信层严格采用标准输入/输出（`stdio`）JSON-RPC 2.0，同时兼容 MCP `2025-03-26` / `2024-11-05` 逐行 NDJSON 与 `Content-Length` 帧头协议；所有诊断、进度与异常日志仅输出至 `stderr`，`stdout` 严禁混入非 JSON-RPC 帧的任何文本。
   - 完整实现 `initialize`、`notifications/initialized`、`ping`、`tools/list`、`tools/call`、`resources/list`、`resources/read`、`prompts/list`、`prompts/get`，并提供标准的 `-32700` / `-32600` / `-32601` / `-32602` / `-32603` 错误码及工具级 `isError: true` 返回。
2. **工具权限矩阵与 `.lock` / `checks` 安全围栏**：
   - **只读工具（5 项，不写盘、不取写锁）**：`psb_site_overview`、`psb_list_assets_and_works`（EXIF 摘要严格剥离 `location` 经纬度等任何 GPS 隐私字段）、`psb_list_pages_and_collections`、`psb_search_blocks_catalog`（检索官方风格族 597 块与项目私有 `blocks/`）、`psb_run_check`。
   - **受控写盘工具（5 项，全部复用原有安全写路径）**：`psb_create_work`、`psb_manage_collection`、`psb_update_page_blocks`、`psb_update_site_theme`、`psb_build_or_publish`。所有写入操作必须经过 `withWriteLock`、v2 写入闸门、`pendingHistoryGate`、`@psb/core-schema` 与 `validateBlockPageDraft` 校验，以及 `commitChanges` 原子 Git 提交，严禁绕过锁或校验直接裸写站点内容。
   - **只读资源与引导提示词**：提供 3 项只读资源（`psb://site/overview`、`psb://catalog/official-blocks`、`psb://site/theme-options`）与 6 套结构化摄影师建站 Prompt。
3. **Studio 客户端配置读写接口与自托管隔离（`/api/mcp/presets` 与 `/api/mcp/apply`）**：
   - `GET /api/mcp/presets`：在桌面模式下探测当前已打开项目根与本机可执行的 `psb` / `node` 绝对命令，生成 Claude Desktop、Cursor、Windsurf、Codex CLI 与通用 JSON 的即用配置及默认配置文件存在性；在 `runtimeMode === 'server'`（[ADR-0097](0097-self-hosted-single-admin-mode.md)）下严禁探测、读取或暴露服务器宿主配置路径，仅返回不含宿主隐私路径的只读本地连接引导片段。
   - `POST /api/mcp/apply`：列入 `isDesktopOnlyRoute` 白名单，在 `runtimeMode === 'server'` 下统一返回 HTTP `403`（`errorKind: 'precondition'`、`reason: 'desktop-only'`）。桌面模式下仅接受白名单客户端枚举（`claude-desktop | cursor | windsurf | codex`），严禁接收任意自由文件路径；写入前对已存在的配置文件先在同一目录生成 `.bak` 原子备份，安全合并 `mcpServers["light-studio"]`（JSON）或 `[mcp_servers."light-studio"]`（Codex TOML）以保留用户原有其他 MCP 服务器条目；若原文件解析损坏则拒绝覆写并返回清晰报错。
4. **Studio `#/ai`「AI 建站助手」侧栏入口与独立四语字典**：
   - 在 `RouteId`、`ROUTE_ORDER` 与 `NAV_GROUPS` 的 `workspace` 组接入 `#/ai` 入口，配套在 `@psb/ui-kit` 增加 `ai` 矢量导航图标。
   - 页面文案与导航标题的四语翻译（`zh-CN` / `zh-TW` / `en` / `ja`）独立维护于 `apps/studio/src/ui/features/ai-hub/ai-hub-copy.ts`，避免与并行分支修改 `apps/studio/src/ui/i18n/messages/*.ts` 产生冲突。
   - 页面聚焦「极简三步引导 + 客户端配置切换与桌面一键自动配置 + 6 张动态绑定当前站点的摄影师心愿指令卡」，不设 API Key 输入框或内置聊天窗口。

## 3. 备选方案与否决理由

1. **引入官方或第三方 `@modelcontextprotocol/sdk` 等重型外部依赖**：否决。会修改 `pnpm-lock.yaml`、扩大桌面安装包体积并引入额外的依赖与协议适配包袱；Node 原生 `stdio` JSON-RPC 2.0 实现仅数百行且可控可测。
2. **在 Studio 内置 AI 对话侧栏与 API Key 表单**：否决。违背产品「不管理外部模型账单与 Key、直接赋能本地 AI 工具」的定位，且增加安全与维护面。
3. **允许 `POST /api/mcp/apply` 传入自定义配置文件路径**：否决。存在任意文件写入与目录穿越风险，必须收窄为严格白名单客户端枚举。

## 4. 契约影响与回滚

- 本 ADR 登记 `D-304`。汇流至 `main` 时，由主控统一补入 [架构总览](../ARCHITECTURE.md) §2 与 §13、[路线图](../ROADMAP.md) 及文档索引。
- 回滚：移除 `packages/skill-cli/src/mcp/` 与 `mcp` 子命令、移除 `apps/studio/src/server/mcp-config.ts` 及 `/api/mcp/*` 路由、移除 `apps/studio/src/ui/features/ai-hub/` 与 `#/ai` 导航路由即可恢复原状。
