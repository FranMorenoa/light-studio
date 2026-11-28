---
title: W16 S7 P3「模板两写入口只读防护」证据与边界
summary: 同源红绿对（隔离副本终态源）、计数对账、三层证据（真实 HTTP / 受控算法 / 静态调用链）、实际观察信封与未实跑项
status: draft
date: 2026-11-11
---

# W16 S7 P3「模板两写入口只读防护」证据与边界

## 1. 交付物与逐文件职责

产品（唯一写域）：

- `apps/studio/src/server/template.ts`：新增私有共享版本门
  `templateWriteVersionGate`（锁内 `readProjectDocument` 判版本，非 v2 /
  读不出 → `precondition / invalid-state`，读盘抛错 → 既有 `ioFailure`）；
  `swapTemplate` 锁回调首步设门（拒绝 path `PROJECT_FILE_NAME`）、
  `duplicateTemplate` 锁回调首步设门（拒绝 path 既有 POSIX `targetPath`）；
  导入增加 `readProjectDocument`（@psb/project-io 公开导出）与
  `preconditionFailure`（state.ts 公开导出）、`type StudioFailure`（types.ts）。
  其余逻辑、锁外顺序、no-op、诊断形状零改动。验收返修轮（2026-11-11）产品
  零改动。

测试：

- `tests/unit/studio/server/template-write-guard.test.ts`（新增，**24 条**，
  冻结 SHA `747f300f…9d83`）：真实本地 HTTP、零产品 mock 的政策守卫（v1
  两路拒写 + 零副作用三层比对、no-op 保留、锁外顺序、路由层优先级、坏 JSON /
  未来版本 / 真实 v2 的实际信封、两路三相 saved 请求）。
- `tests/unit/studio/server/template-write-algorithm.test.ts`（新增，**9 条**，
  冻结 SHA `8b41b4cd…bdbe`；验收返修轮仅改文件头注释——锁层证据层级说明与
  受控 swap 保留裁定，代码 / 替身 / 夹具 / 断言零改动）：局部受控算法回归
  （正向业务断言逐项迁入 + v1 对照锚 + 新鲜读取证明），文件头载明受控边界与
  降版声明。
- `tests/unit/studio/server/template.test.ts`（修改，13 → **8 条**）：仅迁移
  实测受影响用例（映射见计划 §5.3）；helpers.ts 零改动。

文档：计划（含 §10 返修计划）、本证据、交接、工作树手记、ROADMAP §2 一段与
§4.5 一句、docs/README.md（索引脚本生成）。

## 2. 真红绿（同命令对）

命令（红绿完全相同，唯一变量是副本 `template.ts` 为前像还是当前版）：

`node <Node绝对路径> <pnpm绝对路径> exec vitest run
tests/unit/studio/server/template-write-guard.test.ts
tests/unit/studio/server/template-write-algorithm.test.ts`

### 2.1 终态同源红绿对（验收返修补证，权威口径）

用**最终测试源**（守卫冻结 `747f300f…`、算法冻结 `8b41b4cd…`，代码 / 断言
零改动）在仓外隔离普通目录副本完成（回执
`%TEMP%\wtg-logs\repair\isolated-redgreen-receipt.json`）：

- 副本整树按验收快照 1947 文件逐字节复制，`pnpm install --frozen-lockfile`
  副本内安装，全部 `@psb/*` 链接 realpath 断言落在副本内（不解析回原工作
  树）；真实树文件全程未切换、未覆盖。
- **红态**：副本 `template.ts` 换为已核验真实产品前像（`2d191dfd…2671`＝
  继承清单原值；前像→当前 diff 仅本片 5 个产品 hunk：两处 import、版本门
  函数、两处锁回调首行接线）→ **13 failed / 20 passed，EXIT 1**
  （`repair/isolated-red.log`）。逐例归因：**12 例缺门真红 + 1 例缺门继承
  后果**（三相复制 phase3：phase2 在旧实现已真复制 guard-copy，phase3
  「目标不存在」断言继承失败；该例的 schema 信封断言本身在旧实现通过）。
  无夹具失败、无断言缺陷。
