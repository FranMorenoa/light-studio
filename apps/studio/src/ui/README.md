# Studio 界面层（C 树写这里）

这是界面壳的目录。第一波的约定：

- **只写 `src/ui/**`**：`main.tsx`、`vite.config.mjs`、`index.html` 由脚手架提交钉住，C 树不改。
- 结构：`bootstrap.tsx`（挂载入口）→ `shell/`（AppShell 三栏、导航）→ `routes/`（项目 / 作品 / 页面 / 设置 / 预览）→ `features/<name>/`（Wave 2 起按 feature 拆树）。
- 数据来源：**只**经 `docs/architecture/studio-http.md` 的本机 HTTP 接口；不 import `fs` / `git`，不 import `apps/site-runtime`（F2）。
- 外观：`@psb/ui-kit`（公开面见 `docs/architecture/packages.md` §5.11）+ `@psb/ui-tokens` 的令牌；不写颜色字面量。
- 单测：`tests/unit/studio/ui/**`，用 `react-dom/server` 的 `renderToStaticMarkup` 断言 HTML（`@testing-library/react` 不在依赖白名单）。
