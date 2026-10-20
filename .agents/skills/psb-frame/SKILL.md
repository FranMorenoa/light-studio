---
name: psb-frame
description: "Edit the site frame: footer, about page, credits page, and where the nav sits. 用户说“页脚加一句”“关于页写什么”“导航放哪”时用：只管固定框架。"
version: 1
---
**What** — the parts every page shares: footer, about, credits, nav position.
**When** — the user asks about the footer, the about page, credits, or nav placement.
**Stop at** — which pages are in the nav (psb-organize) and the label text (psb-copy).
**Hands to** — psb-organize for nav slots, psb-copy for wording.

# 框架

## 什么时候用我
- 「页脚加一句版权。」
- 「关于页该写什么？」
- 「导航放左边还是顶部？」
- "Add a copyright line to the footer."
- "What should the About page say?"
- "Should the nav be on the left or the top?"

## 我怎么干
1. 先分清三件事：导航放哪些页、什么顺序（→ psb-organize）；导航上的字（→ psb-copy）；页脚与关于页的内容和位置（我）。
2. 页脚只放用户给的信息：备案、联系方式、版权句；不编。
3. 关于页按 psb-plan 给的栏目写；没有规划就先问三件事：你是谁、拍什么、怎么联系。
4. 署名页列出拍摄者与撰文者，与作品里的署名保持一致。
5. 改完用预览看页脚在每页底部是否一致。

## 我不干什么
- 不管导航挂载与顺序（→ psb-organize）、导航标签的字（→ psb-copy）、页面模块（→ psb-compose）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 最后一句人话：「页脚加了版权，关于页写好了三段。」