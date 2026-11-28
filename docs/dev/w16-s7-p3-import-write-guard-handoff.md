---
title: W16 S7 P3「v1 导入写入口只读防护」交接
summary: applyImport 锁内私有版本门关闭 v1 导入写面；v2 仍被默认锁用途拒绝；正向算法受控回归；交付物、复跑入口、开放入口与精确回滚
status: draft
date: 2026-11-10
---

# W16 S7 P3「v1 导入写入口只读防护」交接

## 1. 一句话范围

只关闭盘点矩阵 G01 的素材导入写面：`POST /api/import/apply` 在 v1 项目下对全部合法请求（createWorks true/false、缺 assets.json 首次导入、空/重复批次）一律 `precondition / invalid-state`（path `project.json`）拒写且全树零副作用（ADR-0078 / D-227，`data-model.md` §11.3-5/6）；v2 与未来版本继续被既有锁层拒绝；scan 只读链路保持；不裁决 Q03、不给 apply 改 block-project、不改锁与权限实现、不新增诊断 code。

## 2. 开工基线

分支 `feat/w16-s7-p3-import-write-guard`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，来源树 `w16-s7-p3-page-lifecycle-write-guard`（只读）。开工实测：1143 项 = 122 M + 1021 ??，完整视图 1914 文件逐文件 bytes+SHA 与回执 0 差异；Node v24.11.1、TS 6.0.3；`pnpm install --frozen-lockfile` EXIT 0，`package.json` / `pnpm-lock.yaml` SHA 装前后一致；既有 `import.test.ts` 16 passed EXIT 0；保护面 693/6,678,906/`e63840ce…` 开工复算一致。

## 3. 交付物与逐文件职责

| 文件 | 职责 |
| --- | --- |
| `apps/studio/src/server/import.ts` | **唯一产品改动**：导入 `readProjectDocument`；新增本文件私有 `importWriteGate`（语义同 content.ts 的页面生命周期门，不跨模块引私有门）；`applyInsideLock` 首行调用。门先于 assets 索引读取、源文件处理、复制、目录创建、ID 生成、写盘与 `onFilesWritten`；非 v2 / `!ok` → `precondition/invalid-state`+`project.json`，读盘抛错 → 既有 `ioFailure`。算法、去重、createWorks、缺索引空表、缩略图与后台补齐语义零改动 |
| `tests/unit/studio/server/import-write-guard.test.ts` | **新增 14 条**，无产品 mock 真实 HTTP：v1 六形状拒写 + 全树零副作用 + `/api/state` 计数不变；路由 token/usage 优先级；坏 project.json（env/io-error 实测）；未来版本（锁层无 path 实测）；锁冲突→释放自置锁→同实例外部换 v2→同请求仍拒且零写入（「不开放 v2」固定证据）；独立 v2 实例现状拒写 + scan 可用 |
| `tests/unit/studio/server/import-algorithm.test.ts` | **新增 9 条受控算法回归**（文件头标注不证明产品开放 v2 导入）：替身只放行 `withWriteLock`，合法 v2 夹具过真实版本门进真实算法——快乐路径/重复/missing/unsupported/createWorks false/同批双指纹/缺索引首导/宽图缩略图+补全；末尾 v1 对照锚证明替身之下真实门仍在 |
| `tests/unit/studio/server/import.test.ts` | 只迁受政策影响用例：16→8 条，保留 scan 全量、真实锁冲突（locked）、`completePublicVariants` 直调；8 条正向业务覆盖迁入受控文件；HTTP state 数量断言改为盘面数量与 `onFilesWritten` 收集器，受控证据不冒充真实产品 HTTP |
| `tests/unit/studio/server/build.test.ts` | 范围外受影响的最小处置：D-094 用例导入步骤改 `seedImportedAsset` 直写器（沿用本文件上一片 `writeProjectLocked` 先例），构建清单断言全部保留 |
| `tests/unit/studio/server/media.test.ts` | 范围外受影响的最小处置：beforeAll 的 HTTP 导入改同款直写准备，15 条只读取图用例保留且实跑通过 |
| `docs/dev/w16-s7-p3-import-write-guard-plan.md` | 实施计划（先于实现落盘，含自检记录） |
| `docs/dev/w16-s7-p3-import-write-guard-evidence.md` | 红绿命令、信封实测、真实/受控边界、证据边界、保护面 |
| `docs/records/2026-11-10-w16-s7-p3-import-write-guard-工作树手记.md` | 边界阻断与待拍板项 |
| `docs/ROADMAP.md` §2/§4.5、`docs/README.md` | 最小同步；README 仅由 `--write-index` 生成 |

## 4. 复跑入口（主对话独立验收用）

