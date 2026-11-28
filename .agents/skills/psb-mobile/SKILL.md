---
name: psb-mobile
description: "Check the site at phone sizes and fix what breaks. 用户说“手机上不对”“按钮点不到”“字太大”时用：只在手机尺寸下修。"
version: 2
---
**What** — everything that breaks on a phone.
**When** — the user saw the site on a phone and something is wrong.
**Stop at** — the desktop layout; this skill must not change it.
**Hands to** — psb-publish after the fix, psb-copy for wording, psb-audit for a full acceptance pass.

# 手机版

## 什么时候用我
- 「手机上打开是乱的。」
- 「手机上这个按钮点不到。」
- 「手机上字太大，一屏放不下。」
- "It looks broken on my phone."
- "I can't tap this button on mobile."
- "The text is too big on mobile."

## 我怎么干
1. 用产品预览切到手机尺寸，至少看两种常见宽度（如 375、390），逐屏看。
2. 记四类问题：横向溢出、点不到、被遮挡、字太大；加上关不掉的弹层。
3. v2 只用板块声明的响应式变体与参数，先在真实预览检查；没有声明的能力如实记录，不修改原稿或添加全局覆盖样式。v1 只读兼容。
4. 改完回手机尺寸复看；同一处最多修 3 轮。
5. 交出去。

## 我不干什么
- 不管电脑版设计（→ psb-home / psb-compose）、不改字（→ psb-copy）、不发布（→ psb-publish）。
- 到这儿停；再往下是 psb-publish 的活，交给它。

## 收工前
- 手机尺寸再看一遍首页 + 一个详情页。
- 最后一句人话：「手机上按钮能点到了，图片不再顶出屏幕。」
