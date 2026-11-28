# W16 S7 P5 交接（候选，未提交，待主对话独立验收）

> 交接人：执行智能体（本对话）。工作树 `E:/project/code/Photography/w16-s7-p5-local-media-fonts`，分支 `feat/w16-s7-p5-local-media-fonts`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，暂存区空。执行令：`_handoffs/w16-s7-p5-local-media-fonts-20261117/EXECUTION-PROMPT.md`。
>
> **材料位置（全文适用）**：本文出现的 `patches/…`、`logs/…` 相对引用均指**仓外封存目录** `E:\project\code\Photography\_handoffs\w16-s7-p5-local-media-fonts-execution-20261117\` 下的对应文件，不在本仓树内；主对话按该绝对路径访问（具体指向见 §5）。

## 1. 现场与继承

- 继承权威已逐项核对：2023 文件逐 bytes 一致、状态 1264=1264（`-uall + quotepath=false`）、保护面 693/6678906/`e63840ce…`、全视图聚合 `54ff58ef…`、48 链接在本树、包锁继承态保留。开工复核日志 `_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/logs/00-verify-inherited.log`、`00b-status-compare.json`。
- Node v24.11.1 / pnpm 12.14.0；端口用 `PSB_TEST_PORT_BASE=4620` 派生段。

## 2. 逐文件职责（新增）

**代码（里程碑 A）**

| 文件 | 职责 |
| --- | --- |
| `packages/templates/src/block-derivation.ts` | 派生核心：`substituteSystemFonts`（postcss 逐声明，Space Grotesk→系统 sans/mono 栈，var()/简写/@font-face 跳过留因）、`replaceIconGlyphs`（parse5 定位 + 切片重建，18 token 本地 SVG，未知 token 整体失败）、`deriveSystemFontAssets` 组合；`DerivationFailure` 独立失败结构（不冒充产品诊断） |
| `packages/templates/src/icon-geometry.ts` | 18 个 token 的自绘 SVG 几何表（viewBox 24×24、currentColor、aria-hidden） |
| `packages/templates/package.json` | exports 增 `"./block-derivation"` 子路径（无依赖变化） |

**派生资产（物化，85 块）**

`apps/site-runtime/review-assets/system-fonts/`：`manifest.json`（85 块源/派生 SHA、字体图标处置、16 拒收、总量 327 替换/68 图标/18 token）、`<id>/{index.html,style.css,derivation.json}` ×85、`preview/<id>.html` ×85、`review-index.html`（purpose=review 壳页）。

**脚本与示例（里程碑 B）**

| 文件 | 职责 |
| --- | --- |
| `scripts/build-local-photo-manifest.mjs` | 54 图+54 sidecar 全量清单（显式 --source-root/--out-root，SHA 复核、宽高 sharp 独立解码、凭据样式键脱敏、绝对路径不落产物） |
| `scripts/prepare-local-photo-example.mjs` | 确定性选图 32 张（2026-11-17 用户拍板扩量；三档各 ≥10）→ 预览级 WebP 派生 → 示例项目 content/project.json；幂等；冲突拒绝；源只读 |
| `scripts/build-local-photo-example.mjs` | vite SSR 驱动 build-entry：派生 public 档 + runBuild 正式构建 |
| `examples/local-photo-site/build-entry.ts` | 构建入口（固定时钟/固定 ULID，复用 runBuild 与 renderVariants） |
| `examples/local-photo-site/README.md` | 示例说明与来源声明 |
| `examples/local-photo-site/manifest/*` | source-inventory.json（54 全量）+ selection.json（32 选中/22 未选状态） |
| `examples/local-photo-site/site-project/**` | 可构建示例项目（28 文件）+ dist/（双语言产物） |

**测试**

| 文件 | 覆盖 |
| --- | --- |
| `tests/unit/templates/block-derivation.test.ts` | 21 用例：字体形态/跳过留因/图标/幂等/未知 token/纯函数/确定性/旧默认不变 |
| `tests/unit/templates/block-derivation-batch.ts` + `.test.ts` | 101 重扫 85/16、总量对账 327/68/18/51、确定性、物化与逐 bytes 比对（W16_S7_P5_WRITE=1 物化） |
| `tests/unit/media/local-photo-manifest.test.ts` | 清单不变量 6 用例（54 全覆盖、无绝对路径、配额、SHA 对账、三角色、体积与零 PNG） |
| `tests/e2e/local-photo-example.spec.ts` | 断网实跑 8 用例（拦截外网、全解码、无裸 token、导航、英文态、字体计算样式） |
| `tests/visual/system-font-blocks.spec.ts` | 六块双视口结构断言 + 12 张专属基线（源块固有溢出按「不得劣于源块」上限留表） |
| `playwright.local-photo.config.ts` / `playwright.system-font.visual.config.ts` | 本阶段专用配置（静态服务、派生段端口、基线路径） |

**既有文件的最小增量**

`tsconfig.json` / `tsconfig.lint.json`（include 增三行）、`.prettierignore`（review-assets 与示例产物绕行段）、`docs/architecture/packages.md`（§5.5 一行）、`docs/adr/0080-…`、`docs/ARCHITECTURE.md`（D-230/D-231 + Round 75）、`docs/ROADMAP.md`（§2 一段 + §4.5 S7 一句）、`docs/README.md`（官方索引再生成）、`docs/dev/w16-s7-p5-local-media-fonts-{plan,evidence,handoff}.md`、`docs/records/2026-11-17-…工作树手记.md`。

## 3. 验证结论（细节见 evidence）

- 本阶段单测 32 通过；相邻回归（localize-fonts / adapt-block / namespace-html / scope-css / block-output-safety / resource-hardening / review-only-source / block-provenance / block-registry）53 通过。
- 全量 `pnpm check`：见 `logs/gate-pnpm-check.log`（EXIT 与计数以终跑为准；基线 228 文件/3284+1 的增量在本轮新文件内对账）。
- 断网 e2e 8/8（`C1-offline-e2e.log`）；视觉 12/12（`C2-visual.log`，基线 12 张新增，旧基线零改动）。
- Studio build / desktop package:dir / 打包后 smoke：全部 EXIT 0（`C3-*.log`）；win-unpacked 闭包无 review 资产/字体/示例图，包内 registry 与仓内同哈希且 quarantined 0/0/0。
- 保护面终态 693/6678906/`e63840ce…` 一致。

## 4. 未决与归属（不因本批关闭）

见 evidence §8 与手记「未决归属」。人工源稿视觉 0/101、来源/许可 unknown、生产 registry quarantined、G05/G06/G07/G14/G09 整体、G01/S7/W16、Q08、跨机恢复、兼容退场、B-02、安装器/SmartScreen 人工验收全部维持原归属。

## 5. 回滚与补丁（返修后）

全部改动为「新增文件 + 少量既有文件增量行」；唯一完整补丁已生成并实测双向回执：**`E:\project\code\Photography\_handoffs\w16-s7-p5-local-media-fonts-execution-20261117\patches\w16-s7-p5-local-media-fonts.patch`**（**1102 个文件差异**；字节数与 SHA256 属随文档字节变化的易过期值，以同目录 `roundtrip-receipt-rework2.json` 的 `patchBytes` / `patchSha256` 实测为准；`roundtrip-receipt-rework2.json`：仓外普通副本 `core.autocrlf=false` 实际逆向/正向各一次，missing/different/extra 三表全空；真树只跑 reverse `--check`，clean；历代补丁与回执按时间线另名保留——`.pre-rework` / `.pre-rework2` / `roundtrip-receipt.json` / `roundtrip-receipt-rework.json`）。终态全视图 **3116 文件**（聚合见同目录 `patches\final-manifest.json` 的 `aggregate` 字段；返修修正了冻结脚本排序比较器——字符字符串减法恒得 NaN、排序未生效——修正后经独立实现复算与 3,116 项逐文件核对，见封存目录 `logs\rework-verify-manifest.log`）。不使用 git reset/checkout/restore/clean，不用 HEAD 覆盖继承成果；首败日志与旧版材料另名保留。

## 6. 拍板结果（2026-11-17 用户裁决，已落实）

1. review-only 壳页与 12 张专属基线：仅作本版回归参照与主对话看图复验。
2. 示例站选图：扩量至 32 张（桶配额即脚本常量，一键重建，幂等）。
3. fp-new-11 窄屏源块固有溢出：列入后续适配返修清单。
4. 打包器 signtool 日志行：确认为 asar 完整性默认处理，非发布签名。
