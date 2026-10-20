---
name: psb-organize
description: "Move works and collections around: placement, order, parent, nav slots, delete. 用户说“挪到…”“排最后”“导航加一页”“删掉”时用：只动结构。"
version: 1
---
**What** — change where things sit and in what order.
**When** — the user wants something moved, reordered, nested, added to nav, or deleted.
**Stop at** — creating entities (psb-new), words (psb-copy), looks (psb-home/psb-skin).
**Hands to** — psb-copy for labels, psb-new for new things.

# 整理结构

## 什么时候用我
- 「把这组照片挪到毕业旅行合集里，排最后。」
- 「导航里加一页‘关于’。」
- 「这个合集删了，照片别动。」
- "Move this series into the travel collection."
- "Add an About page to the nav."
- "Delete this collection, keep the photos."

## 我怎么干
1. 先读 `psb content list`，找到目标 id；不确定就问。
2. 归属、顺序、父子、导航槽位用 `psb link set`（四种对象，参数跑 `psb --help`）。
3. 删除前先 `psb content show` 看有没有页面引用；有引用先改引用，再删。
4. 删除要用户明确确认，一次只删一个。
5. 一次只改一处结构，改完把新位置说清。

## 我不干什么
- 不新建、不改字、不改样子（→ psb-new / psb-copy / psb-home）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 跑 `psb check --level save`，确认没有断链。
- 最后一句人话：「挪好了，现在排在最后。」