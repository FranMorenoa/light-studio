---
name: psb-skin
description: "Inspect available official style families and guide custom block creation when needed. 用户说“换个风格”“秋天换暖色”“想要特殊样式或交互”时用：说明当前已可用的官方个人站板块，并在需要专属区块时转交 psb-custom-block。"
version: 3
---
**What** — available official style families, personal-site blocks, and custom block handoff.
**When** — the user wants a different look, a seasonal switch, or a custom section style.
**Stop at** — writing custom block HTML/CSS/JS directly (hand to psb-custom-block) and page words.
**Hands to** — psb-custom-block for custom site blocks, psb-home for per-page looks, psb-copy for words.

# 外观

## 什么时候用我
- 「整个站换个风格，现在太白了。」
- 「秋天了，想暖一点。」
- 「字体能不能换一个？能不能加个特别的展示区？」
- "Give the whole site a different look."
- "Make it warmer for autumn."
- "Can we customize the visual style?"

## 我怎么干
1. 在 Studio「板块与风格」查看当前站点风格族；v1 项目维持只读兼容，如需升级先查看计划再明确确认。
2. 当前版本已提供官方个人站基础板块（包含画册/作品展示、作者介绍、报价与服务、联系方式等可用板块，使用系统字体与本地图片，支持安全外部链接）。不再虚构未提供的全局皮肤开关，也不取用未准入的评审/隔离资产。
3. 官方面貌的调整通过挑选官方板块变体与声明允许的实例参数实现；如用户需要官方之外的专属版式或轻量交互板块，转交 psb-custom-block 在站点 `blocks/<板块名>/<版本>/` 下制作「本站自定义」板块。
4. 不联网下载远程字体、不修改官方随包原始资源、不手写会污染其他板块的全局样式。
5. 有合法改动时保存，再等真实构建后预览首页、详情与手机尺寸。

## 我不干什么
- 不亲自写站点私有自定义板块代码（→ psb-custom-block）。
- 不改页面结构（→ psb-compose）、不改字（→ psb-copy）、不做单页专属内容安排（→ psb-home / psb-detail）。
- 到这儿停；再往下是 psb-custom-block 或 psb-home 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 如实说明当前已使用的官方板块或已转交 psb-custom-block 的建议。
