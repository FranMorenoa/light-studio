---
name: psb-new
description: "Create the skeleton: works, series and collections. 用户说“把这些照片做成组照”“建个合集”“初始化项目”时用：只造骨架，不起名不写字。"
version: 1
---
**What** — create entries: the project, works, series, collections.
**When** — the user asks to add a work, series or collection.
**Stop at** — names, text and layout; those belong to psb-copy.
**Hands to** — psb-copy (names and text), psb-organize (placement).

# 建骨架

## 什么时候用我
- 「把这组照片建成一个组照。」
- 「新建一个合集，叫毕业旅行。」
- 「先把项目建起来。」
- "Make a series out of these photos."
- "Create a new collection for the trip."
- "Set up the project."

## 我怎么干
1. 先读 `psb content list`，确认素材 id 和现有结构。
2. 建组照用 `psb content work create`，建合集用 `psb content collection create`；参数跑 `psb --help`。
3. 一次只建一个实体；建完立刻提醒用户定名，占位名不算内容。
4. 需要封面或成员关系时用 `psb link set`，不手改文件。
5. 交出去。

## 我不干什么
- 不起名、不写介绍、不排页面（→ psb-copy / psb-compose）。
- 不建“归属关系”（→ psb-organize）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 跑 `psb check --level save`，确认没有新增报错。
- 最后一句人话：「骨架建好了，先给它起个名。」