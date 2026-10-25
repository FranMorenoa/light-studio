---
title: Cimaise 只读盘点与布局映射表（cimaise 迁移 S1+S2，2026-10-25）
summary: 迁移任务书 §5-S1 七项盘点：49 张截图索引与 3 张目验；导航/图像比例/标题层级/元数据 EXIF/空态页面结构；入口文件、PHP/Twig/Vite 依赖与运行时假设；可重建视觉规则与不可迁移服务端能力分界；许可证结论承接 M1（零可复用）；与本项目五类页面、三类模块、23 项令牌的映射；§5-S2 三张七行映射表（editorial 刊头 / masonry 原比例墙 / filmstrip+bento 帧序），templateId 暂定 cimaise-portfolio，三项待拍板
status: final
updated: 2026-10-26
---

# Cimaise 只读盘点与布局映射表（迁移任务书 §5 S1+S2，切片 M2）

- 依据：迁移任务书 `E:\project\code\photography-site-builder\docs\dev\cimaise-template-migration-brief.md` §5-S1/S2（跨仓只读权威）；上游前提 `docs/records/2026-10-25-cimaise-来源与许可证审查.md`（M1/S0，下称「审查记录」）
- 执行：切片 M2（工作树 `E:\project\code\Photography\templates-b2`，分支 `feat/b2-templates`）
- **只读声明（S1 硬规则）**：本片对 `E:\project\code\cimaise-src`（commit `24659cd8f…`，审查记录 §1）零写入；未向 `apps/site-runtime/templates/**` 粘贴任何 Cimaise 源码；未修改本项目业务代码。本片改动仅本文档与 `docs/README.md`（索引再生成）
- **锁状态（如实登记）**：`.lock` 为 M1 会话所留（`mode:'session'`，sessionId `cimaise-m1-templates-b2-20261025-42be`，pid 48002 已不存活——`ps -p 48002` 空输出）。按 `docs/specs/skill-commands.md` §4.2 第 6 行与 §4.4 硬要求：他人会话锁不因 pid 死亡构成解除许可，**不得删除或重写**，M2 未动 `.lock`。锁看管权随任务链移交，按任务书 §5-S7 在收尾片释放

## 1. 截图索引（S1 第 1 项）

`screenshot/` 目录共 **49 张 jpg**（`ls | wc -l` = 49），另有根目录 `screenshot.png`（2074×1486 PNG，管理后台截图，`file` 实测）。与候选版式直接相关的 12 张：

| 截图 | 对应源码 | 本片是否目验 |
| --- | --- | --- |
| `home-editorial.jpg` | `app/Views/frontend/home_editorial.twig` | **是** |
| `home-masonry.jpg` | `home_masonry.twig` | **是** |
| `home-filmstrip.jpg` | `home_filmstrip.twig` | **是** |
| `home pure masonry.jpg` / `gallery-2-masonry-portfolio.jpg` | masonry 家族（相册页变体） | 否（仅登记） |
| `home-bento.jpg` | `home_bento.twig` | 否 |
| `Lightbox.jpg` / `exif.jpg` | PhotoSwipe 灯箱与 EXIF 面板 | 否 |
| `gallerie.jpg` / `filtri pagina galleria.jpg` | `galleries.twig` 及筛选区 | 否 |
| `about-me.jpg` / `album testata.jpg` / `album protetto password.jpg` | `about.twig` / `album.twig` 头图 / 密码页 | 否 |

其余 37 张（admin、插件、暗色分类页、模板 1–6 等）仅登记存在，见 §10 未验证项。三张目验观察：

- **editorial**：粉色大写字距 kicker → 衬线大标题「Portfolio」→ 灰色副题 → 细分隔线 → 12 栏网格，首行 8/4 跨度（横幅 + 竖幅），与 `home_editorial.twig:41-48` 的 spans/aspects 逐项吻合；
- **filmstrip**：深色胶片条带上下齿孔排、帧高一致、帧宽随原图比例变化、左上角帧号（02/03/04）、底部细横向滚动条，与 `home_filmstrip.twig:14-35` 吻合；
- **masonry**：5 列原比例墙、小圆角、无字幕悬停层，与 `home_masonry.twig:74-89`（桌面 5 列）吻合。

