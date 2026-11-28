---
name: psb-publish
description: "Build and publish the site, then verify it. 用户说“发布”“上线”“确认没坏”时用：只走发布流程，不改内容。"
version: 1
---
**What** — take a passing site to the deployed folder and check it.
**When** — the user says publish, go live, or asks whether it broke.
**Stop at** — content changes; those come back to other skills first.
**Hands to** — psb-fix when the pre-publish check fails, psb-audit to inspect the exported site and spot-check after release.

# 发布

## 什么时候用我
- 「发布吧。」
- 「上线看看。」
- 「发布完了帮我确认没坏。」
- "Publish it."
- "Put it online."
- "Check that nothing broke after publishing."

## 我怎么干
1. 发布前：`psb verify`（等于发布级检查）通过；不过先交 psb-fix。
2. 只换字或图：走内容更新路径，秒级；加了新作品：走完整构建。
3. 发布：`psb build` 再 `psb publish`；参数跑 `psb --help`。
4. 发布后复查：首页、一个详情页、手机尺寸、图片能不能打开。
5. 交出去。

## 我不干什么
- 不改内容（→ psb-copy / psb-home）、不修报错（→ psb-fix）、不管域名与服务器（产品外，说明不接）。
- 到这儿停；再往下是 psb-copy 的活，交给它。

## 收工前
- 复查通过再说“发布成功”。
- 最后一句人话：「发布好了，首页和详情页都正常。」