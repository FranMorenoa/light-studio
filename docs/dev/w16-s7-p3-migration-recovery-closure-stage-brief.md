---
title: W16 S7 P3 显式迁移与恢复最小闭环大阶段任务书
summary: 用户AAAA授权后的单树三里程碑实施任务，覆盖随历史保留preimage、专属迁移提交、显式恢复入口与冲突保护；本文件仅派发，不代表实现或验收完成
status: living
updated: 2026-11-16
sources:
  - docs/ROADMAP.md
  - docs/specs/project-layout.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-master-acceptance.md
  - docs/dev/w16-s7-p3-migration-recovery-verification-matrix.json
---

# W16 S7 P3「显式迁移与恢复最小闭环」大阶段执行令

> **历史执行令，暂停、不续派、不作为首发前置。** 已有候选与证据保留，未独立验收的不记作通过。现行方向见 [ADR-0081](../adr/0081-w16-first-release-single-project-format.md)，新用户首发主线见 [F1 执行令](w16-first-release-f1-execution-prompt.md)。

## 1. 任务与授权

这是约过去2–3个切片工作量的一次大阶段，单工作树、A/B/C三个内部里程碑、一次总交卷。执行线程自行完成设计、ADR、实现、验证和收尾，不调用子代理、不新开聊天、不另建工作树。主对话只做编排和最终独立验收。

用户已明确选择AAAA，并要求“不用我审核，直接开工作树并给我提示词”。不再要求用户审核设计/ADR/计划或常规技术细节；免除的是用户逐次审核，不是设计、自检、测试或主对话独立验收。真正超出以下产品授权的新选择才暂停并说明；不要把实施细节重新包装成产品问题。

1. Q05 A：迁移前受影响文件的preimage随用户项目Git历史保留，按冻结规格落在 migrations/<migrationId>/preimage/；含项目配置和页面正文/元数据，不含照片字节，不承诺跨机器恢复已可用。
2. Q06 A：用户明确确认迁移后，工具自动生成专属迁移Git提交。不能夹带或清掉用户已有暂存；历史记录失败不能假报完整成功，保留现场并提供明确重试/处理途径。开发仓库仍不提交、不合并、不推送；真实产品功能的用户项目提交与开发树提交严格区分。
3. Q07 入口A：Studio只读检测、提示、显式检查与确认恢复。打开/状态/检查不改盘，不默认自动恢复，不自动解锁或绕过占用。
4. Q07 冲突A：盘面出现既非preimage也非next的第三种编辑，恢复必须在覆盖前阻断、保留现场、列冲突文件；用户处理后重试。本轮不做逐项覆盖选择或冲突比较编辑器。

## 2. 唯一现场与继承权威

- 工作树：E:/project/code/Photography/w16-s7-p3-migration-recovery-closure。
- 分支：feat/w16-s7-p3-migration-recovery-closure。
- HEAD：ef29e08581c124ae2ff48f40c2bfced289c624a0。
- 来源：E:/project/code/Photography/w16-s7-p3-migration-recovery-verification，仅只读保留。
- 来源2013文件真实未提交视图已逐bytes/SHA继承；不要用干净HEAD替代。最初继承status为66219 B / 1253项 / SHA-256 26a5eef482d0b6f2c8be1765a5281308d521579fba5b86fbcfc69bf2758eb4c0。
- 准备包：C:/Users/fzp/AppData/Local/Temp/w16-migration-recovery-closure-preparation-20261116/。执行开工以最终handoff-manifest.json、handoff-status.z和PREPARATION-RECEIPT.json为准，包含本任务书与管理文档更新，不能拿2013旧时点冒充开工终态。
- 前片独立验收：C:/Users/fzp/AppData/Local/Temp/w16-g050607-master-r1-final-acceptance-20261116/；仅事实核对片通过，未关闭整体。
- Node v24.11.1、pnpm 12.14.0；准备阶段离线冻结安装，无包锁修改。执行前复核依赖指向、分支、HEAD、空暂存和根无协调锁，检测真实漂移就保留现场停下，不清理覆盖。

## 3. 必须继承的事实，不得倒退

旧迁移preimage实际位于 .txn/<id>/preimage/；冻结project-layout §15要求 migrations/<id>/preimage/ 进Git。既有旧现场不能被静默破坏；兼容读取/重试如何覆盖旧格式要在ADR中明确并测试，不能借机开放混合盘面写入。

现有提交助手先 git add -- paths，随后普通 git commit，没有隔离已有index；不能直接拿它证明专属提交安全。content/link/publish对静态合法v2会先过旧版本门；build有板块分支，不可合并概括。block-build.ts当前recordInputs在withWriteLock返回并检查后，不是锁内提交。本阶段专属提交必须由明确迁移动作接线，不能依赖将来的build/save顺便补历史。

