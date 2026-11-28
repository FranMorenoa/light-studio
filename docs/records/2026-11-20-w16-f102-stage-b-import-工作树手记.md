# 2026-11-20 · W16 F1-B Stage B（Studio 导入放行 v2 素材链）工作树手记

分支 `codex/w16-first-release-f1-02-content-write`，基线 HEAD `ef29e08`。本轮候选未提交，待主对话独立验收。方案与证据：`apps/site-runtime/review-assets/w16-f1-02-repair-import/20-stage-b/01-plan.md`（含冷读意见回应）、`.../02-impl/impl-log.md`。

## 已完成

- ADR-0084 / D-235：仅放行 `POST /api/import/apply` 在严格合法 v2 上写素材链（原件、最小档缩略图、`content/assets.json` 整份重写、可选单图作品）；D-234 的「不放开导入」边界放宽为 Studio 导入一项。锁内 `importWriteGate` 保留为窗口第二道防线；v1 / 未来版本 / 坏文件 / 他人锁四条拒绝路径行为原样。
- 代码：`apps/studio/src/server/import.ts` 的 `applyImport` 锁外选锁用途（与 `state.ts` 保存门同款、锁外读盘带接错）。
- 测试：守卫两段 v2 断言翻转 + 标题与注释同步；`import-algorithm.test.ts` 仅注释；新增 `import-v2-apply.test.ts`（真实锁无 mock，T1-T5/T7a/T7b）与 `import-v2-window.test.ts`（T9 受控计数替身）。
- 门禁：导入定向 5 文件 39 条全过；Studio 服务端 46 文件 443 条全过；`pnpm check` 仅余既有基线失败（`local-photo-manifest.test.ts` 需 `dist/`，与 F1-02 基线一致）；`docs:check` 10/10；`git diff --check` 过。
- 失败补偿按冷读意见定为两分口径：索引重写前失败重导自愈（T7b 用垃圾字节预置确定性证明幂等跳过复制）；作品阶段失败留「素材在索引、作品缺失」中间态、重导不补（T7a 固定为产品行为，补建走 D-234 CLI `content work create --collection <合集ulid> --assets <assetId>`——单素材=single、`--collection` 必填；命令形状依故障场景验证意见修正，现行命令面无 `--kind`/`--members`，见 `args.ts:142-145`、`:299-302`、`:926-930`）。

## 边界阻断与遗留（下一会话/验收需要知道的）

1. **三道门禁配置补了 `review-assets` 排除**（`eslint.config.mjs`、`packages/.dependency-cruiser.js`、`scripts/check-agent-docs.mjs`）：修复批开局线的 `00-round-start/tracked-copy/` 源码快照（99 个 TS 文件，untracked）此前把 lint（100 错）、依赖巡检（353 违规）、docs 链接检查全扫红。按「范围外受门禁影响按先例最小处理」只排除证据目录、不动规则本体。若后续轮次在 review-assets 放新快照，此排除继续生效；若要收紧，需先给证据快照定存放约定。
2. **`pnpm check` 的唯一失败是既有基线**（`tests/unit/media/local-photo-manifest.test.ts` 需 `dist/` 构建产物），与 F1-02 交付记录逐字一致；本批零新增失败。主对话验收时以此对账。
3. **隔离站全链（方案 §7.3 / 验收 V10）未在本批实跑**：以真实锁服务层测试 + 真实 HTTP 守卫为验收主体；V10（`pnpm psb init` v2 站 → scan/apply → CLI 组照引用导入素材 → list/show → 重开）建议主对话独立验收时实跑或下批补跑，证据落 `.../20-stage-b/02-e2e-run.md`。
4. **Studio 素材库/素材详情/建作品/建合集读取层在 v2 仍断**（`loadLayersTolerant` 版本门 + `createWork`/`createCollection` 取锁未接）：导入后界面素材库看不到新素材是**预期中间态**，验收走盘面与 CLI 读回。接通顺序属 Stage A/后续批次，需独立证据与决策（ADR-0084 §0 已声明不在其范围）。
5. **实施插曲两件**（已在定向测试中暴露并修复）：jsdoc 漏 `*/` 吞掉 `importWriteGate` 声明（红测先暴露）；守卫改写段初稿漏 `writeProjectV2` 换盘行（诊断输出定位，锁内门拒绝属正确行为）。提示：翻转「拒写 → 成功」类断言时，前置盘面准备行是最易漏改的部分。

## 待拍板项

1. 验收口径：「用导入素材创建作品」= 导入期单图作品（`createWorks:true`）+ CLI `content work create` 组照引用；Studio 界面建组照按钮在 v2 仍不可用，留后续批次。
2. ADR-0084 / D-235 放行本身（改变首发产品行为）：候选已按执行令完成，待主对话独立验收后由站长确认。
3. **导入素材的 Git 正式历史断裂**（正向实链发现）：Studio 导入 apply 不提交（studio-http.md:46 冻结语义 + ADR-0084 明文不产生提交），CLI 两个 create 各自成一笔提交——实测隔离站出现「作品已进正式历史、`content/assets.json` 与 `assets/` 停留未跟踪（`git status: ??`）」的断裂，链路内无正当入口落历史。三个候选方向（导入后补提交 / 显式提交入口 / 接受中间态 + 检查提示）已列方案 §11 第 3 项，待站长拍板；本批零代码改动（改任何一边都要新 ADR）。
4. **正式发布前至少需要一个 approved 风格族进生产登记**（正向实链实测提醒）：全新 `psb init` 因生产风格族 `quarantined`/approved=0 退出 4，正式建站只能靠 `PSB_PRODUCTION_STYLE_FAMILIES` 指向隔离受控夹具——这是 D-228 生产登记隔离的预期副作用而非缺陷（不得填占位），但首发用户「双击就能建站」的链路在 F2/站长准入前不成立，ROADMAP 待办既有此项，此处以实测证据落档。

## 正向实链发现的核实结论（2026-11-20 追记，均零代码改动）

1. **`psb content show --type work` 对 series 实体退 2：契约预期，非缺陷。** 本人实读核实：参数层 `parseContentKind` 只认 `work | collection | page | series` 四值、help 文案同（`packages/skill-cli/src/args.ts:850-855`、`:893-896`）；执行侧 `findContentEntity` 按 kind 分双通道——`--type work` 只找 `kind='single'`、`--type series` 只找 `kind='series'`（`packages/skill-cli/src/commands/content.ts:311-315`）；找不到走 `preconditionError('not-found', sourcePathOf)` 退 2（`content.ts:417-419`，skill-commands §3.4 precondition→2）。`content list` 的目录卡也把组照投影为 `series`（`content.ts:207`），与 show 通道一致。可选改进（不在本批）：`--type work` 命中「id 存在但为组照」时可考虑给引导性提示，动它涉及冻结 diagnostics 的文案与测试面，需单独决策。
2. 导入落 Git 断裂与生产登记隔离两条见上方待拍板项第 3、4 条。
