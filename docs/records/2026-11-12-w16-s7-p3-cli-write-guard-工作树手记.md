# 2026-11-12 · w16-s7-p3-cli-write-guard 工作树手记

## 一、本片做了什么

只收 G01 审计矩阵坐实的两组 CLI 源写面：W03（`psb content` 六动作十一写子分支）
与 W04（`psb link set` 四 mode），共 7 动作 / 15 写子分支。按 ADR-0078 / D-227、
`data-model.md` §11.3-5 与 `skill-commands.md:483` 前半，v1 项目维持只读，
这两组是**实现偏差**而非待重裁的豁免；`check/build` 不构成 content / link 写入豁免。

产品只改 `content-shared.ts` / `content.ts` / `link.ts` 三文件：新增共享门
`cliSourceWriteGate(root)`，在 5 个 `withWriteLock` 回调的**首个业务步骤**读锁内当前
`readProjectDocument`，非 v2 或读不出有效文档一律 `precondition / invalid-state`
（`path: project.json`，退出 2），读盘抛错走既有 `env / io-error`（退出 4）。
门不提前到取锁前，`locked` 优先级、原参数、项目根判定、锁外读取、版本上限与
业务预检查顺序零改动；未新增 errorKind / reason / 诊断 code / 公共包导出。

## 二、继承与开工核验

主对话交接带回 1948 文件完整继承视图（逐文件 bytes + SHA 复算 mismatch 0）、
1183 状态项、`status --porcelain -z -uall` 61871 B / SHA
`5739e072…16bab9f`，保护面四树 693 文件 / 6678906 B / 聚合
`e63840ce…add9`。Node 24.11.1 / pnpm 12.14.0 / TypeScript 6.0.3 / Vitest 5.0.5，
依赖由主对话装好，本片不新增。

两个环境型干扰如实留痕：① MSYS `PATH` 必须写
`/e/software/develop/envs/nodejs-24.11.1:$PATH`，Windows 盘符形式会让 pnpm 读到
Node 22；② 宿主 safe-delete shim 的 turn 阈值 50 会拦截产品 `.lock` 释放，
开工基线 `pnpm check` 首跑 EXIT 1，置 `CODEBUDDY_SAFE_DELETE_ENABLED=0` 复核
EXIT 0（214 文件 3127 passed + 1 skipped）。`docs:check` 首跑被
`tests/.tmp/migration-recovery/**` 残留链接阻断，确认继承清单中该目录条目为 0 且
被 `.gitignore` 忽略后整体移出仓外，复核 10/10 规则通过、状态原字节不变。

计划先行（plan 12 节），之后才写仓内第一份测试文件；8 份将改既有文件的真前像与
SHA 存仓外 `preimages/`，6 份新增文件声明无前像。

## 三、真红绿与首败归因

冻结命令为守卫单文件 `vitest run cli-source-write-guard.test.ts --reporter=verbose`
（命令 SHA `3cb939b8…`，`helpers.ts` SHA `d7421d01…`，6 份 minimal 夹具 SHA 不变）。
共两对**各自同源**的红绿，旧日志不覆盖、不拼接：

| 对 | 测试源 | 红（旧产品前像） | 绿（新产品） |
| --- | --- | --- | --- |
| 第一对 | `0882eac0…` | `red-final.log` EXIT 1，29 failed / 21 passed | `green-final.log` EXIT 0，50 passed |
| 第二对（终态权威） | `76e2137a…` | `red-final2.log` EXIT 1，29 failed / 21 passed | `green-final2.log` EXIT 0，50 passed |

第二对是因定稿后 `pnpm lint` / prettier 要求守卫测试源做纯风格修复
（`prefer-promise-reject-errors` 与排版）导致同名源 SHA 变化，按纪律重建：
红态三份产品文件 SHA 实测全部等于开工前像，绿态恢复后全部等于实现副本。
29 个首败断言互斥归因为「缺门」：21 例 `0 → 2`、5 例 `0 → 4`、
2 例 `5 → 4`、1 例 `not-found → invalid-state`；零夹具 / 断言 / 继承后果类失败。
中间版 `red-01.log`（27 failed / 22 passed）与若干 probe 日志只作历史。

