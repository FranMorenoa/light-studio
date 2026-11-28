# W16 S7 P3 v1 普通页面保存只读防护 · 工作树手记

日期：2026-11-10。工作树 `w16-s7-p3-page-save-readonly-guard`（分支 `feat/w16-s7-p3-page-save-readonly-guard`，HEAD `ef29e08`，全程未提交）。本片接力 work-collection-write-guard 之后的第 4 片 S7 P3 写面收口：关闭 `POST /api/save` 的 `kind=page` 在 v1 项目下的剩余写盘路径。

## 1. 卡在哪（问题定位）

`apps/studio/src/server/state.ts` 的 `applyEntityPatch` 同时处理 page 与 work：work 分支有 `v2WriteGateFailure` 门（work-collection 切片），page 分支只有 G02 时代的「带 `layout` 才读项目」内联门。v1 项目下普通页（无 layout）经 `PageSchema.safeParse` 成功后直接 `writeTextAtomic` 落盘——这就是盘点矩阵 G01 在 `POST /api/save` 上的最后一个开放子面。

## 2. 试过什么

- **门的位置选型**：切片指令给了明确授权「可在页面 schema 成功后、写盘前统一设门」。对照 work 分支「读实体前设门」的做法，page 若照搬会改变错误优先级（v1 下保存不存在的页面 id 会从「实体不存在」变成版本门同形状——虽然形状相同，但 schema 非法请求也会被门遮蔽成版本拒绝）。最终采纳「schema 成功后设门」：格式本来非法的请求保留 usage/schema 行为，合法补丁才进版本拒绝。实测（新守卫测试第 3 例）确认门不遮蔽既有校验。
- **G02 内联门合并**：原 `'layout' in parsed.data` 分支的内联读盘与 `v2WriteGateFailure` 行为逐字等价（try/catch → ioFailure、`!ok || 非 v2` → precondition/invalid-state），合并为统一调用，少一份重复真相；`'layout'` 条件下沉为门内 block 校验的开关。work/collection/project 的门调用点零改动。
- **红测夹具两处返工**（均属测试自身，产品未动）：首跑 5 failed 中 1 个是 `block.incompatible` 而非 `block.params_invalid`——夹具块声明 `pageKinds: ['home']` 且 `styleFamilyId: 'demo-family'`，测试页面的 kind 与项目 styleFamily 没对齐。修两轮（先补 kind='home'，再补 styleFamily 用 `family.family.id/version/digest`）后得到干净红基线。教训：照抄 page-version-guard 的真实 v2 describe 时，族对象必须传夹具真实族，不能用 LEGACY_FAMILY 占位。
- **revision 探针迁移**：四个文件的「revision 从 1 开始」探针原先都借 v1 page 合法保存。迁移统一改为「同一实例先拒 → 显式 `writeProjectV2` → 保存 revision=1」。project/work-collection 两片只需 `writeProjectV2`（页面文件保持 v1 形状，无 layout 不触 block 校验，锁 purpose 换 block-project 不做实体形状校验——work/collection 外部升版用例早已佐证）；page-version-guard 与新守卫测试按同文件 upgrade describe 先例清空 pages 目录再写 v2 页（loadBlockSource 不接受混合版本，保险起见不留混合盘面）。
- **save.test.ts 迁移**：页面正向 4 例迁既有 `save-routes-v2` 实例（work/collection 切片已建）。页面文件保持 v1 形状（typical 复制），无 layout 走 PageSchema 分派成功——这验证的是「v2 项目下 legacy 页形状分派保持原行为」，注释里写明证据边界不含混合版本读取政策。work 用例的 `revision: 1/2` 绝对断言依赖执行顺序（文件前部先跑），迁移的 page 用例放在后部且不断言绝对 revision，顺序无冲突。

## 3. 需要谁拍板

无。本片在授权写域内完成，无新增开放问题；G01 剩余写面（页面生命周期、内容创建/删除、导入）、G09、Q08、兼容窗口的裁决都已在既有未决清单里，不由本片代裁。

## 4. 首败记录（不洗掉）

1. `red-run.log`（红测首跑，EXIT=1）：5 failed——4 个产品红点 + 1 个测试夹具形状错误（`block.incompatible`）。日志保留。
2. `red-run2.log`（夹具第一轮修正后，EXIT=1）：仍 5 failed（族不匹配未修）。日志保留。
3. `red-run3.log`（干净红基线，EXIT=1）：4 failed / 5 passed，全部对应「旧实现仍允许合法 v1 page 写盘」。
4. `pnpm-check.log`（全量门禁首轮，EXIT=1）：prettier 格式（新测试文件一处），非产品失败。`prettier --write` 修复后 `pnpm-check2.log` EXIT=0（205 文件 3,015 passed + 1 skipped）。

## 5. 边界阻断与交接

- 本轮写域：产品仅 `state.ts` page 分支；测试 4 迁 1 新；helpers.ts 零改动。1902 文件逐文件核对：写域外零差异、零缺失。
- 保护面复算：693 文件 / 6,678,906 B，聚合 SHA `e63840ce…add9` 一致；black-gold quarantine 0/0/0；两份矩阵 SHA 与既定值一致；HEAD 未变。
- 回滚材料：仓外 `w16-s7-p3-page-save-readonly-guard-preimage-20261110/`（8 文件前像 + SHA + rollback.patch 覆盖 6 个既有文件改动；新文件 5 个直接删除）。
- 完整交接见 `docs/dev/w16-s7-p3-page-save-readonly-guard-handoff.md`，证据见同名 evidence。**等待主对话独立验收；本手记不宣布验收。**
