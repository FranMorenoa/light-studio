# 重建前参考图（editorial-black v1.0.0 夹具态，B2 S0）

2026-10-23，`feat/b2-templates` 工作树。用**重建前的** `apps/site-runtime/templates/editorial-black`
（v1.0.0，`styles/base.css` 151 行 + `styles/editorial-black.css` 59 行，共 210 行）对五种版式各截一张，
作为后续切片重建的前后对比证据。进 Git，**不进** `tests/visual/baselines/` 基线。

| 文件 | 版式 | 页面（zh-CN） |
| --- | --- | --- |
| `before-home-1366x900.png` | `home` | `/zh-CN/`（首页：hero + catalog 三条目） |
| `before-gallery-1366x900.png` | `gallery` | `/zh-CN/portfolio/`（展列页：follow 河岸合集） |
| `before-detail-1366x900.png` | `detail-preset` | `/zh-CN/series-ridge/`（组照详情：仅 detail.meta 参数区；`detail.gallery` 当前为空，见手记数据面盘点） |
| `before-about-1366x900.png` | `about` | `/zh-CN/studio/`（关于页：section 固定三件单图） |
| `before-custom-1366x900.png` | `custom` | `/zh-CN/notes/`（自定义叙事页；夹具缺 custom 页，`tests/visual/prepare-site.mjs` 在副本里补了一页） |

生成方式：与基线同一条链——`pnpm test:visual` 的 `site` 项目
（`tests/visual/prepare-site.mjs` 构建副本项目 → `tests/visual/serve-site.mjs` 4326 端口静态伺服 →
`tests/visual/public-site.spec.ts` 截 1366×900）。图与 `tests/visual/baselines/site-*-1366x900.png`
逐字节同源（直接复制的首轮基线），后续切片基线更新后，这两处应出现差异；对比时以本目录为「重建前」。

夹具照片是 8×8 占位图，只验布局不验观感（任务书 §5）。
