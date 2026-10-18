# ADR-0025：素材派生图在导入时生成——`assets/public` 落盘、构建读盘装配

- 状态：已接受
- 日期：2026-10-19
- 决策者：夜间执行的智能体（据 `docs/dev/overnight-brief.md` 授权）、主会话复核
- 关联：D-094（阶段 1 转来的 `assetFiles` 接线欠账，本 ADR 是它的落地）；D-099（清单与 HTML 同一路径口径，依赖不变）

## 1. 背景

D-094 把「构建时把 `assetFiles` 传给 manifest 的 `AssetArtifact.files`」留给阶段 2 的导入链路（`ADR-0019`：产物事实由读盘层注入）。Wave 3 的 S5 接上这一片后，夜间连续三轮把链路打通并经独立评审修正了两处真问题：

1. `packages/core-schema/src/artifacts.ts` 的 `AssetArtifactSchema.files` 原用**严格升序**（`<`）校验，而 `build-output.md` §7 规定每档固定生成 webp + avif 两格式——同 `w` 双文件是契约要求的常态，严格升序会把契约自己要求的形状判非法（实测任何导入素材的构建都炸 `internal`）；
2. `packages/skill-cli/src/commands/build.ts` 的 `copyAssets` 原只按**宽度**回查源文件，同宽 webp/avif 在 Map 里后写覆盖先写，dist 里 avif 产物装进 webp 字节。

约束三条：一是不改任何 `status: frozen` 的规格正文（`build-output.md` / `project-layout.md` / `data-model.md` 全部只引用）；二是不加白名单外依赖；三是产品语义取舍（如「导入即发布」）不自行拍板。

## 2. 决定

### D-126 派生图在导入时生成，落在 `assets/public/<sha256>/`，不写进 `assets.json`

`POST /api/import/apply` 在复制原件后当场 `renderVariants`（`apps/studio/src/server/import.ts` 的 `writePublicVariants`），产物按 `project-layout.md` §5 落在 `assets/public/<sha256>/<w>.<format>`（该目录标注为 rebuildable，可整删重建）。构建侧沿用 D-094 定下的读盘口径：`loadAssetFiles`（`packages/skill-cli/src/project.ts`）扫描该目录、按 sha256 映射回 assetId，装配进 manifest 的 `assets[].files`。

**不把** `(assetId, w, path, sha256)` 写进 `content/assets.json` 的预留字段——任务书曾把旁路索引列为最小实现，但读盘装配同样满足验收且让 `AssetSchema` 与 `data-model.md` 零改动；派生目录反正可重建，多一份元数据就多一处会过期的真相。

### D-127 派生失败按 env/io-error 上报，HTTP 层回 200 + `errorKind: env`；已落地的原件保留

`renderVariants` 抛错时 `apply` 整批失败（不半途继续），失败形态是信封 `{ ok: false, errorKind: 'env' }`。**HTTP 状态是 200，不是 500**——`studio-http.md` §3 冻结口径「业务失败统一 200（界面按 errorKind 分支），仅鉴权/路由错误用 401/403/404」，导入路由按该口径走 `sendEnvelope` 默认 200。

已落地的文件不回滚：原件按内容寻址复制（`assets/originals/<sha256>.<ext>`，重名幂等），`assets.json` 只在**全部**文件处理成功后整份重写——失败时输入侧一个字节没动；半成的派生文件留在可重建的 `assets/public/` 里，下次导入同图时按 freshness 复用或覆盖。已知缺口：该失败路径暂无自动化测试（真实 sharp 链路上无法确定性注入「元数据可读但编码必炸」的输入），挂账待补。

### D-128 S5 接线依赖 D-099 的同一路径口径，清单不暴露项目内路径

清单 `files[].path` 仍是 D-099 的产物路径 `assets/<sha12>-<w>.<format>`，与页面 HTML 引用同源（`packages/compose/src/compose-site.ts` 的 `artifactPathOf` 是两个目录映射的唯一发生点）；项目内路径 `assets/public/<sha256>/<w>.<format>` 只在 `loadAssetFiles` ↔ `copyAssets` 之间出现，`copyAssets` 按「assetId + 宽度 + 格式」回查源文件搬运。S5 接线完全建立在这个口径上，不需要也不应该让清单改用项目内路径——评审曾按「清单路径以 `assets/public/<sha256>/` 开头」出断言，与冻结契约冲突后按 D-099 修断言，产品代码未改口径。

## 3. 影响

- `apps/studio/src/server/import.ts`：导入时新增 `writePublicVariants`（D-126 / D-127）。
- `packages/core-schema/src/artifacts.ts`：`AssetArtifactSchema.files` 升序校验改非严格（`<=`），「按 `w` 升序」按 `build-output.md` §3.2 + §7 的同宽双格式读法实现；冻结正文未动。
- `packages/skill-cli/src/commands/build.ts`：`copyAssets` 源回查键带 format（D-128 的实现侧修正）。
- 测试：`tests/unit/studio/server/import.test.ts`（派生图落盘断言）、`build.test.ts`（导入 → 发布作品 → 构建 → 清单按 assetId 断言 2 档 + 产物字节 sha256 与清单一致）、`helpers.ts`（`makePng` / `apiBytes` 脚手架）、`tests/unit/core-schema/artifacts.test.ts`（同宽双格式合法、乱序仍拒）。错拷回归用 stash 对照实证：撤 `copyAssets` 修复即红（`assets/…-8.avif` 响应体 sha256 与清单不符），恢复即绿。
- 门禁数字（2026-10-19 本分支实跑）：`pnpm exec vitest run tests/unit/studio/server` 9 文件 68 用例全绿；`pnpm test` 88 文件 966 通过 + 1 跳过；`pnpm typecheck` 与触达文件 eslint / prettier 均绿。

## 4. 汇流验收（2026-10-19 晨，主会话复核）

- 在 `feat/w3-overnight` 终态实跑：`pnpm check` → 89 文件 975 通过 + 1 跳过；`pnpm test:e2e` → 1 passed (7.1s)；`pnpm docs:check` → 8 条规则全绿。
- 复核期间首次 `pnpm check` 出现过一次未复现的失败（07:52），随后连续 5 次全量运行全绿，未定位到具体用例；按「不得把偶发当已决」记在这里，若再出现按失败用例名追。
- 待拍板（不阻塞本 ADR）：导入的单图作品不自动分配地址，故不进引用闭包、不出现在 manifest——「导入即发布」是否要做由主会话裁。