## 2. 页面结构盘点（S1 第 2 项）

### 2.1 模板清单（以代码为准）

- **首页 12 个视图**：`home.twig`（默认：hero + 无限图墙 + 相册轮播）+ `home_{bento,editorial,filmstrip,gallery,justified,masonry,modern,parallax,slideshow,split,snap}.twig`（`app/Views/frontend/` 目录清单实测）。注意：官方文档 `docs/home-pages.md:3` 只写「7 template」、§Panoramica 只列 6 套（Classic/Modern/Parallax/Gallery Wall/Masonry Wall/Snap Albums）——**文档滞后于代码，盘点以 twig 文件为准**。
- **图库/相册索引 14 个视图**：`galleries.twig`（默认：居中 hero + 粘性筛选区 + 相册网格）+ `galleries_{bento,chronicle,contact_sheet,editorial_index,filmstrip,index_minimal,mosaic,panorama,polaroid,split_showcase}.twig` + `gallery.twig`、`gallery_hero.twig`、`gallery_magazine.twig`。
- **详情页 1 个**：`album.twig`（1845 行），内部按 `template_settings.layout` 切换 `grid / dense_grid / magazine / masonry / masonry_portfolio / wall_scroll / creative`（`album.twig:446-495`、`_album_gallery.twig:46,118,121`）；`album_password.twig` 为密码门变体。
- **叙事页**：`about.twig`（166 行）；**异常态**：`404.twig`（18 行）、`nsfw_gate.twig`。

### 2.2 导航

`_layout.twig`（2915 行）统一骨架：粘性顶栏（左：站名/logo，**div 非 h1**，注释明言避免每页双 h1，`_layout.twig:259-267`）；桌面导航 Home / Galleries / About / 分类 mega menu（每分类 4:3 封面卡 + 子分类） / 标签下拉（`:272-362`）；搜索面板（表单提交到 `/search`，`:414-434`）；增强筛选面板（胶片/数码工艺 + 排序 + 器材搜索，`:530-570`）；移动端汉堡抽屉（分类手风琴，`:437-527`）；页脚版权 + 许可证/隐私/cookie 链接（`:604-627`）。

### 2.3 图像比例

| 版式 | 比例策略 | 证据 |
| --- | --- | --- |
| editorial | 固定比例格 `16/10、3/4、3/4、16/10、4/3、4/3、21/9` 按 7 循环 + `object-fit: cover`（**裁切**） | `home_editorial.twig:41-42,22` |
| masonry | 原比例：`style="aspect-ratio: width/height"` 内联 + `height:auto`（**不裁切**） | `home_masonry.twig:150-151,43-48` |
| filmstrip | 帧高固定（170/240px），**帧宽 = 高 × 原比例**（`--ar`），视觉上不裁切 | `home_filmstrip.twig:24-28` |
| bento | 固定行高（46vw/30vw/200px）+ `object-fit: cover`（**裁切**），跨度按 8 循环 | `home_bento.twig:15-17,39-40` |
| 相册详情 | 后台可配 `aspect_ratio`（默认 1:1）或整组原比例连排 | `album.twig:450`、`_gallery_creative_layout.twig` |

响应式图片由服务端生成 AVIF/WebP/JPG 三源 srcset + LQIP 模糊占位（`_home_photo.twig:17-57`：AVIF 优先、首图 `fetchpriority=high`、第 6 张起 LQIP + lazy）。

### 2.4 标题层级

每页恰一个 `h1`（hero 关闭时用 `sr-only` h1 兜底：`home.twig:17`、`home_masonry.twig:107`）；editorial 刊头 = kicker(`p`) + `h1` + 副题(`p`)（`home_editorial.twig:44-48`）；filmstrip/bento 同构刊头（`home_filmstrip.twig:47-50`、`home_bento.twig:42-46`）；galleries 居中大标题 + 副题（`galleries.twig:14-19`）；相册页面包屑在前（`album.twig:233-235`）；空态用 `h2`（`home/_empty_state.twig:5`）。

