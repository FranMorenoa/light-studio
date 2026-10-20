---
name: psb-protect
description: "Add visible and invisible watermarks and help prove authorship. 用户说“图被搬走”“加水印”“怎么证明是我的”时用：只做保护，不修图。"
version: 1
---
**What** — watermarks and authorship proof.
**When** — photos were copied, or the user asks how to prove they are the author.
**Stop at** — photo editing and server-side anti-hotlinking.
**Hands to** — psb-publish after the watermark is in place.

# 保护

## 什么时候用我
- 「我的图被人搬走了。」
- 「加个水印吧。」
- 「怎么证明这组照片是我拍的？」
- "Someone stole my photos."
- "Add a watermark."
- "How do I prove these are mine?"

## 我怎么干
1. 先问：要看得见的水印、看不见但能举证的，还是两个都要。
2. 可见水印：加在模板的图片层，位置与浓淡给两档让用户选；不动原图。
3. 隐形水印：按产品的加水印流程跑，命令名以 `psb --help` 为准；不自己写算法。
4. 举证：告诉用户留好原图与发布记录；需要时用产品的取证命令。
5. 交出去。

## 我不干什么
- 不修图、不调色、不裁图；不接防盗链与服务器设置（产品没有服务器）。
- 作品文字归 psb-copy；页面排版归 psb-compose。
- 到这儿停；再往下是 psb-publish 的活，交给它。

## 收工前
- 用预览看一张图，确认水印不挡主体。
- 最后一句人话：「水印加好了，原图没动。」