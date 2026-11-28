---
title: W16 S2 强模型阶段执行计划与自检
summary: 资产归档、资源契约、风格族与板块加载基础的落地计划；含架构取舍、文件范围、原子步骤、验收与回滚
status: living
updated: 2026-11-03
sources:
  - AGENTS.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/specs/template-contract.md
  - docs/specs/diagnostics.md
---

# W16 S2 强模型阶段执行计划与自检

本文件是 S2 强模型执行对话的工作计划，只描述本轮实施；不复制字段权威（字段仍归
`data-model.md` / `template-contract.md` §16 / `diagnostics.md`），不另建进度表（进度归
`ROADMAP.md`）。

## 1. 目标

1. 将 W14 的 101 份原始导出资产**按字节原样**归档到
   `apps/site-runtime/design-exports/<原id>/`，产出复制前后双重核验的机器可读证据。
2. 建立 `black-gold` 风格族资源目录边界（清单骨架，无伪造准入）。
3. 在 `packages/templates` 实现资源契约 v3（manifestVersion 1 / renderContractVersion 3）
   的 family / block manifest / registry / loader / composition 读取接口，经
   `resourceSource` 抽象读取资源，宿主在 `apps/site-runtime/src` 装配磁盘 source。
4. 覆盖确定性校验与失败隔离：版本、id/目录/族/版本引用一致、重复与大小写碰撞、参数与
   输入约束、文件存在与摘要、路径逃逸（绝对路径/盘符/UNC/`..`/realpath/symlink）、
   原始档案与可发布资源边界。
5. 实现项目内精确版本资源快照的计划、原子安装与离线读取（不接入 CLI/Studio/迁移默认行为）。
6. 为性价比阶段留下可直接派发的批量任务清单与互不冲突的文件边界。

## 2. 已核验的起点事实（2026-11-02）

- 工作树：`E:\project\code\Photography\w16-s2-block-assets`，detached HEAD
  `ef29e08581c124ae2ff48f40c2bfced289c624a0`，与继承回执一致；32 个继承文件未经本轮改动。
- 继承回执：`E:\project\code\photography-site-builder\.git\worktrees\w16-s2-block-assets\w16-s2-inherited-baseline.json`。
- W14 源：`E:\project\code\Photography\templates-w14` HEAD
  `cfd21db796daf0b00531e2f1951f86b80ed29771`，只读；其 `.lock`（10-31 设计会话）不触碰。
- W14 资产实测：101 目录；HTML 101 份 601,825 B；CSS 101 份 2,045,289 B；script.mjs 12 份
  21,477 B；block.json 101 份；block.json 自声明 sha256 与实文件对照 **0 不匹配**（与设计
  §1.1 记录一致）。该对照只证明「复制源自洽」，不证明来源、许可或脚本安全。
- 本工作树 `.lock`：发现陈旧锁（pid 39056，会话 `w16-s2-strong-20261102-plan`，任务
  「S2 planning and boundary audit」，22:41 创建），持有进程经 tasklist/PowerShell 核验**已
  死亡**，且会话 ID 属本任务链前次规划阶段。已按「同一任务链的死锁接管」处理：原记录保
  留在接管说明中，新锁 sessionId `w16-s2-strong-20261102-exec`、pid 59432；结束前核验所有
  者后释放。这不是清理他人锁——是本任务自己的中断残留，处理过程记录于工作树手记。

## 3. 架构取舍

### 2026-11-03 唯一执行会话接管与计划自检

用户明确废弃旧执行会话，并授权当前会话完成本阶段。接管凭据见
`w16-s2-lock-handoff.json`。以下修订取代本文件旧草稿中相反的选择：

1. 目标与架构：按任务 F 安装项目内 `templates/style-families/<id>/<version>/`
   精确快照。先修订 ADR-0062 D-208，再同步 G-02/G-05/G-07 与包导出白名单；
   templates 负责资源校验和计划，site-runtime 宿主通过注入锁回调安装，不改 S1 迁移语义。
2. 文件范围：新增 templates `resource-check.ts`，宿主 `resource-snapshot.ts`；
   修改现有 family/block/composition/registry/source，补齐读取、证据和资源闭包校验。
   测试新增 `resource-hardening.test.ts`、`resource-snapshot.test.ts`，仅内存或临时项目。
3. 原子步骤：契约修订 → 安全/快照失败用例及首败记录 → 实现 → 针对性测试 →
   101 项档案证据及隔离清单 → 全量门禁 → 交接与手记。
