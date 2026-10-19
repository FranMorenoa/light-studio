# ADR-0027：Wave 5 单树——发布链路、模板换版、页面模块编排与 e2e 扩容的判断记录

- 状态：已接受（D-137～D-143 为据 `docs/dev/wave5-brief.md` 授权的树内判断，待汇流复核）
- 日期：2026-10-19
- 决策者：Wave 5 单树智能体（`feat/w5-publish`）
- 关联：`docs/records/2026-10-19-w5-log.md`（逐片日志）、`docs/dev/wave5-brief.md`（任务书）、`docs/adr/0026-wave4-studio.md`（D 编号接 D-136）

## 1. 背景

Wave 5 单树把 Studio 从「能编、能预览」推进到「能发布、能换版式、能编排页面」，e2e 从 2 条扩到 10 条。七片（S1 publish 内核 → S2 Studio 发布面 → S3 发布面板 → S4 模板换版 → S5 模块编排 → S6 e2e 扩容 → S7 收尾）各自 `pnpm check` 全绿后逐笔提交；`docs/specs/*.md` 冻结集未动，契约增补只落在活文档 `studio-http.md` §3（四行：publish / publish-record / templates / template，全部先改契约再实现）。

本文汇总本轮的主判断（占 D 编号，接 `ADR-0026` 的 D-136）；树内小判断逐条进 §2 后半不占编号；需要主会话裁定的悬置点单列 §3。

## 2. 决定（树内已落地）

### D-137 publish 内核与 build 共用同一条流水线，`promote` 对 Windows rename 做两处加固

`psb publish`（`skill-commands.md` §5.4）的「强制重建」落在实现上就是：`build.ts` 的「compose → render → staging 落地 → git 提交输入侧」整体抽到 `commands/build-shared.ts`，build 与 publish 走同一套函数；publish 没有 `--preview` / `--allow-partial` 入口，staging 恒 rename 到正式目录 `dist/<locale>/`，`publish-record.json` 经 `writeLocale` 的 `extraFiles` 口进 staging、与产物同一次 rename 落地（不存在「产物已换、记录还是旧版」的中间态）。`previousPublishId` 在替换前从旧正式目录的记录读出。

两处加固是流水线共有的：两步 rename 带**有界重试**（EPERM/EBUSY/EACCES，50ms × 5，Windows 杀毒/索引服务的瞬时句柄）；`.trash/<locale>-<时间戳>` 同名先让路再 rename（保留策略本来就只留最近 1 份；同毫秒两次发布或测试固定时钟下，rename 到已存在目录是**确定性** EPERM，实测第三次发布必挂）。

**理由**：发布语义（§5.4）与构建语义（§5.3/`build-output.md` §6）共用「一次构建」的全部物理过程，分叉实现等于第二份权威；加固是对 build 也生效的健壮性修复，不是 publish 专属补丁。

### D-138 清单核对 = 锁内重读工作区的四类文件型指纹；`renderer` 不核对

`build-output.md` §10「清单与工作区不一致时拒绝发布」实现为：锁内、写盘之前，把内容/项目/模板/素材四个 scope 的源文件**重新读盘**、用 `scopeDigest` 重算摘要，与刚构建出的 manifest 逐一比对；任一漂移 → `precondition` / `manifest-mismatch` / 退出 2（拒绝，不是诊断）。`renderer` 例外：它没有文件列表（D-067-6），是 `renderContractVersion` 与工具版本的纯函数，同一进程内不可能漂移，没有可核对的对象。

**理由**：核对点放在锁内最后一刻，才能兑现「写盘前的最后一刻发现脚下变了还来得及整批不写」；把 renderer 拉进核对只会把恒等式写成检查。`manifestMismatchFailure` 导出为独立纯函数——完整流程在同进程内造不出「构建之后、写盘之前文件被改」的窗口，这条拒绝必须可直测。

### D-139 `--exclude` 本轮只逐件留档，不把实体摘除出产物

