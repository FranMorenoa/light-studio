---
title: 波次 3 收尾批报告（wave11-deploy）
summary: S0～S6 全落地——卸载器删除用户数据、mock 通路删除与 G-12 四预算首实测、B5 复核（焦点恢复）、B2 五缺口销项、托管出口指引；含每片提交、门禁真实数字、基线重制清单、销项对照表与未验证项
status: final
updated: 2026-10-26
sources:
  - docs/dev/wave11-deploy-brief.md
  - docs/records/2026-10-26-w11-工作树手记.md
  - docs/records/2026-10-26-perf-rebaseline.md
  - docs/records/2026-10-26-chk08-发布级-手记.md
  - docs/records/2026-10-26-b5-字素复核.md
  - docs/records/2026-10-26-studio-export-方案手记.md
  - docs/records/2026-10-23-b2-工作树手记.md
  - docs/records/2026-10-25-cimaise-工作树手记.md
---

# 波次 3 收尾批报告（wave11-deploy）

- 工作树 `E:\project\code\Photography\wave11-deploy`，分支 `feat/wave11-deploy`，基线 `main@6b80da8`；未 push、未 merge、未改任何冻结契约、零新依赖、零新诊断 code、零新 D 编号。
- 环境：win32 10.0.26300，i9-14900HX（32 核）/ 32GB，Node v24.11.1 / pnpm 12.14.0；端口段（ADR-0049，本树 r=2）：e2e 4544/4545、视觉 4546/4547、预设 4548-4555。

## 1. 提交与门禁总表

| 片 | 提交 | 内容 |
| --- | --- | --- |
| S0 | `1d6553c` | 接手自验：五门禁基线、端口段实测、现状表零漂移、w11 手记建档 |
| S1 | `33233bf` | 卸载器「同时删除用户数据」（B6-A3） |
| S2 | `bf3d4e9` | mock 通路删除 + G-12 四预算首实测 |
| S3 | `ad01f83` | B5 复核：焦点恢复 + 字素记录 + M04-R05 手记 |
| S4-a | `2939591` | G-1 详情全组图 / G-8 标题块 / G-4 params 接线 |
| S4-b | `6b7f065` | 叙事页 h1（九套版式补 page.hero） |
| S4-c | `74d406d` | hreflang 跨语言（含两份台账销项追记） |
| S5 | `0e40e05` | 托管出口指引 + Studio 导出按钮方案手记 |
| S6 | 本笔 | 收口报告 + ROADMAP §2/§4 + ARCHITECTURE §13 Round 49 |

**收口终态五门禁（全部实跑）**：`pnpm check` EXIT=0（132 文件 / 1538 通过 + 1 跳过）；`pnpm test:e2e` 25 passed（20.2s，含本批新增键盘走查 1 条）；`pnpm test:visual` EXIT=0（102 passed / 125 skipped / 0 failed，复验两轮同数）；`pnpm docs:check` 9 条规则全过；`pnpm fixtures:verify` 8 通过 + 1 跳过。

**门禁观察项（如实登记）**：① visual 计数在个别轮次出现 101/102 闪烁（EXIT=0、0 failed，`--list` 恒 227 条）——疑似套件内条件 skip 的计数竞态，不判用例问题；② 收口复验首轮 visual 一次 101 passed 退 1（webServer 瞬时抖动，B2 手记 §10 既有签名），零改动复跑即绿；③ `pnpm test:desktop` 6 passed / 1 failed 为**既有漂移**（`7bc0fe4` 改「预览」页 H1 为「站点预览」后 `desktop-shell.spec.ts:321` 期望过期；`git stash` 隔离本批改动基线复跑同败，证据在手记 §3-1），本批未夹带修。

## 2. 各片要点

### S1 卸载器（B6-A3）

