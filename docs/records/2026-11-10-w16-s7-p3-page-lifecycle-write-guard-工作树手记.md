# W16 S7 P3 页面生命周期只读防护 · 工作树手记

日期：2026-11-10。工作树 `w16-s7-p3-page-lifecycle-write-guard`（分支 `feat/w16-s7-p3-page-lifecycle-write-guard`，HEAD `ef29e08`，全程未提交）。本片接力 page-save-readonly-guard 之后的第 5 片 S7 P3 写面收口：关闭页面生命周期五路（建/复制/结构/地址/删）在 v1 项目下的写盘路径。

## 1. 卡在哪（问题定位）

`apps/studio/src/server/content.ts` 的五个 `*InsideLock` 写入口：锁层 `resolveWritePermission` 对 v1（schemaVersion=1 ≤ 2）放行，锁内函数直达业务逻辑并写盘（建页写三处、复制写三处、结构改页序、地址写 `project.json`、删除进回收区）——盘点矩阵 G01 在内容路由上的页面生命周期子面。`pageWriteOptions` 锁外那次读只为 v2 选锁用途（`block-project`），v1 下等于无版本拦截。

## 2. 试过什么

- **门的位置选型**：五个函数**首行**设门（先于 `loadPageLayers` 与一切业务判定）。对照前几片——work/collection 门在读实体前、page 保存门在 schema 后（保优先级链）——本片切片指令明确「v1 进入锁内版本门后允许优先返回 invalid-state」，且五路无「必须保留的既有优先级」授权，故统一取最早位置：v1 下一切合法请求 → invalid-state（path：建页 `project.json`、带 id 四路目标页相对路径），路由层 token/body/id/confirm/kind 校验在锁外天然保留。
- **门的实现**：本文件局部 `pageLifecycleWriteGate`，行为与 state.ts 的 `v2WriteGateFailure` 逐字同款（try/catch → env、`!ok || 非 v2` → invalid-state），但不跨模块导入私有门（红线），也不上升为全局 loader 限制；v2 下只是每请求多一次锁内读盘。
- **迁移的最大坑（两处都是测试自身问题）**：①区域替换脚本的正则把 `readPageTree` 内部调用的 `treeRoot` 首参误换成 `pageRoot`，helper 自身被破坏（mig1，5 failed）；②`intoDescendant` 的 `api(` 与 `server,` 跨了行，单行正则漏改，请求打回 v1 实例、被门拒成 invalid-state（mig2，1 failed）——用「逐字重放 + 转储」的临时诊断测试（跑完即删）定位。教训：**机械替换后必须按「裸 `server`/`root` 标识符」再扫一遍区域，不能只信单行正则**；临时诊断文件必须当场删除并核 git status。
- **迁移策略**：五路正向用例迁独立 v2 实例（typical 复制 + `writeProjectV2`，页面文件保持 v1 形状——既有 legacy 页分派行为，注释写明不裁决 G09/Q08）；作品与 GET 读链路留在 v1 实例原样；delete describe 的首页保护用例适配「v2 实例初始无 `.trash`」（目录原本不存在也要证明拒绝后未创建）；建页成功断言改为 v2 layout 形状。
- **分层事实不动**：坏 `project.json` 在锁外 `pageWriteOptions` 预读即抛（internal / stage:http）、未来版本在锁层被拦（invalid-state 无 path）——两者都先于新门，按实际观察记录进证据，不改形状。

## 3. 需要谁拍板

无。本片在授权写域内完成，无新增开放问题；G01 剩余写面（内容创建/删除、导入）、G09、Q08、兼容窗口的裁决都已在既有未决清单里，不由本片代裁。

## 4. 首败记录（不洗掉）

1. `red-run1.log`（红测，EXIT=1）：7 failed / 9 passed，全部对应「旧实现仍允许 v1 五路写盘」——干净红基线，一次跑成，无夹具返工。
2. `content-write-mig1.log`（EXIT=1）：5 failed——正则误伤 helper 定义（测试自身）。
3. `content-write-mig2.log`（EXIT=1）：1 failed——多行调用漏改（测试自身）。
4. `pnpm-check1.log`（全量门禁首轮，EXIT=1）：prettier 格式（本轮三个测试文件），非产品失败。格式化后 `pnpm-check2.log` EXIT=0（206 文件 3,032 passed + 1 skipped）。

## 5. 边界阻断与交接

- 本轮写域：产品仅 `content.ts`；测试 1 新 2 迁/补；helpers.ts 零改动。临时诊断测试已删除。
- 保护面复算：693 文件 / 6,678,906 B、聚合 SHA `e63840ce…add9` 一致；black-gold quarantine 0/0/0；两份矩阵 SHA 未动；1908 文件视图复核白名单差异仅本轮写域。
- 回滚材料：仓外 `w16-s7-p3-page-lifecycle-workspace/`（6 文件前像 + SHA + rollback.patch；新文件 5 个直接删除）。
- 完整交接见 `docs/dev/w16-s7-p3-page-lifecycle-write-guard-handoff.md`，证据见同名 evidence。**交回主对话独立验收；本手记不宣布验收。**

## 6. 验收返修轮（2026-11-10）

主对话独立复核未发现产品门实现错误，暂不验收原因是四处测试证据缺口；返修只动守卫测试与本片文档，产品零改动。

- **同请求先拒后过**：原「同实例外部升 v2」describe 标题称五路先拒、实际只发一个建页请求且升级前后 body 不同——整块替换为按路由五个隔离实例的参数化 describe：同一服务/root 先拒（全树递归零副作用）→ 外部升 v2（目标 ID 不变）→ 重发同一个保存的请求描述（method/URL/body/headers 引用不变）。教训：标题宣称与断言必须一一对应，「同请求」要用保存的请求对象保证，不能靠人眼。
- **锁恢复**：locked → 释放测试自置的产品锁 → 同请求 v1 invalid-state → 同实例升 v2（同 ID）→ 同请求成功，三相同请求；只动本临时项目内的锁文件。
- **零副作用补面**：全树递归快照（路径集合 + 原始字节）+ `.gitignore`/`.txn` 不创建断言 + 预置 `.trash/manifest`（`[]`）字节保持；快照在 HTTP 返回且 `.lock` 消失后采集，不把产品锁瞬态判成副作用；不制造未完成事务。
- **首败**：返修轮 `pnpm-check.log` EXIT 1（prettier 格式，守卫文件），格式化后 206 文件 3,037 passed + 1 skipped；计数对得上（+5 = +10 同请求例 −6 旧升级例 +1 锁拆分例）。旧红绿与首败日志未覆盖。
- **勘误**：handoff §7/evidence §7 改为「5 既有差异 + 5 新增、helpers.ts 零变化、2 个改动测试」；表述统一为「运行结果证明同请求与无 open 缓存，锁内读取位置来自代码调用链」。
- 等待主对话复核；本手记不宣布验收。
