# W16 三项改进实施计划（预览改字 / 导出检查 / 验收 Skill）

> 工作树 `w16-text-export-acceptance`，分支 `codex/w16-text-export-acceptance`，基线 HEAD `ef29e08`。
> 本文件是**动代码前的自检计划**；三项按同一棵树推进，不提交、不合并、不推送、不发布。
> 继承现场前像（仓外）：`E:/project/code/Photography/_scratch-w16-text-export-acceptance/inherited-tracked.patch`
> SHA-256 `2832dede5393f16715e92f307b898d561d3c4dba9f9db9a7702f40712f3b45a3`；
> `inherited-status.txt` SHA-256 `e1d71cfa8d1888bbef34d0c2655ccca6525c3bb45f29f040a42b16f2fd3f1cfc`，暂存 0。
> 基线门禁 `pnpm check` 退出 0：245 文件 / 3,637 passed / 2 skipped，3 条既有 lint warning，无失败。

## 1. 目标与边界

1. **预览里点文字 → 选中板块并聚焦对应文字输入框**：只改 Studio 编辑器内的预览交互；不改渲染契约、不改正式站访客所见、不新增诊断 code、不新增 CLI 命令。
2. **发布面板「检查导出网站」**：检查真正进 ZIP 的正式 `dist/<locale>/`，复用导出侧现成的新鲜度与清单完整性判定，增加成品 HTML 的站内链接与本地图片引用检查；不新增诊断 code（用独立 finding 载荷），不新增 CLI 命令。
3. **随项目交付的验收 Skill**：原地扩充 `psb-audit` 为三段流程，接通 `psb-site` / `psb-mobile` / `psb-publish` / `psb-fix`；重算指纹与生成物；全新隔离项目实跑。

## 2. 架构取舍（先写结论，避免边做边拍）

| 议题 | 选择 | 理由 / 影响 |
| --- | --- | --- |
| 预览文字到输入框的映射 | 编辑器侧 DOM 桥：按 `data-block-instance` 分块，用**当前 draft 的已解析文字值**与 DOM 文本匹配，打上 `data-psb-edit-input` + `tabindex=0` + 可见虚线提示；空槽注入可点/可键盘的占位片 | 渲染契约（v3 板块资源、冻结的 template-contract）零改动；正式站 HTML 完全不受影响。代价：同一块内两个**完全相同**的文字值按声明顺序分配首个匹配，属已披露的边界 |
| 解绑 / 共用文字 | `entity-field` 绑定只显示来源并聚焦绑定控件；提供「改为本板块独立文字」把当前解析值复制成 `text` 绑定后再改 | 不就地改 site/page/work/asset 的共享字段，避免一个板块的改动波及别的页面 |
| 可选文案隐藏 | 仅对 `required === false` 的文字位提供「隐藏 / 恢复上次文字」；隐藏 = 当前语言及源语言值置 `''`，恢复值暂存在检查器会话内 | 与 `neutralBlock` 的「空串不输出」同口径；改完导出确实不出现该文字。会话内恢复，重开后空态保持（用户可重新填写） |
| 默认文案 | 检查器按 `contentRequirements[input].empty` 如实展示声明的空态文案；没有声明时明说「显示中性空态（暂无内容）」，不虚构默认文字 | 当前模型没有逐槽默认文字字段（已核对 block-artifacts.ts / block.ts），界面不能谎报 |
| 导出检查新 code | **不新增** `DiagnosticCode`，用结构化 finding `{kind, from, target, detail}` | 避开 `diagnostics.md` §12 注册闸门；UI 文案走 messages.ts 本地表 |
| 检查什么产物 | 复用 `formalLocaleDirectories` + `planBlockLocale` 指纹比对 + `firstManifestEntryMismatch`，与 `runExport` 同一实现抽成共享内部函数 | 「检查对象 = 会进 ZIP 的那份」这条由同一段代码保证，不会两套判定漂移 |
| 浏览器打开成品 | 用现成 `tests/visual/serve-site.mjs` 伺服 `dist/<locale>/`，不新增 Studio 静态路由 | 只读、不动 `studio-http.md` 冻结面；证据可复跑 |
| Skill 命令面 | 不新增命令；三段流程只用 `psb check --level …` / `psb verify` / `psb build` / `psb export --out …` 等现有命令 + 浏览器 | 冻结的 `skill-commands.md` 零改动；`pnpm commands:check` 可通过 |

