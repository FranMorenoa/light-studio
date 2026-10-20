---
name: psb-skin
description: "Change the site-wide palette, type and seasonal mood. 用户说“换个风格”“秋天换暖色”“太白了”时用：先给两套预览再改。"
version: 1
---
**What** — colors, fonts and seasonal mood across the whole site.
**When** — the user wants a different look, or a seasonal switch.
**Stop at** — page structure and single-page styling.
**Hands to** — psb-home for per-page looks, psb-copy for words.

# 外观

## 什么时候用我
- 「整个站换个风格，现在太白了。」
- 「秋天了，想暖一点。」
- 「字体能不能换一个？」
- "Give the whole site a different look."
- "Make it warmer for autumn."
- "Can we change the font?"

## 我怎么干
1. 先问三个词：冷还是暖、亮还是暗、干净还是复古。
2. 给两套方案：配色 + 字体各一句说明；先预览再改。
3. 一次只改一类（配色或字体）；先改哪类听用户的。
4. 改预设与模板样式，不逐页手改。
5. 用预览看首页、一个详情页、手机尺寸各一遍。

## 我不干什么
- 不改页面结构（→ psb-compose）、不改字（→ psb-copy）、不做单页专属样式（→ psb-home / psb-detail）。
- 到这儿停；再往下是 psb-home 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 最后一句人话：「换了暖色和一款更细的字体，你先看看首页。」