4. 快照事务：持锁后在项目同卷 `.txn/` 写齐、重新校验再 rename 发布；
   失败清理本次暂存，同版本异摘要拒绝，保留已安装版本；读取仅接受明确版本，
   不回退应用内 latest。所有清单、字体、资产、预览、组合检查普通文件及 realpath。
5. 准入：名单登记不等于证据批准；缺来源、许可、适配审查必须隔离。
   测试证据明确为夹具，101 项真实原稿保持待审，不伪造 approved。
6. 验证：先模板及宿主快照针对性单测，再 `pnpm check`、`pnpm docs:check`、
   `pnpm fixtures:verify`、`git diff --check`；保存首败及复跑结果。
   不运行 e2e、desktop、视觉测试，不下载字体或执行归档脚本。
7. 建议提交切片：契约与导出；资源安全和快照；归档与证据；验收交接。
   本轮不实际提交、不建分支、不合并、不推送、不派发其他会话或子代理。
8. 回滚：仅逆转 S2 补丁和新增文件，不整文件恢复继承内容；保留 32 文件继承回执与 W14。
   验收逐项检查任务 A–G、精确版本闭包、失败隔离、路径逃逸、离线读取、原子回滚和 S1 回归。

自检：宿主依赖方向合规；无新增依赖和根配置；仅 S2 基础，不接入 S3–S7。
项目目录与旧冻结约束冲突已由本轮 ADR 明确覆盖，不以只返回安装计划缩水任务。

| 取舍点 | 决定 | 理由与备选 |
| --- | --- | --- |
| 资源 source 接口位置 | 接口定义在 `packages/templates/src/source.ts`（实施计划指定的修改文件）；磁盘实现在 `apps/site-runtime/src/resource-source.ts` | 计划文件清单内最小改动；备选「templates 自带 fs 实现 + 可注入根目录」被否——硬编码 fs 会把单测绑回真实磁盘，且宿主未来要支持打包资源读取器 |
| source 最小面 | `readFile(rel) / statFile(rel) / listDir(rel) / realpath(rel)`，全部相对 POSIX 路径 | loader 需要枚举（list）、读字节（read）、普通文件判定（stat）、逃逸核验（realpath）；内存 source 与临时目录 source 都能实现这四个操作 |
| loader 形态 | `loadBlock(resourceSource, ref)` 纯函数 + `createBlockRegistry(source)` 工厂（扫描一次、逐块隔离、缓存清单；`loadBlock` 每次从 source 重读并复核摘要） | 与 §5.5 既有 `loadTemplate` 风格一致；缓存清单但不缓存文件字节，避免持有过期内容 |
| 诊断 | 3 条 source 级 `block.*` code（`block.invalid_manifest` / `block.resource_invalid` / `block.version_unsupported`），字段按设计 C3；**族级清单结构错误复用 `block.invalid_manifest`**（`blockId` 参数携带族 id，`reason` 以 `family-` 前缀区分） | 设计 C3 已确认的最小集；不为族级单开 code，避免超出已确认设计。**注册需用户拍板后走 ADR-0062**，未拍板前 loader 不发出任何未登记 code（diagnostics.md §12 闸门） |
| 摘要算法 | 族/块清单 `digest` = 对「排除 digest 字段后的规范化 JSON」（键升序、无空白，同 build-output.md §4.1 规则）求 SHA-256 十六进制；实现单点在 `packages/templates/src/family.ts` 的 `computeManifestDigest` | 设计 C0 指定算法权威落点为 G-05（template-contract.md），随 ADR-0062 在 §16 增补一段；不在第二处维护算法 |
| 族版本 | `family.json` version 取 `0.1.0`，`blocks/compositions/fonts` 为空数组，`tokens` 为空声明，provenance 记录档案批次与「准入待验」 | 没有任何板块通过 S3 适配与视觉验收，空清单是唯一诚实状态；数字本身不是准入承诺 |
| 原始档案证据 | 复制前（W14 侧）与复制后（本侧）分别全量 sha256，证据 JSON 落 `docs/dev/w16-s2-design-exports-evidence.json` | 允许范围明确含 docs/dev 交接说明；不放进 design-exports 内部，避免污染原始档案目录 |
| 快照接口 | `planFamilySnapshotInstall(source, {familyId, version})` 返回确定性写入计划（相对路径 + bytes），**不执行写盘**；实际安装由后续阶段的宿主在既有锁/事务内执行 | F 项要求「复用现有锁和事务能力」而本阶段禁止接入 CLI/Studio/迁移默认行为；templates 不拥有用户项目写权限（packages.md §5.5） |
| 测试夹具 | `tests/fixtures/blocks/**` 提供合法块/脚本块/外部字体待处理块/坏摘要/重复 id/大小写碰撞/路径逃逸样本；单测经内存 source 与临时目录 source 消费，不读真实 apps 目录 | 实施计划 S2 明确要求；夹具是构造数据，不冒充生产资产 |
| 复制方式 | Node `fs.copyFile`（二进制原样）+ 复制后逐文件 sha256 对照；不经过任何文本化/格式化 | 「不改编码、换行、字节」；apply_patch 不适用于二进制原样搬迁（实施计划 Global Constraints 允许受控原样复制） |

