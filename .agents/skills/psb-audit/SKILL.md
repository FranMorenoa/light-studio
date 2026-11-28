---
name: psb-audit
description: "Three-phase site testing and acceptance: daily changes, exported-site check, and post-launch spot check. 用户说“看看我的站有什么问题”“发布前过一遍”“改完验收一下”“上线后复查”时用：默认只出清单，授权后才修。"
version: 2
---
**What** — a three-phase acceptance workflow that ends in a prioritized, evidence-backed checklist.
**When** — after any change, before publishing, on the exported artefacts, and after the owner deploys.
**Stop at** — changes without explicit authorisation; the default output is a checklist, not edits.
**Hands to** — the owning card for each item; psb-fix for authorised error fixes; psb-publish for release.

# 体检与验收

## 什么时候用我

- 「帮我看看这个站有什么明显问题。」「发布之前还差什么？」
- 「我改了首页文字／图片／导航，帮我验一遍。」
- 「检查导出的成品网站，别只看预览。」「上线后帮我抽查看看。」
- "Anything missing before I publish?" "Check the exported site." "Spot-check the live site."

## 总规矩（三段共用）

1. 先读 `psb-site` 总规矩；按里面的会话与锁纪律开工。
2. **记录所测版本**：项目 Git 提交号（有就记）、`psb --version` 输出、所测页面地址、语言、设备视口、执行时间与结果。证据放对话里，注明路径与截图位置；不把结论当版本。
3. **按改动选测**：只跑与本次影响相关的项，不因为"顺手"扩大范围；范围算不清时升到第二段全量验收。
4. **如实写未执行项**：环境、工具、权限或网络缺什么就写清楚「没跑 + 为什么」，跳过不算通过。
5. 默认只出清单。用户明确授权「修」时，才交给 `psb-fix` 就地修，改完重测命中的路径并回写证据。

## 第一段 · 日常改动（改完当下）

按本次影响选面：

- **改了文字**：`psb check --level save`；逐页看标题、简介、说明、alt 是否空或有错字。
- **改了图片/素材**：`psb check --level relation`；看引用是否还在、图片是否加载、尺寸是否离谱。
- **改了导航/页面关系**：`psb check --level relation`；点一遍相关导航与目录，确认没有 404。
- **改了页面交互**：在浏览器里实际打开相关页面，键盘走一遍 Tab/Enter/Esc，点关键按钮。
- **改了界面/排版**：桌面和手机两种尺寸都打开；查横向溢出、文字裁切、按钮遮挡、弹层关不掉。
- **改了板块/版式**：`psb check --level source`；只认当前风格族已声明的板块与参数。

收尾：能改的按严重程度排序，写清「哪页、什么问题、必须改还是建议改、交给谁」；必须改的在前，条数多时只列前 10。

## 第二段 · 导出验收（发布前）

1. 跑发布级检查 `psb verify`；不过先交 `psb-fix`。
2. 在发布面板点「检查导出网站」：它检查的是会进 ZIP 的正式产物，不是预览。读报告里的产物目录、构建号、页面清单，以及每页每个目标的问题。
3. 用浏览器打开**实际成品**（把正式 `dist/<locale>/` 当静态站本地打开），抽测首页、一个作品详情页、本次受影响的页面；点链接、看图片、看按钮。
4. 按站点已有功能选测：多语言逐语言入口、地图、影片、懒加载与首屏表现；没有的功能如实写「本站没有，未测」，不补造结论。
5. 没有正式产物或检查说产物过期时，明确告诉站长：先重新构建正式产物，再重跑本节；不要拿预览冒充成品。

## 第三段 · 上线后复查（只读）

1. 站长给出正式网址后才做；本段**只读**，不部署、不改线上文件。
2. 按改动范围抽验公开页面、图片和关键交互；首页、作品详情、受影响页各看一遍。
3. CDN、缓存、站点地图、响应头按站点**实际配置**选测：配置里没有的就写「未配置，未测」。
4. 部署、回滚、线上切换一律由站长负责；本卡只报告看到的事实与证据。

## 我不干什么

- 不默认改文件；没有授权就停在清单（→ 对应任务卡）。
- 不代替 `psb-fix` 猜着修报错；授权后一次修一处、修完重测。
- 不发布、不部署、不碰域名与服务器（→ `psb-publish`，线上由站长操作）。
- 不把跳过、缺工具、没权限当成通过。

## 收工前

- 每段结论都带：版本、页面、设备、结果、证据路径，以及未执行项清单。
- 最后一句人话：「N 条必须改，先修哪条？／导出成品检查过了，首页和详情页都正常。」
