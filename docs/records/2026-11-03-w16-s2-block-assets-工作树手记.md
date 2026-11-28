---
title: W16 S2 强模型工作树手记（w16-s2-block-assets）
summary: 资产归档、资源契约 v3 与 loader 基础的边界阻断、决策记录与剩余边界；含陈旧锁接管与契约冲突处理
status: living
updated: 2026-11-03
sources:
  - AGENTS.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/adr/0062-w16-s2-resource-contract-registration.md
  - docs/dev/w16-s2-strong-execution-plan.md
  - docs/dev/w16-s2-handoff-checklist.md
---

# W16 S2 强模型工作树手记（w16-s2-block-assets）

工作树 `E:\project\code\Photography\w16-s2-block-assets`，detached HEAD
`ef29e08581c124ae2ff48f40c2bfced289c624a0`；执行对话为强模型阶段（无子代理、不提交、不推送）。
本手记记录边界阻断、已尝试方案、决策归属与建议，供主对话汇流验收。

## 1. 锁状态与接管

- 开始时发现工作树根有 `.lock`：pid 39056，会话 `w16-s2-strong-20261102-plan`，任务「W16 S2
  planning and boundary audit」，创建于 2026-11-02 22:41。经 `tasklist` / PowerShell 核验
  **持有进程已死亡**，且会话 ID 属本任务链前次规划阶段（主对话核验清单里「没有遗留 .lock」
  是在它创建之前得出的）。
- 处理：按「同一任务链的死锁接管」覆盖为新记录（sessionId `w16-s2-strong-20261102-exec`，
  pid 59432），task 字段写明接管依据；原记录内容保留在本节。这不是清理他人锁——W14 工作树
  自己的 `.lock`（10-31 设计会话）全程未触碰。
- 结束前的实际锁链（完整记录见 `docs/dev/w16-s2-lock-handoff.json`）：本对话收尾报告时发现
  08:19 有接管脚本（自称 `w16-s2-strong-20261103-sole-executor`）覆盖本锁并留保管进程
  （pid 15288，纯持锁空转）；站长最终裁决「采信本对话的完整交付」后，保管进程及其
  PowerShell 包装（pid 46420）被终止——两者只是锁锚，期间未发现它对工作树的其它改动；
  宿主应用服务进程（codex.exe app-server，承载各对话）未触碰。锁随后由本对话按协议释放
  （删除）。教训记录：锁记录**不得**使用一次性命令进程号（本对话 `node -e` 的 pid 59432
  立即退出，导致任何外部存活检查都误判死锁，是本次接管冲突的直接诱因）；后续会话取锁应
  写持久会话标识或常驻进程号。

## 2. 已拍板决策（本轮）

1. **block.* 诊断登记（执行对话拍板项 1，站长选「批准登记」）**：按 ADR-0062 / D-207 登记
   `block.invalid_manifest` / `block.resource_invalid` / `block.version_unsupported`（error /
   source 级），级联 diagnostics.md（§6 总数 50→53、新增 §6.11、§11.2、§12 状态注）、
   template-contract.md §16.4（清单摘要算法）、core-schema 镜像表、validation 代码目录、
   i18n 双语文案、`tests/unit/validation/codes.test.ts` 与 `tests/unit/checks/codes.test.ts`
   计数断言、`tests/unit/i18n/fixtures.ts` 键集。
2. **族/块清单摘要算法（D-208）**：排除 `digest` 字段的规范化 JSON（键升序、无空白）SHA-256，
   实现单点 `packages/templates/src/family.ts` 的 `computeManifestDigest`；组合资源无 digest
   字段，整对象参与序列化。

## 3. 发现并按既有规则解决的契约冲突

**设计 C0「快照安装进用户项目」 vs 冻结契约 `project-layout.md` §15「v3 资源不落用户项目」**。
实施计划 S2 的原子步骤沿用设计稿写法（装到用户项目 `templates/style-families/`），但 S0 冻结
的 project-layout §15 明确「style-families/ 运行时资源不落用户项目 ❌，由宿主资源根/打包资源
提供，项目只保存 family 引用与摘要」。按「冻结契约优先」（设计文档自述不再是实现契约；提示词
§三 同口径）处理：本轮落地**读取边界**（loader/registry 只按精确版本目录读，不追最新、不覆盖）
与**纯写入计划**（`planFamilySnapshotInstall`，目标前缀由调用方给定，不写盘）；实际安装接线
留给有授权的后续阶段。冲突处理已写入 ADR-0062 §2（D-208）。若站长要回到「装进用户项目」，
需另开 ADR 修订 project-layout §15，届时 `planFamilySnapshotInstall` 的调用方把前缀指向项目
目录即可，接口不用改。

