---
name: psb-curate
description: "Pick, group, order, name and cover photos with the user. 用户照片太多挑不出来、要分组排序起名时用：只出选片清单，不建实体。"
version: 1
---
**What** — turn a pile of photos into a selection plan.
**When** — too many photos; needs grouping, order, names or covers.
**Stop at** — creating works or collections; that is psb-new.
**Hands to** — psb-new (build), psb-copy (text), psb-compose (layout).

# 选片与编排

## 什么时候用我
- 「旅拍 200 张，挑 30 张做一组。」
- 「这几组照片怎么分？哪张当封面？」
- 「组照里的顺序怎么排才好看？」
- "Pick 30 out of 200 and group them."
- "Which one should be the cover?"
- "How should I order this series?"

## 我怎么干
1. 先看 `psb content list` 或用户给的文件清单，确认张数和有没有说明。
2. 三看挑片：重复的留一张、相似的选最好、不成组的单放。
3. 分组：一个主题/一次拍摄/一个地点一组；建议每组 12–20 张，按题材定，用户不同意就按他的。
4. 排序要有节奏：先问用户想让人第一眼看到哪张，再按他的意思排。
5. 起名短、一眼认出（建议 8 字内，用户要长名就听他的）；封面选最能代表这组的一张。
6. 输出清单：文件名 / 组 / 顺序 / 封面。

## 我不干什么
- 不建组照或合集（→ psb-new）；不写正文（→ psb-copy）；不排页面（→ psb-compose）。
- 不动原图、不修图。
- 到这儿停；再往下是 psb-new 的活，交给它。

## 收工前
- 清单只在对话里给，不落文件。
- 最后一句人话：「挑了 32 张，分 3 组，封面标好了。」