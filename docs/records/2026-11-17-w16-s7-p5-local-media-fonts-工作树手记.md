# W16 S7 P5「本地示例资产与系统字体闭环」工作树手记（2026-11-17）

工作树 `w16-s7-p5-local-media-fonts`，分支 `feat/w16-s7-p5-local-media-fonts`，HEAD `ef29e08581c124ae2ff48f40c2bfced289c624a0`，全部成果未提交、暂存区为空。执行令：`_handoffs/w16-s7-p5-local-media-fonts-20261117/EXECUTION-PROMPT.md`；计划/证据/交接：`docs/dev/w16-s7-p5-local-media-fonts-{plan,evidence,handoff}.md`。

## 本轮成果一句话

ADR-0080 / D-230、D-231 落地：`@psb/templates/block-derivation` 派生子路径（85/85 块系统字体栈 + 本地 SVG 图标，16 拒收保持；清单与逐 bytes 确定性复核）物化在 `apps/site-runtime/review-assets/system-fonts/`（review-only 壳页）；`examples/local-photo-site/`（54 张全量来源清单 + 32 张选中接入的真正可构建示例站，三页面角色实跑构建，源目录只读）；断网 e2e 8/8、六块双视口专属基线 12 张、Studio build / desktop package:dir / 打包后 smoke 全部 EXIT 0，保护面 693 文件与 registry 0/0/0 quarantined 终态一致。

## 边界与硬值（汇流前请复核）

1. **四保护树零改动**：693 文件 / 6678906 B / 聚合 `e63840ce433318e045b5458f4fdcf1d0bbcf8990157e7b778129e88c55ccadd9`，开工/中途/终态三次一致。
2. **继承成果零丢失**：2023 文件逐 bytes（开工复核 2023/2023）；继承状态 1264 项在 `-uall + quotepath=false` 口径下双向零差。注意 `git status` 默认折叠未跟踪目录且转义中文路径——对账必须用 `git -c core.quotepath=false status --porcelain -uall`。
3. **包锁未动**：`pnpm-lock.yaml` 零新改动；`packages/templates/package.json` 只加 exports 子路径（无依赖增删）。
4. **写域外零漂移**：除计划 §4 清单外，本轮改动只有 `tsconfig.json`/`tsconfig.lint.json` 的 include 增行（三个新文件接入类型工程，lint 必要接线）与 `.prettierignore` 增段（review-assets 与示例产物字节即证据，格式化绕行）。
5. **冻结规格零改动**：`docs/specs/*.md` 本轮未触碰；派生失败走独立 `DerivationFailure` 结构、不新增诊断 code（避免触碰 §12 闸门）。

## 试过什么、卡在哪（三条经验）

1. **parse5 v8 类型**：`DefaultTreeElement/DefaultTreeNode/ElementLocation` 不在包根导出；正确路径是 `DefaultTreeAdapterMap['node'|'element']`（键小写，`DefaultTreeAdapterTypes` 命名空间的成员是大写）+ `Token.ElementLocation`。子内容替换用「parse5 只定位、字符串切片重建」，其余字节天然不变。
2. **postcss-value-parser 拆词**：`font-family: Space Grotesk`（无引号）被拆成两个 word 节点，精确匹配必须按逗号切段、段内 word/string 拼接后再比对；string 节点的 `value` 已去引号（`quote` 字段另存），再 `slice(1,-1)` 会切坏。
3. **块内容绑定占位 `{{item.N.image}}`**：review 预览不注入内容时浏览器解析期就按占位名发请求（404）。处理是「壳页标记 unfilled + 测试路由层以 1px 透明 GIF 应答并计数」，如实区分占位与资源缺失，不静默。

## 已拍板（2026-11-17 用户裁决）

1. **派生预览页与 12 张专属基线**：仅作本版回归参照与主对话看图复验，不与旧字体基线比像素（维持 D-230 定位）。
2. **示例站规模**：选「扩量或调整桶配额后由脚本一键重建」——已由 16 张扩到 32 张（1:1×11 / 2:3×11 / 3:2×10，桶 7/9/9/1/6；street 桶纯街景可用仅 1，带人物街景被 people 桶先收），作品扩为 4 组照 + 2 单张，脚本配额常量即调整入口（`--force` 重建，幂等）。
3. **fp-new-11 窄屏固有溢出**（源块 116px，派生后 108px 未恶化）：列入后续适配返修清单，本批不修。
4. **打包器签名日志行**：确认为 electron-builder 对 asar 完整性的默认处理（继承配置行为），非真实发布签名，无需动作。

## 回滚

逐文件逆 hunk 可回退（新增文件 + 五个既有文件的增量行：tsconfig×2、.prettierignore、packages/templates/package.json、docs 三处登记）。补丁与双向回执见 `_handoffs/w16-s7-p5-local-media-fonts-execution-20261117/patches/`（封存后生成，真树只跑 `--check`）。不使用 `git reset/checkout/restore/clean`，不用 HEAD 覆盖继承成果。

## 未决归属（不因本批关闭）

来源/许可/人工视觉三项、生产 registry、G05/G06/G07/G14/G09 整体、G01/S7/W16、Q08、跨机恢复、兼容退场、B-02、安装器/SmartScreen 人工验收——全部维持原归属，明细见 evidence §8。