### 2.5 元数据与 EXIF

`_caption.twig` 的 `build(image)` 宏是唯一元数据组装点（`_caption.twig:2-69`）：说明文字 → 机身 → 镜头 → 胶片 → 地点 → 药液 → 冲洗店 → 焦距/光圈/快门/ISO → 拍摄日期/GPS/作者/版权 → 自定义字段；**每个数据位独立条件渲染，缺失即不输出该行**（无空容器）。挂载点实测（2026-10-26 复验逐项重查，修正原稿「contact_sheet/panorama/polaroid 等 10 处」误计）：`_caption.twig` 的 import/include 共 **9 处 / 9 文件**——`album.twig`、`gallery.twig`、`_album_gallery.twig`、`_gallery_content.twig`、`_gallery_magazine_content.twig`、`_gallery_item.twig`、`_gallery_creative_layout.twig`、`_gallery_masonry_portfolio.twig`、`_gallery_wall_scroll.twig`（相册页全部编排变体均在其列），`Caption.build` 调用点共 20 处；galleries 系的 contact_sheet / panorama / polaroid **不引用**该宏，各自自有 caption 标记（`galleries_contact_sheet.twig:307` `.cs-caption`、`galleries_panorama.twig:251` `.panorama-caption`、`galleries_polaroid.twig` 无 Caption 引用），其元数据组装不经过 `_caption.twig`。灯箱 EXIF 由 `window.__showExifInLightbox` 开关（`_layout.twig:5`），PhotoSwipe 动态加载（`_layout.twig:185-186,629`）。详情页另出 ImageGallery JSON-LD（`album.twig:181-228`）。EXIF 数据本身来自服务端上传时用 PEL + `exif_read_data` 抽提入库（`docs/exif-metadati.md` §Panoramica）。

### 2.6 空态与异常态

- 图墙空态：居中图标 + `h2` 标题 + 说明（`home/_empty_state.twig:2-8`；`home_masonry.twig:180-188` 内联同构）；
- 404：超大数字 + `h1` + 文案 + 回首页按钮（`404.twig:7-16`；缺失专辑与路由 404 同构，文件头注释 `:5-6`）；
- 密码相册：锁图标 + 标题 + 密码表单 + NSFW 复选框（`album_password.twig:6-61`）；
- NSFW 年龄门：全屏对话框 + 服务端同意同步（`album.twig:9-175`）。

### 2.7 响应式断点

Cimaise 自用 Tailwind 惯例断点 640/641/768/1024/1025（`home_masonry.twig:74-89`、`docs/home-pages.md:748-763`）——**均不在本项目白名单 480/767/1120/1600（`template-contract.md:193`）内，重建时须逐个映射**。

## 3. 模板源码入口、依赖与运行时假设（S1 第 3 项）

- **入口**：根 `index.php` = 通用路由（子目录/子域自适应 basePath、静态文件 MIME、`/media/*` 经 PHP 做访问控制，`index.php:1-30`）→ `public/index.php`（Slim 4 应用）。
- **服务端依赖**（`composer.json:4-19`）：PHP `^8.2`、Slim 4 + PSR-7、Twig、MySQL/SQLite（`database/schema.mysql.sql`/`schema.sqlite.sql` + 迁移脚本目录）、`fileeye/pel`（EXIF）、geoip2、reCAPTCHA、sitemap 生成器。
- **前端栈**：Vite + Tailwind（`composer.json:3` description）；vendor JS 按需加载——Swiper（轮播）、GSAP + ScrollTrigger（入场动画，默认开）、Masonry + imagesLoaded（`_layout.twig:631-657`）；PhotoSwipe 灯箱本地自带。
- **模板机制**：版式不是文件系统模板而是**数据库记录 + Twig 视图**——`template_settings`（layout/columns/gap/aspect_ratio/hero 等）存库（`album.twig:446-451`），后台「Pages → Home」切换（`docs/home-pages.md:5`）；插件经 `do_action`/`hook` 钩子注入（`home.twig:6,10,21,…`）。
- **运行时假设（全部不可迁移）**：PHP-FPM 常驻、数据库、会话与 CSRF（`album.twig:40`、`album_password.twig:22`）、服务端图片变体引擎（libvips/Imagick，`composer.json` suggest 节）、CSP nonce 服务端签发、访客暗色切换存 localStorage（`_layout.twig:573-597`）、AJAX 搜索/筛选打服务端接口。