保留G08的审计、事务、逐文件指纹和盘面裁决，不能退回“中断一律回滚”。盘面/审计已提交不等于Git历史已记录，不能复用一个模糊committed标志掩盖二者。畸形审计不得再次抛裸TypeError。

## 4. A里程碑：详细方案与自检，随后自行推进

先按AGENTS首次读取顺序，仅开对应规格与源码。新增本阶段plan，至少列目标、权威和现状差额、架构取舍与备选、具体文件白名单、数据/错误/状态模型、持久化与Git失败窗口、锁与外部变化、原子步骤、验证命令、逻辑提交切片、回滚、验收清单。逻辑提交切片仅用于说明，不授权开发树实际git commit。

涉及冻结规格或公共持久化语义变化，先新增必要ADR，按当前树真实未占用编号追加ARCHITECTURE §2决策，按仓规写轮次记录并同步唯一权威；不得硬编ADR/D编号、先改冻结文档后补手续或在多份说明里重复定义契约。

计划要明确：盘面成功/Git待记录/恢复冲突如何区分；Git失败后如何重试而不重复迁移或重复提交；无仓库/身份缺失/已有暂存冲突/HEAD变化/锁占用的前置检查与用户输出；旧 .txn 现场如何兼容。技术取舍按最小安全实现自行决定并自检，完成后直接进入B，不等用户审批。

## 5. B里程碑：库层闭环

持久化：受影响文件真实前像、清单、指纹与可恢复材料按授权持久保存；照片和无关文件不复制。校验审计/事务不可信字段、路径越界、符号链接逃逸及格式错误，失败不留下伪成功。不得通过自动清理旧现场掩盖失败窗口。

历史：专属提交只纳入本次迁移应记录的项目/页面与迁移材料，必须验证真实Git提交对象、父提交、变更路径、blob内容。非空且无关的既有暂存须保持；同路径或外部变化冲突必须在破坏前明确拒绝。可使用隔离index等方案，但不得清用户index、夹带既有暂存、修改全局Git身份/配置或借普通提交冒充隔离。验证HEAD/index变化与提交失败窗口，明确是否完成和重试途径，避免双重提交。

恢复：只读inspect/check和显式mutate分离；真正写前在产品锁内重读并复核。全部目标预检后才覆盖，不能前面文件已回滚、后面才发现第三种编辑。冲突/锁占用保留全部原现场，返回可定位文件集合；幂等重入不覆盖恢复后的编辑。没有经过显式确认的检查、open/state/plan不得触发apply/recover或创建目录、事务、锁、Git记录。

## 6. C里程碑：Studio最小可用入口

沿现有迁移界面/服务/client接线，不另造一套任务系统。让用户能看见检测结果，主动发起检查，查看冲突路径或历史待记录失败，明确确认后执行恢复/重试，并得到真实成功或失败结果。服务端必须二次校验，不把按钮禁用当权限或一致性保护。

状态/HTTP信封与i18n按既有契约，诊断使用code/severity/params/target，不在规则层拼文案。新增诊断或类型要走现有登记链。界面保持简洁，布局表达信息，不堆次要标签和解释，不扩大为通用恢复中心。

## 7. 允许写域与禁止面

不机械限八文件。先在plan列具体白名单，再在以下相关域最小实现：packages/project-io迁移/路径/导出与必要类型；packages/git-service迁移专属历史能力；apps/studio/src/server迁移服务、路由、状态和必要类型；apps/studio/src/ui既有迁移入口、data/client及必要共享类型/i18n；对应tests/unit、既有隔离Studio浏览器测试；本阶段plan/evidence/handoff、必要ADR/架构/权威规格/轮次手记、ROADMAP §2/§4.5、官方生成README。仅为公共契约变化而确有必要的相邻调用方可列入计划并说明，不任意扩域。

禁止改package.json/pnpm-lock.yaml、生产registry、照片/字体/生成资产、旧事实矩阵与旧执行证据；不要写memory。四保护树 apps/site-runtime/design-exports/、block-drafts/、block-adapted/、style-families/ 保持693文件/6678906 B/聚合 e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9。

不做Q08混合版本修复、P4风格族、兼容退场、全局保存自动提交、真实网络发布、跨机恢复承诺、安装打包/字体下载/真实额度。PR-01/02、Q01/Q03/Q04/Q08、P4、B-02等原归属不变。不开协调锁，不自动解产品锁，不提交/合并/推送开发树，不新建执行聊天/子代理。

## 8. 测试矩阵（先失败用例，再实现）

