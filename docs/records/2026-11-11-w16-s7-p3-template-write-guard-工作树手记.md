# 2026-11-11 · w16-s7-p3-template-write-guard 工作树手记

## 一、本片做了什么

只收 G01 审计矩阵坐实的两组模板源写面（W01/W02）：`POST /api/template`
实际换版写 `site.preset` 与 `POST /api/templates/duplicate` 复制写
`templates/<to>/`。template.ts 新增私有共享版本门
`templateWriteVersionGate`，在两路**既有写锁回调的首个业务步骤**调
`readProjectDocument` 读当前盘面，非 v2 或读不出有效文档一律
`precondition / invalid-state` 拒写（换版 path `project.json`、复制 path
既有 POSIX `targetPath`），读盘抛错走既有 `ioFailure`；未新增诊断 code，
未改 schema / 锁用途 / 路由 / 模板语义 / 生产 loader；锁外形状 / 读取 /
模板 / 兼容性检查顺序与同名换版 no-op（锁外、零写）保留。政策依据
ADR-0078 / D-227、data-model.md §11.3-5。

## 二、继承与开工核验

新树由主对话建树并完整带入 1941 文件（缺失 0 / 差异 0 / 多余 0）、
Git 1174 项（126 modified + 1048 untracked，status -z 61369 B /
SHA `141145d4…533e` 与仓外交接件逐字节同）、保护面 693 文件聚合
`e63840ce…add9` 与六锚点开工实算一致。依赖
`pnpm install --frozen-lockfile` 前后 package.json / pnpm-lock.yaml 逐字节
不变，TypeScript 6.0.3。基线 template.test.ts 13 passed。

## 三、真红绿与首败归因（验收返修 R2 勘误后口径）

**终态同源红绿对**（返修补证，权威口径）：最终测试源（守卫 `747f300f…` /
算法 `8b41b4cd…`，代码与断言零改动，算法仅注释修订）在仓外隔离普通目录
副本（验收快照 1947 文件逐字节复制、副本内 `pnpm install --frozen-lockfile`、
`@psb/*` 链接 realpath 全断言在副本内）上完成，红绿命令完全相同：

1. 红态（副本 `template.ts` 换为已核验真实前像 `2d191dfd…`，前像→当前
   diff 仅本片 5 个产品 hunk）：**13 failed / 20 passed，EXIT 1**。逐例归因：
   12 例缺门真红 + 1 例缺门继承后果（三相复制 phase3——phase2 在旧实现已
   真复制 guard-copy，phase3「目标不存在」断言继承失败；其 schema 信封断言
   本身通过）。无夹具失败、无断言缺陷。
2. 绿态（副本恢复当前 `template.ts`，字节与真实树逐一相同）：33 passed，
   EXIT 0。真实树文件全程未切换、未覆盖。

**历史时点记录**（中间版测试源，日志保留不覆盖，不作为终态口径）：

1. 首跑红（旧实现）：16 failed / 17 passed。**逐例互斥分类**（复验返修 F1
   勘误；按各用例实际首先失败的断言，映射回执
   `%TEMP%\wtg-reacceptance-20261112\f1-red-original-mapping.json`）：
   直接缺门 11 项（序号 1、2、3、4、5、6、7、10、11、12、14）+ 夹具准备
   失败 1 项（序号 8「换版路」：初版准备删除当前 user-xx 模板后未把 preset
   指向内置模板，锁外「当前模板读不出」先回 invalid-state 无 path、未到新
   门，有门版本同样失败，终态守卫已改 preset 指向内置 full-frame）+ 断言
   缺陷 4 项（序号 9 body 信封、13 换版升 v2 信封、15 复制升 v2 信封、16
   真实 v2 信封）= 11 + 1 + 4 = 16。序号 15 首败在 `internal/schema` 信封
   期望（断言缺陷），后续 guard-copy 存在是另一继承后果，不计入互斥首次
   失败统计。断言缺陷两处来源：(a) 合法 v2 在锁外旧 `readProject` 走
   `ok:false`（`schema_too_new` Result 分支，不抛错）→ 既有 `schema` 信封，
   初版误断言 `internal / stage=http`；(b) template 路由对非对象 body 回
   `usage / preset|from|to`（路由形状检查），初版误断言 `usage / body`。