## 4. 可重建视觉规则 vs 不可迁移服务端能力（S1 第 4 项）

**可重建（纯 CSS/HTML 表现，独立重写）**：12 栏跨度节奏与刊头三段式（editorial）；纯 CSS columns 原比例墙（masonry）；胶片条齿孔装饰、帧宽随比例、横向 snap 滚动（filmstrip）；bento 跨度编排；hover 字幕/缩放 + `prefers-reduced-motion` 降级（三个候选版式均自带）；面包屑、页脚、空态/404/密码门构图；每页单 h1 的标题纪律；元数据逐条条件渲染的**表达方式**（非数据）。

**不可迁移（服务端能力，登记为边界）**：真灯箱（PhotoSwipe 脚本）、GSAP/Swiper/Masonry 运行时动画、无限滚动与克隆 loop、AJAX 搜索/筛选/排序、密码/NSFW 门（会话 + CSRF）、服务端 EXIF 抽提与 LQIP/AVIF 生成、后台版式参数（存库）、插件钩子、访客暗色切换、JSON-LD/PWA/RSS 等页面外壳产物。

## 5. 每个可复用文件的许可证结论（S1 第 5 项）

承接审查记录 §5/§6，本片逐文件盘点后**维持原结论：可复用文件 = 零**。Twig 视图（GPL-3.0-only 仓库整体许可、抽样无许可证头）属任务书 §1.2 明令禁搬的服务端模板；字体/vendor JS/示例图全部「不可复用」（审查记录 §5 表格）。全部候选版式按「可重建」处理：只参考截图、结构与交互表现，在本项目模板目录独立重写 CSS/ESM/JSON（任务书 §3.3）。

## 6. 与本项目五类页面、三类模块、当前令牌的映射（S1 第 6 项）

| 本项目 `layouts`（五类，缺一即拒载，template-contract.md:108） | Cimaise 参照 | 消费模块（仅 catalog/section/gallery 三类，data-model.md:234-238） |
| --- | --- | --- |
| `home` | `home_editorial.twig` 刊头 + 图墙节奏 | `page.hero`（刊头）+ `page.body{catalog,gallery}` |
| `gallery` | `home_masonry.twig` 原比例墙 + `galleries.twig` 筛选区结构 | `page.aside{catalog}`（分类入口）+ `page.body{gallery,section}` |
| `detail-preset` | `album.twig` 连排 + filmstrip 帧序 + `_caption.twig` 参数区纪律 | `detail.meta`（参数）+ `detail.gallery`（组照整体连排） |
| `about` | `about.twig` 三栏（文 2 : 肖像 1，缺图 3/4 占位，about.twig:98-163） | `page.body{section}` |
| `custom` | `home_bento.twig` 不规则编排 | `page.body{catalog,section,gallery}` |

**令牌对照**：既有模板的 `tokens.allowed` 集合（23 项，`apps/site-runtime/templates/editorial-cascade/template.json:34-58`：canvas/ink/muted/subtle/line/gold/focus/raised/surface-edge/serif/sans/mono/text-title~xs/space-2~6/radius/public-max）足以覆盖三个候选的全部视觉规则——Cimaise 的粉 kicker/胶片深底/遮罩等颜色一律换 `--gold`/`--canvas`/`--ink` 系表达（TC-01 禁颜色字面量，template-contract.md:201）；暗色胶片气质走 `tokens.defaults` 定值（editorial-cascade 暗色先例，template.json:59-84），不做访客切换。

## 7. S2 布局映射表（每个候选版式一张七行表）

首批三个候选按任务书 §2.3 三类代表性版式选定，均为代码中实际存在的版式。**三表共用身份**：暂定落为一套新模板（templateId **`cimaise-portfolio`**，暂定名，不与既有 6 套 id 冲突；待拍板见 §8）。