- **绿态**：副本 `template.ts` 恢复当前真实树版本（字节逐一相同）→
  **33 passed，EXIT 0**（`repair/isolated-green.log`）。

### 2.2 历史时点记录（中间历史，保留不覆盖）

1. **基线**（旧实现，原 template.test.ts）：13 passed，EXIT 0
   （`wtg-logs/baseline-template-test.log`）。
2. **首跑红**（旧实现，初版测试源）：16 failed / 17 passed，EXIT 1
   （`red-original.log`）。逐例互斥分类（按各用例**实际首先失败的断言**，
   复验返修 F1 勘误；映射回执
   `%TEMP%\wtg-reacceptance-20261112\f1-red-original-mapping.json`）：
   **直接缺门 11 项**（FAIL 序号 1、2、3、4、5、6、7、10、11、12、14）+
   **夹具准备失败 1 项**（序号 8「换版路」：初版准备删除当前 user-xx 模板后
   未把 preset 指向内置模板，锁外「当前模板读不出」先回 invalid-state 无
   path、未到新门，有门版本同样失败，终态守卫已改 preset 指向内置
   full-frame）+ **断言缺陷 4 项**（序号 9 body 信封、13 换版升 v2 信封、
   15 复制升 v2 信封、16 真实 v2 信封）= **16**。其中序号 15 首败在
   `internal/schema` 信封期望（断言缺陷），后续 guard-copy 存在是另一继承
   后果，不计入互斥首次失败统计。断言缺陷两处来源：(a) 合法 v2 在锁外旧
   `readProject` 走 `ok:false`（`schema_too_new` Result 分支，**不抛错**）→
   既有 `schema` 信封，初版误断言 `internal`；(b) template 路由对非对象 body
   回 `usage / preset|from|to`（路由形状检查），初版误断言 `usage / body`。
3. **干净红**（修正断言后同命令，**仍为中间版测试源**）：13 failed /
   20 passed，EXIT 1（`red-clean.log`）。逐例归因（返修 R2 勘误，**不得
   称 13 项全为缺门**）：11 例缺门真红 + 1 例**夹具准备失败**（第 8 例
   「换版路：合法换版请求同样零副作用」——当时版本删除当前 user-xx 模板后
   未把 preset 指向内置模板，锁外「当前模板读不出」先回 invalid-state 无
   path、未到门；同例在有门的 `green-guard-algo.log`（32 passed / 1 failed）
   同样失败，终态守卫把 preset 指向内置 full-frame 后转绿）+ 1 例缺门继承
   后果（第 13 例三相复制 phase3，同终态红归因）。
4. **实现后同命令绿**（中间版守卫源）：33 passed，EXIT 0
   （`green-guard-algo2.log`）。
5. 终态测试源的同源红绿以 §2.1 隔离副本对为准；本树内历史日志仅作过程记录。

## 3. 计数对账

- 终态逐文件例数（实测，与主对话独立实跑一致）：守卫 **24**、受控算法
  **9**、`template.test.ts` **8**；两新增合计 **33**、三文件定向 **41**
  （`repair/../final-trio.log` 与返修后复跑均为 41 passed EXIT 0）。
- `tests/unit/studio/server` 全目录：39 文件 387 passed，EXIT 0
  （`green-server-dir.log`；继承期该目录 37 文件 359 passed，+2 文件 +28 条）。
- `pnpm check`：214 文件 3127 passed + 1 skipped，EXIT 0
  （`pnpm-check4.log`；继承基线 212 文件 3099 + 1 → +2 新文件、新文件 33 条、
  template.test.ts −5 条，3127 = 3099 + 33 − 5 对账相符）。
- 期间真实首败（均已修复并留日志）：`pnpm-check.log` 算法替身类型缺
  `writeProjectV2` 声明；`pnpm-check2.log` 新文件 5 条 lint；`pnpm-check3.log`
  prettier 格式 2 文件——均为测试/格式问题，非产品失败。

## 4. 三层证据

