# W16 S7 P3「发布入口失败分层与会话锁回归测试」· 工作树手记

日期：2026-11-14。工作树 `w16-s7-p3-publish-boundary-regression`（分支
`feat/w16-s7-p3-publish-boundary-regression`，HEAD `ef29e08`，未提交）。
来源为上一片验收后的继承基线：1967 文件逐 bytes/SHA 与仓外
`next-stage/inherited-manifest.json` 一致（0 缺失 / 0 漂移），`git status
--porcelain -z -uall` 原字节 63269 B / SHA `a108e487…` 与 `inherited-status.z`
逐字节相同；保护面 693 文件 / 6678906 B / 聚合 `e63840ce…` 复算一致；
依赖 48 个 `@psb` 链接 realpath 均在本树；根无协调锁。

## 1. 本片做了什么

把上一片矩阵中「未实跑 / inference」的发布失败层与锁生命周期转成两份真实回归测试，
产出 [计划](../dev/w16-s7-p3-publish-boundary-regression-plan.md)、
[证据](../dev/w16-s7-p3-publish-boundary-regression-evidence.md)、
[交接](../dev/w16-s7-p3-publish-boundary-regression-handoff.md) 与本文：

- **CLI 8 例**（真实 `main(argv, deps)` + 真实临时夹具，零产品模块 mock）：
  合法 v2 / 未来版本 3 → 版本门 `version{found,supported}` / 6（取锁前）；
  坏 JSON / 形状非法 → `internal(stage=publish)` / 5；锁生命周期三例
  （process 前无后无、自有 session 发布前后逐字节一致且显式 `session end` 后释放、
  他人 session 锁拒绝两式且原锁字节不变）。
- **Studio 5 例**（真实 `createStudioServer` + 回环 HTTP + SSE）：合法 v2 / 未来版本
  → 202 + taskId → `task.done{ok:false,errorKind:'version'}`；坏 JSON / 形状非法
  → HTTP 200 `{internal, stage:http}` 无 taskId、有限窗口无任务事件；
  未来版本「先开后改」与「先改后开」两个时序分列（open 门在前，
  未打开的 publish 是 `not-a-project`）。

实测与上片矩阵全部对上，**无推翻、无新政策待办**；矩阵文件零改动。

## 2. 卡在哪（文件与行）

| # | 卡点 | 文件与行 | 需要谁拍板 | 建议方案 |
| --- | --- | --- | --- | --- |
| 1 | 本片把「锁生命周期对照」限在完成态：普通 process 与自有 session 的**在途**持锁未采样（会话内无干净的不夸大观察点） | `packages/skill-cli/src/lock.ts:106-132`（`permission.lock !== null` 复用分支）；`packages/project-io/src/lock.ts:196-232` | 无需拍板（执行令 §五 C 允许只报完成态） | 如需在途证明，后续用并发双进程或注入观察点另立项；本片不采样 |
| 2 | Studio 发布无 session 通道（`startPublish` 不传 session），Studio 侧锁轴只有 process 模式；本片未重复既有成功发布锁用例 | `apps/studio/src/server/state.ts:543-582`；`tests/unit/studio/server/publish.test.ts` | 无需拍板（既有归属） | 维持现状；若未来 Studio 加 session 通道，须开 ADR 并补对应回归 |
| 3 | SSE「HTTP 层失败无任务事件」只有有限窗口（约 400ms）观察，不是全事件序列证明 | `tests/unit/studio/server/publish-boundary-regression.test.ts`（S-ST-BJ / S-ST-IS 断言注释） | 无需拍板 | 全事件序列证明需要另立并发时序目标，本片不做 |
| 4 | PR-01 / PR-02、G04/E08、Q03、G09/Q08、Q01、P4、B-02 | 同上片交接 §3/§6 | 主对话（原归属） | 保持原状，本片不裁决、不扩写 |

## 3. 试过什么（含首败）

- **开工核验**：HEAD / 分支 / 状态原字节 / 1967 文件逐 bytes/SHA（0 缺失 0 漂移）/
  保护面 693 复算 / 根无锁 / 依赖隔离回执，全部一次通过。
- **首败一**（`first-run-cli.log`）：CLI 测试首跑套件加载失败——project-io 相对导入
  写成四层上级（`tests/unit/skill-cli/` 到根是三层）；改三层后复跑。
