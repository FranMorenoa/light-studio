---
title: ADR-0002 冻结前七条拍板：发布阻塞语义、第五个 scope、模板脚本沙箱
summary: 把 G-03/G-04/G-05 最后 7 条待确认的结论固化为跨文件决策，并把三份规格从草案转为冻结
status: accepted
date: 2026-10-18
deciders: 站长
sources:
  - docs/specs/diagnostics.md
  - docs/specs/checks.md
  - docs/specs/template-contract.md
  - docs/specs/build-output.md
---

# ADR-0002 冻结前七条拍板：发布阻塞语义、第五个 scope、模板脚本沙箱

## 1. 背景

`docs/specs/` 里有六份规格。前三份（G-01 数据模型 / G-02 目录契约 / G-08 产物契约）已于 2026-10-18 冻结。后三份（G-03 诊断 code 表 / G-04 检查规则 / G-05 模板契约）写完时留下 20 条待确认，其中 13 条是技术默认值，正文已写定；剩下 7 条会改变产品行为，留给站长拍板。

这 7 条不拍板，三份规格只能停在 `draft`，而 `draft` 的规格不能拿来开仓库——实现者会按自己的理解填空，事后靠 ADR 追认，等于没有契约。

## 2. 决定

站长于 2026-10-18 对 7 条逐一拍板，编号沿用各文件的待确认识别符。

| 编号 | 问题 | 决定 |
| --- | --- | --- |
| T-Q01 | 首版是否允许模板携带 `renderer.mjs` | **允许**。必须跑在受控沙箱里（能力白名单、5 秒超时、逃逸检测），细节见 `template-contract.md` §12。五套内置预设仍然全部是纯声明式，模板作者可以不用脚本 |
| C-Q02 | 原图字节没有任何 scope 覆盖，只换原图时产物会误判 `fresh` | **引入第五个 scope `assets`**，覆盖 `assets/originals/**` 与 `assets/public/**`。`build-output.md` §4.3 的 scope 从四个变五个 |
| C-Q01 | 一图组照「曾经公开过」时，发布级怎么拦 | **新增一个 code 也不改 severity**：保存级保持 `warning`；发布级把同一条结论升级成阻塞，并在结论里带 `reason: 'previously-published'`。同一个判定、两个级别的结论 |
| C-Q03 | 导航项在某语言下没有地址，没有对应的诊断 | **新增 `page.nav_missing_translation`（warning）**，进 `diagnostics.md` 的 `page` 段 |
| C-Q04 | 是否每次都为原图算哈希 | **双档**：保存级只比 `size` + `mtime`，不符才重算；发布级对实际进产物的原图强制全量哈希一次 |
| C-Q05 | 升级程序后满屏「结论已过期」 | **保留「一律 stale」**（`build-output.md` §5），但界面必须把「过期」和「失败」画成两种东西：过期用中性色 + 「升级后需重查」，失败才用红 |
| T-Q05 | 换模板遇到 `accepts` 不兼容，是否提供「降级为纯文本」 | **不提供**。拒绝换版式并列出受影响页面，让用户先调整模块 |

## 3. 后果

### 3.1 立刻发生的改动

- `diagnostics.md`：code 45 → **46**（新增 `page.nav_missing_translation`）；§10 待确认表改为「已关闭」；转 `frozen`。
- `checks.md`：CHK-06 改成双档哈希；CHK-12 的 scope 集合改为五个；§9 待确认表改为「已关闭」；转 `frozen`。
- `template-contract.md`：T-Q01 从「不允许」改为「允许 + 沙箱」；T-Q09 从「允许发布 + 留档」改为「硬阻塞」；§12 的措辞从「第二阶段开放」改为「首版即开放」；转 `frozen`。
- `build-output.md`：§4.3 追加 `assets` scope 与算法规格（该文件已冻结，本次按 ADR 追加，不改既有条目）。

### 3.2 对实现的影响

1. **发布阻塞的语义变严了**：未映射模块不再能「带残缺上线」。这条会在第一次真实发布时被用户感知到，必须在 Studio 的发布前界面上把「哪些页面被挡住、挡在哪」列全，否则用户只会觉得「发布按钮坏了」。
2. **`assets` scope 让增量判断第一次覆盖图片**。代价是每次比较要看 `assets.json` 的 `(path, sha256)` 与实际 `(size, mtime)`；发布级那一次全量哈希是唯一会明显变慢的步骤，已限定为「实际进产物的原图」，不是整个 `originals/`。
3. **模板脚本沙箱进首版范围**。这是本 ADR 唯一显著增加工作量的决定（能力白名单、超时、逃逸检测三件事都必须有测试），换来的是模板作者不必为了一个轮播图去改产品源码。

### 3.3 被取代的表述

- `diagnostics.md` §6.5 `page` 段原有 4 条 code，现为 5 条；引用「page 段 4 条」的旧表述以本文为准。
- `ARCHITECTURE.md` §11.6 与 `build-output.md` §4.3 里「四个 scope」的说法一律按五个读。
- `template-contract.md` 旧版把 `renderer.mjs` 标为「首版不开放」，该说法自本 ADR 起失效。

## 4. 验证

1. 三份文件头部 `status: frozen`，且正文里不再出现「待确认」小节（改为「已关闭的待决项」）。
2. `grep -c "page.nav_missing_translation" docs/specs/diagnostics.md` ≥ 1，且 `§6.5` 表格行数从 4 变 5。
3. `grep -n "assets" docs/specs/build-output.md` 能在 §4.3 找到第五个 scope 的定义与算法。
4. `docs/specs/README.md` 的状态表与 ADR 表同时列出本 ADR。

## 5. 未决

以下三件不在本 ADR 范围内，仍按原计划推进：

- G-06 Skill 命令集（依赖 G-02 + G-03 的退出码约定）。
- G-07 包接口签名（是 G-01/G-02/G-08 的投影，等三份冻结后才能写）。
- 沙箱的具体技术选型（`isolated-vm` / 子进程 / 其他）——属实现决策，写在 G-07 之后。
