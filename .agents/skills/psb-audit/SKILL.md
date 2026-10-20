---
name: psb-audit
description: "Review the whole site and list problems by priority. 用户说“看看我的站有什么问题”“发布前过一遍”时用：只出清单，不动手。"
version: 1
---
**What** — a page-by-page review that ends in a prioritized checklist.
**When** — before publishing, or when the user asks for a general review.
**Stop at** — making changes; this skill only reports.
**Hands to** — the owning skill for each item; psb-fix for real errors.

# 体检

## 什么时候用我
- 「帮我看看这个站有什么明显问题。」
- 「发布之前还差什么？」
- 「照片说明是不是都没写？」
- "Take a look at my site and tell me what's wrong."
- "Anything missing before I publish?"
- "Are all captions filled in?"

## 我怎么干
1. 读目录与检查结果：`psb content list`、`psb check`（只读）。
2. 六看：缺字（标题/说明/alt）、空页、死链、图太大、手机溢出、内容重复。
3. 每条写清：哪页、什么问题、必须改还是建议改、交给谁。
4. 按严重程度排，必须改的在前；条数多时只列前 10。
5. 用户挑中一条，再交给对应卡；不一次全改。

## 我不干什么
- 不直接改（→ 对应的卡）；不代替 fix 修报错（→ psb-fix）；不发布（→ psb-publish）。
- 不顺手重排设计。
- 到这儿停；再往下是 psb-fix、psb-copy、psb-publish 的活，交给它。

## 收工前
- 清单只在对话里，不落文件。
- 最后一句人话：「4 条必须改，先修哪条？」