### 7.1 候选 A：editorial 刊头节奏（→ `home`，兼 `about`/`custom` 正文底座）

| 项目 | 内容 |
| --- | --- |
| Cimaise 来源 | `app/Views/frontend/home_editorial.twig`（76 行，逐行读）；截图 `screenshot/home-editorial.jpg`（已目验）；运行地址：无（本机未部署，未运行） |
| 本项目身份 | `cimaise-portfolio`（暂定）的 `home` layout：`site.header + page.hero（刊头）+ page.body + page.footer`；同一刊头三段式作 about/custom 正文头 |
| 输入字段 | `ComposedPage.title`（h1）、`page.intro`（副题，Localized 可空，data-model.md:219）；`page.body` 中 `gallery`/`section` 模块的 `moduleData.works[]`（`ComposedWork.cover/images`，core-schema/src/artifacts.ts:219-225）；`catalog.entries[]` 可作刊头下的索引条 |
| 不可得字段 | ① `home_settings.hero_title/hero_subtitle/albums_subtitle` 三个后台文案位（home_editorial.twig:45-47）→ 以 Page.title/intro 承接，不新增字段；② 固定比例格 + `object-fit:cover`（:22,42）**与 TC-04 禁裁切直接冲突**（template-contract.md:204）→ 保留 12 栏跨度节奏、弃固定比例，格高随原图比例；③ 每项跨度按 7 循环（:41,52-53）→ TC-06 禁 nth-child 定位钩子（template-contract.md:206；既有六模板同口径自述 editorial-cascade/styles/base.css:8），须经 renderer.mjs 按索引输出行内跨度（§12 输出 HTML 片段合法性待 S3 实测）或退化为均匀网格 |
| 交互替代 | hover 缩放 + 字幕浮层：纯 CSS 保留（含源码已有的 `:focus-within` 键盘可达与 reduced-motion 降级，:27,30）；点击进相册 → `work.detailAddress` / `page.path`（null 时不得造链接，artifacts.ts:218 注释「详情页地址可能为空」，`detailAddress` 字段在 :223）；LQIP 模糊占位 → `--media` 底板（template-contract.md:175「只作图片未加载时的底板」） |
| 风险 | 许可证：独立重写（审查记录 §6）；颜色：kicker `#d70261`、字幕白、遮罩 `rgba(17,24,39,.55)` 全为字面量 → 换令牌（TC-01）；`clamp()` 字号 → `--text-*`；断点 640/1024 → 480/767/1120 映射；跨度节奏若走 renderer，需过 `template.renderer_timeout`（5s）与可序列化校验 |
| 验收证据 | **未验证**（M3 起补）：`home` 真实构建产物；390/767/1120/1600 视觉基线；与既有模板来回换版内容不丢；`list.empty` 空态产物 |

### 7.2 候选 B：masonry 原比例墙（→ `gallery`，home 备选）

