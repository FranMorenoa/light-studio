---
name: psb-copy
description: "Write or edit every word printed on the site. 用户说“标题改短”“帮我写介绍”“加图片说明”时用：只改字，不动结构和样子。"
version: 1
---
**What** — every word that appears on the site.
**When** — the user wants a title, intro, caption, alt, collection name or nav label changed.
**Stop at** — structure, modules and looks; those are other skills.
**Hands to** — psb-home/psb-compose when the words need a new place.

# 写文案

## 什么时候用我
- 「标题太长了，改短点。」
- 「帮我给这组照片写段介绍。」
- 「图片说明都没写，补一下。」
- "Shorten this title."
- "Write an intro for this series."
- "Add captions to these photos."

## 我怎么干
1. 找到字所在的文件：作品、页面、合集或导航。
2. 只改文字字段，其余内容不动；一次只改一处。
3. 改完跑 `psb check --level save`（只读，不取锁、不写盘）。
4. 不编事实：拍摄者、地点、参数、日期照实；不知道就问。
5. 语气听用户的：他给样例就照着写。

## 我不干什么
- 不动结构（→ psb-new / psb-organize）、不排模块（→ psb-compose）、不改配色（→ psb-skin）。
- 导航放哪些页归 organize，导航放哪儿和长什么样归 frame；我只改字。
- 到这儿停；再往下是 psb-home 或 psb-compose 的活，交给它。

## 收工前
- 跑一遍保存级检查；把改动过的句子念给用户听。
- 最后一句人话：「标题从 12 字改到 6 字。」