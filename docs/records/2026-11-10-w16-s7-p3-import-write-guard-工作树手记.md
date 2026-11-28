# W16 S7 P3 v1 导入写入口只读防护 · 工作树手记

日期：2026-11-10。工作树 `w16-s7-p3-import-write-guard`（分支 `feat/w16-s7-p3-import-write-guard`，HEAD `ef29e08`，未提交）。来源树 `w16-s7-p3-page-lifecycle-write-guard` 只读，1143 项继承成果全部保留。

## 1. 卡在哪（问题定位）

`apps/studio/src/server/import.ts` 的 `applyImport → withWriteLock → applyInsideLock`：锁层 `resolveWritePermission` 默认用途 `supported=1`，v1（schemaVersion=1）完全放行——v1 项目下任意合法导入请求都真实复制原件、写 `assets.json`、建作品并触发后台补齐，违背 D-227「v1 维持只读」。这是盘点矩阵 G01 的导入写面（Q03 记录为「在 v2 被版本门拒绝；无测试」——v1 侧连拒绝都完全没有）。

## 2. 试过什么

- **门的位置**：`applyInsideLock` 函数体第一行（先于 assets 索引读取、源文件 stat/哈希/解码、复制、目录创建、ID 生成、写盘与 `onFilesWritten`），判定用**这次锁内**的 `readProjectDocument`，不用 open 缓存。对照前几片：work/collection 门在读实体前、页面生命周期门在五函数首行——本片只有一个写入口，位置无分歧。
- **门的实现**：本文件私有 `importWriteGate`（try/catch → 既有 env 信封；`!ok || 非 v2` → `precondition/invalid-state`）。不共享 content.ts / state.ts 的私有门（红线：不跨模块引私有门），语义逐字对齐。path 统一 `project.json`——导入 id 未生成、目录在项目外，没有目标实体相对路径可指。
- **红测两轮归因**：第一轮 11 failed 里混了 3 个测试自身缺陷（token 失败信封实际是传输层形状 `reason` 在顶层，不是业务 precondition 嵌套；locked 步骤误等测试自置的 `.lock` 消失；v2 换盘步骤零写入基线被上一步污染）；修完得到干净红 8 failed / 6 passed，全部归因产品缺门。实现后又有 3 个测试基线口径缺陷（夹具本就含 `assets/`；恢复 project.json 后与坏版本基线比对 ×2）——这 3 条的产品信封断言当时已通过。最终同命令 14/14 绿。四份日志分存（red-first / red-second / green-after-impl / green-final），首败不洗掉。
- **受控回归的模块替身**：`vi.mock` 用相对源码路径 `packages/skill-cli/src/index.js`（根 node_modules 无 @psb 链接，包说明符从测试文件不可解析；check.test.ts 同款先例）。替身只放行锁一层；门、算法、图片处理、落盘全部真实。首跑 6 failed 是 ULID 生成器少一位（22+1+2=25，schema 要求 26 位）——测试自身缺陷。
- **范围外受影响测试的最小处置**：政策关闭 HTTP 导入后，`build.test.ts` D-094 与 `media.test.ts` beforeAll 的导入设置不可达（media 整文件 15 条被 beforeAll 崩溃拖成跳过）。两处都按 `build.test.ts` 既有先例（上一片把 `/api/save` 改 `writeProjectLocked` 做夹具准备）改为 `seedImportedAsset` 直写器：真实 `renderVariants` / `writeTextAtomic` / 产品锁，逐字节复刻导入产物；主体断言（D-094 清单、读图回退）一条未删。`tests/perf/measure.test.ts` B-01/B-03 用 `applyImport` 测量，在 vitest 排除清单且任务书明令不改性能脚本——**未动**，留证据报告。

## 3. 需要谁拍板

无新增。既有未决继续开放，不由本片代裁：

