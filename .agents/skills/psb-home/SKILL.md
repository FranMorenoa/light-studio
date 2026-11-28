---
name: psb-home
description: "Curate the homepage: opening image, featured works, block order. 用户说“首页太乱”“换张开场图”“首页放这几张”时用：只改首页。"
version: 2
---
**What** — what a first-time visitor sees on the homepage.
**When** — the homepage is messy, needs a new opener, or a different selection.
**Stop at** — other pages, colors, final wording.
**Hands to** — psb-copy for words, psb-skin for palette.

# 首页

## 什么时候用我
- 「首页太乱，重新排一下。」
- 「开场图换这张。」
- 「首页只放这三组。」
- "The homepage is too busy."
- "Use this photo as the opener."
- "Only show these three collections on the home."

## 我怎么干
1. 先读首页现状（`psb content show`）和候选（`psb content list`）。
2. 先问一句：开场想放一张图还是一组？访客第一眼该看到什么？
3. 给一套首页结构，块数按内容定，每块一句话说清；用户点头再落。
4. v2 在 Studio 的首页草稿里选正式板块或组合，用声明的参数和输入绑定开场作品；不改板块原始视觉或全局 CSS。v1 只读兼容，先在「板块与风格」查看升级计划，不静默升级。
5. 保存后等真实构建完成，再用预览看电脑和手机尺寸；CLI 用 check/build，共用服务端校验。

## 我不干什么
- 不管其他页（→ psb-compose）、详情页（→ psb-detail）、全站配色（→ psb-skin）、最终文字（→ psb-copy）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 最后一句人话：「首页现在一进来是开场图，往下是三组作品。」
