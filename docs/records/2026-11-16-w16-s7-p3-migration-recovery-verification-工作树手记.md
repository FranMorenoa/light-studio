# 2026-11-16 w16-s7-p3-migration-recovery-verification 工作树手记

本片为 G05/G06/G07「迁移持久化与恢复边界事实核对」文档片，工作树 `w16-s7-p3-migration-recovery-verification`，分支 `feat/w16-s7-p3-migration-recovery-verification`，HEAD `ef29e08`（未提交）。

## 1. 卡点与已试

| # | 卡点 | 已试 | 需谁处理 | 建议 |
| --- | --- | --- | --- | --- |
| 1 | 矩阵首稿有 2 处引用误差（T-G06-04 权威层级用了枚举外取值；T-G06-02 引用行 549-567 实为 547-567） | 校验器干净对照首跑精确抓出；按锚点实核修正 | 无（本片已闭环） | 校验器锚点机制有效，后续矩阵片建议沿用「先核锚点再落稿」 |
| 2 | 校验器自身首版两处缺陷（argv 解析把 `--mode` 当值；同义词集合用了全命中语义致 3 条误报） | 修正后干净对照通过；首败回执 `first-fail-clean-unexpected-errors.json` 与 argv 缺陷输出 `2x-validator---mode.json` 均另名保留 | 无 | 校验器自身也要过一遍自己的负向，别只测矩阵 |
| 3 | plan 初稿用例计数写错（81 → 实数 40） | 按六文件用例名清单实数后修正；复跑实测 40 一致 | 无 | 计数推导必须来自用例名清单，不能心算 |
| 4 | 往返脚本 `fs.rmSync` 删除中文文件名时进程被外部删除保护静默终止（exit 127、零报错、`.git` 未产生；连续两次复现） | 定位到死点后改为「零 fs 删除」结构：沙箱由继承清单驱动构建（只复制 2007 文件），文件增删全部交给 git apply 本身 | 无（仓外脚本已闭环；真树全程未做任何删除） | 仓外脚本的 fs 删除遇中文路径会被外部保护拦截；需要删文件时优先让 git apply/stash 等工具语义完成 |
| 5 | 往返脚本两处自伤：`git()` 返回结果对象致 ls-files 计数恒 1；expectedCurrent 漏指纹致全文件误判 different；逆向 apply 误写两遍 | 三处修正后 forward/reverse 三表全空、真树 reverse-check EXIT 0；缺陷期回执 r3/r4/r5 另名保留 | 无 | 脚本回执校验要在写结果对象前先自检字段存在性 |

以上均已在交付前闭环，不构成遗留阻断。R1–R3 返修（2026-11-16 管理验收退回后执行）：R1 纠正 Git 全称结论（见 §2.1 与矩阵 T-G06-01/04/06）；R2 主题校验器重写为「主题→承担条目绑定」（仓外 `scripts/21-repair-validator.cjs`，三删变异逐个精确失败）；R3 移除仓内补丁自身 SHA 与回填式结果、补丁重制为 A/B 互斥双基准——补丁指纹与往返结果只记仓外（`evidence.md` §7 仅方法与位置）。

## 2. 事实核对中发现的记录性结论（不是新待裁决，只提醒归属）

1. **「保存=commit」在 Studio 实现上是未接线目标**：recordSaved 只递增 revision + 抑制 watcher，无 commit；CLI 的命令级记录提交已接线、分三处（init 首提交、content/link 的 commitChanges、build 的 recordInputs 输入侧），但 **R1-followup 收窄**：content/link/publish 对合法 v2 盘面先被版本门拒绝（SUPPORTED_SCHEMA_VERSION=1），迁移后项目上只有 build 的板块分支（isBlockProject→runBlockBuild→block-build.ts:383）可达 recordInputs。这不是本片新立的待决——它与迁移 Git 记录（Q06）的关系已在矩阵 T-G06-06 分列，**裁决归 Q06 原归属**，不要在本归属下顺手接线。
   1a. **add 与 commit 分层（R1-followup 再收窄）**：提交助手只主动 add 点名/输入侧路径（不主动 add migrations 审计）；最终 `git commit --quiet --file -` 无已有暂存隔离（git-service/commands.ts:160-169）——已暂存的审计可能随满足条件的提交链一起进入。上轮「审计不在任何自动提交路径范围内」与「页在 content/ 内就会被一并提交」的表述均已被收窄（见矩阵 T-G06-03/04 与 plan §14）。
