---
title: W16 首发放行本地导出（ZIP）在合法 v2 项目打包正式产物，v1 与未知版本拒绝
summary: 仅放行 psb export 与 Studio /api/export（共用 runExport 单一实现）在严格合法 v2 项目上打包 dist 下的正式产物目录；v1、未知/未来版本与读不出版本的 project.json 一律拒绝；打包范围收窄为正式语言目录（排除 dist 根 build-index.json 与 .preview/.trash/.staging 等点开头目录）；打包前只读复核五 scope 指纹，过期即拒绝不给旧产物贴新标签；Studio 侧拒绝路径清理空 exports/ 目录并在成功后幂等补 .gitignore exports/ 行（CLI 侧维持不写项目文件纪律，ADR-0037 §6 第 4 条的 CLI 侧归属仍开放）
status: accepted
date: 2026-11-21
deciders: 站长（首发方向 ADR-0081 / D-232 唯一服务版本=v2；F1-B 任务书第 4 步「构建导出」与五条拒绝语义）、工程（范围限定与共用实现，ADR-0050 §2.2）
sources:
  - docs/adr/0037-command-surface-5-to-18.md
  - docs/adr/0050-studio-export-zip.md
  - docs/adr/0081-w16-first-release-single-project-format.md
  - docs/specs/build-output.md
  - docs/specs/skill-commands.md
  - docs/specs/project-layout.md
  - docs/dev/w16-first-release-f1b-new-site-brief.md
---

# ADR-0085：W16 首发放行本地导出（ZIP）在合法 v2 项目打包正式产物，v1 与未知版本拒绝

## 0. 状态与编号

ADR 末号为 0084、D 末号为 D-239；本 ADR 取 0085，登记 D-240。本决策只覆盖本地导出链的命令行入口 `psb export` 与本机界面入口 `POST /api/export`（两者共用 `@psb/skill-cli` 的 `runExport` 单一实现，ADR-0050 §2.2 硬要求不变）。**本决策不覆盖**：发布（`psb publish` / `/api/publish`，v2 无发布链）、部署出口（`--deploy/--target` 等联网形态维持参数期 `usage` 拒绝）、自动构建（缺产物只拒绝不代跑）、Studio 建作品/建合集、删除/撤下/取回/`link`、桌面新建、切站、安装包。

## 1. 原结论与缺口

1. ADR-0037 §2.3 ⑬：`export` 是「打包既有 `dist/` 为 zip」的只读命令——不联网、不取锁、不写项目内容文件、不产生 Git 记录、不构建（`dist` 缺失即 `precondition/dist-missing`）；`--out` 已存在即 `usage` 不覆盖。
2. 现行版本门是 v1 门（`versionGate`，`SUPPORTED_SCHEMA_VERSION=1`）：合法 v2 站此刻导出被拒（`version found 2 supported 1` 退 6，tests/unit/skill-cli/export-version-boundary.test.ts:208 实记），v1 反而放行——与 ADR-0081/D-232「唯一服务版本=v2」相悖，导出在 ROADMAP §2 的「尚未放行」清单里。
3. 打包范围是字面口径整根 walk（export.ts 头注释自认 ADR-0037 §6 第 4 条未决）：实测 v2 站 `dist/` 同时存在 `.preview/`（预览缓存）、`.staging/`（临时区）、`.trash/`（旧版回收区）与 `build-index.json`（构建登记）——整根打包会把预览缓存与回收区打进发布包，违背 F1-B 任务书「不把预览缓存或评审页冒充正式导出」。build-output.md §15.1 已定「review 仅写既有 `.preview`……不进入正式构建、发布、导出」，范围收窄是该句的导出侧落点。
4. Studio 服务层（`exportSiteZip`）在调用门之前先建 `exports/` 目录：v2 被版本拒绝也留下空目录（tests/unit/studio/server/export-template-version-boundary.test.ts:196 以「目录轴 ≠ zip 轴」实记）。
5. `.gitignore` 的 `exports/` 行契约有实现无：project-layout.md:72 与 ADR-0050 都写明「导出目录与 `.trash/` 同型口径（导出时创建并幂等补 `.gitignore` 行）」，但 init 的忽略清单无该行、两条导出入口也都不碰 `.gitignore`。
6. 「产物不能证明来自最后一次保存」在 export 侧没有任何判定：dist 里的旧产物与当前源码是否一致无从证明，存在把改过内容之后的旧包当成最新导出的风险。

## 2. D-240：仅严格合法 v2 放行；只打包正式产物目录；打包前复核新鲜度

