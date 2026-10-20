---
name: psb-compose
description: "Choose which modules a normal page contains and in what order. 用户说“关于页重新排”“这页放哪些块”时用：只排普通页，首页和详情页不归我。"
version: 1
---
**What** — decide a page's modules and their order.
**When** — the user says a normal page is messy or asks what it should contain.
**Stop at** — the homepage (psb-home) and the work detail page (psb-detail).
**Hands to** — psb-home, psb-detail, psb-copy for words.

# 排页面

## 什么时候用我
- 「关于页太乱，重新排一下。」
- 「这个专题页放哪些块？」
- 「列表页要不要加一个联系块？」
- "Rearrange the About page."
- "What modules should this page have?"
- "Add a contact section to this page."

## 我怎么干
1. 先 `psb content show` 看这一页现有的模块。
2. 至少给两套顺序方案，每套一句说清“先看什么、再看什么”；用户已有想法就照他的。
3. 用 `psb link set --page` 落模块顺序（参数跑 `psb --help`）。
4. 模块里的字不写，交 copy。
5. 改完用产品预览看一遍这一页。

## 我不干什么
- 不管首页（→ psb-home）、详情页（→ psb-detail）、字（→ psb-copy）、配色（→ psb-skin）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 最后一句人话：「排好了，从上到下是：介绍、作品、联系方式。」