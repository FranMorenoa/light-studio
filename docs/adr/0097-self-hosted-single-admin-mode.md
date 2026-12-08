---
title: ADR-0097 个人自托管单人服务器后台模式与部署契约
summary: 登记 D-292～D-293：锁定「111」自托管单人服务器模式（同域 /admin/ + /api/*、首次网页引导设密、scryptSync 会话与四重 CSRF 分片上传、PSB_WEB_ROOT 原子发布与 K=3 回退、整站归档备份、5 类桌面专属路由禁用），以及 Studio Vite 双基路径构建与 sideEffects 样式保留验证契约
status: accepted
updated: 2026-12-08
sources:
  - docs/ARCHITECTURE.md
  - docs/specs/project-layout.md
  - docs/specs/build-output.md
  - docs/architecture/studio-http.md
  - docs/adr/0095-stage4-data-model-and-bindings.md
---

# ADR-0097 个人自托管单人服务器后台模式与部署契约

- 状态：已接受（2026-12-08，阶段四 · 阶段 2）
- 影响：`apps/studio`（服务端选项、认证/上传/回退/归档 HTTP 契约、Vite 构建）、`packages/ui-kit/package.json`、`packages/ui-tokens/package.json`、`docs/specs/project-layout.md`、`docs/specs/build-output.md`、`docs/architecture/studio-http.md`、`docs/ARCHITECTURE.md`

## 1. 背景

为支持摄影师将站长管理后台部署到个人轻量云主机 / VPS / 家宽 NAS（同时与 Windows 桌面壳共用完全同一套无头内核与同一套 React 工作台），需要在不引入多租户 SaaS、不改变用户项目数据目录单源互通性的前提下，冻结个人自托管单人服务器后台模式的运行拓扑、认证与分片上传安全防线、原子发布挂载层以及前端双基路径构建契约。

## 2. 决策

### D-292 · 个人自托管单人服务器模式（锁定「111」基线）

1. **双运行模式与入口拓扑（锁定 `/admin/` 同域前缀）**：
   - `StudioServerOptions` 新增可选 `runtimeMode?: 'desktop' | 'server'`（环境变量 `PSB_RUNTIME_MODE`）与 `authMode?: 'desktop-token' | 'server-session'`（`PSB_AUTH_MODE`）。
   - 公开摄影站静态文件由反向代理（Nginx/Caddy）直接挂载 `PSB_WEB_ROOT/current` 提供服务；Node 服务仍只监听环回/私有桥接地址（`127.0.0.1`），通过 `uiBasePrefix`（`PSB_UI_BASE=/admin/`）托管管理台界面，API 保持在 `/api/*`（反代分别转发 `location ^~ /admin/` 与 `location ^~ /api/`），并在 `server` 模式下启动即钉死单一 `PSB_PROJECT_ROOT`。
2. **单站长身份认证、首次引导设密与防暴力限流**：
   - **首次引导初始化（锁定选项 1）**：当 `<project>/.studio/auth.json` 尚未初始化且未预设口令哈希时，允许通过一次性引导接口 `POST /api/auth/setup`（校验启动期 `PSB_SETUP_CODE`/`setupCode` 与新密码）初始化后立即永久关闭 `/api/auth/setup`；忘记密码通过 SSH CLI `psb server reset-password` 重置并轮换密钥。
   - **口令与会话**：使用 Node 原生 `node:crypto` `scryptSync` + `crypto.timingSafeEqual` 校验，凭证存 `<project>/.studio/auth.json`（权限 `0600`），会话态记录在 `<project>/.studio/sessions.json`（均不入 Git）。登录成功下发签名会话 Cookie：`Set-Cookie: psb_session=<payload>.<hmac>; Path=/; HttpOnly; Secure; SameSite=Lax`（仅本机 `127.0.0.1`/`localhost` 开发省略 `Secure`），配合 `PSB_ADMIN_ORIGIN` 白名单与 `Sec-Fetch-Site` 校验，解决 `/api/preview/*` iframe 与图片标签无自定义请求头问题。
   - **认证路由与限流**：新增 `GET /api/auth/status`、`POST /api/auth/setup`、`POST /api/auth/login`、`POST /api/auth/logout`。登录校验可信 `X-Real-IP`：单 IP 连续失败 `5` 次或全局连续失败 `15` 次均锁定 `15` 分钟。
3. **3 步断点续传分片上传与四重 CSRF 守卫（锁定单张上限 100 MiB）**：
   - `POST /api/upload/init`：校验格式白名单与默认单文件上限 **`100 MiB`**（`104857600` 字节，可通过 `maxUploadFileBytes` / `PSB_MAX_UPLOAD_FILE_BYTES` 调整）、批次/存储配额与余量检查，支持按 `sha256` 秒传去重，建立 `<project>/.studio/uploads/<uploadId>/` 会话。
   - `PUT /api/upload/:uploadId/chunk/:index`（`application/octet-stream`）：流式写盘（禁止整图缓存在 Node 内存），通过独立门卫 `respondBinaryChunkWrite` 强制四重 CSRF 防线——① `PUT` 非简单方法、② `Sec-Fetch-Site` 仅放行 `same-origin`/`none`、③ `Origin` 严格等于 `PSB_ADMIN_ORIGIN`、④ 有效已登录 Session Cookie 与活跃 `uploadId` 校验。
   - `POST /api/upload/:uploadId/commit`：拼接并核验 `sha256`，经 `@psb/media` 的 `readImageMeta`（`sharp` 真解码校验拦截伪装文件）与 `exifr` 提取（无 GPS 经纬度）后在 `withWriteLock` 内走标准 `applyImport` 逻辑入库，并无论成败均清理临时目录（启动与每小时清理超 24 小时孤儿目录）。
4. **外置发布挂载层 `PSB_WEB_ROOT`、版本回退与完整项目归档（锁定保留最近 K=3 版）**：
   - `<project>/dist/<locale>/` 产物结构、`site-manifest.json`、`publish-record.json` 与五 scope 指纹不变量保持完全不变。
   - `server` 模式下可选启用外置公开站挂载层 `PSB_WEB_ROOT`：发布通过后经 `staging → verify → atomic symlink swap` 同步到 `PSB_WEB_ROOT/releases/<publishId>/` 并原子切换 `current` 符号链接，默认保留最近 **`K = 3`** 版（可由 `keepReleases` / `PSB_KEEP_RELEASES` 配置）。
   - 新增 `POST /api/publish/rollback`（100ms 内原子切回历史保留版本）与 `POST /api/backup/archive`（流式打包包含 `project.json`、`content/`、`assets/originals/`、`.git/`、`blocks/` 的 `.tar.gz` 完整项目归档供随时迁回桌面端，区别于仅打包 `dist/` 的 `POST /api/export`）。
5. **`server` 模式下显式禁用的 5 类桌面专属路由**：
   - 鉴权后明确拒绝（`403 { ok: false, errorKind: 'precondition', reason: 'desktop-only' }` 或 `404`）：
     1. `POST /api/open`
     2. `POST /api/migration/*`（`plan` / `apply` / `inspect` / `recover`）
     3. `POST /api/import/scan`
     4. `POST /api/import/apply`
     5. `GET /api/import/thumb/:sha`

**否决方案与理由**：
- 否决直接覆盖 Nginx 正在读取的目录：发布瞬间会出现 HTML 与哈希图片不匹配的 404 撕裂窗口。
- 否决引入多租户注册/云存储数据库：违背「单人自托管、项目文件与桌面版 100% 互通」核心产品定位。
- 否决开放宿主机路径扫描路由到公网后台：会暴露服务器文件系统探测面。

### D-293 · Studio Vite 双基路径构建与样式 `sideEffects` 实证结论

1. `apps/studio/vite.config.mjs` 增加 `base: process.env.PSB_UI_BASE || '/'`，使同一套前端源码既可按默认根路径 `'/'` 服务桌面端，也可按 `PSB_UI_BASE=/admin/` 产出同域 `/admin/` 自托管资产路径。
2. `packages/ui-kit/package.json` 与 `packages/ui-tokens/package.json` 的 `"sideEffects"` 统一由 `["*.css"]` 修正为 `["**/*.css"]`，确保子目录 CSS 导入规范准确声明。
3. **实证保留 `rollupOptions.treeshake: false`**：经 M4 生产构建对照实测，即使在 `ui-kit`/`ui-tokens` 改用 `["**/*.css"]` 后，Vite 8.3.4 / Rolldown 在 `@psb/source` 源码条件下移除 `treeshake: false` 仍会剥离 `@psb/ui-kit` 与 `@psb/ui-tokens` 样式导入（`dist/assets/*.css` 从 `85,587 bytes` 骤降至 `3,640 bytes`，仅余 `builder-narrow.css`）。因此 `apps/studio/vite.config.mjs` 诚实保留 `rollupOptions: { treeshake: false }` 并附实测字节依据，确保双基路径生产构建均完整保留 UI 样式。

**否决方案与理由**：
- 否决在运行期用 Nginx `sub_filter` 改写 HTML 静态资源路径：脆弱且易遗漏动态导入路径。
- 否决仅凭 `"sideEffects": ["**/*.css"]` 就盲目删除 `treeshake: false`：实测已证实 Rolldown 在 `@psb/source` 条件下仍会摇掉样式导入。

## 3. 契约影响与回滚

- 同步更新：[用户项目目录契约](../specs/project-layout.md) §2、[构建产物与指纹](../specs/build-output.md) §15、[Studio HTTP 接口](../architecture/studio-http.md) §5/§6、[架构总览](../ARCHITECTURE.md) §2/§11/§13。
- 不变约束：G-01 `data-model.md` 零自托管侵入（桌面与自托管项目格式完全同源）；G-08 `<project>/dist/<locale>/` 既有一切不变量保持不变。
- 回滚：移除自托管新增路由与 `StudioServerOptions` 扩展，恢复 `vite.config.mjs`、`ui-kit`/`ui-tokens` `package.json` 即可回到纯桌面端基线。
