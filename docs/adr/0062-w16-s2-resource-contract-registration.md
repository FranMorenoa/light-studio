---
title: ADR-0062 W16 S2 资源契约实现与板块诊断登记
summary: 板块资源契约 v3 落地的三条 source 级 block.* 诊断登记、清单摘要算法定义、宿主资源 source 装配与精确版本快照边界
status: accepted
date: 2026-11-03
deciders: 站长（批准登记级联）、工程（S2 执行）
sources:
  - AGENTS.md
  - docs/adr/0061-block-page-style-architecture.md
  - docs/dev/w16-block-page-style-design.md
  - docs/dev/w16-block-page-style-implementation-plan.md
  - docs/specs/diagnostics.md
  - docs/specs/template-contract.md
  - docs/specs/project-layout.md
  - docs/architecture/packages.md
---

# ADR-0062 W16 S2 资源契约实现与板块诊断登记

## 0. 状态与编号

本 ADR 是 W16 实施计划 S2 切片的实现 ADR，2026-11-03 由站长批准登记级联（执行对话拍板项 1 选
「批准登记」）。主干本地 ADR 末号 0061、D 末号 D-206；本 ADR 取 0062，ARCHITECTURE §2 登记
D-207、D-208。W14 分支的 ADR-0061～0064 编号空间不与本号冲突（不合并其历史 ADR）。

## 1. 背景与结论

`diagnostics.md` §12 与 `template-contract.md` §16 都规定：板块资源实现前必须另开 ADR 逐条
登记新 code 与算法；在此之前业务代码不得发出未登记的 `block.*` code。S2 实现板块资源契约 v3
（manifestVersion 1 / renderContractVersion 3）的族/块/组合清单读取与失败隔离，需要三条
source 级诊断与一份清单摘要算法定义，因此本 ADR 一次登记，冻结文档随之增补。

## 2. 已接受决策

| D 号  | 新结论                                                                                                                                             | 影响                                                                       |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| D-207 | 登记三条 source 级诊断：`block.invalid_manifest`（error；清单声明非法：id/目录/族/版本引用不一致、重复、大小写碰撞、组合与未登记项等，族级清单结构错误复用本 code，`blockId` 参数携带族 id、`reason` 以 `family-` 前缀区分）、`block.resource_invalid`（error；资源文件缺失/非普通文件/摘要或字节不符/声明路径非法/realpath 越界/字体引用缺族级字体/解码失败）、`block.version_unsupported`（error；manifestVersion ≠ 1 或 renderContractVersion ≠ 3）。params 与 target 见 `diagnostics.md` §6.11；旧 `template.*` 语义不变。 | diagnostics.md §6.11 与总数、core-schema `DIAGNOSTIC_CODES`、validation 代码目录与 i18n 双语文案同步；checks 编排后续切片再挂。 |
| D-208 | 资源契约 v3 的清单 `digest` = 对「排除 `digest` 字段后的对象」做规范化 JSON（键升序、无空白，规则同 build-output.md §4.1）再取 SHA-256 十六进制；无 `digest` 字段的资源对象（如组合）整体参与序列化。实现单点 `packages/templates` 的 `computeManifestDigest`。族/块资源经 `ResourceSource`（`readFile`/`statFile`/`listDir`/`realpath`/`rootPath`）读取，磁盘实现在 `apps/site-runtime/src` 宿主装配；`packages/*` 不读 apps 目录。精确版本快照以「确定性写入计划」接口落地（`planFamilySnapshotInstall`，目标前缀由调用方给定），实际写盘与锁/事务由后续阶段的调用方承担；设计 C0「快照安装进用户项目」的提案被冻结契约 `project-layout.md` §15（v3 运行时资源不落用户项目、项目只存 `{id,version,digest}` 引用）取代，本 ADR 确认以冻结契约为准。 | template-contract.md §16.4；packages.md §5.5 的同步随本 ADR 完成；project-io 不改。 |

## 3. 取舍

