---
name: psb-skin
description: "Inspect the current style family and choose only admitted blocks. 用户说“换个风格”“秋天换暖色”“太白了”时用：只查看已准入风格族和声明参数，不提供虚构的第二风格。"
version: 2
---
**What** — current style family and the blocks it permits.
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
1. 在 Studio「板块与风格」查看当前族；v1 只读兼容，升级必须先看计划再明确确认。
2. 首版生产范围只有黑金族；未准入时如实显示空库，不用 review-only 或 quarantined 资产充数，不虚构另一族。
3. 外观来自板块族和变体，只改声明允许的实例参数；没有全局皮肤、任意配色或字体替换开关。
4. 不下载字体、不改原始设计、不手写覆盖样式；需要新风格属于资产准入工作，保留需求交还。
5. 有合法改动时保存，再等真实构建后预览首页、详情与手机尺寸。

## 我不干什么
- 不改页面结构（→ psb-compose）、不改字（→ psb-copy）、不做单页专属样式（→ psb-home / psb-detail）。
- 到这儿停；再往下是 psb-home 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 如实说明当前族与可用板块；空库时说明尚无可用板块。