`--exclude page:<id>` / `work:<id>` 完成三件事：存在性校验（不存在的实体 → usage / 退出 2）、`publish-record.json` 的 `blocking[].decision: 'exclude'` 逐件留档（M07-R08）、进 `excluded[]`。被排除的实体**仍然渲染进产物**——摘除需要 compose 开一条排除通道（影响引用闭包与 C3 的口径），任务书只要求留档，故留档之外不动作。留档条目的 `code` 对「用户排除干净实体」留空串：码表是冻结的，不私编 code。

**理由**：§5.4 的字面要求是留档；「不进产物」（checks.md §3 的发布语境语义）依赖 compose 的排除能力，是独立的一步，混进本轮会把流水线改动面翻倍。悬置点见 §3-1。

### D-140 Studio 发布面与内核的边界：同进程调 `runPublish`，任务槽单并发，发布不发 `preview.ready`

`POST /api/publish` 的服务端实现就是同进程 import `skill-cli` 的 `runPublish`（`noCommit: true`），不复制任何发布逻辑；`GET /api/publish-record` 按 `project.site.locales` 顺序取第一份存在的记录（一次发布各语言记录 `publishId` 相同，取哪份等价）。并发口径：与 build 共用一个任务执行槽，发布已在跑时第二个请求给 `precondition` / `publish-in-progress`，构建在跑时给 `locked`（按执行槽占用者分流，`TaskRunner` 增 `runningKind`）。发布任务结束**不发** `preview.ready`——发布不动 `.preview/`，发了会让界面白刷 iframe。发布路由**不接受任何参数**（body 可省略）：任务书写的 `{ allowPartial? }` 在 §5.4（冻结）里没有对应物，收了只能做假开关，按硬规则 8 以契约为准。

**理由**：服务层「不实现业务规则」（§11.1）在发布上尤其重要——发布有五个退出码与两类拒绝，抄一遍等于两处维护；SSE 事件形状按 §4 原样复用（任务书 §5 已点名）。

### D-141 模板换版：判定归 `templates` 包（经 skill-cli 转口），换版幂等、不自动构建

`POST /api/template` 的兼容性判定就是 `templates` 包的 `checkSwapCompatibility(current, next, used)`，`used` 从项目数据汇总（页面 kind + 模块类型，含撤下页）；skill-cli index 转口 `checkSwapCompatibility` 与 `RENDER_CONTRACT_VERSION` 两个既有实现（延续该 index「其余导出是让 Studio 复用同一实现」的先例，避免给 `apps/studio` 加依赖、动 package.json 与 lockfile）。换版成功经 `.lock` 锁内重读 + `ProjectSchema` 校验 + 原子写 `site.preset` 单字段；换成自己是一字节不动的幂等 no-op；**不自动构建**——`presetDigest` 会让旧产物在下一次检查里自然过期，何时重建是用户的决定（界面提示「需要重新构建」）。`GET /api/templates` 只列内置预设 + 当前预设（若是用户模板），加载失败的预设跳过（缺失归 CHK-10 报）。

**理由**：三条兼容性规则（契约版本 / layouts 覆盖 / accepts 覆盖）只有一份实现，Studio 侧只做「加载两个 bundle、汇总 used、把结果变信封」；不自动构建与 C-10「保存 ≠ 检查 ≠ 上线」同源。

### D-142 页面模块编排的范围裁剪：只动数组的顺序与成员，模块内部字段一个不改

页面编辑页的模块区展示摘要（类型 / 标题 / 条目数 / 取材方式），支持上移 / 下移 / 删除（删除经 `ConfirmDialog` 确认一次）；实现上每个模块持 frontmatter 的**原对象引用**（`raw`），编排操作只交换/移除引用，保存补丁发 `modules` 数组整体（顶层字段替换，服务端 `PageSchema`→`ModuleSchema` 校验形状）。不做模块字段编辑、不做新增模块、不动 gallery 的取材选择器（任务书明示留给后续片）。