**结论：`psb export` 与 `POST /api/export` 在严格合法 v2 项目（`schemaVersion=2`）上获准把 `dist/` 下的正式产物目录打包为 zip；v1、未知/未来版本与读不出版本的 `project.json` 一律拒绝；打包范围收窄为正式语言目录；打包前只读复核五 scope 指纹，不 fresh 即拒绝。共用实现（`runExport`/`zip.ts`）不变；命令纪律（不联网、不构建、不取锁、不写项目内容文件、不产生 Git 记录）不变。**

具体含义：

1. **版本门（白名单）**：入口先按项目根判定（`not-a-project` 退 2 不变），再读 `schemaVersion`：
   - `found === 2` → 放行 v2 路径；
   - `found !== 2`（v1=1、未知/未来 >2）→ `version` 信封 `{found, supported: 2}` 退 6——与 D-234 的 `content` 命令「v1/未知版本退 6」同口径（content.ts:147 范本）；
   - `project.json` 存在但读不出版本（坏 JSON / 缺字段）→ `precondition/invalid-state` 退 2。原实现「读不出版本照打」的行为自本决策起作废：连版本都读不出的项目，其产物更不能被证明来自最后一次保存。
   - 不抬高 `SUPPORTED_SCHEMA_VERSION=1`，`versionGate` 对其他命令的默认用途不变（与 ADR-0083/0084 的门语义一致：导出侧用 `readSchemaVersion` + 显式 supported=2 判定，不共享实现但语义对齐）。
2. **正式产物判定（只读）**：枚举 `dist/` 下**非点开头的一级目录**作为语言目录候选，每个候选须含 `site-manifest.json`，且解析后 `schemaVersion===2` 且 `purpose==='production'`；`dist/` 缺失 → `dist-missing` 退 2（原语义不变），候选解析失败（坏 JSON/形状不符）→ `invalid-state` 退 2，**零个正式语言目录**（只有 `.preview/`、`.trash/`、`.staging/` 残留或空目录）→ `dist-missing` 退 2。`dist/build-index.json` 的 formal 桶是辅助证据不作判别门（缓存非真相，build-output.md §6 口径）。
3. **打包范围收窄**：zip 只收正式语言目录下的全部文件，zip 内条目保持 `dist/` 相对路径布局（`<locale>/…`），解压即得可部署目录的语义不变。`dist/build-index.json`、`.preview/`、`.trash/`、`.staging/` 与其他点开头条目一律不进包。ADR-0037 §6 第 4 条在 v2 侧就地定案：v2 无发布链，`publish-record.json` 不存在不涉及；`.trash` 不进包。v1 侧（已拒绝）不再适用该未决项。
4. **产物新鲜度（不贴新标签）**：打包前经 `loadBlockSource` 只读重算当前源码五 scope 指纹（`computeSourceFingerprints` 唯一实现，含 renderer 指纹折叠的 toolVersion），与每个正式语言目录 `site-manifest.json` 的 `sourceFingerprints` 逐项比对（`computeBlockPageFreshness`）：任一 scope 不等 → `precondition/invalid-state` 退 2，不产出 zip——用户先重新正式构建再导出。`loadBlockSource` 本身失败（源码读不了/受控族不可用）按原样透传失败信封：源码无法读取的项目同样不能证明产物新鲜。该判定只读、不取锁、不写盘。
5. **Studio 侧三点**：与 CLI 共用 `runExport` 不变（ADR-0050 §2.2）；导出依赖透传 `productionStyleFamilyRoots`（与 `systemDeps` 的环境变量装配同源，保证界面导出与命令行导出同输入）；**拒绝路径清理空 `exports/` 目录**（仅当目录存在且为空才删，绝不删既有文件与非空目录——usage 语义「目标已被占绝不删」保持）；**成功后幂等补 `.gitignore` 的 `exports/` 行**（履行 project-layout.md:72 与 ADR-0050 的既有契约，仿 `ensureTrashGitignoreLine` 范式：已有行不动、没有追加、文件不存在新建，原子写入）。CLI 侧维持「不写项目文件」纪律不加该行——`.gitignore` 行在 CLI 侧的归属是 ADR-0037 §6 第 4 条仍开放的半项，本决策不拍板。
6. **载荷形状不变**：CLI stdout 信封与 HTTP `/api/export` 成功载荷保持 `{out, files, bytes}`（`files` 为打包条目数）；zip 的逐条文件清单由解包审计取得（产物自身即事实源），不进契约、不新增 reason 键（复用 `dist-missing` / `invalid-state` / `not-a-project` / `version` / `usage` 现有封闭枚举）。

## 3. 为什么变