- 族级清单结构错误**复用** `block.invalid_manifest` 而不是新增 `family.*` code：设计 C3 的
  最小集已确认，族是板块的准入拥有者，族级失败在 loader 的失败结果里以 `family-` 前缀 reason
  可区分；避免为单一边界增设 code。
- 资源声明路径非法（绝对路径/盘符/UNC/`..`/空段）与 realpath 越界（symlink/junction 逃逸）
  都归 `block.resource_invalid`，reason 分别为 `invalid-path` 与 `escape`：前者是清单可静态
  判定的问题，后者依赖 source 的 realpath；语义都在「资源不可用」范围内。
- 快照只出「计划」不做盘：S2 无已准入板块，安装没有合法调用方；写盘接线留给有授权的后续
  阶段，本 ADR 不扩大 project-io 语义。
- `block.json` 的 paramsSchema / contentRequirements / files / capabilities 等落在变体层
  （每变体自包含），清单层只保留身份、来源、预览、pageKinds、inputs；这是对设计 C1 表的
  确定性读法，避免同一字段两处声明。
- **准入不按证据字段设门槛**：provenance 证据字段（archiveKey/sourceSha256/license/adapted/
  reviewedBy/reviewedAt）缺席合法，准入归族清单 `blocks[]` 本身；缺证据的资源保持
  unknown/quarantined，不进清单即不可加载。S2 阶段不存在适配与评审证据，强制要求会连合法
  骨架一起拒绝；证据补齐归性价比阶段批次 B。

## 4. 影响与边界

- 冻结文档变化：`diagnostics.md`（§6 总数 50→53、新增 §6.11、§11.2 计数、§12 补状态注）、
  `template-contract.md`（新增 §16.4）。**其余冻结规格不动**。
- 实现镜像：`core-schema` CODE_TABLE +3、`validation` 代码目录 +3（segment `block`）、
  i18n 双语 +3 键、`tests/unit/validation/codes.test.ts` 与 `tests/unit/checks/codes.test.ts`
  计数断言 50→53、`tests/unit/i18n/fixtures.ts` 键集。
- `packages.md` §5.5 同步 templates 新公开面（活文档，随本 ADR 完成，含 code 计数 53）。
- 旧 v1/v2 模板诊断与检查时机不变；`block.*` 当前只由资源加载器在 source 阶段发出。

## 5. 冲突会话加固的采纳记录（2026-11-03 补记）

S2 执行期间发生并行会话冲突：另一会话（自称获站长授权的唯一执行者）改写了本 ADR、四份实现
文件并修改了冻结规格（`project-layout.md` §15 的「不落用户项目」条款、`template-contract.md`
新增 §16.5、`build-output.md` 增小节），把「快照装入用户项目 + 证据字段强制」口径写入；站长
最终裁决**采信本对话交付**，上述契约改写按原状回退（继承基线内容原样保留）。

其实现中对可用性的真实加固经复核后**采纳并入**（行为归本 ADR 已登记的 code 与 §16.4，不另
立契约）：

1. 族清单与组合文件读取前做 realpath 根校验（归 `block.resource_invalid` / `escape`）。
2. 来源实现的意外 IO 故障统一收敛为 `block.resource_invalid` / `io`，registry 据此只隔离
   受损块（diagnostics.md §6.11 的 `io` 原因随之登记）。
3. 快照目标前缀过 `validateRelativePath` 校验（拒绝绝对路径/盘符/`..`）。
4. 清单 digest **自洽性复核**：内容被篡改但 digest 值原样保留时，按现内容重算识破（§16.4
   补充说明）。
5. `validateRelativePath` 扩展 Windows 保留字符与设备名/结尾点空格拒绝；同一块内声明文件的
   大小写碰撞校验（`block.invalid_manifest` / `files` / `case-collision`）。
6. 参数 schema 递归深度守卫（超深按 `schema` 违例拒绝）。

未被采纳（与已批准设计冲突，已在 §3 说明）：证据字段强制门槛、清单层 `assets[]`/`thumbnailFile`/
`inputs[].cardinality` 双重声明、快照装入用户项目。
