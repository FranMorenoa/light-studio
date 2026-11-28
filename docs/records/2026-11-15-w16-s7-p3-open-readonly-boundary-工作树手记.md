# W16 S7 P3「G14 打开 / 状态 / 迁移计划只读边界」· 工作树手记

日期：2026-11-15。工作树 `w16-s7-p3-open-readonly-boundary`（分支
`feat/w16-s7-p3-open-readonly-boundary`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，未提交）。
继承权威是管理交接包 `inherited-manifest.json`（**2000 文件**）与 `inherited-status.z`
（`git status --porcelain -z -uall` 原字节，**65371 B / 1240 项** / SHA
`25c16c75a2795c2a63232b4926ae077743d0aad81fa0556580cdccea8217f653`），不是干净 HEAD。
开工实核：暂存空、根无开发协调锁、2000 文件逐 bytes/SHA `missing` / `different` / `extra` 全 0、
status 原字节相等、包与锁一致、48 个 `@psb` 链接 realpath 全在本树、四保护前缀 693 文件 /
6678906 B / 聚合 `e63840ce…` 一致。相对上一片冻结终态（1999）差异为：新增管理验收文档 1 篇、修改
`docs/README.md` 与 `docs/ROADMAP.md`、零删除。`docs/ROADMAP.md`（543482 B / `edaa0802…`）与
`docs/README.md`（78254 B / `816c9cf5…`）的真实继承前像已存仓外；六新增确认无前像。

## 1. 本片做了什么

只把旧矩阵 G14 缺的**文件元数据、目录集合、事务与产物现场**保护补成当前实现回归证据，零产品源码改动。
按「先计划并自检，再写测试」落地：计划文档 17 项自检 17/17，随后两份零 mock 测试共 **13 例**（库层
L1–L7 共 7 例、Studio 真实回环 HTTP S1–S6 共 6 例，其中助手自证 2 例分列），定向 2 文件 13 passed、
原定六文件组合 32 passed（7+6+4+2+2+11）、G09 库层单列 9 passed、`pnpm check` **226 文件 3261 passed
+ 1 skipped**（管理基线 224 / 3248+1，精确 +2 文件 / +13 用例、skip 保持 1、lint 仍 3 warnings）。

补齐的关键事实：`open()` 只做 `resolve` + `isProjectRoot` + `loadStudioLayers` + 内存赋值，不写盘；
`state()` 经 `lockSnapshot` → `readLockInfo`，`.lock` 缺失走 `ENOENT → {ok:true,value:null}`，**不创建锁**；
`StudioMigration.plan()` 与 `planProjectMigration` 都是纯内存计划（v2 早退 `already-v2`，v1 走
`projectToV2` / `pageToV2`），三个入口后源树路径集合、`kind`、文件字节、文件与目录 `mtimeMs`（含根）
全等；`.txn` / `migrations` 存量哨兵不被隐式 recover 或删除；真实 Git 基线（`HEAD` / status 原字节 /
index）三步后不变。合法 v2 全部由真实 writer + reader 复核，零产品模块 mock。

仓内写域恰八文件：两份测试、计划 / 证据 / 交接 / 手记四份文档、`docs/ROADMAP.md` 两处最小同步、
`docs/README.md` 仅官方 `--write-index` 生成。产品源码、既有测试 / helpers / fixtures、仓内脚本、旧矩阵、
冻结契约、资产、包 / 锁全部零写。

## 2. 卡在哪 / 试过什么

**业务断言没有首败**：两新增 13 例与六文件组合 32 例首跑即绿，未强造产品红态、未为凑数量加 `it`。
一次真实首败在 `pnpm check`，已归因并保留原日志：

`pnpm check` 首跑 EXIT 1：4 文件失败 / 222 通过（226）、2 用例失败 / 3252 通过 / 8 skipped（3262）。
四条失败**全部落在既有测试的 setup 阶段**，与本片断言无关：`export.test.ts` 与
`template-write-guard.test.ts` 的 `cp` 报 `UNKNOWN: unknown error`（`lstat` / `chmod`），
`tests/fixtures/git-service/commands.test.ts` 的 `git status` 子进程退出码 `3221225773`（`0xC0000409`），
`tests/unit/skill-cli/build.test.ts` 断言 `expected 4 to be +0`（build 子进程退出码）。

