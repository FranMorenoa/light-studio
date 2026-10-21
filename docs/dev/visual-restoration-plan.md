# 视觉还原规划清单（讨论稿）

> 状态：**讨论中**。本文件是「视觉还原设计」议题的讨论稿与最终交付物；讨论定稿后合入 `main`。
> 本工作树（`E:\project\code\Photography\visual-planning`，分支 `docs/visual-planning`）只允许写 `docs/`，不写代码、不碰其他分支。

## 0. 议题与输入

- 议题：界面布局、组件系统、交互设计、在线网站快速搭建与托管系统的竞品分析（重点）。
- 现状输入：`docs/records/2026-10-20-gap-review.md`（§1 / §2.2 / §4）、`docs/ROADMAP.md` §2 / §4.4。
- 设计基准：原型 v06（`E:\project\code\lnsylight-planning\prototypes\photography-site-builder`）。
- 竞品库：`E:\project\code\Photography website product\competitor-clones`（先读 `README.md` 台账）。
- 视觉约束 C-11：衬线标题 + 无衬线工具文字、低装饰密度、照片保留原色；黑金只是原型候选。

## 1. 诊断：现状 vs 原型 v06（待填）

| 路由 / 页面 | 现状 | 原型 v06 | 差距等级 | 备注 |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

## 2. 视觉方向（待拍板）

- 方案 A：沿用原型 v06 黑金。
- 方案 B：备选方向（待讨论）。

## 3. 布局规范（待填）

## 4. 组件系统规划（待填）

- 现有：`packages/ui-kit` 17 组件、`ui-tokens` token 层；样式仅 `styles.ts` 65 行 + `ui-kit.css` 392 行，约 80 处内联 style。
- 待填：新增 / 重构 / 废弃清单、token 扩展、内联 style 消除路径。

## 5. 交互设计清单（待填）

- 主链路：编辑 → 保存 → 预览 → 发布；含焦点恢复、拖拽、悬停/选中、状态反馈、换模板衔接。

## 6. 竞品对照结论（重点，待填）

- 对象：在线网站快速搭建与托管系统（Cargo / Format / Adobe Portfolio / Squarespace / Wix / Framer / SmugMug / Zenfolio / Pixpa，桌面 CMS 参照 Publii）。
- 维度：信息架构与编辑器布局、模板呈现与实时切换、导入与 5 分钟建站流、图片网格与灯箱、EXIF/About/SEO 呈现、发布与托管出口（含国内可达性）。
- 结论分三类：借鉴 / 不借鉴 / 我们差异化。

## 7. 实施切片（待填）

> 每片写清：改哪些文件/包、验收标准（含视觉回归基线）、风险。

## 8. 待拍板项汇总（待填）

## 9. 讨论记录

- 2026-10-21：工作树与骨架建立，议题启动。