```bash
pnpm exec vitest run tests/unit/studio/server/import-write-guard.test.ts   # 14 passed
pnpm exec vitest run tests/unit/studio/server/import.test.ts tests/unit/studio/server/import-write-guard.test.ts tests/unit/studio/server/import-algorithm.test.ts   # 31 passed
pnpm exec vitest run tests/unit/studio/server                              # 33 files / 312 passed
pnpm check                                                                  # 208 files / 3052 passed + 1 skipped
pnpm docs:check                                                            # 10 条
git diff --check                                                           # 0
```

## 5. 关键事实与口径

1. **v1 拒写形状**：`{ ok:false, errorKind:'precondition', precondition:{ reason:'invalid-state', path:'project.json' } }`——导入没有目标实体相对路径可指，统一指 `project.json`（与建页同款）。带 path 是它与锁层拒绝（不带 path）的可区分特征。
2. **v2 现状未变**：applyImport 用默认锁用途（`SUPPORTED_SCHEMA_VERSION=1`），真实 v2 与未来版本在锁层被拒（`precondition/invalid-state` 不带 path）；门放行 v2 只是算法层一致性。**本片不构成 Q03 裁决，不开放 v2 导入，不要求「外部升 v2 后真实 HTTP 必成功」**。
3. **坏 project.json 走 env/io-error**：锁层 `readSchemaVersion` 对坏文件返回 null 放行，门内 `readProjectDocument` 抛 `ProjectFileError` → 既有 `ioFailure`；损坏字节原样保留。
4. **受控/真实边界**：受控文件只替身锁一层；门、算法、图片处理、落盘全部真实；文件头与用例注明不证明产品开放。真实 HTTP 文件零产品 mock。
5. **代码依据项**：拒绝先于读外部图片、被拒不触发后台补齐/通知/保存计数——代码路径依据，无直接事件观测（详见证据 §5）。

## 6. 仍开放入口（不要本片宣布关闭）

G01 是否全面关闭由主对话对照盘点矩阵裁决（本片只关导入写面）；G09/Q08（混合版本修复）、Q03（v2 写入面）、Q01（兼容窗口/退场）继续开放；作品/合集创建删除等其他内容写面继续开放；性能脚本 B-01/B-03 场景受本片影响需后续处置（见证据 §4）；S7 整体、W16 终验、生产放行均不在本片范围。

## 7. 继承视图与保护面（收尾口径）

继承 1143 项未提交成果全部保留（本片只在其上追加写域文件）；执行片收尾实测 1152 项（125 modified + 1027 untracked）、1920 文件，相对开工恰好 6 改 + 6 新（产品 1 + 测试 5 + 文档 5 + README 索引，共 12 文件）；保护面 693 文件 / 6,678,906 B / `e63840ce…add9` 收尾复算一致；两份历史矩阵、`package.json`、`pnpm-lock.yaml`、black-gold 口径保持回执值。

## 8. 未执行项

E2E、桌面、视觉、构建打包、性能测量、字体下载、导出/生成任务未运行；未提交、未合并、未推送。

## 9. 精确回滚

仓外 `C:/Users/fzp/AppData/Local/Temp/w16-s7-p3-import-guard-work/w16-s7-p3-import-write-guard-rollback.patch` 覆盖仅本轮 hunk（修改文件对照仓外前像生成，新增文件以新文件 hunk 表示；不用 git diff 以免混入继承改动、不动 Git 索引）。撤销 = `git apply --reverse w16-s7-p3-import-write-guard-rollback.patch`（先 `--check` 实测）；新增文件由逆向 hunk 删除。前像另存：`preimage-import.ts` / `preimage-import.test.ts` / `preimage-ROADMAP.md` / `preimage-README.md` / `preimage-build.test.ts` / `preimage-media.test.ts`。不使用 reset/clean/checkout/restore，不用 HEAD 整文件覆盖，不删除继承交付。

## 10. 主对话独立验收回执（2026-11-10）

本片已通过主对话独立验收，仅限 G01 导入写入口；独立 `pnpm check` 为 208 文件 / 3052 passed + 1 skipped，文档、差异、原执行回滚补丁逆向预检均 EXIT 0。验收期间 1920 文件与 status.z 未漂移，保护面与固定指纹不变。主对话按原始日志将红 2 更正为 8 failed / 6 passed，并修正写域计数与断言迁移口径；产品和测试未改。详见 [验收记录](w16-s7-p3-import-write-guard-master-acceptance.md)。

下一片只关闭作品/合集删除两路 v1 写入；创建留后续，真实 v2 管理权限不变。B-01/B-03 测量暂停，等 Q03 明确后再定口径。G01 整体、S7、W16 与生产均未放行。原执行回滚文档 hunk 在管理追加后需先撤管理变更再用，不把先前全补丁预检冒称管理后仍能直接整体逆向。
