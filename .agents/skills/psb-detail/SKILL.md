---
name: psb-detail
description: "Fix how a single work looks when opened and honestly note EXIF limits. 用户说“点开看不清”“没有上下张”“加上参数”时用：只改详情页，并如实说明当前尚未内置自动读取相机 EXIF 参数。"
version: 3
---
**What** — the page you get after clicking one work.
**When** — the opened photo is too small, cannot be flipped, or shows the wrong fields.
**Stop at** — list pages, normal pages, watermarking, or claiming automatic EXIF extraction.
**Hands to** — psb-copy for text, psb-custom-block for custom detail layouts, psb-protect for protection advice.

# 详情页

## 什么时候用我
- 「点开照片太小，看不清。」
- 「看完一张怎么翻下一张？」
- 「想让人看到拍摄参数（相机/镜头/快门/光圈）。」
- "The photo opens too small."
- "There's no next/previous when I open a photo."
- "Show the camera settings."

## 我怎么干
1. 先读一个样本：`psb content show`，看详情页和作品当前已经填了哪些字段。
2. 分清两件事：显示什么（作品标题、说明、自定义拍摄参数栏）还是怎么看/怎么翻（详情预设页的板块与参数）。
3. **如实告知 EXIF 边界**：当前版本尚未内置自动从照片文件读取相机 EXIF 参数的功能。如果用户想在详情页展示焦距、光圈、快门或胶片型号，引导用户在 Studio 作品编辑页的「自定义参数栏」中手动填写，再配合详情页启用参数显示，绝不虚构“已自动提取 EXIF”。
4. v2 只改详情预设的正式板块参数与输入绑定（或由 psb-custom-block 制作带详情上下文绑定的自定义详情板块）；保留上下文解析，不改官方原始板块。v1 只读兼容，从 Studio 查看显式升级计划。
5. 跑 `psb check --level save`，再用预览点开一张单图、一组组照各看一遍。

## 我不干什么
- 不编造自动读取 EXIF 的功能；不猜测未记录的拍摄参数。
- 不管列表页与普通页（→ psb-compose）、作品文字编写（→ psb-copy）、保护/水印说明（→ psb-protect）。

## 收工前
- 预览里点开单图与组照作品，确认图片清晰、自定义栏（若启用）显示准确。
- 如实告知用户结果（以及若涉及相机参数需手动补充的说明）。