## 4. 文件范围

**新建（S2 新增）**

- `apps/site-runtime/design-exports/<101 个原id>/{index.html,style.css,script.mjs?,block.json}`
- `apps/site-runtime/style-families/black-gold/family.json`；`blocks/ fonts/ previews/ compositions/` 四个子目录各一枚 `.gitkeep`
- `packages/templates/src/{family,block-manifest,block-load,block-registry,composition}.ts`
- `apps/site-runtime/src/resource-source.ts`；`apps/site-runtime/src/index.ts` 转发导出
- `tests/unit/templates/{block-manifest,block-load,block-registry,block-provenance,family,composition}.test.ts`
  （实施计划列 3 份，本处细分为 6 份——单文件不承载全部矩阵，均为 tests/unit/templates/** 内）
- `tests/fixtures/blocks/**`
- `docs/adr/0062-w16-s2-resource-contract-registration.md`（拍板后）
- `docs/dev/w16-s2-strong-execution-plan.md`（本文件）、`docs/dev/w16-s2-design-exports-evidence.json`
- `docs/records/2026-11-02-w16-s2-block-assets-工作树手记.md`

**修改**

- `packages/templates/src/{types,source,index}.ts`（类型、source 接口、导出白名单）
- `docs/README.md`（文档地图：新增 docs/*.md 后由门禁规则 4 要求机械性再生成索引，S0 同例）
- `docs/ROADMAP.md` §2/§4、`docs/ARCHITECTURE.md` §2/§13（拍板后登记 D 编号与轮次）
- `docs/specs/diagnostics.md`、`docs/specs/template-contract.md`（**仅拍板后**按 ADR 流程）
- `packages/core-schema/src/diagnostics.ts`、`packages/validation/src/index.ts`、
  `packages/i18n/src/messages/{zh-CN,en}/diagnostics.json`、
  `tests/unit/validation/codes.test.ts`（**仅拍板后**的登记级联）
- core-schema 其余文件：不改（无 P6 范围内的边界问题——本轮未发现需要动 core-schema 运行时依赖的新问题；zod 现状按 S0 裁决保留）

**明确不动**：主仓、W14 工作树、`packages/project-io`、CLI/Studio/桌面、根配置、
frozen 规格的其他小节、W14 的 `.lock`。

## 5. 原子步骤

1. [x] 核验环境/基线/锁/W14 资产（§2 已记录）。
2. [x] 写本计划并自检（§7）。
3. [x] 接管本任务链死锁，取得写入许可。
4. [ ] 用户拍板：block.* 诊断 code 注册级联（§6 Q1）。
5. [ ] 先写失败用例：`block-manifest.test.ts`（版本/id/目录/族/版本引用/重复/大小写/参数/输入约束反例）→ 跑红。
6. [ ] 实现 `family.ts`（FamilyManifestSchema + digest）、`block-manifest.ts`（BlockManifestSchema + 结构校验）→ 用例转绿。
7. [ ] `block-load.test.ts` 失败用例（路径逃逸/realpath/symlink/坏摘要/缺文件/普通文件判定/含脚本块/外部字体待处理）→ 实现 `source.ts` 接口 + `block-load.ts`。
8. [ ] `block-registry.test.ts` 失败用例（单块隔离/族级错误范围/清单与磁盘交集）→ 实现 `block-registry.ts`（含 `listBlocks`/`listCompositions`）。
9. [ ] `composition.test.ts` 失败用例 → 实现 `composition.ts`（组合资源清单读取）。
10. [ ] `block-provenance.test.ts` 失败用例（未准入不进 registry/design-exports 不可加载/证据字段不伪造）→ 实现准入边界。
11. [ ] 归档 101 项：受控复制 → 复制后全量重算 sha256/bytes → 与复制前 W14 侧证据逐项对照 → 写证据 JSON。
12. [ ] 建 `black-gold` 族目录边界（family.json + 四个子目录）。
13. [ ] `family.test.ts` 与快照计划接口测试 → 实现 `planFamilySnapshotInstall`。
14. [ ] 宿主装配 `apps/site-runtime/src/resource-source.ts` + index 转发；确认包依赖方向无新增反向边。
15. [ ] 拍板后：ADR-0062 → ARCHITECTURE §2 D 编号 → diagnostics.md / template-contract.md §16 增补 → core-schema/validation/i18n/codes 测试级联。
16. [ ] ROADMAP §2/§4 真实进度同步；ARCHITECTURE §13 轮次记录。
17. [ ] 工作树手记 + 性价比阶段接力清单。
18. [ ] 全量验证（§8）+ 继承基线对照 + 释放锁。

## 6. 待拍板项（已闭环）

1. **block.* 诊断 code 注册级联**（2026-11-03 站长选「批准登记」）：按 ADR-0062 登记
   `block.invalid_manifest` / `block.resource_invalid` / `block.version_unsupported`
   （error / source 级，字段照设计 C3），并级联修改 diagnostics.md §6.11、
   template-contract.md §16（摘要算法一段）、core-schema 镜像表、validation code 目录、
   i18n 双语文案与 codes 条数测试。未拍板前 loader 只能以「未登记 code 不得发出」为闸门
   暂停诊断接线，其余实现照常。

## 7. 计划自检

- [x] 覆盖提示词六 A～G 全部交付项；A（归档+证据）、B（契约+四接口）、C（宿主 source）、
  D（确定性校验+隔离）、E（证据不伪造）、F（精确版本快照边界）、G（接力清单）各有落点。
- [x] 文件范围全部落在提示词 §七 允许清单内；越界项（冻结规格、core-schema 之外的包）
  全部挂在拍板项之后，不暗中执行。
- [x] 不触碰 S3（CSS AST/字体本地化）、S4（绑定/compose）、S5（SSR/脚本执行）、S6（Studio）、
  S7（退场）；脚本只做**来源登记**，不执行、不修改。
- [x] 测试先行的顺序已写明；诊断在拍板前不发未登记 code（闸门本身有测试）。
- [x] 回滚方式见 §9；继承文件只做精确反向编辑，不整文件恢复。
- [x] 不混淆四个版本轴：项目 schemaVersion（project-io 管）、资源 manifestVersion 1、
  renderContractVersion 3、资源 semver——loader 只认后两者。
- [x] 复制核验是「一致」证据，报告将明确其不证明来源/许可/脚本安全。

## 8. 验证与验收

| 命令 | 范围 |
| --- | --- |
| `pnpm test -- tests/unit/templates` | 定向先行（新增 6 个测试文件） |
| `pnpm test` | 全量单测 |
| `pnpm check` | 类型 + lint + 包边界 + 格式 + 全量单测 |
| `pnpm docs:check` | 文档门禁（新增文档须进索引） |
| `git diff --check` | 空白错误 |
| 继承基线对照 | 32 文件 sha256 与回执比对（其中被本轮回改的文件须能逐点解释差异） |

不跑 `test:e2e` / `test:visual` / `test:desktop`（本阶段无界面与渲染验收）。

## 9. 回滚

1. 本轮新建文件逐个删除（design-exports、style-families/black-gold、templates 新模块、
   宿主装配、测试与夹具、docs 三份）。
2. 被修改的继承文件做**精确反向编辑**（ROADMAP/ARCHITECTURE/diagnostics.md 等）：
   以本手记记录的编辑点为准，不用 `git checkout --` 整文件恢复，避免抹掉继承改动。
3. W14 与主仓始终未动，无需回滚。
4. 若拍板项被否决：删除 ADR-0062 及级联改动，loader 改为「结构校验通过/失败 + 不发 code」
   的最小形态（失败诊断接线推迟到后续阶段获得授权时）。

## 10. 建议提交切片（无提交授权，仅备查）

1. `feat(templates): 板块资源契约 v3 的 family/block 清单与摘要`（family + block-manifest + 测试）
2. `feat(templates): 资源 source、loader 与注册表失败隔离`（source + block-load + block-registry + composition + 测试）
3. `chore(assets): 归档 101 份导出板块原始档案并附核验证据`（design-exports + 证据 JSON + black-gold 边界）
4. `feat(site-runtime): 宿主装配节点资源 source`（apps/site-runtime/src）
5. `docs(w16): S2 契约登记与轮次记录`（ADR-0062 + D 编号 + 冻结规格增补 + ROADMAP + 手记；拍板后）
