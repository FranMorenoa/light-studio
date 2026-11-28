---
name: psb-compose
description: "Arrange approved blocks and portable compositions in one page draft. 用户说“关于页重新排”“这页放哪些块”时用：只排普通页，首页和详情页不归我。"
version: 2
---
**What** — decide a page's blocks, bindings and order.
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
1. 先 `psb content show` 看项目版本与页面；v1 只读兼容，在 Studio「板块与风格」查看显式升级计划，不自行迁移。
2. 至少给两套顺序方案，每套一句说清“先看什么、再看什么”；用户已有想法就照他的。
3. v2 在 Studio 同一页面草稿里安装组合或从板块库添加；只选当前风格族与 page kind 允许的正式板块。组合安装后可独立排序、替换、绑定内容；替换保留实例 ID，删除可撤销。
4. 参数按板块声明的 schema；缺图和失效引用定位到对应绑定控件。保存用户组合时绑定转为输入槽，不复制实体 ID 或原图路径。文字交 copy。
5. 保存后等真实构建完成再看预览；即时排序不表示构建完成。CLI 用现有 check/build 检查与构建，不将旧 link set --page --modules 用于 v2。

## 我不干什么
- 不管首页（→ psb-home）、详情页（→ psb-detail）、字（→ psb-copy）、配色（→ psb-skin）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 跑 `psb check --level save`。
- 最后一句人话：「排好了，从上到下是：介绍、作品、联系方式。」