## 4. 与实施计划的偏差（均有记录，无越界）

1. 测试文件从计划列的 3 份细分为 6 份（block-manifest / block-load / block-registry /
   block-provenance / family / composition），全部在 `tests/unit/templates/**` 内。
2. 大小写碰撞用例用**内存 source** 模拟：Windows 常规文件系统上无法真实创建仅大小写不同的
   两个目录（NTFS 默认大小写不敏感，`fsutil` 需管理员），判定逻辑对「目录清单」确定性生效，
   内存 source 是最小可复现载体。
3. 文件符号链接（symlink 'file'）在未开开发者模式的 Windows 上需要特权：逃逸用例在 EPERM 时
   跳过（注册表核验与 junction/目录场景在 Linux CI 或特权环境下自然覆盖）；realpath 根校验
   逻辑本身对逃逸与族内软链两种情况都有断言。
4. 族清单 `blocks[]` 条目 id 用小写 slug（与目录一致），`compositions[]` 条目 id 用 ULID——
   组合资源文件的 id 形状由 core-schema `PageCompositionSchema` 唯一权威（zId），两种条目
   各自引用各自的 id 词表，schema 已拆成两个条目类型。
5. 独立列表函数（`listBlocks` / `listCompositions`）的成功态不带单块隔离诊断（D-051 Result
   两态、packages.md §5.5「warning 不走 Result」先例）；需要隔离诊断的调用方用
   `createBlockRegistry`。组合测试因此改为经 registry 断言诊断。
6. **`.prettierignore` 增补一行**：`apps/site-runtime/design-exports/`——315 份字节原样档案不能被格式化器改写，否则格式门禁与「SHA-256 一致」证据直接冲突，绕行是唯一可行做法。这是本轮唯一的根配置改动，已在最终报告向站长明示。
7. 归档脚本与核验脚本放在系统临时目录（不在仓库内）；证据 JSON 落
   `docs/dev/w16-s2-design-exports-evidence.json`（复制前 W14 侧全量 + 复制后本侧全量 +
   逐块对照），另有一次性独立复核（直接逐文件对比双方，315 文件 2,719,302 字节零差异）。

## 5. 并行会话冲突与处置（2026-11-03 补记，站长复查要求）

收尾报告后，站长发现另一对话曾与本对话同时工作并在 08:19 接管锁（见 §1）；站长裁决
「采信本对话的完整交付」后，其锁保管进程被终止。全面复查发现该会话在被终止前已对工作树
做出以下改动，处置如下：

**其改写并被回退的**（与已批准契约冲突）：

- `packages/templates/src/{source,family,block-load,block-manifest}.ts` 整体改写：强制
  provenance 证据字段（adapted/reviewedBy 等）才可加载——推翻「准入归族清单、证据缺席
  合法」的已批准设计；清单层加 `assets[]`/`thumbnailFile`/`inputs[].cardinality` 与
  contentRequirements 双重声明——违反 ADR-0062 §3「同一字段不两处声明」。已恢复本对话的
  已登记实现（`block-registry.ts`/`composition.ts` 未被改写，仅补加固）。
- `tests/unit/templates/block-helpers.ts` 夹具被塞入全套伪造证据字段——已还原。
- 新增 `resource-check.ts`（异常式读取助手，与既有逻辑重叠）——已删除。
- `docs/adr/0062` 的 D-208/§3/§4 被改写为其「装入用户项目」口径；冻结规格
  `template-contract.md` 被加 §16.5、`project-layout.md` §15 的「不落用户项目 ❌」被改为
  安装目录 ✅、`build-output.md` 被加快照输入小节——全部按裁决精确回退（project-layout.md
  以主仓继承原件按字节恢复至回执一致；**冻结规格的本轮授权改动仍只有 diagnostics.md 与
  template-contract.md §16.4**）。
- 其 `source.ts` 追加代码含一处残缺正则（语法错误），导致全仓数十个测试文件导入崩溃——
  已修复。

**其提出并被采纳的真实加固**（六项，已补登记 ADR-0062 §5 与 diagnostics.md §6.11 枚举）：