1. F1-B 任务书第 4 步「构建导出」要求本地打包接通，且明确「不把预览缓存或评审页冒充正式导出」「拒绝语义五条逐条实测」；D-232 已定唯一服务版本=v2，导出还挂在 v1 门上属于首发链路的缺口（与 D-234 内容创建、D-235 Studio 导入同型）。
2. 共用实现是既有硬要求：改 `runExport` 一处，两条入口同时接通、同时获得同一拒绝语义——不给 Studio 另起打包路径。
3. 新鲜度比对复用 `compose` 现成的 `computeSourceFingerprints` / `computeBlockPageFreshness`（五 scope 唯一实现归 fingerprints.ts，哈希原语注入），不发明第二套校验；renderer 指纹折叠 `toolVersion`，工具升级自动触发 stale。

## 4. 影响下游

1. tests/unit/skill-cli/export-version-boundary.test.ts 与 tests/unit/studio/server/export-template-version-boundary.test.ts 的「合法 v2 同门拒绝」基线按本决策获准路径改写为「v2 成功导出 + v1/未来版本拒绝」矩阵（本轮明确获准的断言修改；其余拒绝用例继续拒绝）。
2. tests/unit/skill-cli/export.test.ts 与 tests/unit/studio/server/export.test.ts 的 happy 基线从 v1 夹具改为 v2 夹具（v1 夹具转为拒绝用例）。
3. Studio 界面文案按查表补键：`precondition:invalid-state`（产物与当前内容不一致）与导出语境的版本拒绝文案，中英两套同步；`dist-missing` 既有单列帧与「先构建再导出」提示不变。
4. skill-commands.md §2 命令表 `psb export` 行补版本与范围语义；build-output.md 新增 §15.2 登记导出范围与新鲜度口径；两处均为本 ADR 的投影，冻结正文其余结论不动。
5. `export.ts` 头注释的「ADR-0037 §8.4」陈旧引用更正为 §6 第 4 条（编号勘误，无语义变化）。

## 5. 保留的既有边界

1. `export` 全链禁止：不联网、不构建、不取 `.lock`、不写项目内容文件、不产生 Git 提交；`--deploy/--target` 等联网形态参数期即 `usage`。
2. `--out` 已存在即 `usage` 绝不覆盖；Studio 重名 `-2/-3` 序号永不覆盖；usage 失败分支绝不删目标文件。
3. 预览不可转正（build-output.md §6）：导出永远不把 `.preview` 改名或并入正式产物；本决策的范围收窄进一步保证 `.preview` 不进包。
4. 不新增诊断 code、不新增 precondition reason 键、不改 studio-http.md §3 的 `/api/export` 行（载荷形状、body 可省略、同步直回、不取锁均不变）。
5. zip 不含站点 `.git/`、`.studio/`、`.txn/`、`.drafts/`、`assets/originals/`、`review-assets/`——它们都不在正式语言目录内，范围收窄天然排除；验收用解包审计证明。
6. 隔离站与对照物的环境变量口径与 M1/M2 一致（`PSB_PRODUCTION_STYLE_FAMILIES` 指向受控族）；默认环境（无受控族）导出 v2 站按 `block.incompatible` 家族不可用路径透传拒绝，不放松。

## 6. 验证概要

实现与验证在 W16 F1-02 导出批（M3）完成：版本门/范围/新鲜度拒绝矩阵、`--out` 不覆盖、五轴零写入、范围排除、Studio 镜像矩阵与空目录清理、`.gitignore` 幂等、真实界面导出与命令行导出双包比对、解包断网离线复验、防夹带审计。证据目录 `apps/site-runtime/review-assets/w16-f1b-m3-export-offline/`（INDEX/RERUN/REPORT/日志/补丁封存，脚本在仓外 scratch）。

## 7. 契约细节归属（收口轮追加，2026-11-21）

本 ADR（含 D-240 登记）是 v2 本地导出的唯一契约权威：版本门、正式产物判定、打包范围、新鲜度（不贴新标签）与命令纪律（不联网、不构建、不取锁、不写项目内容文件、`--out` 不覆盖）的细节以本文件 §2–§5 为准。M3 曾把同款口径就地写入冻结规格（build-output.md §15.2、skill-commands.md §2 export 行），收口轮（2026-11-21）已把这两处还原为 M3 前的实际继承字节——冻结规格的正式增补按仓库惯例走正规流程（新增 ADR + 冻结文件规则）另行处理；在此之前，「契约细节以本 ADR 为准、冻结规格待正规流程再落」。还原的往返核验（反向得到 M3 前字节、正向逐字节重现 M3 后字节，证明 M3 之后无人再动过这两份）见 `apps/site-runtime/review-assets/w16-f1b-closure-1/patches/40-spec-revert/spec-revert-verify.json`。