| 项目 | 内容 |
| --- | --- |
| Cimaise 来源 | `app/Views/frontend/home_masonry.twig`（199 行，逐行读）+ `_gallery_masonry_portfolio.twig`（相册页同族变体，未逐行读）；截图 `home-masonry.jpg`（已目验）、`home pure masonry.jpg`、`gallery-2-masonry-portfolio.jpg`（未目验）；运行地址：无 |
| 本项目身份 | `cimaise-portfolio` 的 `gallery` layout：`site.header + page.aside（catalog 分类入口）+ page.body（gallery 模块 = 原比例墙）+ page.footer` |
| 输入字段 | `moduleData[type=gallery].works[]`（cover + `detailAddress`，全量展开）；`section` 模块的标题/导语可作墙间分节；`page.aside` 的 `catalog` 替代 Cimaise 分类 mega menu 的导航语义 |
| 不可得字段 | ① 列数/间距/boxed 后台参数（`masonry_col_*`/`masonry_gap_*`/`masonry_layout_mode`，home_masonry.twig:18-19,74-89,111-118）→ 本项目无模板参数（T-Q08，template-contract.md:338）→ 列数写死 CSS：480 以下 1–2 列 / 767 2–3 列 / 1120+ 4–5 列；② `has_more`+`shownImageIds` 服务端分页与无限加载（:163-178）→ 展列一次性全量，模板不得自行过滤/分页（template-contract.md:120「不得过滤该展示的作品」）；③ 无限 loop 克隆（docs/home-pages.md:322-324「Clona automaticamente」）→ 模板不得复制内容，禁 |
| 交互替代 | 无限滚动 → 全量渲染 + 运行时 4 档 srcset（D-033，档位模板不得改，template-contract.md:217）；加载 spinner → 无需；点图 → `work.detailAddress`；`column-fill:auto` + `break-inside:avoid` 原样重建（纯 CSS 无脚本）；Cimaise 筛选面板（galleries.twig:24-120 的分类/标签/机身/镜头/胶片/地点/年份七维 AJAX 筛选）整体不可得——本项目无这些维度且筛选/排序语义归内容层（template-contract.md:122）→ 替代 = `catalog` 目录模块承担「分类入口」 |
| 风险 | 纯 CSS columns 浏览器兼容面广（最优候选、零脚本）；**列序 = 视觉序 ≠ DOM 序**（读屏按列走）→ 无障碍注意项，S5 验证；4px 圆角/10px 间距裸值 → `--radius`/`--space-*`；断点 641/1025 → 767/1120 映射；`translateZ(0)` 硬加速（:40）非必需可弃 |
| 验收证据 | **未验证**（M3 起补）：gallery 构建产物、四宽度基线、空展列走 `list.empty`（不得假卡片，template-contract.md:145,149）、换版保留 |

### 7.3 候选 C：filmstrip 帧序 + bento 编排（→ `detail-preset`，兼 `custom`）

| 项目 | 内容 |
| --- | --- |
| Cimaise 来源 | `app/Views/frontend/home_filmstrip.twig`（79 行）+ `galleries_filmstrip.twig`（未逐行读）+ `home_bento.twig`（72 行，逐行读）；截图 `home-filmstrip.jpg`（已目验）、`home-bento.jpg`（未目验）；运行地址：无 |
| 本项目身份 | `cimaise-portfolio` 的 `detail-preset` layout：`site.header + detail.meta（胶片参数区）+ detail.gallery（组照帧序连排）+ page.footer`；bento 编排作 `custom` layout |
| 输入字段 | detail：`ComposedPage.work`（`zSeriesWork.members` 有序 / `coverAssetId` / `sceneNotes` / `text` / `customFields`，data-model.md:150-173）+ `moduleData`；custom：`page.body` 三类模块；组照必须整体呈现，成员顺序模板不得改（template-contract.md:124） |
| 不可得字段 | ① **EXIF 全部数据位**（机身/镜头/胶片/地点/药液/冲洗店、焦距/光圈/快门/ISO、日期/GPS/作者/版权——`_caption.twig:2-69` 每行所需的服务端抽提数据）：本项目 Work/Asset 无 EXIF 字段 → **登记缺口，不偷偷补字段**（任务书 §5-S2）；替代 = `detail.meta` 渲染 `work.text`/`customFields`/`sceneNotes`（作者手填），逐条条件渲染、缺失不输出空容器——恰合 `detail.meta` 断言（template-contract.md:142,149）；② 灯箱 PhotoSwipe（_layout.twig:185,629）→ TC-07 模板禁 `<script>`（template-contract.md:207）、renderer 只产静态 SVG/HTML 片段（§12）→ **真灯箱不可表达**；替代 = 详情页纵向连排大图（一帧一图、原比例）；CSS-only `:target`/`<details>` 方案留 S3 验证，不可表达则按任务书 §4.1 登记边界；③ 帧号 `01A…`（home_filmstrip.twig:59）按索引变化 → 同 TC-06 限制，弃或走 renderer |
| 交互替代 | 帧固定高 + cover（:24-30）→ 移植其自身「帧宽 = 高 × `--ar`」思路（:27-28）保原比例不裁切（TC-04）；横向滚动 → 原生 `overflow-x` + scroll-snap（纯 CSS）；胶片深底 `#0c0c0d` 与齿孔 `radial-gradient` → 全部 `var()` 化（渐变色标也是颜色字面量，TC-01）；访客暗色切换（_layout.twig:573-597）→ 不做切换，`tokens.defaults` 直接定暗色套 |
| 风险 | 帧号 `mix-blend-mode: screen`（:32）属对照片的混合效果 → TC-03 禁（template-contract.md:203）→ 帧号移出图片容器或弃；bento `grid-auto-rows:46vw/30vw/200px` 裸值 → 以 `--public-max`/`--space-*`/fr 行重建；390 宽触控横向滚动表现 S5 实测；EXIF 缺失态（无 EXIF、无文案）必须出产物验证 |
| 验收证据 | **未验证**（M3/S5 起补）：单图 + 组照详情构建、无 EXIF/缺可选文案状态、detail.meta 空容器断言、四宽度基线、换版后组照仍是单条目 |

