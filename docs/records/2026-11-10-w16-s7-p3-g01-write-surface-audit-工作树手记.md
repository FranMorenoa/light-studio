# W16 S7 P3「G01 全入口写面事实复核」· 工作树手记

日期：2026-11-10。工作树 `w16-s7-p3-g01-write-surface-audit`（分支
`feat/w16-s7-p3-g01-write-surface-audit`，HEAD `ef29e08`，未提交）。来源树
`w16-s7-p3-work-collection-create-guard` 已验收；1168 项继承成果（126 modified +
1042 untracked）全部保留，1935 文件开工视图逐字节/SHA 与仓外清单一致。

## 1. 本片做了什么

只写文档的事实审计：反向穷举当前树全部写面（Studio 40 条逻辑入口——物理端点 37=22 POST+15 GET、CLI
9 命令 12+ 动作、桌面壳、project-io 库导出、运行痕迹），逐项归类并映射回
原 24 行历史矩阵（旧文件零改动）。结论候选：**G01 仍不可整体收口**——
14 个已验收写面逐门复核在位，但矩阵外新坐实 4 组 v1 源文件写面（W01-W04）
与 1 项发布政策待决（P-A）。关闭权在主对话。

## 2. 新发现（本轮核心产出）

1. **W01** `POST /api/template`：v1 项目写 `project.json` 的 `site.preset`
   （`apps/studio/src/server/template.ts:197`），无版本门。原 E15 行记录过
   v1 写行为但缺口只挂 G04，未升入 G01——历史映射遗漏，非新行为。
2. **W02** `POST /api/templates/duplicate`：v1 项目写 `templates/<to>/`
   整目录（template.ts:283-307），无版本门；该端点原 24 行未单列。
3. **W03** `psb content` 写命令族 7 动作：v1 写源文件 + Git 记录，
   `versionGate` 只拒 >1（`packages/skill-cli/src/project.ts:372-381`）；
   `skill-commands.md:483` 只点名 check/build，content/link 是契约空白。
4. **W04** `psb link set`：v1 写导航 + Git，无 v2 式门。
5. **P-A** v1 发布（Studio 一键 + CLI）：源文件零写、产物+记录+Git 写；
   「是否算 §11.3-6 的默认行为」归 P3 发布分派政策，本片只落事实。

卡点性质：这些是**实现缺口与政策待决**，不是本轮返工对象；执行令明确
本片不修产品。

## 3. 试过什么（方法与验证）

- 路由层：通读 `routes.ts` 全 1092 行，40 条入口逐一标注；写点穷举对
  `apps/studio/src/server/*.ts` 全量检索磁盘写调用并回溯入口。
- CLI：以 `program.ts` 的 `writes/takesLock` 规范表为注册真源，逐命令核对
  版本门与 `commitChanges`。
- 桌面/库面/界面挂载关系全仓检索（TemplateSwapCard 无路由挂载；
  PagesPage 撤下走 savePage 随门收口）。
- 仓外核验脚本三个：1935 文件逐字节/SHA（全一致）、保护指纹（全一致）、
  新矩阵完整性（首轮抓出 6 处问题，修正后 ok:true，65 条）。
- 失败保留：保护脚本前两次因锚点相对路径笔误失败，输出保留仓外
  `verify-protection-result.json` 覆盖前状态与脚本修改记录。

## 4. 需要谁拍板

1. **W03/W04 政策归类**（主对话）：CLI 写命令在 v1 与 D-227 对齐拒写，
   还是在 `skill-commands.md` 契约层显式豁免？不裁决则 G01 无法收口。
2. **W01/W02 切片立项**（主对话）：建议合并为「模板面」一个最小切片
   （同文件避免两次返修），门语义沿用 `v2WriteGateFailure` 同款。
3. **P-A 发布边界**（主对话，P3 归属）：v1 发布按钮是否保留、何时收窄。

## 5. 验证与回滚

- 验证批：新矩阵 JSON 解析/ID 唯一/24 行映射/计数一致性核验（仓外脚本
  EXIT 0）；`node scripts/check-agent-docs.mjs --write-index`、
  `pnpm docs:check`、`git diff --check`、`pnpm check`（install 前后
  package.json/pnpm-lock.yaml 原字节与摘要一致，零新增依赖）——命令、
  真实 EXIT 与首败见 evidence §7。
- 回滚：仓外补丁只含 ROADMAP 两 hunk + 5 新增文件；`git apply --reverse
  --check` 实测；仓外 `core.autocrlf=false` 实际逆向还原 ROADMAP/README
  前像（SHA 见 evidence §2）并移除 5 新增；不用 reset/clean/checkout/
  restore/HEAD 覆盖。

## 6. 边界重申

不宣布 G01 关闭、S7/W16 完成、生产放行；Q03、G09/Q08、Q01 兼容窗口与
退场、P4 审核全部原状；未运行 E2E/桌面/视觉/打包/性能/字体/导出任务，
未消耗生成额度；根部开发协调锁未创建/等待/续期/释放，其他树锁未触碰；
用户项目中的产品锁与原子写语义零改动。

## 7. R1～R6 返修轮（2026-11-10 追加）

主对话验收 findings（仓外 `…g01-acceptance-20261110-Dlpvis/acceptance-findings.json`）
六项全部修正，候选结论「G01 仍不可整体收口」方向不变、依据校正：

- **R1**：CLI 写动作自动重数——content 8 动作（写 6）+ link set = 7，撤
  「content 7 + link 1 = 8」；14 门清单补 S39；防护验收记录 8 份（撤
  「九个子片」）；「不运行产品测试」改为「未新增专项探针，实际运行
  pnpm check 既有单测」。历史首败与旧计数保留原时点。
