---
title: 现代圆角平面化设计参考底座与保险库索引（2026-12-06）
summary: 记录三层持久化设计参考底座的仓库外保险库落点（14 个开源标杆仓库、8 个标杆站双端实拍与样式参数）、本仓 DESIGN.md 视觉规范与 32 项全局前端设计技能映射
status: living
updated: 2026-12-06
sources:
  - DESIGN.md
  - ../_local/psb-design-vault/00-INDEX.md
---

# 现代圆角平面化设计参考底座与保险库索引（2026-12-06）

> **边界说明**：重型参考素材（开源仓库源码、网页双视口截图与长篇调研笔记）全部放在本仓库之外、与仓库根目录同级的 `<上级目录>/_local/psb-design-vault/`（开源克隆可缺省），不进入主仓库 Git 历史；本记录仅在仓库内充当轻量索引与跨工作树交接入口，本仓所有设计落码仍受 [DESIGN.md](../../DESIGN.md) 与 `docs/specs/` 下冻结契约双重约束。

---

## 一、三层持久化底座分工

1. **第一层（仓库外重型素材保险库，位于 `<上级目录>/_local/`）**：`<上级目录>/_local/psb-design-vault/`
   - 总索引：`<上级目录>/_local/psb-design-vault/00-INDEX.md`
   - 调研档案：`<上级目录>/_local/psb-design-vault/01-research/`（风格谱系与 5 维量化语法、14 仓库源码走查档案、32 项全局设计技能清单）
   - 开源标杆仓：`<上级目录>/_local/psb-design-vault/02-opensource-repos/`
   - 标杆网站实拍：`<上级目录>/_local/psb-design-vault/03-site-snapshots/`
2. **第二层（主仓库轻量视觉宪章与指路牌）**：
   - [DESIGN.md](../../DESIGN.md)：核心审美底线、色板分层、同心圆角公式、中文行高节奏、无卡片分区与物理阻尼动效护栏；
   - [AGENTS.md](../../AGENTS.md) §4 与 §5：向所有新开对话与并行工作树指明 `DESIGN.md`、本索引记录及仓外参考库路径。
3. **第三层（全局可执行设计技能，共新增 32 项）**：
   - 双目录真副本安装：`%USERPROFILE%\.gemini\config\skills\` 与 `%USERPROFILE%\.agents\skills\`（无符号链接；macOS/Linux 对应 `~/.gemini/config/skills/` 与 `~/.agents/skills/`）。

---

## 二、14 个开源标杆代码仓库清单（已核验浅克隆）

| 类别 | 本地目录名（位于 `02-opensource-repos\`） | 上游来源 | 快照 SHA | 重点借鉴方向 |
| :--- | :--- | :--- | :--- | :--- |
| 摄影画廊 | `gallery-hugo-theme-gallery` | `nicokaiser/hugo-theme-gallery` | `748df10` | 合集入口 16px 圆角扁平卡片 + 相册内等高不裁切 `justified-layout` |
| 摄影画廊 | `gallery-astro-photo-grid` | `kydecker/astro-photo-grid` | `122eebf` | 零 JS 纯 CSS Flex + `aspect-ratio` 自适应等高行画廊 |
| 摄影画廊 | `gallery-exif-photo-blog` | `sambecker/exif-photo-blog` | `2544849` | 衬线标题 + 等宽 EXIF 小字排布与 `(pointer: fine)` 悬停隔离 |
| 摄影画廊 | `gallery-afilmory` | `Afilmory/afilmory` | `b013458` | 现代中性画布、非侵入式大图查看器与中文摄影元信息展示 |
| 摄影画廊 | `gallery-bridget` | `Sped0n/bridget` | `3191861` | 极简单舞台 `contain` 画册流派与四位胶片计数导航 |
| UI 样式体系 | `ui-coss-ui` | `cosscom/ui` | `30e2d2b` | 基于 Base UI 的 `6%–10%` 半透明发丝线、6/8/10/14px 圆角与同心按钮 |
| UI 样式体系 | `ui-base-ui` | `mui/base-ui` | `c89b313` | 零彩度 `oklch` 中性灰阶、外底/纯白内容面分层与 `4%` 极轻阴影 |
| UI 样式体系 | `ui-radix-themes` | `radix-ui/themes` | `1faff10` | `--radius-factor` 全局圆角比例系数与细环线+微影复合质感 |
| UI 样式体系 | `ui-sonner` | `emilkowalski/sonner` | `8e4662b` | `8px` 圆角轻提示浮层与中性灰堆叠视觉 |
| UI 样式体系 | `ui-vaul` | `emilkowalski/vaul` | `3e97aac` | `cubic-bezier(0.32, 0.72, 0, 1)` 抽屉动效与触控吸附规范 |
| 设计规范集 | `spec-awesome-design-md` | `VoltAgent/awesome-design-md` | `dd50aa8` | 130+ 标杆产品实测色值与版式数值字典（Linear / Notion 等） |
| 设计规范集 | `spec-awesome-design-md-jp` | `kzhrknt/awesome-design-md-jp` | `f697e23` | MUJI / note 等东亚中文极简排版：生成纸色、`#3c3c43` 墨色与 `1.6` 行高 |
| 设计规范集 | `spec-web-interface-guidelines` | `vercel-labs/web-interface-guidelines` | `434b7f9` | 光学对齐、`tabular-nums`、焦点环、减弱动态模式与空态走查清单 |
| 设计规范集 | `spec-tactile-design` | `kosta4a/tactile-design` | `30495a2` | 5 层 `Surface Step-Shift` 无卡片扁平分层与 Radix 暖沙色 Token |

