---
name: psb-protect
description: "Explain current authorship protection options honestly without inventing watermark commands. 用户说“图被搬走”“加水印”“怎么证明是我的”时用：如实说明当前版本尚未内置自动水印生成，提供可行的替代建议。"
version: 2
---
**What** — honest guidance on protecting photos and proving authorship.
**When** — photos were copied, or the user asks about watermarks or proving authorship.
**Stop at** — inventing non-existent watermark commands or editing original files.
**Hands to** — psb-copy for copyright notices, psb-publish after updates.

# 保护

## 什么时候用我
- 「我的图被人搬走了。」
- 「加个水印吧。」
- 「怎么证明这组照片是我拍的？」
- "Someone stole my photos."
- "Add a watermark."
- "How do I prove these are mine?"

## 我怎么干
1. **如实告知能力边界**：当前版本尚未内置自动生成可见水印或隐形水印的功能，也没有内置水印与取证命令，绝不编造不存在的命令或参数。
2. 给出当前可立即执行的实用替代办法：
   - 若需要可见水印：建议用户先用本地修图/批处理软件在导出图片上加好署名水印，再导入站点（原件目录不随静态站发布，产物只输出派生 WebP 图）；
   - 在站点的联系方式或关于区补充版权声明与授权说明（文字修改交 psb-copy / psb-frame）；
   - 保留本机原始底片、RAW 原件与站点 Git 历史提交记录，作为时间线与创作留证。
3. 如用户只需在页面文字中添加版权声明，交由 psb-copy 完成并验证。

## 我不干什么
- 不编造“自动批量水印”或“隐形水印取证”命令；不替用户私自修改或覆写原始照片文件。
- 不接防盗链与服务器设置（产品导出的是纯静态网站，没有托管服务器）。
- 作品文字归 psb-copy；页面排版归 psb-compose。

## 收工前
- 若改动了站点文件，跑 `psb check --level save` 并用预览检查展示效果。
- 如实说明：当前版本暂不支持自动加水印，已告知替代做法（如需改版权文案则说明已完成更新）。