## 8. 裁定建议与待拍板项

1. **一套模板 vs 拆多套**（任务书 §2.3 末句要求盘点后再定）：**建议一套**（`cimaise-portfolio` 五布局覆盖三候选）——三类候选天然分落五类 layout，一套即可完成垂直切片；拆三套会把 S5 响应式与 S6 换版验证面扩大三倍，而版式间无独立分发诉求。
2. **templateId 定名**：暂定 `cimaise-portfolio`（小写+连字符、≤40，template-contract.md:32；不与既有 editorial-archival/black/cascade/ivory/mono、full-frame 冲突）。S3 开工前站长可改。
3. **editorial 固定比例与 TC-04 的取舍**：Cimaise 用 cover 裁切换节奏；本项目契约禁裁切。建议「保 12 栏跨度节奏、弃固定比例」；若站长想保严格 16/10 剪辑感，需要 ADR 放宽 TC-04——本片不开此口。

## 9. 未验证项与原因

- **Cimaise 未实际运行**（无 PHP 8.2/MySQL 环境，任务书禁止改动其源目录）：全部结构结论来自静态源码、官方 `docs/*.md` 与 `screenshot/` 静态图；无运行地址可登记。
- **截图仅目验 3/49**（home-editorial / home-filmstrip / home-masonry）；其余 46 张仅登记存在，未逐张目验——候选三版式已有源码级证据，截图目验按需补。
- **读码覆盖**：逐行读了三候选视图、`_layout.twig` 前 1016 行（head/nav/搜索/筛选/页脚/vendor 装载）、`album.twig` 前 260 行 + 关键 grep 点、`about/404/album_password/_caption/_home_photo/_empty_state/galleries(前 120 行)`；`galleries` 其余 13 变体与 `_layout.twig` 后半（约 1900 行 JS 交互）未逐行读——均属不可迁移交互或非首批候选，S3 若选中原型差异需回读。
- **renderer.mjs 行内跨度 / CSS-only 灯箱的可表达性**：§12 契约面上未禁止，但未实测 → S3 垂直切片验证。
- **本片门禁**：`pnpm run docs:check`、`pnpm run check` 未自跑，按切片规则由外部脚本代跑（铁律 ⑥）；本片自跑的快速命令 = `node scripts/check-agent-docs.mjs --write-index`（索引再生成）与 `git status --short`（改动面核对）。

## 10. 复验补记（2026-10-26，M2 复验片）

本节由 M2 复验片（工作树 `templates-b2` @ `feat/b2-templates`，会话 `cimaise-m2-recheck-templates-b2-20261026-a2f7`）追加。复验口径同 M1 复验先例：已追认定稿事项（源仓认定 / GPL-3.0-only / 零复制路线 / templateId 定名，1afa7bf）不复议，仅逐项重新取证。复验期间持有 session 锁（G2-11 四必填 + mode/sessionId/task），片毕正常释放。

**复验维持成立的（逐项实跑/实读）**：

