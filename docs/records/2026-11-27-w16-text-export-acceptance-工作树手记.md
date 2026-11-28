# 2026-11-27 · W16 三项改进（工作树手记）

> 分支 `codex/w16-text-export-acceptance`，基线 HEAD `ef29e08`。本轮**未暂存、未提交、未合并、未推送、未发布**。
> 继承前像留在仓外 `E:/project/code/Photography/_scratch-w16-text-export-acceptance/`：
> `inherited-tracked.patch`（1,821,278 字节 / SHA-256 `2832dede…f3b45a3`）、
> `inherited-status.txt`（36,966 字节 / SHA-256 `e1d71cfa…f2fd3f1cfc`），继承时暂存 0。
> 基线门禁 `pnpm check` 退出 0：245 文件 / 3,637 passed / 2 skipped，3 条既有 lint warning。

## 1. 三项本轮增量

1. **预览点字改文**：新增编辑器侧 DOM 桥 `preview-edit-bridge.ts`，按 `data-block-instance` 分块把已解析文字与 DOM 文本对齐并打可键盘触发的标记；空文字位注入占位片，点击即初始化本地 `text` 绑定并聚焦输入框；`entity-field` 显示来源并给「改为本板块独立文字」；可选文字给隐藏/恢复；必填沿用既有校验；未保存/撤销删除/保存重开沿用原行为。正式产物不带任何桥标记。
2. **检查导出网站**：抽出 `export-artifact.ts` 让 `runExport` 与新检查共用正式产物判定、新鲜度与清单核对；新增 `scanHtmlReferences` 与 `checkExportedSite`，检查 `a/link/img/srcset/picture source/video poster`，按语言目录、`basePath`、相对路径与目录首页解析，外链/锚点/邮件按类型跳过；新增 `POST /api/check-export` 与发布面板按钮，报告产物、buildId、页面与逐条 `from`/`target`。零新增诊断 code、零新增 CLI 命令。
3. **验收 Skill**：`psb-audit` v2 三段流程（日常改动 / 导出验收 / 上线后复查），与 psb-site/psb-mobile/psb-publish/psb-fix 接通；`pnpm skills:gen` 重算指纹与生成物；新增可复跑脚本 `scripts/w16-acceptance-flow.mjs`（全新项目安装 → 改首页文字 → 检查 → 构建 → 浏览器打开成品 → 截图/证据）。

## 2. 首败与修复（保留证据）

- `pnpm check` 首败：未使用的类型导入、多余类型断言 → 删除/收敛后复跑。
- `pnpm docs:check` 首败：新增 ADR-0090 未进 `docs/README.md` 索引 → `--write-index` 后通过。
- e2e 首败：`PortSegmentError`（第 45 棵链接工作树超保留段）→ 显式 `PSB_TEST_PORT_BASE=4560`；随后 Vite SSR 载入 `tests/unit/skill-cli/helpers.ts` 的顶层 `afterAll` 抛错 → 给钩子注册加无套件上下文的兜底（vitest 内语义不变）。
- e2e 再败：夹具板块带 `script.mjs` 触发 `block.incompatible/script-not-admitted`，预览从不构建 → 移除脚本，改用静态占位文案与绑定同值来验证点字定位。
- e2e 再败：跨 iframe realm 的 `instanceof Element` 为 false，键盘 Enter 不触发 → 改为检测 `closest` 方法。
- e2e 再败：测试假设「清空必填文字会拦保存」，实际既有规则只标红不阻塞 → 改为断言检查器 `aria-invalid`，不新增规则。
- 导出检查浏览器脚本：副本复制进了已存在的临时目录导致 `--project` 不是项目根；改为 `<tmp>/site` 后重跑。

## 3. 取舍（按执行对话口径落实，无需阻塞）

1. 预览与输入框的映射不做渲染契约标记（那要开 ADR 改冻结的 template-contract）；同块内两个**完全相同**的文字值按声明顺序取首个匹配，已在此记录。
2. `entity-field` 不在本板块直接改共享字段；提供「改为本板块独立文字」把当前值复制成本地 `text` 绑定。
3. 可选文案恢复值暂存在检查器会话内；重开项目后空态保持，用户可重新填写。
4. 断链/缺图用独立 finding，不新增 `build.*` code；不新增 CLI 命令、不新增正式产物静态路由。

## 4. 边界与未做

- 未做公开网址的线上复查（用户未提供正式网址）；CDN/缓存/sitemap 按实际配置选测这一条在 Skill 里写了流程但没有真实站点可跑。
- 未做手机真机手感验收；浏览器实测为 Chromium 模拟视口。
- 未提交、未合并、未推送、未部署、未发布；S7/W16 与任何 G/Q 归属不由本批关闭。
- 继承现场未触碰；新增文件只在本树与本轮 scratch，旧证据原样保留。

## 5. 本轮验证结果（仓外日志在 `_scratch-w16-text-export-acceptance/`）

- `pnpm check`：并发负载下最后一轮有 2 条时序用例超时（`initial-commit` Hook ready 10s、
  `migration-history` 30s），与改动文件无交集；单独对照跑这两份文件 33/33 全绿
  （`control-flaky-r1.log`）。无并发重跑见 `final-pnpm-check-clean.log`。
- `pnpm skills:check` 退出 0（16 份与摘要、生成物一致，29 处 `psb` 示例与命令表一致）；
  `pnpm docs:check` 退出 0（10 条规则）；`git diff --check` 退出 0；暂存 0。
- 浏览器：页面编辑器 3/3 通过（`block-editor-e2e-r15.log`）；导出检查 4 个案例通过
  （真实站 UI、坏链、坏图含 picture/srcset、浏览器打开成品，见
  `%TEMP%/w16-export-check-browser/w16-export-check-evidence.json`）；
  全新项目三段实跑通过（`%TEMP%/w16-acceptance-flow/w16-flow-evidence.json`，含
  可选文案清空后导出不再出现的实证）。
