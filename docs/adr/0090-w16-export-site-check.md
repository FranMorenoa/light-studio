# ADR-0090 · 检查导出网站（W16）

- 状态：已定（2026-11-27，本轮候选，未提交）
- 影响：发布面板新增「检查导出网站」；`skill-cli` 新增一个共享读取出口；不新增诊断 code、不新增 CLI 命令
- 下游：`docs/architecture/packages.md` §5.12、`docs/architecture/studio-http.md` §3、`docs/ROADMAP.md` §2/§4

## 1. 原结论与为什么要变

`psb verify` / `POST /api/check` 的发布级检查读的是**源码与清单**；`psb export` 还会复核正式产物新鲜度和清单逐项完整性。两者都没有检查**成品 HTML 里的站内链接与本地图片引用**：清单自己声明的文件都在、指纹也对，但页面里写了一个不存在的目标，ZIP 交付后访客才会遇到 404。

## 2. 新结论

1. 发布面板加「检查导出网站」，对应只读 `POST /api/check-export`；服务端调 `@psb/skill-cli` 的 `checkExportedSite`，与 `runExport` 共用同一份正式产物判定、新鲜度重算与清单逐项复核（抽到 `export-artifact.ts`），保证「检查对象 = 会进 ZIP 的那一份」。
2. 新增纯函数 `scanHtmlReferences`：检查 `a[href]`、`link[href]`、`img[src|srcset]`、`picture > source[src|srcset]`、`video[poster]`；按语言目录、`basePath`、相对路径与目录首页解析；外链、`mailto:`/`tel:` 等按自身类型跳过；纯锚点跳过。报告逐条给出 `from`（页面）与 `target`（属性原值），并汇总检查了哪份产物、哪些页面、多少引用。
3. 没有正式产物 → `precondition` / `dist-missing`；产物过期或缺件 → 结果里给 `stale` / `incomplete` finding 与「重新构建」指引，不冒充通过。
4. **不新增诊断 code**。坏链/缺图用独立 finding 载荷表达，避开 `diagnostics.md` §12 的注册闸门；`checks.md` 的 12 条规则与四级语义不变，`psb verify` 仍是发布级源码检查。
5. **不新增 CLI 命令**。功能通过 Studio 按钮交付；浏览器打开实际成品用现成静态伺服能力，不加正式产物 HTTP 路由。

## 3. 否决的替代

- 另写一套正式产物判定：会与导出漂移，出现「检查过但导出的是另一份」。
- 新增 `build.broken_link` / `build.missing_image` 等诊断 code：需要改冻结的 `diagnostics.md` 并在 `core-schema`、i18n、checks、validation、计数测试同步登记，超出本次收益。
- 检查预览 `dist/.preview/`：预览可能被外部进程改过，且不是交付物（`build-output.md` §6）。

## 4. 验证面

- 命令层单测：纯扫描器、真实正式产物、坏链、过期、无产物；
- endpoint 单测：`dist-missing`、参数纪律、成功报告；
- 浏览器：真实构建样本站通过，隔离副本分别造坏链与坏图，核对页面与目标；多语言、basePath、外链跳过；检查前后 dist 与项目字节不变。
