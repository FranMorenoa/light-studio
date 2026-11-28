---
title: W16 S7 P3 页面生命周期只读防护证据说明
summary: 五路 v1 拒写的红绿命令、真实 EXIT、信封观察与证据边界
status: living
updated: 2026-11-10
sources:
  - docs/dev/w16-s7-p3-page-lifecycle-write-guard-plan.md
  - apps/studio/src/server/content.ts
  - tests/unit/studio/server/page-lifecycle-write-guard.test.ts
---

# W16 S7 P3「页面生命周期只读防护」证据说明

本文只记录本轮实际执行过的命令与观察到的行为；未执行项见 §6，没有的东西不写成有。

## 1. 红绿命令与真实结果

| 步骤 | 命令（均在仓库根执行） | EXIT | 结果 |
| --- | --- | --- | --- |
| 红测（旧实现） | `pnpm exec vitest run tests/unit/studio/server/page-lifecycle-write-guard.test.ts` | 1 | **7 failed / 9 passed（16 例）**——失败全部对应「五路合法 v1 请求仍成功写盘」（建页、复制/结构/地址/删除四发、v1 内 v2 页绕过、升版前基线、坏项目恢复后放行、未来版本恢复后放行、锁释放后放行）；9 个通过项均为既有行为（路由层 usage、v2 成功流、坏项目 internal 信封、未来版本锁层拦截、锁冲突 locked、真实 v2 拒绝面） |
| 转绿（同命令，content.ts 加门后） | 同上 | 0 | 16 passed |
| 迁移后定向 | `pnpm exec vitest run tests/unit/studio/server/content-write.test.ts` | 0 | 45 passed（迁移过程见 §3） |
| 补强后 v2-page | `pnpm exec vitest run tests/unit/studio/server/v2-page.test.ts` | 0 | 2 passed（原 1 例断言未动，新增 1 例） |
| 定向组合 | `…vitest run tests/unit/studio/server/content-write.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/page-lifecycle-write-guard.test.ts` | 0 | 3 文件 63 passed |
| 定向组合复跑（prettier 格式化三个测试文件之后） | 同上 | 0 | 3 文件 63 passed（`directed-combo2.log`，确认格式化未改变行为） |
| 目录级 | `pnpm exec vitest run tests/unit/studio/server` | 0 | 31 文件 292 passed（上片为 30 文件 275 passed；+1 新文件、+17 例 = 16 守卫 + 1 v2-page 补强） |
| 全量门禁首轮 | `pnpm check` | 1 | **首败：prettier 格式**（本轮三个测试文件），非产品失败；typecheck 通过、依赖边界通过（0 violations）、lint 0 errors / 3 warnings（全部在继承 UI 文件，非本轮写域） |
| 全量门禁复跑 | `pnpm check`（prettier --write 三文件后） | 0 | 206 文件 3,032 passed + 1 skipped（上片 205 文件 3,015 + 1；+1 文件、+17 例，对得上） |

日志留档（仓外）：`C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-page-lifecycle-workspace/logs/`——`red-run1.log`（红基线，唯一红跑，未覆盖）、`green-run1.log`、`content-write-mig1.log`（迁移首跑，测试自身缺陷 5 failed，见 §3）、`content-write-mig2.log`（1 failed，多行调用漏改，见 §3）、`content-write-mig3.log`（45 passed）、`v2-page-strengthen.log`、`directed-combo.log`、`dir-suite.log`、`pnpm-check1.log`（首败）、`pnpm-check2.log`（全绿）。

## 2. 五路拒绝信封与零副作用（实测）

v1 项目（typical 夹具）下的实测形状（`page-lifecycle-write-guard.test.ts` 描述 1）：

- 建页 `POST /api/content/page` → `precondition / invalid-state`，`path: "project.json"`（此刻尚未生成 id）。
- 复制 / 结构 / 地址 / 删除 → 同形状，`path: content/pages/<目标页 id>.md`。
- 零副作用用原始字节与路径集合证明：`project.json`、四页、DW002、`collections.json` 字节不变；`content/pages` 清单不变；**`.trash` 与 `.txn` 目录不被创建**（夹具原本不存在，拒绝后仍不存在）。
- 盘面仍是 v1（`schemaVersion: 1`）：拒写不隐式升版。
- v1 内直写一个带 `layout` 的 v2 页文件后，其 duplicate / delete 同样拒写（path 指向该页）——不能绕过。
- 路由层校验保留在门之前：confirm 非 true、id 非 ULID、structure 空体、address 缺 locale、create `kind: home` → 既有 usage，零写入。

## 3. 迁移过程（两次测试自身缺陷，产品未动）

- `content-write-mig1.log`（EXIT 1，5 failed / 40 passed）：区域替换脚本的正则把 `readPageTree` 内部调用的首参 `treeRoot` 也误替换成了 `pageRoot`（负向先行没排除它），helper 自身被破坏——修正 helper 定义后复跑。
- `content-write-mig2.log`（EXIT 1，1 failed / 44 passed）：**多行调用漏改**——`intoDescendant` 的 `api(\n      server,` 是跨行写法，单行正则 `\bapi\(server,` 没碰到它，请求打到了 v1 实例、被版本门拒成 invalid-state。用逐字重放的临时诊断测试（跑完即删）定位后改为 `pageServer`，`content-write-mig3.log` 45 passed。教训已写进工作树手记。

## 4. 同实例升版由拒转成功（不用 open 缓存）

