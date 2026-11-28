---
title: W16 S4 审查态内容声明叠加层
summary: 独立关联 85 个适配成功块的真实内容标记与既有输入数量契约
status: accepted
date: 2026-11-04
---

# ADR-0071：W16 S4 审查态内容声明叠加层

## 背景、授权与原结论

S3 的 85 个适配成功块全部 inputs 为空且未声明数量要求，ADR-0070 的通用接口不能代替具体构图绑定验收。
用户于本执行对话明确回复“授权”，批准 S4-B1 推荐方案：新增独立 review-only 声明，不改继承的任何 S3 资产或证据。
P2-A 仍以 ADR-0069 / D-215 为权威，叠加声明不扩大不足态授权。

## D-219：审查态声明与证据投影

- 新增独立 `@psb/templates/block-review` 子路径；生产 loader、registry 与根 barrel 不接入。
  只消费宿主传入的内存束、原始字节和证据，不读 apps、不执行模板/脚本、不增加依赖。
- `docs/dev/w16-s4-review-content.json` 固定列出 85 项声明。inputs 与 contentRequirements 直接复用
  BlockManifestSchema 的既有形状；不是第二套 Project/Page/Binding。声明只包含审查态契约与摘要关联。
- 每项锁定草稿、原始 HTML/CSS、adaptation.json、适配 HTML/CSS 摘要及身份；核对证据中的 adapted、
  quarantined 和 scriptLoaded=false。身份、字节、标记或契约漂移均失败关闭，沿用已登记的 manifest/resource 诊断。
- 保留原有 `{{item.N.image}}` / `{{item.N.alt}}` 固定索引，以及 `{{#items}}` 中 image/alt/counter/title/index
  循环标记。输出原字符串 UTF-16 偏移映射供 S5 消费，不替换、不渲染。拒绝混用、未知标记、错配循环与稀疏索引。
- 63 个固定索引块：实际槽位数决定 minItems=maxItems，零结果仍走 P2-A 中性空态，低于 min 阻断，超限阻断。
  22 个循环块不从 HTML 示例张数猜测 min/preferred/max，不静默截断。所有声明均不授权 neutral-insufficient。
- detail-preset 通过既有 context/current-work 的 members 字段消费当前作品图片；数量按 members 实际图片计。
  其他页面通过 works/collection 输入消费作品封面。图片、alt 和已有 item.title 由相同解析结果提供；
  计数/索引为顺序派生数据。静态文案与装饰不推断为实体槽。
- 投影强制 review-only，并将声明摘要及核验资源归 templates scope。只能经 resolvePageBlocks 解析，
  不重写草稿 digest，不注册生产族、不发布批次 D。16 个拒收项不接入，不重试、不改锚点。

## 下游影响与回滚

template-contract §16.6 与 packages §4/§5.5 登记独立公开入口；测试对 85 项真实标记逐项校验并覆盖数量、漂移与生产拒绝。
仅新增审查声明及投影，S5 仍负责真实渲染、中性骨架和脚本；来源许可、字体与视觉验收仍独立。
回滚按本阶段逐 hunk 反向修改移除入口与声明，继承资产保留；本轮不提交。