根因判断：首版 Studio 测试用 `afterAll` 统一停服，同批 5 个服务实例同时存活，且每例对夹具逐文件
`utimes`（freeze），watcher 把逐文件时间戳变更放大成事件流，抬高同批并发的文件系统与子进程压力。
最小修复只动本片测试：① 每例结束立即 `finish()` 停服、`afterAll` 仅兜底；② 删除 Studio 侧
`freezeMtimes`（库层保留，因为库层没有 watcher），并在头注释写明原因与首败实测。未删断言、未放宽
口径、未改产品、未用宽泛目录 / 时间忽略。修复后同源复跑三条命令全绿（13 / 32 / 226·3261+1）。

**助手侧还有两处工具首败（均另名留档）**：① 本轮在 Git Bash 用 `export PATH="E:/software/...:$PATH"`
不生效，`which node` 仍指托管 `v22.22.2`，pnpm 报 `ERR_PNPM_BAD_RUNTIME_VERSION`；改为 POSIX 形式
`/e/software/develop/envs/nodejs-24.11.1` 后恢复 `v24.11.1` / pnpm `12.14.0`。② 首版 Studio 测试的
并发压力即上文首败，属实测取舍，不是格式或脚本问题。

一处建模取舍：Studio 侧**不能**沿用库层的「把夹具 mtime 固定到 2020-01-01」做法——watcher 会把逐文件
`utimes` 放大成事件风暴，反过来干扰同批并发的既有 Studio 测试；改法是放弃 Studio 侧 freeze，只比较
入口前后实际 `stat` 值（精确相等，不加容差），并对 `.studio/session.json` 与根 mtime 一并比较。

## 3. 需要谁拍板

1. **Q08 混合版本修复策略与诊断归属（主对话 / 产品 / 架构）**：仍无政策许可。本片不实现隐式升级 /
   降版 / 修复入口，不新增诊断 code，不把 `project.schema_too_new` 的 `diagnostics` 信封说成已修复。
2. **恢复（recover）语义与 G05 偏差（产品 / 架构）**：L5 / S4 只证明读取与计划不隐式 recover 存量现场，
   哨兵明示「非合法事务」；合法事务的 recover 语义、`.txn` 与冻结规格 `migrations/<id>/preimage` 的
   不一致不在本片，本片不手写真项目锁。
3. **G14 / G09 整体 / G01 / S7 / W16 的关闭与生产放行（主对话）**：本片只交候选，不自行宣布验收通过；
   请独立复跑三条单测命令与 `pnpm check`，并复核八文件写域、2000 继承视图、693 保护面与补丁往返。

## 4. 未执行与残余

未执行 E2E / 桌面 / 视觉 / 打包 / 性能 / 字体下载 / 资源生成 / 真实网络发布 / 真实额度；OS 级读盘故障
未模拟；watcher 事件流未观察（不订阅 SSE，不作「零事件」承诺）；未调用 `applyProjectMigration` /
`recoverProjectMigration`，未做真实发布 / 构建 / 导出 / 导入任务。

Q01 / Q03～Q07、PR-01 / PR-02、P4、B-02 保持原归属；P3 兼容窗口与退场条件仍待裁决。
本片仅交候选，交回主对话独立验收；G14 与 G09 整体 / G01 / S7 / W16 均不关闭，W16 未终验，生产未放行。

精确回滚以 **2000 真实继承前像**为基准（非 HEAD）：真树仅 `git apply --reverse --check`，仓外
`core.autocrlf=false` 普通草稿仓实际逆向 / 正向逐 bytes/SHA，三表全空才通过；补丁自身 SHA 只入仓外回执。
封存后仓内零编辑，任何编辑须另名重封重验。

## 5. 主对话验收返修 R1–R3（2026-11-15 续）

