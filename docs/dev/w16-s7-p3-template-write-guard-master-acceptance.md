---
title: W16 S7 P3 模板两写入口主对话独立验收
summary: 模板W01/W02及R1-R3与F1返修通过独立验收，G01仍开放，下一片为CLI七个写动作
status: accepted
date: 2026-11-12
---

# W16 S7 P3 模板两写入口主对话独立验收

## 1. 结论与范围

模板 W01/W02 防护及 R1/R2/R3、F1 文档返修通过主对话独立验收。本结论仅收口两个模板源文件写入口，不宣布 G01、S7、W16 完成或生产放行；CLI W03/W04 仍为既定 v1 只读政策的实现偏差，下一片收口，不重裁政策。Q03、P-A、G09/Q08、Q01 兼容窗口与退场均保持原归属。

工作树：E:/project/code/Photography/w16-s7-p3-template-write-guard；分支 feat/w16-s7-p3-template-write-guard；HEAD ef29e08581c124ae2ff48f40c2bfced289c624a0，全部未提交。主对话未修改产品、测试或矩阵，仅本验收记录、路线图、交接及机械索引属于管理写域。

## 2. 独立验证

本轮证据根目录：C:/Users/fzp/AppData/Local/Temp/wtg-f1-acceptance-20261112/。原执行日志与此前验收证据不覆盖。

| 项目 | 主对话观察 | 证据 |
| --- | --- | --- |
| 全量门禁 | EXIT 0，214 文件，3127 passed + 1 skipped | pnpm-check.log、gate-exits.json |
| 索引、文档、差异 | 串行复跑均 EXIT 0 | docs-index.log、docs-check.log、diff-check.log |
| F1 原日志逐项映射 | 16 个 FAIL 标题与映射完全一致；实际首次失败互斥为 11 直接缺门、1 夹具、4 断言缺陷 | acceptance-result-before-management.json；原 red-original.log |
| 执行 r3 补丁 | 真树逆向预检 EXIT 0；独立普通副本逆向恢复四前像、移除六新增，正向重放 1947 文件逐字节一致 | rollback-independent-r3.json |
| 管理写入前完整视图 | 1947 文件路径、bytes、SHA 零漂移；状态原字节指纹保持 | source-before-acceptance.json、source-before-status.z |
| 冻结产品和测试 | template.ts、守卫、算法、原 template 测试四个 SHA 均保持 | acceptance-result-before-management.json |

此前独立复验已经实跑三文件 41（24 守卫 + 9 受控算法 + 8 原文件）、server 39 文件 387，以及终态同源隔离红绿；本轮 F1 不冒称重新跑了定向、目录或红态。全量包含现有测试，记录为本轮实跑。管理定稿门禁另名 management-*，与上表执行终态复验分开。

## 3. 事实与证据边界

首跑 red-original.log 的互斥 FAIL 序号为：直接缺门 1、2、3、4、5、6、7、10、11、12、14；夹具失败 8；断言缺陷 9、13、15、16。第 8 例先因当前模板被删而锁外返回无 path 的 invalid-state，未到版本门；第 15 例首先失败在 internal/schema 信封期望，后续目标已存在是另一继承后果，不加入首次失败互斥统计。16 = 11 + 1 + 4；旧重叠式已废弃。历史日志、历史测试源与终态隔离补证分开。

终态同源隔离红绿为产品真实前像下 13 failed / 20 passed（12 缺门真红 + 1 继承后果），当前产品下 33 passed；依赖链接落在隔离副本内。此证据延用上一轮独立核实结果，本轮只核对冻结源未变。

合法 v2 与未来版本的真实模板 HTTP 请求在锁外旧 readProject 返回 ok:false 后回 schema；坏 JSON 抛错经 HTTP 入口回 internal/stage=http。HTTP 守卫证明锁外拒绝面，锁层 supported=1 只是静态调用链依据。不得写成真实 v2 已到锁层或真实 v2 模板写开放。

受控 swap 的旧 writeProject 落 v1 形状精确断言保留，仅记录受控旧算法，不批准 v2 降版政策。不同目标连续换版的新鲜读取与 HTTP 同一 saved 请求三相链分开。OS 读盘故障和并发竞态时序未实跑。

## 4. 继承与保护面

管理写入前状态：1182 项，61807 B，SHA-256 4e812a1071ba9ee6e5c30bff747f42c0981af07b7404963ae4b86fad89c81079。F1 相对上一复验只改 plan、evidence、手记和 ROADMAP 四文档，产品及全部测试冻结；本轮门禁后对 1947 文件再次核验零漂移。

四树 design-exports、block-drafts、block-adapted、style-families 共 693 文件 / 6,678,906 B，按完整相对路径原字符串排序拼各 SHA 再 SHA，聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。六锚点及 black-gold quarantined / license unknown / 0 blocks / 0 compositions / 0 fonts 保持。根部无开发协调锁，不创建、等待、续期或释放此类锁。

## 5. 管理终态与回滚

独立实算执行 rollback-r3.patch：170545 B，SHA-256 ffd83df80109e00f81f80ec6106d2273d9c2ed4584ac777f2e60944fd214515c，以完整实算值和回执为准。该补丁只保证恢复管理写入前的执行终态；管理写入改变文档后，不再把它声明为当前整树的直接回滚保证。

管理终态另封两套互斥选择：rollback-management-only.patch 仅撤本轮管理写入；rollback-template-with-management.patch 撤完整模板片含返修及管理。两者从同一终态出发，不串用。真实树预检、独立普通副本实际逆向/正向、SHA、字节、时间与终态清单落在本轮证据目录 management-rollback-receipt.json。仓内不嵌自身 SHA；封存后改动必须重新封存。

接受终态的完整文件清单和状态分别为 accepted-source-manifest.json、accepted-source-status.z；后续树必须逐文件继承，不能仅从 HEAD 或 tracked diff 开工。

## 6. 下一片

下一工作树固定 E:/project/code/Photography/w16-s7-p3-cli-write-guard，分支 feat/w16-s7-p3-cli-write-guard，继承当前未提交成果。范围 W03 content 六写动作十一子分支与 W04 link set 四 mode；先核真实版本、锁、读盘及 Git 边界，再在锁内保护实际源写，不改只读命令、session、发布、构建、导出或 Q03 权限。

新树路径、分支、HEAD、完整继承视图和无协调锁由主对话实测后写入仓外交接回执。用户手动新开执行聊天，主对话不新建或派生聊天，不代做下一片产品实现。不提交、合并、推送，不运行 E2E、桌面、视觉、打包、性能或生成任务。
