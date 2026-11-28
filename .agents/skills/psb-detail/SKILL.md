---
name: psb-detail
description: "Fix how a single work looks when opened: lightbox, prev/next, credits, EXIF. 用户说“点开看不清”“没有上下张”“加上参数”时用：只改详情页。"
version: 2
---
**What** — the page you get after clicking one work.
**When** — the opened photo is too small, cannot be flipped, or shows the wrong fields.
**Stop at** — list pages, normal pages, watermarking.
**Hands to** — psb-copy for text, psb-protect for watermarks.

# 详情页

## 什么时候用我
- 「点开照片太小，看不清。」
- 「看完一张怎么翻下一张？」
- 「想让人看到拍摄参数。」
- "The photo opens too small."
- "There's no next/previous when I open a photo."
- "Show the camera settings."

## 我怎么干
1. 先读一个样本：`psb content show work`，看详情页现在给什么。
2. 分清两件事：显示什么（字段）还是怎么翻（行为）。
3. v2 只改详情预设的正式板块参数与 current-work 输入绑定；保留上下文解析，不改原始板块或共享组件。v1 只读兼容，从 Studio 查看显式升级计划。
4. 跑 `psb check --level save`，再用预览点开一张单图、一组组照各看一遍。
5. 交出去。

## 我不干什么
- 不管列表页与普通页（→ psb-compose）、作品文字（→ psb-copy）、水印（→ psb-protect）。
- 到这儿停；再往下是 psb-protect 或 psb-copy 的活，交给它。

## 收工前
- 预览里点开两张，确认能翻页、能关掉。
- 最后一句人话：「点开能看大图了，左右能翻。」