- `apps/desktop/scripts/nsis-uninstall.nsh` + electron-builder.yml `nsis.include`：MUI2 自定义卸载页复选框「同时删除用户数据（……不影响项目目录）」**默认不勾**；勾选时仅 `RMDir /r "$APPDATA\@psb"`；静默卸载（/S）不出现该页、永不删数据。删除面只有此一处，零按项目位置推导路径。
- 打包实跑（releaseId `0.0.0-1d6553c`：NSIS 118,980,878 B / portable 118,724,742 B / win-unpacked 247,199,744 B）+ 三条路径实装验证：静默链（安装 23.2s → 卸载 1.1s，`@psb` 647 文件分毫未动）；交互不勾（复选框页出现、`BM_GETCHECK=0` 默认态实证、数据保留）；交互勾选（0→1 翻转、`%APPDATA%\@psb` 整目录消失）。测试前真实数据（61MB / 647 文件，含站长 recent.json）备份至 tests/.tmp 并已原样恢复。
- 收敛过程：`UninstallPage` 不是 NSIS 命令（实证为 `UninstPage`）；裸 `un.*` 函数进主安装脚本触发 makensis 6020 → 全部内容包 `!ifdef BUILD_UNINSTALLER`。
- 人工待办：release-acceptance M-09（预期已更新）+ M-10（新增勾选路径）——UIA 自动驱动已过，站长人工复核前不算 PASS。

### S2 mock 删除 + G-12 复测

- 产品通路全删（client.ts mock 分支 / `ClientMode` / `StudioClient.mode` / bootstrap `VITE_MOCK` / vite-env 声明 / StudioApp mock 捷径）；`grep mock|VITE_MOCK` 在 apps/studio 与 tests 源码零残留（vitest `mockImplementation*` API 名不属通路引用）。**dev 态「不起本地服务」能力就此消失**（产品取舍，mock 是建仓期遗产）。
- **形态偏差待追认（手记 §3-4）**：8 个界面套件（271 用例）依赖 mock 的可变行为——整树 `git mv` 为 `tests/unit/studio/ui/client-fixture.ts`（`createClientFixture`），专测同步迁移改名保留（契约可执行样例防线）。
- **G-12 四预算首次全实测**（`2026-10-26-perf-rebaseline.md`，三跑取中位，测量脚本落成真测量）：

| 预算 | 上限 | 实测 | 判定 |
| --- | --- | --- | --- |
| B-01 导入 50 张 24MP | ≤90s | **184.85s**（175.99/184.85/208.70，端到端超集） | **超标 205%**；规格口径（缩略图-only）在现实现无通路（D-094 导入即全量派生），处置交主会话 |
| B-02 单图派生 | ≤2s/张 | **3.879s**（3.983/3.700/3.879） | **超标 194%**（24MP × 4 宽 × webp+avif ≈ 8 次编码/张） |
| B-03 内存峰值 | ≤1GB | **610.6MB**（导入场景；构建 180.6MB） | 达标 |
| B-04 预览首屏 | ≤1.5s | **51.2ms**（110.9/47.7/51.2） | 达标 |

  **G-12 勾选框维持未勾**（两项超标；「带条件勾」属任务书 §6 拍板项）。测量机远快于基准机，超标方向可靠。
- **顺带坐实产品缺陷（手记 §3-2）**：`psb init` 空项目首次导入被拒（`readAssetsIndex` 对缺失 `content/assets.json` 给 invalid-state，与 scan 侧 `readKnownShaMap` 容忍口径不一致；新用户主路径会失败）。B-01 以预写 `[]` 绕开，修复建议已登记。

### S3 B5 复核