交卷候选经主对话独立验收后提出三条 finding；返修仍在原树、原分支、原 HEAD 上进行，未开新树 / 分支 /
聊天，未提交、未合并、未推送。开工先核现场：交卷候选冻结视图 2006 文件 / 聚合 `1bd588eb…` 的
`--verify` 三表全空，说明候选未被外部改动；八文件「返修前」内容复制到仓外 `preimages-repair/`（回执
`g14-repair-preimages.json`，8/8 逐 bytes/SHA 自校验）。零漂移，未覆盖任何既有回执与首败日志。

三条 finding 的实质都是「证据强度」，不是产品行为：

1. **R1（L4 / L5 / L6 单次比较冒充逐入口）**：原先三个用例只在 read + plan 都结束后比较一次，
   两个入口之间的写入会被同一段基线掩盖。改为每个入口各自「基线 → 调用 → **立即**比较」：
   L5 每段后都重查哨兵字节 / `readdir` / `.lock` / 其余 artifact；L6 每段后都重比 HEAD、status 原字节、
   `ls-files -s`，并各自比较源快照。业务断言逐字保留。
2. **R2（`problems ?? []` 把缺失当空）**：`state()` 实现一定返回 `problems`，`?? []` 会让「字段缺失」
   静默通过。改为 `Object.keys(value).toContain('problems')` + `toEqual([])`，并保留 open **不含**
   `problems` 的独立反例断言。材料中的信封描述同步为「state 一定带、open 一定不带」。
3. **R3（助手自证复用旧基线）**：原先在同一基线上连续变异、靠恢复现场复用基线，`toThrow()` 可能是
   先前残留差异（尤其父目录 mtime）触发。改为每项「恢复现场 → **重新取基线** → 单一变异」，并断言
   `diffTrees` 的差异**恰为目标项**：结构轴用 `{mtime:false}` 的结构视图（结构操作必然改父目录 mtime，
   属 mtime 轴），mtime 轴用完整视图，分别得到 `+empty2` / `-empty1` / `+b.txt` / `bytes:a.txt` /
   `kind:a.txt` / `kind:empty1` 与 `mtime:a.txt` / `mtime:sub` / `mtime:.`。

新增两个仓外自检脚本：`g14-repair-plan-selfcheck.mjs`（23 项，先于改测试）与
`g14-repair-static-check.mjs`（38 项，机械复核逐入口顺序、`problems` 键存在、禁用 `?? []`、独立基线与
「差异恰为目标项」、双视图分工、零 mock、用例数 7+6）。前者 23/23；后者首跑 4 项 FAIL——S1 / S2 的
`it` 标题不以编号开头，切片器按 `it('S1` 取到空串误判；改按顶层 `describe('S1（` 取块后 38/38。首败
日志与回执另名保留，未改测试源。

验证按执行令串行、全部以返修终态源复跑：定向两新增 **2 文件 / 13 passed**、原定六文件组合
**6 文件 / 32 passed（7+6+4+2+2+11）**、G09 库层单列 **1 文件 / 9 passed**、scoped prettier EXIT 0、
`pnpm check` **226 文件 / 3261 passed + 1 skipped**（lint 仍 `3 problems (0 errors, 3 warnings)`）、
官方索引 → `docs:check` → `git diff --check` 三条 EXIT 0。`pnpm check` 本轮**首跑即绿**，未复现首版的
环境性失败（Studio 侧仍不 freeze、每例即时停服）。

一处口径保留：Studio 侧不冻结夹具时间，S6 加了一次同内容重写实测
（`probeFirst=1794755390892.3481` → `probeSecond=1794755390893.3481`，`advanced=true`，`deltaMs=1`），
只作单点记录——mtime 轴能确认的是「入口改了就必被检出」，不是「同刻度内重写一定可观察」。

回滚改为两个**互斥**补丁：A 仅撤返修（基准=管理验收前像 2006）、B 撤整片（基准=原继承前像 2000）。
真树只 `git apply --reverse --check`；仓外 `core.autocrlf=false` 草稿仓双向往返、三表全空。仍只交候选，
不关闭 G14 / G09 整体 / G01 / S7 / W16，不放行生产。