2. 干净红：13 failed / 20 passed——**并非全为缺门**：11 例缺门真红 +
   1 例夹具准备失败（第 8 例「换版路」：当时版本删除当前 user-xx 模板后
   未把 preset 指向内置模板，锁外「当前模板读不出」先回 invalid-state 无
   path、未到门；同例在有门的 green-guard-algo.log（32 passed / 1 failed）
   同样失败，终态守卫把 preset 指向内置 full-frame 后转绿）+ 1 例缺门继承
   后果（第 13 例三相复制 phase3）。
3. 实现后同命令绿（中间版守卫源）：33 passed。
4. 三文件定向 41 passed；`tests/unit/studio/server` 39 文件 387 passed；
   `pnpm check` 214 文件 3127 passed + 1 skipped（3099 + 33 − 5 对账相符；
   终态逐文件例数：守卫 24、算法 9、template.test.ts 8）。过程中的真实
   首败均留日志并修复：算法替身类型缺 `writeProjectV2` 声明、新文件 5 条
   lint（替身泛型断言 / 未用变量 / 动态 import 解构触发 unbound-method）、
   prettier 格式 2 文件——均为测试 / 格式问题。

## 四、已定事实与裁定

1. **受控 swap 保留（验收已裁，不再是待拍板项）**：swap 受控正向在合法 v2
   盘面经真实门放行后，产品 `writeProject`（v1-only 写手）落盘为预备期 v1
   元数据 + 新 preset。这是 legacy 写径的既有行为，测试显式断言落盘结果并
   在文件头声明（非静默降版）。该用例仅记录受控环境旧算法行为，不证明真实
   v2 / HTTP 换版已开放，也不代表批准 v2 降版政策；生产 `writeProject` 不
   改、用例保留不删。
2. **合法 v2 的拒绝层**：模板两路由的守卫 HTTP 实测到的是锁外旧读取拒绝面
   （`ok:false` → `schema` 信封；坏 JSON 才抛错走 `internal / stage=http`），
   **未到锁层**；锁层 `supported=1` 上限仅静态代码依据
   （`resolveWritePermission` 默认 `project` 用途、
   `SUPPORTED_SCHEMA_VERSION = 1`），未做锁层直接实测。
3. **无产品可观测面**：模板路由不产生生成类事件、无通知计数接口；HTTP 层
   零落盘由文件 / 目录快照直接观测证明，未新增产品可观测接口。

## 五、边界与开放项

- 未动：packages/*、state.ts / content.ts / import.ts、helpers.ts、保护树、
  依赖与锁文件、历史矩阵与上游审计文档；未清理继承 untracked，未提交 /
  合并 / 推送，未建树 / 分支 / 协调锁；返修轮产品零改动，写域仅七文件。
- G01 仍未关闭：CLI `psb content` 六动作 11 写子分支（W03）与
  `psb link set` 四 mode（W04）另片；P-A 随 P3 发布分派政策；Q03 / Q08 /
  G09 / Q01、Q03～Q08 兼容窗口与退场继续开放。
- **S7 总项未勾选，W16 未终验，生产未放行**——本片不得据此宣布任何总项
  关闭。

## 六、回滚

执行期回滚件在仓外 `%TEMP%\wtg-logs\`（`rollback.patch` 真前像 → 交付轮
终树，双向实验回执 `rollback-verify.json`；四将改文件真前像
`preimages\`）。**返修轮重封**：`wtg-logs\repair\rollback-r2.patch`（真前像
→ 返修后终树，双向实验回执 `rollback-r2-verify.json`；七返修域文件真前像
在 `%TEMP%\wtg-acceptance-20261111\repair-preimages\`）。两套补丁均不触碰
索引，旧件保留。仓内文档只引用回执位置，不嵌自身 SHA。