## 3. 拟复用入口（不重造）

- 预览 iframe：`/api/preview/:locale/*` → `dist/.preview/<locale>/`（`preview.ts` `resolvePreviewPath` / `servePreviewFile`）。
- 选中+聚焦：`BlockEditorView.tsx:117-149` 诊断按钮的 `setMode('edit') → setSelectedId → rAF focus`；输入框 id 约定 `block-input-<instanceId>-<inputName>`（`BlockInspector.tsx:616`）。
- 文字解析：`localized(value, locale, sourceLocale)`（`compose/block-inputs.ts:32-38`）同口径在桥内实现。
- 保存/校验：`POST /api/save {kind:'page'}` → `validateBlockPageDraft`（既有必填校验，零改动）；未保存提示沿用 `BlockEditorView` 的 `beforeunload` + `BEFORE_ROUTE_CHANGE`。
- 产物判定：`formalLocaleDirectories` / `productionV2Manifest` / `firstManifestEntryMismatch` / `planBlockLocale`（`commands/export.ts`）。
- 链接判定：`isExternalHref`（`checks/src/index.ts:1662`）同口径；路径 `resolveHref`（`site-runtime/src/href.ts`）、目录首页 `pageArtifactPath`（`core-schema/artifacts.ts:397`）。
- Skill：`scripts/gen-skills.mjs`（`pnpm skills:gen` / `pnpm skills:check`）、`scripts/check-commands-docs.mjs`（`pnpm commands:check`）、`tests/unit/skill-cli/init-skills.test.ts`。

## 4. 涉及文件（按功能分组）

### 功能一
- 新增 `apps/studio/src/ui/features/page-editor/preview-edit-bridge.ts`
- 改 `BlockEditorView.tsx`、`BlockInspector.tsx`、`block-editor-messages.ts`
- 改夹具 `tests/support/block-build-fixture.ts`、`tests/support/studio-block-fixture.ts`
- 改 `tests/e2e/block-editor.spec.ts`，必要时补 `tests/unit/studio/ui/block-editor-model.test.ts`
- 文案只在 Studio 的 `block-editor-messages.ts` 双语表，不动 `messages.ts` 大表

### 功能二
- 新增 `packages/skill-cli/src/export-artifact.ts`（把 export.ts 里的只读判定抽成共享内部函数）
- 新增 `packages/skill-cli/src/export-references.ts`（纯 HTML 引用扫描 + 路径解析）
- 新增 `packages/skill-cli/src/commands/export-check.ts`（`checkExportedSite`）
- 改 `packages/skill-cli/src/commands/export.ts`（改为调用共享函数）、`packages/skill-cli/src/index.ts`（一个新增导出）
- 新增 `apps/studio/src/server/export-check.ts`；改 `apps/studio/src/server/routes.ts`
- 改 `apps/studio/src/ui/data/types.ts`、`client.ts`、`features/publish/export-state.ts`、`PublishPanel.tsx`、`app/messages.ts`
- 新增 `tests/unit/skill-cli/export-check.test.ts`、`tests/unit/studio/server/export-check.test.ts`
- 文档：`docs/adr/0091-export-site-check.md`、`docs/ARCHITECTURE.md` §2 追加 D 编号、`docs/architecture/packages.md` §5.12、`docs/architecture/studio-http.md`、`docs/ROADMAP.md` §2/§4

### 功能三
- 改 `.agents/skills/psb-audit/SKILL.md`（真源，version 1→2）
- 改 `.agents/skills/psb-site/SKILL.md` 路由行，及 `psb-mobile` / `psb-publish` / `psb-fix` 的交接句（仅必要处）
- 跑 `pnpm skills:gen` 重算 `.agents/_shared/version.json` 与 `packages/skill-cli/src/skills.generated.ts`
- 改 `docs/adr/0032-skill-command-surface.md`（及 0033～0035 中相关句），改 `tests/unit/skill-cli/init-skills.test.ts`
- 新增可复跑的串联用例 `tests/e2e/w16-acceptance-flow.spec.ts` + 配置（如需要）

