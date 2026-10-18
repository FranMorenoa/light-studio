# ADR-0024：Studio 界面双语文案——一次定语言、读时转发、两表同构

- 状态：已接受
- 日期：2026-10-18
- 决策者：夜间执行的智能体（据 `docs/dev/overnight-brief.md` S4 授权）、主会话复核
- 相关：ADR-0022 / D-119（「新增界面文案先只用 zh，i18n 轮统一抽表补双语」）

## 1. 背景

第一波到第三波的界面文案分三处落：`messages.ts` 的 zh 单表（壳、五个入口页）、`workEditorMessages` 的 zh/en 双表（作品编辑页）、以及各页面的内联中文。D-119 把统一双语记成 i18n 轮，本轮（Wave 3 S4）就做这一片。

约束：不碰 `packages/*`（诊断文案归 `@psb/i18n`，阶段 1 已定）；`apps/studio` 的依赖表不许加内部包；界面不做运行时语言切换（首版没有语言菜单）。

## 2. 决定

### D-123 一份界面文案目录、两张同构表，语言在挂载前定一次

`apps/studio/src/ui/app/messages.ts` 改成：

- `zhCNMessages`（原 `messages` 的内容，去掉 `as const` 以便推形状）与 `enMessages`（全量翻译，`satisfies UiMessages` 咬住键集）；
- `UiMessages = typeof zhCNMessages`，两表放进 `TABLES`；
- `setUiLanguage(lang)` / `uiLanguage()` / `resolveUiLanguage(search)`：`?lang=en` → `en`，其余一律 `zh-CN`（不猜 `EN`、`en-US`）；
- `bootstrap.tsx` 在 `mountStudio()` 里用 `window.location.search` 定一次；**换语言要整页重载**。

**理由**：界面文案的消费者是十个组件，全部按 `messages.x.y` 直接取值；给每个组件加 `t` 参数会把改动摊到十个文件，而语言在一次页面生命周期里不变——用 Proxy 在模块边界转发，不引入渲染期可变状态，也不改组件签名。

### D-124 缺键回退 zh-CN，dev 下告警；两表键集由单测咬住

`messages` 是 `Proxy`：先读当前语言的表，读到 `undefined` 就回退 zh-CN 并（`import.meta.env.DEV === true` 时）打一行 `console.warn`。同时：

- `tests/unit/studio/ui/messages.test.ts` 把两表拍平成键路径逐个比较，**键集不等即失败**；
- 同文件断言 en 表任一叶子值不含中文（漏翻检测）；
- 同文件用 `renderToStaticMarkup` 以 en 渲染壳，断言 HTML 里不出现 CJK 字符（验收口径）。

### D-125 作品编辑页保留自己的双表；`errorKindLabels` 跟随当前语言

`workEditorMessages` 的形状（带 `lang` 属性、含 `fileMissing` 这类带占位符的句子）与界面壳不同，本轮不合并；`WorkEditorPage` 的缺省 `lang` 改成 `uiLanguage()`，于是 `?lang=en` 时编辑页也跟着变。`errorKindLabels` 从「固定 zh」改成同一套 Proxy：`mapping.ts` 拿到的错误标签随界面语言走。

## 3. 影响

- `apps/studio/src/ui/app/messages.ts` 两表各 110 个叶子键（zh-CN / en），`workEditorMessages` 另 12 + 9 个错误标签。
- `apps/studio/src/ui/bootstrap.tsx` 增一行语言初始化；`WorkEditorPage` 缺省语言改为 `uiLanguage()`。
- `apps/studio/src/ui/vite-env.d.ts` 登记 `import.meta.env.DEV`（Vite 内置，仅本树用）。
- 测试：`messages.test.ts` 5 条（键集相等、en 无中文、四组语言选择、切换读值、en 渲染壳无中文）。
- `pnpm check`：88 文件、965 通过 + 1 跳过。
- 不做：`packages/i18n` 的诊断文案、运行时语言菜单、`<html lang>` 同步（界面是 SPA 局部，宿主页仍是 zh-CN）。
