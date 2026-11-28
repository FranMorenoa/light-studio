---
title: W16 S7 P3 页面保存版本防护交接
summary: 交接 G02 残余保存路径的修复、红绿证据入口、未关闭入口与后续最小动作；本片待主对话独立验收，S7 未整体完成
status: living
updated: 2026-11-09
sources:
  - docs/dev/w16-s7-p3-page-version-guard-plan.md
  - docs/dev/w16-s7-p3-page-version-guard-evidence.md
  - docs/dev/w16-s7-p3-inventory-master-acceptance.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - docs/architecture/studio-http.md
---

# W16 S7 P3 页面保存版本防护交接

## 1. 本轮交付

- 产品修复 1 处：[`apps/studio/src/server/state.ts:728-744`](../../apps/studio/src/server/state.ts#L728)。页面补丁按 v2 分派后，在既有写锁内重读 `project.json`；不是 v2 或读不出 → `precondition.invalid-state`（读抛错 → 既有 `env/io-error`），不再落到写盘。
- 测试：[`save.test.ts:171-235`](../../tests/unit/studio/server/save.test.ts#L171) 的旧「保存 v2 页面」用例改为拒绝回归，并新增合法 v1 页 + layout 的对照；新文件 [`page-version-guard.test.ts`](../../tests/unit/studio/server/page-version-guard.test.ts) 覆盖拒绝、零副作用、外部升版重试、读失败与真实 v2 保存/block 校验。
- 文档：计划、本交接、证据说明、工作树手记；`ROADMAP.md` §2/§4.5 最小同步；`docs/README.md` 由脚本重生成。

## 2. 验收指引

1. 先读 [证据说明](w16-s7-p3-page-version-guard-evidence.md) §2-§3，确认红绿两轮是同一命令：旧实现 5 failed / 21 passed，新实现 26 passed。
2. 复核产品 hunk 是否只在 `applyEntityPatch` 的页面 v2 分支；确认没有新增诊断 code、没有放松 schema/block 校验。
3. 复跑：`pnpm exec vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/page-version-guard.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts`（5 文件 30 项）、`pnpm test`。
4. 格式口径：首次 `pnpm check` 是 **3 个**告警（两份继承矩阵 + 新增测试文件），首败日志原样保留；测试文件修正后剩 2 个；收尾轮仅对两份矩阵做格式整理，数据等价证明通过（证据 §9），此后 `pnpm check` 应退出 0。
5. 保护面按证据 §6 复核（预期差异 6 项，其中两份矩阵为格式差异）；回滚步骤见证据 §8、§9.6。

## 3. 边界（不要从本片外推）

- **只关闭 G02 残余保存路径**。G01 的其他 v1 可写入口（站点设置、导航、页面增删/撤下、作品/合集增删、素材导入等）仍未收口，不能表述为「v1 整项目只读完成」。
- G09（混合版本读取分支不对称）与 Q08（修复策略）未处理；本片不迁移页面、不改项目版本、不做隐式升版。
- P3 兼容窗口与退场条件仍未裁决（发布阻断项）；未删除任何 legacy 入口或历史资源。
- **S7 未整体完成，W16 未终验，生产未放行。**

## 4. 后续建议

1. 主对话独立验收本片后，再开 G01 写入口收口轮；建议按入口清单逐个加门，而不是一次性改所有写路径。
2. G09 与 Q08 合并成一个「混合版本读取与修复策略」议题，避免三处口径分叉。
3. 兼容窗口仍应由用户拍板；拍板前继续保留 legacy reader、v1 模板与 `system.legacy-*`。
4. 继承的 2 个矩阵 JSON 格式欠账已在收尾轮按“仅格式整理”关闭：数据等价证明通过，旧摘要保留为历史时点；后续盘点引用需注意这两份文件的 SHA 已变化，不能再按开工继承视图报告“未变”。

## 5. 回滚

见证据说明 §8。关键点：只回滚本片 hunk 与新增文件，不使用破坏性 Git 命令，回滚后复核 preimage SHA 与 1110 项继承交付。

## 6. 收尾轮返修记录（2026-11-09）

- 追加写域仅两份继承矩阵 JSON，且只运行 Prettier：`w16-s7-p3-compatibility-matrix.json`（`9824122a…` → `02981946…`）、`w16-s7-p4-provenance-audit-matrix.json`（`edca1cbd…` → `db49cb6f…`）；不改盘点结论、字段、数组顺序与内嵌资产 SHA。
- 数据等价证明：解析深比较、键序、数组序、4 / 4 与 1,467 / 1,467 内嵌摘要、去空白 token 流全部相等（证据 §9）。
- 测试修正：`page-version-guard.test.ts` 的“同一补丁先拒后过”改为复用同一个 `patch` 变量并断言落盘值；产品实现未改，定向 5 文件 30 项通过。
- 证据口径修正：首败是 3 个格式告警（两份矩阵 + 新增测试文件），后续 2 个，本轮后 0；失败形状区分实跑与代码依据，保存通知只作代码路径依据。
- 相对 1110 项开工继承视图，两份矩阵记为新增“预期格式差异”，SHA 不再报告为未变；其余继承文件无意外变化。
- 门禁复跑：`pnpm check`（202 文件、2986 passed + 1 skipped）、`pnpm docs:check`（10 条规则）与 `git diff --check` 均退出码 0；文档定稿后在最终树复核，三条命令再次全部退出码 0（日志 `round2-*-final*.log`）。