1. **Q03（v2 写入面是否含素材导入/作品/合集管理）**：本片只固定现状（v1 拒写 + v2 锁层拒写），升 v2 后同请求仍拒是实测事实，不是「待开放」的承诺。若未来裁决开放 v2 导入，需配套改锁用途、门语义与本片受控测试的转正，另开 ADR。
2. **性能脚本 B-01/B-03 场景**：v1 导入关闭后 `measure.test.ts` 的 50 张导入测量在真实产品上不可达，需要站长裁决（等 Q03、改 v2 夹具、或改为受控测量口径）。属范围外，本片不动。
3. G01 是否全面关闭由主对话对照盘点矩阵裁决；G09/Q08、Q01（兼容窗口/退场）、作品/合集创建删除等写面继续开放。

## 4. 首败记录（不洗掉）

1. `red-first-run.log`（EXIT=1）：11 failed / 3 passed——含 3 个测试自身缺陷，已注明。
2. `red-second-run.log`（EXIT=1）：8 failed / 6 passed——干净红基线。
3. `green-after-impl.log`（EXIT=1）：3 failed / 11 passed——产品信封已绿，剩余全是测试基线口径缺陷。
4. `three-files-1.log`（EXIT=1）：6 failed / 25 passed——受控文件 ULID 长度缺陷。
5. `server-dir-final.log`（EXIT=1）：build.test.ts 1 条 + media.test.ts 文件级失败——范围外受影响测试，按先例处置。
6. `pnpm-check-final.log`（EXIT=1）：lint 2 errors（`import()` 类型注解、未用 `readdir`，均为新增测试文件）。
7. `pnpm-check-final2.log`（EXIT=1）：Prettier 2 文件样式。
8. 最终 `pnpm-check-final3.log` EXIT=0（208 文件 3,052 passed + 1 skipped），`server-dir-final2.log` EXIT=0（33 文件 312 条），`three-files-final.log` EXIT=0（31 条），`green-final.log` EXIT=0（14 条）。

## 5. 边界阻断与交接

- 本轮写域：产品仅 `import.ts`（+1 import、+1 私有函数、+2 行调用）；测试 2 新 + 3 迁/修（import.test.ts、build.test.ts、media.test.ts）；`helpers.ts` 与 `packages/*` 零改动；`content.ts`/`state.ts`/`routes.ts` 等已验收守卫零触碰。
- 保护面复算：693 文件 / 6,678,906 B、聚合 SHA `e63840ce…add9` 开工与收尾一致；black-gold `quarantined` / unknown / 0/0/0；两份矩阵 SHA（`02981946…` / `db49cb6f…`）与 `package.json` / `pnpm-lock.yaml` SHA 保持回执值。
- 回滚材料：仓外 `w16-s7-p3-import-guard-work/`（6 文件前像 + SHA + `w16-s7-p3-import-write-guard-rollback.patch`，`git apply --reverse --check` 实测通过；6 个新文件由逆向 hunk 删除）。
- 完整交接见 `docs/dev/w16-s7-p3-import-write-guard-handoff.md`，证据见同名 evidence。**交回主对话独立验收；本手记不宣布验收，不宣布 G01 关闭、Q03 已定、S7/W16 完成或生产放行。**

## 6. 主对话事实勘误与验收归属（2026-11-10）

红 2 的原始日志为 8 failed / 6 passed，旧 9/5 误记已按证据 §8 修正；8 个失败来自应拒绝却成功的响应，不能把空批次与全重复也写成已经产生新增落盘。迁移保留的是业务覆盖，HTTP state 数量取证改为受控盘面数量与回调收集器，非断言逐字照搬。执行终态为 1152 项 / 1920 文件，相对基线 6 改 + 6 新。

主对话独立全量、文档、差异、回滚预检与保护面核验通过，验收归属见 [验收记录](../dev/w16-s7-p3-import-write-guard-master-acceptance.md)；本手记原交付时点的等待验收表述保留。性能 B-01/B-03 测量暂停，等待 Q03 明确后再定口径；S7/W16 未完成，生产未放行。