- **焦点恢复**（visual-restoration-plan.md:354 口径「下一条 → 上一条 → 空态主按钮」）四条流全接线：页面列表删除 → 相邻行标题链接（空态落页面容器——页面创建接口不存在，无主按钮可落，偏差登记）；合集删除 → 相邻树行选择按钮 / 建合集输入框；组照解散 → 相邻作品标题链接 / 空态「导入照片」（顺带修正解散后不重拉快照的幽灵行问题）；页面编辑器模块移除 → 相邻模块选择按钮 / 空态提示。决策抽纯函数 `focus-after-delete.ts`（单测 10 条）+ e2e 键盘走查 1 条（Enter 起确认、Tab+Enter 确认，断言 activeElement 落下一条）。作品列表本身无删除入口（client 只有 work/page/collection 三条 delete）——登记在案。
- **字素复核**：`2026-10-26-b5-字素复核.md`——内核（CHK-02/04 `Intl.Segmenter`）与 UI（`countGraphemes` 含降级）两侧证据链一致，无缺口，不改码。
- **M04-R05**：`2026-10-26-chk08-发布级-手记.md` 停工手记（冻结码表单 severity、`previously-published` 事实源在 publish-record.json、建议新增发布级专用 code 的 ADR 方案与影响面），本树不实现。

### S4 B2 五缺口销项（销项对照表）

| 缺口 | 销项提交 | 手法 | 台账追记 |
| --- | --- | --- | --- |
| G-1 详情页图片区恒空 | `2939591` | compose 详情页注入作品自带投影（moduleData 单元素 gallery），detailGallerySlot 渲染全组图 | b2 手记 §4.2 ✓ |
| G-8 详情正文无标题块 | `2939591` | detailMetaSlot 常驻 `<h1 class="tpl-title">`；full-frame 版式补 detail.meta（九套统一） | b2 手记 §4.3 ✓ |
| G-4 params.enabled 无消费者 | `2939591` | compose 在 false 时不投影 customFields（接线非契约变更，任务书预判成立） | b2 手记 §4.4 ✓ |
| 叙事页零 `<h1>` | `6b7f065` | 九套 about/custom 版式补 page.hero（模板层选型：复用 heroSlot 与样式、零新插槽；**选型理由待主会话追认**，任务书 §6） | cimaise 手记 §6-1 ✓ |
| hreflang 不跨语言 | `74d406d` | 目标与 from 都拼语言目录段，交给唯一 resolveHref；断言升级为 zh↔en 双向 + basePath 精确目标 | cimaise 手记 §8-1 ✓ |

- I-12 语义随之明确：**「不输出」落在参数行**（参数为空零参数行），不再落在整个 detail.meta 容器（标题块常驻）——visual spec、fixtures verify 断言已同步。
- **基线重制清单（23 张，逐张理由在各提交正文）**：detail 面 12（黑金 1366/390 + meta-off、编辑系六套 1366、画轨 767/1366/1600——「详情页新增全组图相册与标题块」）；叙事面 11（八预设 about-1366 + 黑金 about-390 + 黑金/画轨 custom——「叙事页新增眉题/页题/导语区」）。full-frame 无视觉基线，走 e2e/unit。非预期 diff：零（三次全量 visual 复核）。
- 验收实测：series-ridge 详情 8 帧 img、single-river 1 帧 + h1「河岸速写」+ 零参数行（visual 状态断言，八套预设项目真实构建）；hreflang 双语夹具四形态精确断言；全量 e2e 25 过（换版链两侧同含新结构）。

### S5 部署出口 S1（B4-S1）

- `docs/dev/hosting-exits.md`（living）：四类出口各「前置条件 → 步骤 → 常见坑」，从 build-output.md 产物事实出发；basePath 坑在②③④各有提示；与「下一步上线」三行口径一致。
- zip 出口实走留证：夹具 → 派生就绪 → `psb build` → `psb export`（59KB）→ 解压 → 静态服务 → `/` 200 + `<title>首页</title>`（脚本 tests/.tmp 不入库）。
- Studio「导出 zip」按钮：方案手记 `2026-10-26-studio-export-方案手记.md`（路由形态、复用 runExport 的包边界 A/B、UI 挂点、两个体验拍板点），**待 ADR-0050，本树不实现**。