---

## 三、8 个标杆网站实景抓拍实况

| 站点目录（位于 `03-site-snapshots\`） | 站点 | 抓拍状态 | 备注与实测关键特征 |
| :--- | :--- | :--- | :--- |
| `cosmos-so\` | Cosmos | 已抓取（5 张 PNG） | `HTTP 200`；近白画布 + 墨黑标题（`72px`）+ 克制胶囊动作钮，无卡片框 |
| `glass-photo\` | Glass | 被拦截（0 张 PNG） | 实测返回 `HTTP 403`，严格遵守不绕过反爬规则中止抓图，仅记录状态 |
| `daylightcomputer-com\` | Daylight Computer | 已抓取（4 张 PNG） | `HTTP 200`（总高 `18848px`，存首屏与中段）；衬线/无衬线配合与暖色触感胶囊 |
| `opalcamera-com\` | Opal Camera | 已抓取（5 张 PNG） | `HTTP 200`（跳转 `op.al`）；纯黑暗房底 + `Die Grotesk C` + `0px` 直角影像 |
| `justinbettman-com\` | Justin Bettman | 已抓取（4 张 PNG） | `HTTP 200`（总高 `12234px`，存首屏与中段）；极净白空间直接切入作品流 |
| `mackbooks-co-uk\` | MACK Books | 已抓取（5 张 PNG） | `HTTP 200`；出版画册比例与 `Figtree` 字族（首屏带地域切换浮层，主体见中段/全页） |
| `ndc-co-jp\` | Nippon Design Center | 已抓取（3 张 PNG） | `HTTP 200`（单屏 `900px`）；`rgb(252,252,252)` 底 + `#1a1a1a` 字 + 东亚负空间 |
| `vitsoe-com\` | Vitsœ Good Design | 已抓取（5 张 PNG） | `HTTP 200`；`Univers Next Pro` + `0px` 图片，克制网格检验标尺 |

---

## 四、全局前端设计技能分工速查（32 项新增 + 既有基座）

- **综合审校与防 AI 套路（3 项）**：`impeccable`、`hallmark`、`unslop`
- **克制交互与动效细节（16 项，`emilkowalski/skills`）**：`emil-design-eng`、`apple-design`、`animate`、`review-animations`、`remove-animations`、`fix-layout-shift`、`animation-performance`、`improve-animations`、`learn-taste`、`pick-ui-library`、`break-ui`、`gestures`、`choreograph`、`animation-vocabulary`、`find-animation-opportunities`、`prototype`
- **现代版式、色彩与可用性精修（13 项，`jakubkrehel/skills`）**：`better-ui`、`better-typography`、`better-colors`、`better-layout`、`better-motion`、`better-accessibility`、`better-interface`、`interface-review`、`break`、`build-design`、`variant`、`better-writing`、`explain-interface`
- **排除与命令行补充**：明确排除禁止图片图注的 `taste-skill`；`google-labs-code/design.md` 保留为按需命令行校验工具（`npx @google/design.md`）。
