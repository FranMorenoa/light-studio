# 个人自托管单人后台部署指南（Docker Compose + Nginx / Caddy）

本目录提供「摄影建站工具（`photography-site-builder`）」个人自托管单人服务器后台版的一键部署配置（对应 [ADR-0097](../docs/adr/0097-self-hosted-single-admin-mode.md) 与 [HTTP 契约](../docs/architecture/studio-http.md) §6），出厂默认采用已锁定的 **`111`** 配置：

1. **同域独立路径 `/admin/`**：公开摄影站 `/` 由 Nginx 直接只读托管，后台与接口通过 `/admin/` 与 `/api/` 转发到 Studio 容器；
2. **首次网页引导设密**：首次启动通过 `/api/auth/setup` 校验一次性 `PSB_SETUP_CODE` 设置站长密码；
3. **保留最近 3 版 + 单图 100 MiB 上限 + 开箱即用**：发布自动经 `staging -> verify -> atomic symlink swap` 更新 `PSB_WEB_ROOT/current`，支持瞬间回退上一版；挂载空数据卷也可直接启动，随后在 `/admin/` 网页选搭配建站或上传 `.tar.gz` 备份包恢复迁移。

## 文件清单

- `Dockerfile`：基于 Node 24（`node:24-slim`）安装 `git`、`sharp` 原生图像引擎与工作区依赖，预置系统级默认 Git 身份（`PSB Studio <psb@localhost>`、`commit.gpgsign=false`）以保证干净容器首次上传与保存可自动记入历史，并以 `PSB_UI_BASE=/admin/` 构建 Studio 前端；
- `../.dockerignore`：将宿主 `node_modules/`、桌面端构建产物（`apps/desktop/{release,dist,build}`）、本地测试/文档/审阅目录排除出镜像构建上下文；
- `docker-compose.yml`：编排 `psb-studio` 与 `nginx:1.27-alpine`，`nginx` 仅以只读方式挂载公开站卷 `psb_web:/srv/psb/web:ro`；
- `nginx.conf`：HTTPS 终结、`/` 静态协商缓存、`/assets/` 强缓存、`^~ /admin/`、关闭请求缓冲的 `^~ /api/`（`16m` 单分片上限）与关闭响应缓冲的 `= /api/events`；
- `Caddyfile.example`：若希望自动申请与续期 TLS 证书，可改用 Caddy 2；
- `.env.example`：自托管环境变量模板。

## 快速启动

1. 复制环境变量并修改域名与初始化码：

```bash
cp deploy/.env.example deploy/.env
```

2. 替换 [nginx.conf](nginx.conf) 中的 `photos.example.com` 域名，并将 TLS 证书放到 `deploy/certs/`（或改用 [Caddyfile.example](Caddyfile.example)）。

3. 项目数据卷留空或放入既有项目均可（空目录会由网页向导自动建站或支持上传 `.tar.gz` 恢复），直接启动服务：

```bash
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
```

4. 浏览器打开 `https://<你的域名>/admin/`，输入 `PSB_SETUP_CODE` 与站长密码（若项目目录为空，可同一屏选择官方搭配直接建站，或仅先设密再从 `.tar.gz` 备份包恢复；口令初始化成功后 `/api/auth/setup` 永久关闭）。

## SSH 口令管理（初始化与重置）

口令管理脚本位于 [server-password.mjs](../apps/studio/scripts/server-password.mjs)（仅用 Node 原生 `scryptSync`）：

- **部署前初始化口令**：

```bash
node apps/studio/scripts/server-password.mjs init-password --project /srv/psb/project
```

- **忘记密码时重置（会同时轮换签名密钥并吊销所有既有登录会话）**：

```bash
docker compose -f deploy/docker-compose.yml exec psb-studio \
  node apps/studio/scripts/server-password.mjs reset-password --project /srv/psb/project
```

- **生成用于 `PSB_INIT_PASSWORD_HASH` 的哈希串**：

```bash
node apps/studio/scripts/server-password.mjs hash-password
```

## 日常运维：回退、备份与在线恢复

- **瞬间回退上一版本**：在发布面板或调用 `POST /api/publish/rollback`（可选传 `{ "targetPublishId": "..." }`），在最近保留的 `PSB_KEEP_RELEASES`（默认 3）版间原子切换 `current` 软链接，无需重建。
- **完整项目备份导出**：在后台「设置」页点击下载备份，或调用 `POST /api/backup/archive` 流式下载 `psb-project-backup-<stamp>.tar.gz`（含 `project.json`、`content/`、`assets/originals/`、`.git/`、`blocks/`，不含 `.studio/`、`.lock`、`dist/`、`exports/`），可随时迁回 Windows 桌面版或新服务器。
- **从 `.tar.gz` 在线恢复/迁移**：既可在空服务器登录引导页上传备份包冷启动恢复，也可在「设置」页勾选覆盖确认后经 3 步 4 MiB 分片接口（`/api/backup/restore/*`）安全恢复；过程自动跳过并保护 `.studio/`（登录密码与当前会话不受影响）、校验合法 v2 结构并阻止路径穿越，若归档不含 `.git/` 还会自动重建初始提交并在后台补全预览派生图。
