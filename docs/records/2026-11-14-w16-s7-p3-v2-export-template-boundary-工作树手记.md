# W16 S7 P3「G04 导出/模板版本边界回归」· 工作树手记

日期：2026-11-14。工作树 `w16-s7-p3-v2-export-template-boundary`（分支
`feat/w16-s7-p3-v2-export-template-boundary`，HEAD `ef29e08`，未提交）。来源树
`w16-s7-p3-task-progress-total` 已验收（G12 含 R1～R3 独立复验通过）；1980 文件继承
清单逐 bytes/SHA 零差异，status 以 `git status --porcelain -z -uall` 口径逐字节一致
（64081 B / 1220 项 / SHA `701f3715…`），48 个 @psb 链接 realpath 全在本树，根无
协调锁，`package.json` / `pnpm-lock.yaml` 与继承清单一致。

## 1. 本片做了什么

只新增测试与文档：把 G04 原登记（`compatibility-matrix.json` gaps:G04「没有拒绝路径
的测试」）中发布半边之外尚缺的**导出与模板列表版本边界**转成两份零 mock 回归测试
（CLI 真实 `main` 3 例 + Studio 真实回环 HTTP 6 例，共 9 例，含快照助手自证与既有
产物保护对照）。六格全部实测：CLI 合法 v2 与未来版本同被 `versionGate`（supported=1）
拒绝（`version{found,supported}`、`main` 返回 6、门前零输出）；Studio `POST /api/export`
同步 HTTP 精确 200 + 同 version 信封（非 202、无 taskId），**`exports/` 空目录是 mkdir
先于版本门的真实副作用**（产物目录轴 ≠ zip 文件轴）；`GET /api/templates` 走旧
`readProject` ok:false 的既有 `schema` 信封（非 version 形态），纯只读零变化；既有
exports 保护对照确认版本拒绝不删改预置 zip、无 `-2` 落盘。模板换版/复制拒绝零重复
新增，由 template-write-guard 经六文件组合复跑继承（49 passed）。

## 2. 卡在哪 / 试过什么（两次首败，均已归因解决）

1. 首跑 2 failed（Studio 两导出格）：文件快照 map 把目录条目也登记，`exports/` 这个
   **预期**目录副作用混进「文件零变化」断言（`export-template-version-boundary.test.ts`
   的 `expectTreesEqual` 调用行）。试过全树同 map 比较 → 改为 `expectFilesEqual`
   （只比文件条目）+ 目录轴由 `snapshotDirs` 显式断言。信封/200/无 taskId 断言首跑
   即通过，产品行为观察未变。
2. 重跑一 1 failed（S1 痕迹轴）：SSE 有限窗口内实测到 watcher 对先前 `writeProjectV2`
   原子写的去抖 `file.changed`（project.json）——写先于订阅、事件落在窗口内，属产品
   真实痕迹而非导出请求所发。试过「零事件」断言 → 收窄为「窗口内无任务流事件
   （watcher 痕迹除外）」，计划文档同步勘误。
3. 开工核对曾出现 status 项数疑似漂移（518 vs 1220）：查明为口径差异——
   `inherited-status.z` 是 `-z -uall` 的 NUL 分隔输出（逐文件展开未跟踪项），默认
   `-z` 折叠未跟踪目录；按继承口径重抓后逐字节一致。无漂移。

两次首败原始日志独立命名保留仓外（`logs/step1-two-new-files.log`、
`logs/step1-two-new-files-rerun.log`），终跑 `rerun2` 全绿。

## 3. 需要谁拍板

1. **E09 产物轴勘误候选**（主对话）：E09 行 `v2.writesArtifacts: false` 对 Studio 半边
   不完整——实测目录轴 true（`exports/` 空目录）/ zip 文件轴 false，CLI 半边 false
   成立。候选表述在 evidence §7；旧矩阵未动，是否采纳、如何改行归主对话。
2. **G04 收口判定**（主对话）：本片补齐导出与模板列表半边的拒绝路径测试；换版/复制
   半边 template-write-guard 在册。G04 是否整体关闭由主对话裁决，本片不代裁。

## 4. 边界重申

不修产品（未删除/隐藏 `exports/` 空目录副作用、不改版本门/HTTP 状态/读盘顺序/错误
策略/锁/文件格式/冻结契约）；不开放 v2 写权限；不裁 PR-01/02、P-A、Q03、G09/Q08、
Q01、P4、B-02 与迁移恢复/Git 历史/兼容窗口；不关 G01/S7/W16，不放行生产。未跑 E2E/
桌面/视觉/打包/性能/字体/真实项目导出或发布/外网任务；未提交/合并/推送；未创建树/
分支/聊天/子代理/协调锁；不声称 OS 退出码、无限 SSE、在途持锁、两次读取间竞态。

## 5. 验证与回滚

- 验证批：两新增文件 9 passed（EXIT 0，两次首败独立保留）；六文件组合 49 passed
  （EXIT 0）；scoped prettier 两文件 EXIT 0；`pnpm check` **221 文件 3220 passed +
  1 skipped**（基线 219/3211+1 精确对账，3 条既有 lint warning 与 G12 验收记录一致）；
  `node scripts/check-agent-docs.mjs --write-index` / `pnpm docs:check`（10/10）/
  `git diff --check` 全 EXIT 0。命令、日志与 EXIT 全部保留仓外证据目录。
- 回滚：八文件增量补丁以继承真前像为准封存仓外（回执记录 bytes/SHA/头数、完整源
  指纹、时间、命令 EXIT；仓内不嵌补丁自身 SHA）；真树仅 `git apply --reverse --check`；
  仓外 `core.autocrlf=false` 普通副本实际逆向恢复 1980 全视图并移除六新增，再正向
  恢复终态，逐 bytes/SHA 核 missing/different/extra 三表。封存后零仓内编辑；确需改动
  另名重封重验，保留首败和旧件。