- 源仓 `E:\project\code\cimaise-src` `git status --short` 净，HEAD 仍 `24659cd8fec914f1d6e76ca85462becfe4603335`（chore(release): 1.4.27），`LICENSE` 35,824 字节，`README.md:231`「MIT licensed」笔误原样在位（GPL-3.0-only 裁定维持）；`screenshot/` 49 张 jpg + 根目录 `screenshot.png`（2074×1486）逐项复核。
- §1–§3 结构断言全部重验吻合：首页 12 视图 / 图库 14 视图清单、`album.twig` 1845 / `about.twig` 166 / `404.twig` 18 行、§1 表内 13 个截图文件名逐一在位；§2.2–§2.7、§3、§7 各表的行级锚点（`home_editorial.twig:22,41-48,52-53`、`home_masonry.twig:74-89,107,151,163-178,180-188`、`home_filmstrip.twig:24-35,47-50,59`、`home_bento.twig:15-17,39-46`、`_caption.twig:1-70` 逐位条件渲染、`_layout.twig:5,185-186,259-267,414-434,437-527,530-570,573-597,604-629,631-657`、`album.twig:9,40,181,233-235,446-451,493-495`、`album_password.twig:22`、`galleries.twig:14-33` 七维筛选、`_album_gallery.twig:46,118,121`、`home/_empty_state.twig:2-8`、`404.twig:5-16`、`about.twig:98-163`、`composer.json` require 清单与 schema 两文件、`docs/home-pages.md:3,5,322-324,748-763`）逐点实读无误。
- 契约侧引用重验吻合：`template-contract.md:32,108,120,122,124,142/145/149,175,193,201-207,217,338`、`data-model.md:150-173,219,234-238`、`core-schema/src/artifacts.ts:218-225,231,244-248`、`editorial-cascade/template.json:34-58`（23 项令牌逐一计数）与 `:59-84` 暗色 defaults、`editorial-cascade/styles/base.css:8`。
- S2 映射表「本项目身份」行与 M3 落位逐字一致：`apps/site-runtime/templates/cimaise-portfolio/template.json:2` templateId、`:27-31` 五类 layouts（home 带 `page.hero`、gallery 带 `page.aside`、detail-preset 带 `detail.meta+detail.gallery`）与 §6/§7 提案一致；「映射表未完成前不开始批量迁移」时序成立（本记录 cf44edf 先于 9d2d0b1）。`docs/README.md:161` 索引在位。

**本片修正的（实查与原稿不符处，均同次改入上文正文）**：

1. 五处文件行数总数多计 1：`home_editorial` 77→**76**、`home_masonry` 200→**199**、`home_filmstrip` 80→**79**、`home_bento` 73→**72**（§7 三表）、`_layout.twig` 2916→**2915**（§2.2）；`wc -l` 与 `grep -c ''` 双口径一致，行尾均有换行符。行级锚点不受影响。
2. §2.5 `_caption.twig` 挂载点句重写：实测 9 文件 9 处 import / 20 处 `Caption.build` 调用；contact_sheet / panorama / polaroid **不**引用该宏（原稿「等 10 处」误计，且「grep 实测清单见本节」原为悬空引用）。
3. §3 前端栈出处 `composer.json:4`→**:3**（description 实际行号）。
4. §7.1 `artifacts.ts:223 注释`→**:218**（注释「详情页地址可能为空」在 :218，`detailAddress` 字段行在 :223）。

**本片自跑命令与结果**：`git status --short`（开工净）、`node -v`/`pnpm -v`（v24.11.1 / 12.14.0）、`git worktree list`（三树，主检出 e410e94 零改动）、源仓 HEAD/LICENSE/README/截图计数、上述全部锚点 sed/Read 实读、`wc -l`+`grep -c ''` 双计行、Caption 挂载点与 `Caption.build` 调用点 grep 计数、`ls apps/site-runtime/templates/`（9 套：cimaise-portfolio + 既有 6 套 + W1 批后续落地的 colonnade/lattice，§8.2「既有 6 套」系原稿时点口径，无冲突）。本片净改动 = 本文件一处；`docs:check` 门禁按切片规则由外部脚本代跑。
