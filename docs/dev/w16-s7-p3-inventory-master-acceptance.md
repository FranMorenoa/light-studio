---
title: W16 S7 P3 盘点主对话独立验收记录
summary: 独立复核六项返修、静态测试计数、继承完整性与保护资产，通过的范围仅为 P3 事实盘点；下一切片修复 G02 残余保存路径，S7 与生产仍未放行
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-compatibility-inventory-plan.md
  - docs/dev/w16-s7-p3-compatibility-matrix.json
  - docs/dev/w16-s7-p3-compatibility-inventory-evidence.md
  - docs/dev/w16-s7-p3-compatibility-inventory-handoff.md
  - docs/records/2026-11-08-w16-s7-p3-compatibility-inventory-工作树手记.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
---

# W16 S7 P3 盘点主对话独立验收记录

## 1. 范围与结论

2026-11-09，主对话读取实际文件与代码、独立复算矩阵和继承文件、运行文档门禁。P3「v1 兼容与显式升级」事实盘点及六项文档返修通过独立验收；不代表所盘点的产品实现已经符合全部政策。

源树：E:/project/code/Photography/w16-s7-p3-compatibility-inventory；分支 feat/w16-s7-p3-compatibility-inventory；HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0。交卷时实测 1,109 项 = 119 modified + 990 untracked，无暂存改动或工作树协调锁。本验收记录新增一个文件，ROADMAP 与索引验收同步不新增其路径；管理收尾后应为 1,110 项 = 119 modified + 991 untracked。

## 2. 独立复核

| 项目 | 结果与边界 |
| --- | --- |
| G02 原论断 | 合法 v1 页含必填 modules；合并 layout 后仍保留该字段，PageV2Schema.strict 拒收并在写盘前返回。原转换成功论断已撤回，此为静态推导。 |
| G02 残余 | v1 项目里预先存在的 v2 页仍可保存，且跳过 block 草稿校验；代码与 save.test.ts 既有断言一致，本次未运行该测试。 |
| G09 | v1 项目读取用 PageSchema，纯 v2 页被跳过并记问题；v2 项目逐页分派，可接纳合法 v1 页。项目可打开不等于所有页面可显示；迁移 mixed-version 仍映射为 env。 |
| 政策 | D-227 与 data-model §11.3 已定 v1 只读；G01/G02 是实现偏差。Q02 撤销，真正未决为 Q01、Q03～Q08。 |
| 测试计数 | 11 份文件静态复算一致；save/import/resolve-blocks 为 19/16/17 个声明，后者包含 3 组 it.each，展开共 22 例。声明数不是本次通过数。 |
| 矩阵 | 24 个唯一入口、8 类 legacy 面、11 份测试文件、14 项缺口、7 项未决；缺口引用无悬空，提取出的普通文件引用均存在。 |
| 摘要 | 项目文档保存按当前 kind 分派；页面保存按合并后的 layout 分派，正文、交接与路线图已分开表述。 |
| 继承 | 对来源 copychain-verification 树 1,104 项逐文件比较，无缺失；仅 docs/ROADMAP.md、docs/README.md 有预期变化，额外恰为五份盘点文档。 |

独立引用提取器得到 324 个路径 token、90 个唯一文件或 glob 引用；不与执行线程不同口径的 247 条相加，也不将路径 token 数解释为测试数。

## 3. 实测与保护面

| 检查 | 结果 |
| --- | --- |
| pnpm docs:check | EXIT 0，规则 1～10 全绿。 |
| git diff --check | EXIT 0，无空白错误。 |
| 矩阵、声明与继承复算 | EXIT 0，failures 为 []。 |
| 四棵保护树 | 693 文件、6,678,906 字节；与来源逐文件比较 missing/extra/changed 均 0。 |
| 保护聚合 SHA-256 | e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。 |
| pnpm-lock.yaml | b0433ec6dfeebff5ef2a43bbc7dcc7f8c19b966617daf365603afd00a195f3ad。 |
| package.json | 930155f13ca1494005640b182f0931e1ca20246e75032342d116f191a3ae481b。 |
| family.json | cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6。 |
| 生产 registry | black-gold 为 quarantined、license unknown、0 blocks / 0 compositions / 0 fonts。 |

本次主对话未安装依赖，未运行产品单测、E2E、视觉、桌面或性能命令；未修改产品代码、测试、冻结规格、ADR、依赖或资产。未使用子代理，也未新建执行对话。管理收尾首次补丁工具调用因 Windows 批处理未完整传递多行参数失败，文件未写入；改用同一 apply_patch 后端的直接参数调用重试，不将首次失败写成没有失败。

## 4. 下一切片与边界

下一切片为「P3 页面保存版本防护」，目标 E:/project/code/Photography/w16-s7-p3-page-version-guard，分支 feat/w16-s7-p3-page-version-guard。主对话核路径与分支冲突，从同一 HEAD 创建工作树、逐文件带入管理收尾后的完整未提交交付，再核验继承与摘要；创建结果以仓外 bootstrap 回执为准。

目标只限 G02 残余：v1 项目内既有 v2 页面不得继续通过 Studio 保存；失败不改变项目文件、页面字节或保存历史。复用已有失败信封，不新增诊断 code，不隐式迁移或改写混合项目。合法 v1 页加 layout 被 schema 拒绝的边界须有确定性测试；真实 v2 项目的有效保存与 block 校验须保留。

G01 其余 v1 写入口仍未收口，不能因此切片标成整项目只读。G09 的读取接纳与 Q08 修复策略留在后续；Q01、Q03～Q08 不由此切片裁决。P4 来源、许可、字体/字形、人工视觉、生产准入缺口不变；B-02 未判。工作树准备与提示词输出由主对话完成，用户手动创建执行对话。

## 5. 管理增量回滚

仅撤管理收尾时，删除本验收记录，反向 ROADMAP 本次验收状态与后续切片句，机械重建 docs/README.md。仓外保留管理前 1,109 项逐文件 SHA 与两份文档前像；先校验终态，再只撤本次增量。不使用 reset、clean、checkout、restore 或 HEAD 整文件覆盖，不改动盘点与返修成果。

**本次只验收 P3 事实盘点。S7 未整体完成，W16 未终验，生产未放行。**