- **R2**：W03/W04 分列 doc-policy（v1 只读已定；skill-commands.md:483 前半
  即政策，后半点名不构成豁免）+ code-observed（CLI 写入为实现偏差）；撤销
  「契约空白待用户重裁」待拍板；豁免只能作需要新 ADR 的未来政策变更建议。
- **R3**：link set 四 mode（前版「只写导航」为事实错误）与 hide/restore
  三实体逐分支补齐；work/collection delete 共用 runTrashCommand 链修正
  （前版 C15 误挂 hide/restore 区间）；重新核对全部 9 命令注册与分派。
- **R4**：C10/C11 合法 v2 在 readGate/versionGate 先拒（撤「同 v1」）；
  Studio 已设门写面先锁后门（真实 v2 锁层拒、门不执行）；模板建议撤
  「迁 v2 夹具保留断言」（v1-only readProject 锁外拒合法 v2 是真实权限现状）。
- **R5**：历史映射按原 24 行语义重排（E01=open/state、E02=check/build+桌面、
  E03=project.json 读取），precise/adjacent 分列，双向一致性机器校验。
- **R6**：全部 65 条挂 writeProfiles（五轴 + 未来版本 + 坏 project 代码依据）；
  readonly 区分仅源文件轴/全轴；完整性脚本覆盖字段/分支/统计/双向映射。

返修轮未改产品、未新增仓内文件（写域仍 7 文件）；门禁与两套回滚补丁见
evidence §7 与仓外回执。


## 8. F1～F6 返修轮（2026-11-11 追加）

第二次主对话复验未通过：门禁/保护/回滚全过，阻断为事实错误。六项修正：

- **F1**：坏 JSON 在 readProject/readProjectDocument 是**抛 ProjectFileError**
  （project-file.ts:71-94/:100-143），Result not-ok 只对应版本过高——前版把
  门内兜底（env/schema/invalid-state）错当端到端结果。save 与页面生命周期的
  锁外预读先抛（internal/stage=http，未取锁未进门）；模板锁外同抛。
- **F2**：CLI 逐动作到叶——work create/link set 锁内 loadLayers 抛 → main
  internal 无写盘（撤「坏盘面仍写」）；session begin/status 直读抛 → internal
  （撤「锁面仍可建」）；C18 v2/future 实际命中锁前 versionGate；而 delete 两路
  （isBlockProject 短路 false）、collection create、hide/restore 在坏盘面下
  确实仍写——逐动作分列。
- **F3**：PF-STUDIO-GATED 按锁用途拆为 GATED-DEFAULT（合法 v2 锁层拒）与
  GATED-PURPOSED（合法 v2 放行写）；S22 合法 v1 页 + layout 先被
  PageV2Schema.strict 拒（schema 层），非版本门。
- **F4**：导出双路径均为版本门控（CLI export.ts:37；Studio 复用 runExport）；
  Studio 的 exports/ 目录创建先于版本拒绝（export.ts:57-58）；CLI 输出走
  --out 不共用 exports/ 描述；撤「历史记录未核对」。
- **F5**：物理端点 37=22 POST+15 GET（唯一 URL 模式 36 含 events 等值检查）；
  CLI 13 动作=3 只读+7 源写+3 运行锁写；档案 22（拆分净增 1）；40 为逻辑
  条目数——历史旧计数保留原时点并纠错。
- **F6**：新校验器 verify-matrix-f16.py 读 args.ts/program.ts/routes.ts 真源
  派生全部计数并与矩阵对账（旧脚本 registry_facts 常量比较缺陷如实记录，
  其轴/结构/映射检查有效部分被取代）；负向探针 4/4 拒绝、干净对照通过；
  映射重审 E06/E13/E16/E18 四行 precise/adjacent 纠正。

验证：新校验器 EXIT 0；write-index/docs:check/diff --check EXIT 0；
`pnpm check` EXIT 0（212 文件 3099 passed + 1 skipped，首跑即绿）。
两套新回滚补丁另名封存（见仓外回执），旧 A/B 补丁保留不覆盖。


## 9. H1～H3 返修轮（2026-11-11 第二次追加）

第三次复验未通过：门禁/保护/C·D 回滚全过，阻断为两项事实错误与一项校验缺口。

- **H1**：S07/S19 共享容错 loader（routes → content.ts:267-282/:341-352 →
  project.ts:456-477 → versionGate :372-380）——合法 v2/未来版本在 loader
  版本门 version 失败，坏 JSON 过门后 readProject 抛 → internal。前版
  「同 v1 / n/a / unknown」按域函数实跑探针（主对话 facts-readonly，3 passed）
  改写；U03 消除；S05/S06 不受影响（直接读实体文件，已核）。
- **H2**：session status 默认是**成功的事实陈述**（未来版本 → writable:false/
  blockedBy:version，退出 0；session.ts:159-167、:191），显式 --assert-writable
  才 readonly 失败退出 3（:184-188）——前版「按失败信封陈述」已改三层分列；
  begin 的 version 失败口径不动。
- **H3**：主对话探针证明旧校验器对「整项缺子分支」失明（删 C18-V4 仍 EXIT 0）。
  新校验器 verify-h13.py 从 args.ts（HIDE_KINDS 等）与 content.ts/link.ts
  真实分派推导预期子分支集合，逐集合对齐 + 总数派生对账；负向 5 项（新增
  整项缺失）全部非零、干净对照为 0；「原 4/4 足以证明缺 variant」的过强
  表述撤回（字段级 vs 整项缺失分列）。

验证：新校验器 EXIT 0；负向 5/5 非零 + 对照 0；write-index/docs:check/
diff --check EXIT 0；`pnpm check` EXIT 0（212 文件 3099 passed + 1 skipped）。
两套新回滚补丁另名封存（E=撤 H 轮、D-v3=撤整片），旧 C/D 保留。