至少覆盖并分列：

1. 新preimage真实字节、照片不被备份、专属提交内清单与blob一致；旧现场兼容、畸形审计、安全路径。
2. 真实Git非空无关暂存的前后index/blob保持，提交只含迁移范围；同路径冲突/HEAD外变/身份或提交失败不损坏现场，不伪成功；修复条件后重试幂等。
3. 全next+applied+writing的G08主窗口、审计未落、committed写点失败/重试、历史失败待处理；不能把局部注入称OS崩溃。
4. 第三种编辑完整阻断、列出全部冲突、全树无部分覆盖；处理冲突后确认恢复、重复恢复、恢复后编辑保护。
5. 库与真实回环HTTP的inspect/check/open/state/plan逐入口独立基线与立即比较；问题键存在性精确断言，绝不以 ?? [] 把缺字段当空。哨兵须注明是否真实合法事务。
6. 未确认拒绝、过期检查后盘面变化再确认拒绝、产品锁占用拒绝且不解锁、v1/v2/未来版本边界和G09控制。
7. Studio入口的检测→检查→确认→成功/冲突/历史失败重试实际交互；纯服务端测试不得称界面点击通过。用既有隔离浏览器链路、不要下载浏览器或外部素材；环境缺失则留具体阻断，不能伪报UI已验证。
8. 五轴分列：源文件/目录集合与相关mtime、迁移与构建产物、Git HEAD/index/status原字节和提交对象、产品锁、HTTP/事件痕迹。mtime精度和有限SSE窗口如实声明；助手自证每个单一变异都重新取独立基线。

产品红绿使用同一终态测试/命令/helpers/fixtures，旧产品只在仓外隔离副本；真树不切回前像。若契约新增导致旧API根本不存在，区分类型/入口缺失与可运行的行为红态，不能拿导入失败冒充产品缺陷。防线变异自证与产品红绿分列，首败日志另名保留，每次测试源变化重建相关证据。

## 9. 验证命令与节奏

PowerShell使用 $env:CODEBUDDY_SAFE_DELETE_ENABLED='0'，Node/pnpm版本逐实跑记录；每个命令分别留EXIT和日志，串行，不用后一个EXIT覆盖前一个。

原六文件原组合（继承40通过，不以替换组合凑数）：

~~~powershell
pnpm exec vitest run tests/unit/project-io/migration.test.ts tests/unit/project-io/migration-recovery.test.ts tests/unit/project-io/migration-commit-consistency.test.ts tests/unit/project-io/open-readonly-boundary.test.ts tests/unit/studio/server/migration.test.ts tests/unit/studio/server/open-readonly-boundary.test.ts --reporter=verbose
~~~

每个里程碑先新测试定向、相邻git-service/lock/atomic和G09/G14回归；全部产品与测试定稿后运行pnpm check、必要Studio build和隔离浏览器测试。全量基线226文件/3261 passed+1 skipped/3条既有warning仅为比较起点，以本次实跑和增量对账为准，不拿历史日志冒充本轮。

仅对白名单运行prettier --write，禁止全仓format。文档定稿后串行 node scripts/check-agent-docs.mjs --write-index → pnpm docs:check → git diff --check；再次索引须幂等。

## 10. 证据、封存与回滚

本轮日志/脚本/指纹/前像/补丁放全新仓外目录，保存真实开工前像，不能用HEAD冒充；不覆盖旧管理包、旧首败或旧补丁。报告区分继承证据、本轮实跑、静态推断、局部注入与未验证。

定稿所有代码/测试/文档和格式，跑门禁后冻结全视图，再生成补丁与往返回执；之后仓内零编辑，不能把补丁自身SHA或封存后结果回填仓内文档。完整回滚以本阶段handoff清单真前像为准；真树仅git apply --reverse --check，实际逆向/正向在core.autocrlf=false仓外普通副本逐bytes/SHA核对missing/different/extra三表全空。重封时旧件另名保留，记录首败和偏差。

## 11. 交卷格式与验收权

交卷必须给出：现场/继承；AAAA逐项闭合；A/B/C完成情况与逐文件职责；状态和失败窗口表；逐命令EXIT、文件/用例计数；同源红绿/控制/变异归因；真实Git对象与暂存保护证据；UI实跑与未测项；保护面/48链接/包锁/白名单外漂移；冻结和回滚回执；残余归属与具体阻断。

报告发在本执行对话，由用户带回主对话独立验收。只能候选交付，不自行关闭G05/G06/G07/G14/G09整体/G01/S7/W16，不放行生产，不把AAAA授权当验收通过。结尾按用户要求以分割线分开【当前状态】与【后续建议】两项。