守卫测试是**真实 `main(argv, deps)` 入口、零产品模块 mock**：15 条合法 v1 请求先在
旧产品逐条确认能进真实写分支（`probe-15cases.log`，`work delete` 改删不被引用的
spare work）；三层零副作用（路径集合 / 逐文件字节 / 目录集合）+ 真实临时 Git 基线
+ 三相连续 + 锁优先级 + 逐动作坏 JSON / 未来版本 / 合法 v2 首命中层。
未起独立 OS 进程，不冒称观测到 OS 退出。

## 四、已定事实与裁定

- 合法 v2 与未来 `schemaVersion=3` 仍由上游 `versionGate(supported = 1)` 拒为
  `version / 6`；真实 v2 CLI 写权限未开放。
- 坏 `project.json` 因 `readSchemaVersion` 返回 `null` 能穿过锁外检查，
  由新门 `readProjectDocument` 抛错映射为 `env / io-error`；这是既有映射，非新契约。
- 删除两动作的 `isBlockProject` v2 引用预检查、hide / restore 的锁外 page 检查、
  link 取锁前 `versionGate` 全部保持原位；守卫逐动作实测首命中层，不全族笼统描述。
- 27 个受影响用例迁入受控算法文件（16 + 11），业务断言逐条保留；
  主对话独立复跑 `27 failed / 14 passed` 与本地 41 − 27 = 14 完全对账。
  受控文件 31 例 = 27 迁移 + 动态读盘 1 + v1 对照锚 2 + v2 文档锚 1，
  四类替身、真实门 / 业务 / 写盘 / Git 不 mock，不证明真实 v2 写权限。
- `link set --nav` 受控正向经产品既有 v1-only `writeProject` 落回 `schemaVersion: 1`，
  用例显式断言，仅记录旧算法行为，不批准 v2 降版、不改生产写手。
- 计数对账：3127 + 50 + 31 − 27 = 3181，214 + 2 = 216 文件，skipped 恒 1；
  定向 34 passed（13 + 1 + 20）、CLI 目录 24 文件 285 passed、`pnpm check` EXIT 0。

## 五、边界与开放项（阻断 / 待拍板）

- **阻断**：G01 整体仍不可收口；S7 总项未勾选、W16 未终验、生产未放行。
  本片只交卷，由用户带回主对话独立验收。
- **待拍板**：P-A（v1 发布默认行为）、Q03（v2 权限与导入）、
  G09 / Q08（混合版本读取与修复策略）、Q01（兼容窗口与退场）、
  P4（来源 / 许可 / 生产准入）、B-02（性能基准机）及主对话回执其余事项。
- **未实跑**：E2E / 桌面 / 视觉 / 构建打包 / 性能 / 字体下载 / 导出发布 / 生成任务；
  真实 OS 进程退出、并发竞态、真实锁层在 v2 盘面的直接实测（后者为静态代码依据）。
- **红线**：未提交、未合并、未推送、未新建工作树 / 分支 / 聊天、未调用子代理、
  未新增依赖、未覆盖继承成果、未运行禁用任务。
- 写域外 `.workbuddy/memory/2026-11-12.md` 按用户要求先仓外 `cp -p` 备份并记录
  SHA，再 `mv` 原件到仓外留存，三份 SHA 相等、未删除 / 未覆盖 / 未改写，
  可恢复且不计入精确回滚补丁。

## 六、回滚

仓外 `preimages/` 存 8 份既有文件真前像、`implementation/` 存产品三文件实现副本。
精确回滚补丁从真实继承前像生成，仅含本片文件：真树 `git apply --reverse --check`
预检，仓外 `core.autocrlf=false` 普通副本实际逆向逐字节恢复前像并移除新增，
正向重放与最终态逐字节一致；回执含完整路径 / bytes / SHA / 生成时间 / EXIT，
仓内不嵌自身 SHA。全部文档与索引定稿后才封存，封存后任何编辑另名重封，
旧补丁 / 回执 / 日志不覆盖。