## 5. 原子步骤与验收用例

**步骤 A（功能一）**：先给夹具两个同类板块各加一个 `text` 标题位与一个 `text` 副标题位（并加脚本渲染），再写桥与聚焦；最后写 e2e。
- A1 同页两个同类板块：点第 2 块的标题，检查器选中第 2 块、焦点落在它的标题 textarea，且 draft 中第 1 块值不变。
- A2 不同语言：切 `en`，点击后填 `en` 值，保存重开后 `zh-CN` 与 `en` 各自正确。
- A3 可选文字隐藏/恢复：隐藏后预览与正式导出都不含该句；恢复后重新出现。
- A4 空文字位：预留但空的槽在预览有可键盘触发的占位片，Tab+Enter 能聚焦并填写。
- A5 必填校验：清空必填文字 → 保存被既有校验拦住，诊断按钮仍能定位。
- A6 解绑/共用：entity-field 显示来源，提供转独立文字；不改共享字段。
- A7 保存后重开：刷新后值与隐藏态保留；未保存离开提示仍在。
- A8 正式访客态：导出 HTML 中没有 `data-psb-edit-input` / 占位片，链接照常可点。

**步骤 B（功能二）**：先抽共享判定并单测，再做 UI。
- B1 真实构建的样本站：检查通过，报告列出产物目录、buildId、每语言页面清单与 checking counts。
- B2 隔离副本制造坏站内链接：报告精确给出 `from` 页面 + `target`。
- B3 隔离副本制造坏图引用（含 `srcset` / `<picture><source>`）：同上。
- B4 多语言 + `basePath` + 相对路径 + 目录首页均解析正确；`mailto:` / `#anchor` / 外链按类型跳过。
- B5 无正式产物 / 产物过期：给出「先重新构建」提示，且检查前后 dist 与项目字节不变。

**步骤 C（功能三）**：先改文案再生成指纹，最后全新项目实跑。
- C1 `pnpm skills:check` / `pnpm commands:check` 通过；16 份说明书与指纹一致。
- C2 全新隔离项目 `psb init` 后 `psb-audit/SKILL.md` 含三段流程，字节等于生成物。
- C3 按流程实跑「改首页文字 → 检查 → 打开导出成品」，记录版本/页面/设备/结果/证据。

**步骤 D（串联与门禁）**：一次串联演示 + `pnpm check`、`pnpm docs:check`、`pnpm skills:check`、`git diff --check`；首败先定位再修，复验。保留旧证据与继承前像；只在本树交付补丁、手记、命令结果、浏览器证据。

## 6. 命令与提交切片

- 验证：`pnpm check`、`pnpm docs:check`、`pnpm skills:check`、`pnpm commands:check`、`git diff --check`、定向 `vitest`、`playwright`（定向 config）。
- 提交切片（**本轮不执行**）：功能一 / 功能二 / 功能三各一个逻辑切片，文档与证据随对应切片；由主对话授权后再提交。

## 7. 自检结论

- 三个功能互不共享写域（UI 编辑器 / 内核导出检查 / Skill 文案），可在同一棵树顺序推进；只有功能二的 ADR 会碰活文档与 packages.md（已在取舍中说明并按 ADR 流程处理）。
- 所有冻结契约（`data-model.md` / `build-output.md` / `diagnostics.md` / `checks.md` / `template-contract.md` / `skill-commands.md`）正文零改动；新增检查以独立 finding 表达，不冒充诊断 code。
- 浏览器实测使用仓外隔离目录与临时导出目录，不污染继承现场。
- 待主对话独立验收的边界：共享文字的「转独立」交互、隐藏文字恢复的会话内范围、同块重复文字的匹配顺序；三项均在本计划中写明取舍，不阻塞实现。