同一实例（`page-lifecycle-guard-upgrade`）上先拒（invalid-state），随后**外部显式升 v2**（清 pages 目录 + 真实 `writeProjectV2` + 两个 v2 形状页面，不重新 open）后重发同类合法请求，全部成功且落盘正确：新建页带 `layout`（`mode: blocks` + `blocks: []`）且无 `modules`；复制页地址逐语言 `-2`、不复制导航；结构换位轮转 order 落盘；地址只改 `project.json` 目标语言条目、页面文件字节不动；删除进 `.trash`、导航条目摘除而 addresses 保留。这证明门读的是**锁内当前盘面**，不是 open 缓存；不证明锁内竞态时序（未做确定性竞态用例，切片指令如此要求）。

## 5. 既有分层信封（按实际观察记录）

- **坏 `project.json`**：五路在**锁外** `pageWriteOptions` 的项目文档预读即抛 → 服务层 catch → `internal` / `params.stage: 'http'` 信封，页面字节不变、损坏内容原样保留（服务不悄悄改写）；恢复原字节后重试回到版本门拒写。版本门未跑到（page-save-guard readfail 同款分层）。
- **未来版本（schemaVersion=99）**：五路在锁的写权限判定被拦（`precondition / invalid-state` **无 path**），零写入；恢复 v1 后落到版本门（带 path）。
- **锁冲突**：`.lock` 被他人持有 → `locked` 信封（pid/host/mode 快照）且零写入；移除锁文件后**同一实例**重发同一请求不再 locked（v1 下落到版本门拒写）；同实例外部升 v2 后同请求成功——恢复不由另一实例冒充。
- **真实 v2 拒绝面**（v2 形状页面含父子与 detail-preset，LEGACY_FAMILY）：首页 duplicate → invalid-state、detail-preset duplicate → detail-preset-exists、有子页 delete → has-children + `children`、structure 指向后代 → parent-cycle、地址占用 → duplicate-address、I-07 向下 → invalid-state + `children`——全部零写入；v2-page.test.ts 另以 `black-gold` 引用的真实 v2 项目补强首页保护与子页保护对照。

## 6. 证据边界（只有代码依据、未直接实跑）

- 锁内读盘抛错 → env 信封（`pageLifecycleWriteGate` 的 try/catch）：与 state.ts 保存门同款分支，未伪造系统级 I/O 故障实跑。
- 成功通知 `onFilesWritten`（→ SSE/镜像）：无直接事件观测，以代码路径为据（拒绝路径先于调用返回；成功路径在落盘之后调用）。
- 锁内竞态时序：不做声称；「由拒转成功」证明的是不依赖 open 缓存。
- 事务目录（`.txn`）：五路不走事务写路径，拒绝与成功用例均实测该目录不被创建/仅按既有行为存在。

## 7. 继承交付与保护面（收尾复算）

- 保护面：693 文件 / 6,678,906 B，聚合 SHA `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`（收尾复算与开工、与交接值一致）；`black-gold` 保持 `quarantined` / `unknown` / 0 blocks / 0 compositions / 0 fonts；两份历史矩阵 SHA 未动（`02981946…` / `db49cb6f…`）。
- 继承视图：交付轮复核 1908 文件，差异白名单 = **5 个既有差异**（content.ts、content-write.test.ts、v2-page.test.ts、ROADMAP.md、docs/README.md；helpers.ts 仅前像备份、零变化）**+ 5 个新增**（守卫测试 + 3 份 dev 文档 + 1 份手记）。验收返修轮相对验收开工快照 1913 文件逐文件复核：差异白名单 = 返修写域（守卫测试、plan、evidence、handoff、手记、ROADMAP.md、docs/README.md），其余零缺失零漂移。

## 8. 验收返修轮（2026-11-10，测试证据缺口补齐）

主对话独立复核（回执 `…/w16-s7-p3-page-lifecycle-acceptance-20261110-1GjHZA/`）未发现产品门实现错误，暂不验收原因是四处测试证据缺口；返修只动守卫测试与本片文档，产品零改动：

1. **五路同请求先拒后过**：替换原「同实例外部升 v2」describe（其标题称五路先拒、实际只发一个建页请求且升级前后 body 不同）。改为按路由五个隔离临时项目：同一服务、同一 root 先发合法 v1 请求断言拒绝与全树递归零副作用，再由测试外部显式升 v2（**目标页保持相同 ID**、不重新 open），**重发同一个保存的请求描述（method / URL / body / headers 引用不变）**断言成功与落盘。
2. **锁恢复同请求**：锁冲突 describe 重写为三相同请求——locked（测试自置产品锁）→ 释放后同请求 v1 invalid-state → 同实例升 v2（目标 ID 仍为 PAGE_GALLERY）后同请求成功；只移除测试自己放置的锁文件，不触碰其他工作树或用户项目。
3. **零副作用补面**：新增全树递归快照（相对路径集合 + 原始字节）与显式 `.gitignore` / `.txn` 不被创建断言；五路同请求实例预置 `.trash/manifest.json`（`[]`）做请求前后原始字节比较；原 describe 保留「原本不存在不被创建」场景。快照在 HTTP 返回且产品锁释放（`.lock` 消失）后采集；不制造会触发产品恢复流程的未完成事务。
4. **事实勘误**：handoff §7 与本节按「5 既有差异 + 5 新增、helpers.ts 零变化、2 个改动测试」修正；表述统一为「运行结果证明同请求与无 open 缓存，锁内读取位置来自代码调用链」。

返修轮真实结果（日志在仓外 `repair-logs/`）：守卫单文件 21 passed（EXIT 0）；三文件 68 passed（EXIT 0）；studio/server 31 文件 297 passed（EXIT 0）；`pnpm check` 首败为 prettier 格式（守卫文件，EXIT 1，`pnpm-check.log` 保留），格式化后 EXIT 0，206 文件 3,037 passed + 1 skipped（较交付轮 +5 例 = 五路同请求 10 例新增 − 6 例旧升级 describe 移除 + 1 例锁恢复拆分）。旧红绿与首败日志未覆盖。