1. 族清单与组合文件读取前 realpath 根校验（`escape`）。
2. 来源 IO 故障收敛为 `block.resource_invalid` / `io`，registry 只隔离受损块。
3. 快照目标前缀过相对路径校验。
4. 清单 digest 自洽性复核（篡改内容但保留原 digest 值可被识破——这是其测试揭示的本实现
   真实缺口）。
5. 路径校验扩展 Windows 保留字符/设备名/结尾点空格；同一块内声明文件大小写碰撞校验。
6. 参数 schema 递归深度守卫。

**其 packages.md §5.5 增补不准确**（声称「安装注入项目锁回调」等未实现内容）——已按事实
重写，并顺带把该活文档八处「50 条」计数同步为 53（原交接项由此关闭）。

处置后验证：`pnpm check` 退出码 0（151 文件、1835 测试通过 + 1 跳过）、`pnpm docs:check`
退出码 0、`git diff --check` 退出码 0、归档复核 315 文件零差异、继承基线 32 文件回到
27 未动 + 5 精确增补（全部可归因本对话）。

## 6. 边界阻断（需要主对话/后续阶段处理）

1. ~~`docs/architecture/packages.md` 未同步~~ **已关闭**：冲突处置时按事实重写 §5.5 增补并
   同步八处 code 计数（53 条）。
2. ~~**`packages/checks/src/index.ts` 头注**的「50 条 code」注释滞后~~ **已关闭**（验收意见批订正为 53 条）。
3. **S2 名单 ≠ 准入**：101 项只是首批名单 + 原始档案已归档；来源/许可/字体/脚本逐项证据、
   适配与视觉验收全部未做，black-gold 生产清单为空（`family.json` provenance.status =
   quarantined）。继续推进的批量任务与文件边界见
   [`w16-s2-handoff-checklist.md`](../dev/w16-s2-handoff-checklist.md)。
3. P2/P3/P4 仍开放，归属不变（短缺降级 / 旧项目发布例外 / 官方组合）；本轮未实现任何依赖
   这些裁决的行为。

## 8. 验收意见批（2026-11-03 补记：P6 治理 + 计数校正 + 口径修订）

主对话验收意见四项，处置如下：

1. **P6（治理对齐，ADR-0063 / D-209，站长裁决）**：核对确认 core-schema `dependencies` 携带
   zod 4.6.7、10 个源文件运行时使用；权威层早已分裂——packages.md L0 表与 ARCHITECTURE §7.1
   记「除 zod」例外（均为已提交内容），唯 AGENTS.md 红线是严格口径孤例。本轮直接移除 zod 需
   自建校验器复刻其已用 API 面（严格对象/递归/可辨识联合/错误 issue 结构被诊断层消费）并全
   消费方回归，超出「最小修复」授权——经站长裁决走治理对齐：AGENTS.md 红线改为「除 zod
   （D-209）外零运行时依赖」，F4 守卫测试（`tests/contracts/boundaries.test.ts`，早已把关
   「只允许 zod」）注释订正，「彻底移除 zod」立项为后续独立切片。core-schema 源码与
   package.json 零改动，schema API、S1 迁移、消费者零影响。
2. **计数校正**：ROADMAP §2 与 ARCHITECTURE Round 58 的 150/1822 更正为最终复跑值
   **151 文件、1835 通过 + 1 跳过**；`packages/checks/src/index.ts` 头注 50→53 条；全仓扫描
   无其它同类旧计数（手记自身计数此前已正确）。
3. **口径修订**：ROADMAP §2 与 ARCHITECTURE Round 58/59 统一为「W16 S2 强模型阶段交付」，
   显式声明 S2 整体未收口。
4. **顺带修复**：复查中发现冲突会话还改写了 ARCHITECTURE §2 的 D-208 行（3 列坏表 + 被否决
   的安装口径）——已恢复本对话原文并紧随其后登记 D-209；§2 全表其余行扫描无同类破坏。

锁：本轮由常驻保管进程持有（pid 见 `.lock`），修正了上轮一次性进程号教训；结束前终止并删锁。

## 9. 建议后续动作（原 §7 顺延）

1. 主对话按 §十 验收条件核对：101 项证据可复查、接口与隔离用例、包依赖方向、S1 行为无回退。
2. ~~checks 头注计数~~ 已由验收意见批订正；README 索引已由 `--write-index` 再生成。
3. 性价比阶段按交接清单开工；S3 才开始 CSS/字体适配与视觉验证。
4. P6 的 zod 依赖治理路线按站长本轮裁决执行（见 ARCHITECTURE §13 Round 59 与 ADR-0063/相关记录）。