**真实 HTTP（守卫文件，零产品 mock）**：v1 两路合法请求精确拒为
`precondition / invalid-state` + path（换版 `project.json`、复制
`templates/<to>`、复制到既有模板 `templates/user-xx`）；全树文件字节 + 路径 +
目录集合零变化，`.trash`/`.txn`/`.gitignore`/`templates/`（独立 root）与
`.duplicate-*` 不被创建，预置 `.trash/manifest.json` 原字节保持，`/api/state`
counts 不增长，盘面仍 v1 preset 不变；同名换版 no-op 仍 200 成功零字节变化；
not-found / usage / 兼容性 / 源不存在等锁外原顺序保留；token 401、body 与
preset/from/to 形状、未 open 的 not-a-project 优先级保留；坏 JSON 两路
`internal / stage=http`（实际观察：锁外旧读取抛错，门未达；恢复后回到版本门
带 path 拒）；未来版本 99 与真实合法 v2（open 与不重开两形态）两路 `schema`
信封零写入（实际观察：锁外旧读取 `ok:false`，门未达，**未到锁层**——锁层
`supported=1` 上限仅静态代码依据：`resolveWritePermission` 默认 `project`
用途、`SUPPORTED_SCHEMA_VERSION = 1`）；三相 saved 请求（两路）：自置锁
`locked`（lock 快照 pid/host/mode）→ 释放后 v1 新门带 path 拒 → 外部显式升
v2 重发同一请求仍 `schema` 信封拒、盘面 v2 原样。

**受控算法（算法文件，三层替身全声明）**：正向换版（仅改 site.preset、其余
字段深等于预备期 v1 原值、真写盘）、**不同目标连续换版**（先 editorial-black、
后 user-xx）的真实门新鲜读取拒写证据（与守卫真正复用同一 saved 请求的 HTTP
三相链分列）、复制正向（整目录复制、templateId 改写、清单收录、不自动换版、
通知路径、my-black2 校验失败不留半成品、target-not-empty + path、旧模板字节
不变、同名遮蔽、连续复制第二条 target-not-empty）；v1 对照锚：swap 锚（锁外
兼容链路真实走完〔loader 替身恰一次〕、锁内真实门拒、project.json 一字节不
变）、duplicate 锚（门先于 mkdir：templates/ 树零创建、盘面零变化、通知零
调用）。**受控 swap 保留裁定（验收已裁）**：swap 正向经真实门（盘面为测试
预备的合法 v2）放行后走 legacy `writeProject`（v1-only 写手）落盘为预备期
v1 元数据 + 新 preset，测试显式断言落盘结果（非静默）——该用例仅记录受控
环境旧算法行为，不证明真实 HTTP / 真实 v2 模板写已开放，也不代表批准 v2
降版政策；生产 `writeProject` 不改、用例保留不删。

**静态调用链**：门为两路锁回调首个业务步骤（template.ts 锁回调首行，先于锁内
旧读取 / 目标复核 / mkdir / cp / rename / writeProject / onFilesWritten）；
拒绝 path 分别为 `PROJECT_FILE_NAME` 与既有 `targetPath`；no-op 分支在锁外
不受影响；锁层 `supported=1` 行价为静态代码依据（见上）；HTTP 层对无事件
观测的取证口径：零落盘由文件快照直接观测，未监听 SSE 事件（模板路由不触发
生成事件，无相关计数接口），不以信封无值推称未分配。

## 5. 边界与未实跑项

- OS 级读盘故障（EACCES 等）未模拟——未实跑，如实标注（坏 JSON 抛错分支的
  `ioFailure` 路径为代码依据，真实抛错形态由坏 JSON 的 `internal / stage=http`
  实测佐证）。
- 受控正向不计入真实开放证据；真实 v2 换版 / 复制在产品中的既有拒绝面为
  **锁外旧读取**（守卫实测），锁层 `supported=1` 拒绝未单独实测、只列代码
  依据；本片未开放 v2 模板写、未裁决 Q03 / P-A。
- 锁内竞态时序（同实例读-写窗口被并发换盘）未做并发实测；「锁内重读以锁内
  最新盘面为准」为调用链依据，三相链只证明不依赖 open 缓存。
- 不宣布 G01 关闭、S7/W16 完成、生产放行；CLI W03/W04 另片。