- **首败二**（`run2-cli.log`）：他人锁 sessionId 手写少一位（25 字符，非 26 位 ULID），
  `--session` 参数层 usage / 2；不带 `--session` 的 A 例不受参数校验所以先漏网；
  改 26 位（`…DSYA1` / `…DSZB2`）后 8/8 绿。
- **首败三**（`pnpm-check.log` 全量首跑）：lint 报 Studio 测试一处多余类型断言
  （`no-unnecessary-type-assertion`）；删断言后全量 EXIT 0。
  另有一次 scoped prettier 首查两份测试格式不符 → scoped `--write` 后复绿。
  三次首败日志独立命名保留，未覆盖。
- **实测要点**：合法 v2 夹具经 `writeProjectV2` 真实校验落盘 + `readProjectDocument`
  复核 `kind:'v2'` 双验；未来版本只作未来输入；五轴快照在夹具就绪（Studio 另含
  服务启动 + open）之后取，`.studio/session.json` 属服务启动痕迹，不在发布调用对账内；
  Studio 服务端兜底信封的人类描述直接写 `process.stderr`（不拦截全局流，
  描述文本随测试输出可见）。
- **验证批**：定向两新文件 → 发布五文件 66 例 → 全量 `pnpm check`
  （218 文件 / 3194 passed + 1 skipped）→ 官方索引 → `pnpm docs:check` 10/10 →
  `git diff --check` 0 → 文档定稿后终态复跑；命令 / EXIT / 计数逐条见证据 §2。

## 4. 边界重申

零产品实现 / 既有测试 / helpers / 共享夹具 / 依赖 / 冻结契约 / ADR / 旧矩阵 /
既有切片材料改动；不迁移删减既有业务断言；零产品模块 mock；
未 spawn OS 子进程、不声称 OS 退出码；未做 UI / E2E / 并发竞态 / Git 故障注入 /
性能 / 桌面 / 构建打包 / 字体 / 导出发布 / 生成任务，未消耗额度；
v1 正常发布仅作锁对照与行为补证，不构成政策许可；
未提交 / 合并 / 推送；未新建树 / 分支 / 聊天 / 子代理；
未创建 / 等待 / 续期 / 释放协调锁；未用 `reset` / `clean` / `checkout` /
`restore` / `stash`，不以 HEAD 重建继承成果。
G01 / S7 / W16 是否关闭、生产是否放行、PR-01 / PR-02 是否裁决，由主对话另行作出。

## 5. 返修轮（R1～R3，2026-11-14 主对话验收 findings 后）

主对话验收结论「暂不通过；原树最小返修」，三项 findings 皆为证据缺口与口径问题。按计划 §11 执行：

- **首败**（`repair-r1/first-run-two.log`，逐次另名保留）：R1 初版 15 例中 4 败——两份成功对照的新增集合含 `dist` 目录本身（`startsWith('dist/')` 不含自身）与两份助手自证例删除段差分基准误用前像快照；修正（允许 `dist` 自身、删除段与含目录快照差分）后 15/15（`run2-two.log`）。
- **R1**：两测试 snapshot 登记文件 + 目录（目录哨兵、POSIX 相对路径、排除根本身），diffOf 同账差分；拒绝断言与成功对照全部接入；每文件 1 条助手自证例（文件字节不变时空目录新增 / 删除均被检出，标注非产品断言）。业务 13 例零删改。
- **R2**：五处「全程」收窄为完成态措辞（CLI 文件头、计划 §1、handoff 两处、手记本行、ROADMAP 本片段）。
- **R3**：计划例数同步真实终态（初稿 9/4 标历史时点）；S-ST-FV-B 行改为真实终态（open 拒绝后额外 publish 得 not-a-project，仅时序对照）；原要求五文件（含 UI publish-panel）实跑 73、lock-matrix 另列 20。
- **计数分列**：执行方原 66（替代组合，历史）／管理补证 71 + 20／返修实跑 73 + 20；全量 218 文件 3196 passed + 1 skipped（skip 保持 1）。
- **边界**：零产品 / 既有测试 / helpers / 夹具 / 冻结契约 / ADR / 旧矩阵改动；旧件零覆盖；A（仅撤返修）/ B（撤整片）两套互斥补丁按真实 diff 头数另名重封，真树仅 reverse --check，仓外实验仓双向逐 bytes/SHA 核验；原补丁原样保留。未提交 / 合并 / 推送，未新建树 / 分支 / 聊天 / 子代理，未触碰协调锁。