2. **G08 修复后 writing 分支语义已变**：三条件裁决取代无条件回滚。旧矩阵若在别处仍写「writing 一律回滚」，属过时描述；本片按令不改旧矩阵，只在本矩阵承接新事实。
3. **第三种编辑当前会被回滚覆盖**（T-G07-08）：这是实现事实，冲突覆盖策略归 Q07 交互设计裁决；任何后续片在裁决前不得把它当作已批准行为引用。
4. **跨机/克隆恢复是证据真空**（T-G05-09 unknown）：`.txn/` 被 gitignore 只在静态层面可读；缩小搬迁场景下中断现场不可随 Git 带走的影响没有实测。补此项需要独立立项（跨机实验），不在任何既有片的写域内。

## 3. 需要拍板的事项（均维持原归属，本片不裁）

- Q05：preimage 位置 + 恢复材料搬迁 + 隐私分级，建议一次 ADR 合并裁决（矩阵 minimalGaps 有替代方案）。
- Q06：迁移完成要不要 Git 记录、由谁何时产生；与「保存=commit」模型的关系。
- Q07：恢复触发方式（当前零产品入口）与冲突时的用户选择语义。

## 4. 仓外材料索引（全部另名，不覆盖旧阶段/管理包）

`C:/Users/fzp/AppData/Local/Temp/w16-migration-recovery-verification-20261116/`
- `scripts/01-site-verify.cjs`（开工核对）、`scripts/20-matrix-validator.cjs`（矩阵校验器）、`scripts/81-build-preimages.cjs`（前像重建）、`scripts/83-patch-roundtrip-v2.cjs`（补丁往返）
- `preimages/01-site-verify.json`、`80-final-verify*.json`（2007/2012 视图、status、保护面、链接、包锁、身份回执）；`preimages/ROADMAP-inherited.md`、`README-inherited.md`（逐 SHA 验证前像）
- `patches/w16-s7-p3-migration-recovery-verification-7files.patch`（最终补丁）
- `logs/01-site-verify.out`、`02-preimage-check.out`、`10-six-files.log`（六文件 40 passed）、`30-write-index.log`/`31-write-index-rerun.log`（官方索引幂等）、`40-prettier-check.log`、`50-pnpm-check.log`、`60-docs-check.log`、`70-diff-check.log`
- `logs/20-validator-clean.json`、`2x-validator-{missing-topic,fake-topic,bad-ref-file,bad-ref-lines}.json`（四负向）
- `logs/first-fail-clean-unexpected-errors.json`、`2x-validator---mode.json`、`80-final-verify.out`/`r2`、`82-roundtrip.out`、`83-roundtrip.out`/`r2`～`r5`、`83-roundtrip.json`（首败与过程回执，均另名保留）

## 5. 回滚与补丁（R3 返修后口径）

两套互斥补丁在 R1/R2 与门禁全部完成后冻结生成，仓内不写补丁自身 SHA/生成时间/最终往返结果：

| 补丁 | 基准 | 语义 |
| --- | --- | --- |
| A 仅撤返修 | 管理 2012 真前像（`preimages-repair/seven-files-preimage.json`） | 逆向作用于返修终态 → 等管理 2012；头数按实际改动 |
| B 撤整片 | 原 2007 真继承视图（`docs/ROADMAP.md`/`docs/README.md` 用开工真前像 546715 B/`e65c7ea0…dd89e`、80113 B/`d24768c4…67a18`，五新增删除） | 逆向作用于返修终态 → 等继承 2007 |

A/B 互斥不累计：A 逆向后再 B 逆向预检须精确失败，反之亦然。真树只各 reverse-check；仓外 `core.autocrlf=false` 普通仓实际验证 A 逆向=管理 2012、B 逆向=继承 2007，各正向=返修终态，三表全空——结果只记仓外回执（`logs/8x-*`）。旧补丁（原名/r2/r3，均不覆盖当前候选）与旧回执原样保留、零覆盖；补丁写入自动带新名后缀。

## 6. 交卷边界

只交候选；不关闭 G05/G06/G07 整体、G14 整体、G09 整体、G01、S7、W16；不裁 Q05/Q06/Q07/Q08 或 PR-01/02；不放行生产。复跑若推翻旧观察，只在本片记录新事实，旧矩阵零改，不改产品迎合旧描述。