## 3. 未验证项与待复核项

1. **人工待办**：卸载器 M-09/M-10 站长人工走查；detail/叙事面 23 张新基线 + 九套模板观感评审（评审通过前不写视觉验收完成）。
2. **待主会话拍板/处置**（w11 手记 §3 全文）：① desktop e2e 通知用例既有漂移（一行修测试 vs 回改文案）；② 空项目首次导入缺陷（建议 readAssetsIndex 对 ENOENT 返空数组 + 补单测）；③ B-01/B-02 超预算处置（优先评估拆「导入期缩略图 + 后台全量派生」；§5.3 明令不许改数字达标）+ G-12 是否带条件勾；④ mock 夹具迁移形态追认（或另立瘦身批）；⑤ M04-R05 ADR（chk08 手记方案）；⑥ ADR-0050（studio-export 手记方案）；⑦ 叙事 h1 模板层选型追认；⑧ G-8/h1 手法是否形成「新模板开发必读」补充（任务书 §6）。
3. **测量方法注记**（数字解释权）：B-01 为端到端超集口径；B-03/B-04 在快于基准机的开发机测得（达标项按 §3.1 需基准机复测才作正式判据）；B-04 的 typical 夹具为 11 原图/5 作品（小于规格描述的 30 图，如实标注）。

**2026-10-26 性能批追记（站长指派本树直接执行，已完成）**：§2-S2 的两项超标已按站长拍板方向销项——P1 空项目导入缺陷修复（`95f12af`）、P2 导入派生接 worker 池（`4a45c93`）、P3 导入期缩略图 + 锁外后台补全（`bc474e2`，契约零变化）；复测四预算全部判定线内（B-01 **7.05s**、B-02 **2.061s/张**〔103.05%，§5.1 线内〕、B-03 386.8MB、B-04 55.9ms，`perf-rebaseline.md` §6），**G-12 勾选框已勾**（§3-1 的空项目缺陷同步销项）。施工记录 w11 手记 §9～§12。

**2026-10-26 性能批 P5 追记**：sharp 句柄滞留根因修复（`f54cd8c`，libvips 路径输入惰性 mmap 到 GC 才释放——render.ts 缓冲输入根治；视觉 19 用例连环 EINVAL 与单测 rm EBUSY/挂死一族同根因），收口五门禁全绿（visual 两连跑 EXIT=0）；详见 w11 手记 §13。

**2026-10-26 站长拍板追记（收口后）**：上列待拍板项中——③ 性能超标处置**定向为拆「导入期只出缩略图 + 完整派生转后台」**（性能批立项方向，配套修空项目导入缺陷、批内复测）；G-12 **维持未勾**，性能批落地后重测再勾（不采用条件勾）；④ mock 夹具迁移**追认现状**（销项，瘦身可选另立批）；①⑦ 桌面 e2e 一行修待汇流后做、叙事 h1 模板层选型与 detail 手法**已追认**（销项）；⑤⑥ ADR-0050 与 M04-R05 待起草（未变）。第 1 条人工评审（M-09/M-10 + 23 张基线）站长要求重新说明，已用通俗语言解释，**两项人工评审仍开放**。登记全文见 w11 手记 §8。

## 4. 后续建议

1. **性能批（最优先）**：按 §2-S2 归因拆「导入期缩略图档 + 后台全量派生」——同时解 B-01 口径通路、B-02 用户体感与超标判定；配套修空项目导入缺陷。
2. **ADR 双开**：ADR-0050（Studio 导出按钮）与 M04-R05 发布级升级（chk08 手记）方案都在案，可并行起草。
3. **汇流后**：desktop e2e 通知用例一行修（`'预览'`→`'站点预览'`）；考虑把 `test:desktop` 纳入周期门禁防再漂移。
4. mock 夹具瘦身（若追认后想收敛维护面）可随下个 Studio 批顺带。