**理由**：范围限定是任务书原话（「别扩成模块编辑器」）；引用原样让「不改模块内部字段」成为结构保证而不是纪律约定，补丁顶层替换与 page 编辑既有的保存语义完全一致。

### D-143 e2e 口径：10 条、单 worker 顺序共享夹具；顺手修「建组照后落错编辑器」

10 条与任务书 §4 S6 的清单一一对应（原第 1/2 条合在现有首条里）；全部在单 worker 内按声明顺序跑，共享 `prepare-project.mjs` 准备的同一份夹具项目——状态累积（发布 → 换版 → 改页面 → 导入）是有意设计，所有「计数类」断言都排在改变计数的用例之前。顺手修了 e2e 踩中的真缺陷：建组照成功后全局 state 未刷新，路由按旧作品列表把新 series 渲染成单图编辑页——`LibraryPage` 增 `onImported` 回调，建组照成功后先重拉 state 再跳转。

**理由**：Playwright 在单文件内本就顺序执行，把顺序写进契约（注释声明）比假装用例相互独立更诚实；端口维持 4319/4320（任务书 §3 第 10 条，不碰 4317）。

### 树内其余判断（不占 D 编号）

- **CHK-06 发布级口径的接线**：`buildCheckInput` 增 `assetFullHash` 选项——发布级检查（`save/relation/source` 一次过完）对原图全量哈希，日常保存保持 size+mtime 快路径（checks.md §3 的两档设计）。实测能抓到「同长度翻字节」这类快路径盲区。
- **空 body 语义**：`readJsonBody` 对空 body 返回 `undefined`（支撑「/api/publish 的 body 可省略」）；要载荷的路由的 `isRecord` 守卫照常拒收，既有路由行为不变。
- **发布级检查摘要由面板自跑** `runCheck('publish')`（挂载 + 发布成功后各一次），不复用右栏诊断面板的 save 级结论——两者口径不同（CHK-06 全量哈希），混用会误导。
- **失败文案的两级查表键**（`kind` / `kind:reason`）：precondition 按 reason 分流（清单不一致给「重新发布即可」的可操作提示），task.done 只带 errorKind 时回退通用文案。
- **e2e 导入夹具**：两张 PNG 中一张在 IEND 后补尾料（解码器忽略、sha256 不同），避免同指纹被判重复跳过。

## 3. 待拍板（不占 D 编号，交主会话）

1. **`--exclude` 摘除产物**：留档之外的「这件不进产物」需要 compose 开排除通道（影响引用闭包与 C3 口径），建议下轮开 ADR 单独做。
2. **CHK-08 发布级升级（previously-published）未实现**：`emit` 的 severity 由冻结码表决定、参数键集精确匹配，规则包内没有挂「曾公开过」事实的口子；实现它要动 `diagnostics.md` 冻结契约。
3. **任务书 allowPartial 偏差**：任务书 S2 写发布 body 为 `{ allowPartial?: boolean }`，实现按 §5.4 拒收一切参数（D-140）；请确认按实现口径回写任务书或修契约。
4. **Studio 发布 `noCommit: true`**：与 §7「publish 产生 git 记录」的 CLI 语义存在张力（Studio 的记录职责归保存链）；请确认。
5. **模板清单不含其它用户模板**：切换目标若是其它用户模板，界面暂无选择器（只能直接输名）；是否补，归交互面拍板。
6. **skill-cli 两行转口导出**（`RENDER_CONTRACT_VERSION` / `checkSwapCompatibility`）：packages.md §5.12 未列；汇流时若要收敛，改为给 `apps/studio` 声明 `@psb/templates` 依赖（需动 package.json + lockfile）。
7. **SSE `task.done` 不带 precondition reason**：清单不一致的专属文案只在 POST 期失败可用；要更细需扩 §4 的事件形状（冻结面）。
8. **`pnpm check` 偶发并行抖动**：同套单测单跑全绿、check 内并行偶挂（本轮记录到 19 条与 1 条两起，重跑即绿），疑似 Windows 高并发 worker 的文件系统竞态，与本轮改动无关的模式，供主会话知悉。
