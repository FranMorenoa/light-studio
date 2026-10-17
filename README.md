# 摄影建站工具（暂定名）

给有照片的人用的本地建站工具：在 Windows 上整理照片、写作品文字、检查一遍、生成一个真正能部署的摄影师网站。

不是云服务，不是模板商城。照片和文字始终是你自己目录里的文件，Git 是唯一的正式历史。

## 它解决什么

会拍照的学生摄影师通常有三件麻烦事：照片散在硬盘里没人整理；想做个作品网站，要么找现成 SaaS 被模板绑住，要么自己写代码；交给 AI 写站点的结果没人能维护。

这个工具把三件事压到同一条线上：

1. **录入**：本地界面里看图分组、写标题与说明，照片按内容指纹判重，重复导入不会产生第二份。
2. **检查**：分级检查（保存时只查文字，发布前才查关系、源码、产物），每条结论绑定「检查时的状态」，源文件变了旧结论立即作废。
3. **产出**：只生成你选中的页面与实际引用到的图片，产物是可静态托管的目录；换版式不丢文字与照片。

另附一套 Skill：让你自己的编码智能体（Codex / Claude 等）能在这个项目目录里按约定做事，而不是靠你反复贴 prompt。

## 仓库里有什么

```
apps/studio/          本地工作台（Vite + React，跑在 127.0.0.1）
apps/site-runtime/    站点运行时入口（Next.js App Router + static export）
packages/             13 个包：schema、项目读写、图片处理、Git、校验、检查、合成、渲染、模板、令牌、UI、i18n、命令面
docs/                 规格、决策、架构、开发与贡献文档
```

包边界有门禁：`packages/*` 不得 import `apps/*`，渲染内核不得 import 工作台，UI 包不得 import 业务包。

## 怎么开发

需要 Node 24 LTS 与 pnpm。命令在仓库根执行（仓库尚未初始化时这些命令还不存在，见 `docs/ROADMAP.md`）：

```bash
pnpm install
pnpm check      # 类型 + lint + 格式 + 单测，提交前必须过
pnpm docs:check # 文档门禁（CI 按 paths 触发）
pnpm dev:studio # 起本地工作台
pnpm test:e2e   # 端到端（另跑，不在 check 里）
```

## 文档从哪读

面向人与面向智能体是同一套文档，不维护两份：

| 想做什么 | 读哪里 |
| --- | --- |
| 让 AI 接手这个仓库 | `AGENTS.md`（唯一入口，含三步读取顺序与红线） |
| 看现在到哪一步、下一步做什么 | `docs/ROADMAP.md`（进度唯一权威） |
| 看已经定下的产品与技术判断 | `docs/ARCHITECTURE.md` |
| 看数据模型、目录契约、产物契约等现行规格 | `docs/specs/README.md` |
| 看某个决定为什么这么定 | `docs/adr/` |
| 看架构、包边界、运行时 | `docs/architecture/` |
| 看环境、测试、发布流程 | `docs/dev/` |
| 想贡献代码或文档 | `CONTRIBUTING.md` |

## 协议与贡献

代码以 **AGPL-3.0** 发布。外部贡献需要签 CLA（见 `GOVERNANCE.md`），目的是保留将来做商业双许可的可能，不影响你使用与修改。

- 贡献流程与代码风格：`CONTRIBUTING.md`、`docs/contributing/`
- 决策方式与角色：`GOVERNANCE.md`
- 行为准则：`CODE_OF_CONDUCT.md`
- 安全问题：`SECURITY.md`（走私密渠道，不要开公开 issue）

产品名、图标与品牌资产尚未定稿，首版前统一处理。
