---
title: 发布流程
summary: 主干与合并动作、changesets fixed 的六步发版、热修、回滚、0.x 版本号语义、release note 面向用户的写法，以及桌面安装包的版本化输出与产物清单
status: living
updated: 2026-12-13
sources:
  - AGENTS.md
  - GOVERNANCE.md
  - CONTRIBUTING.md
  - docs/ARCHITECTURE.md
  - docs/ROADMAP.md
  - docs/architecture/packages.md
  - docs/specs/build-output.md
  - docs/specs/template-contract.md
  - docs/dev/release-acceptance.md
  - apps/desktop/scripts/package-app.mjs
  - apps/desktop/scripts/release-manifest.mjs
  - apps/desktop/electron-builder.yml
---

# 发布流程

> 本文只回答「怎么把一个版本发出去」。谁有发版权、分支分几类，规则在 `GOVERNANCE.md` §4 / §6 与 `CONTRIBUTING.md` §5；版本策略的依据是 `docs/ARCHITECTURE.md` 的 D-020 / D-026，13 个包的清单与依赖规则在 `docs/architecture/packages.md`，产物结构与撤回语义在 `docs/specs/build-output.md` §6 / §10。操作细节只在本文展开，其它文件只给指针。
>
> 进度（这一版发没发、下一步发什么）只看 `docs/ROADMAP.md`，本文不记进度。

## 1. 主干、分支与合并

| 项 | 规则 | 出处或理由 |
| --- | --- | --- |
| 主干 | `main`，所有发版 tag 都打在它上面 | `GOVERNANCE.md` §6 |
| 谁能合并 | 只有 Owner（站长）；「合并自己的 PR」只对 Owner 例外 | `GOVERNANCE.md` §4 |
| 合并方式 | **一律 squash**：一条 PR 对应一条提交 | `CONTRIBUTING.md` §5 |
| 合并后 | 删除该分支 | 留着的已合并分支会让「哪条还活着」失去判据 |
| PR 标题 | 即合并后的提交标题，`<type>[(scope)]: <English summary>` | `docs/contributing/commits.md` §1，类型全表在该文件 §2 |
| 分支名 | `<类型>/<主题>`；发版准备用治理文件补的 `release` 一类 | `CONTRIBUTING.md` §5、`GOVERNANCE.md` §6 |

合并这个动作之前的自查（评审标准不在这里，阻塞项见 `docs/contributing/review.md` §3）：

- 标题合 `docs/contributing/commits.md` §1：类型取自九类之一，使用简洁英文祈使句摘要、结尾不加句号。
- PR 模板四段都填了，没有空段；`release-note` 围栏里有值（一句话或 `NONE`）。
- `pnpm check` 全绿，验证证据写在描述里，不是「应该可以」。
- diff 与描述里写的「改动范围」一致，没有顺手改的无关文件。
- 改 `packages/*` 带 changeset；改冻结契约带 ADR 链接（`CONTRIBUTING.md` §8）。
- 改的是治理文件（范围见 `GOVERNANCE.md` §8）时，`docs/records/` 里有对应的治理变更记录。

## 2. 发版机制与交付物

| 项 | 已定结论 | 依据 |
| --- | --- | --- |
| 工具 | changesets | D-020 |
| 模式 | `fixed`：13 个包始终同号，一个版本号走天下 | D-026 |
| 起点 | 包内 `version` 初始为 `0.0.0`（`docs/architecture/packages.md` §4 的示例），首次发版由 changeset 一次性升到 `0.1.0` | 首个交付版本 |
| 包可见性 | 13 个包**保持可发布**（不写 `private: true`），因为「能否发 npm」是包划分的口径之一（D-024） | 划分口径与当前是否发布是两件事 |
| 是否发 npm | **首版不发**。`pnpm publish` 不在本流程里；将来要不要发，另开 ADR 决定 | 用户拿到的是应用，不是 npm 包 |
| 交付形态 | 首版 = 源码 tag + GitHub Release 正文（AGPL-3.0）；Windows 安装包自 Wave 7 起可产出（未签名），版本化输出与产物清单见 §9 | D-016、D-003、ADR-0029 |
| 版本号来源 | `pnpm changeset version` 改 `package.json` 与 `CHANGELOG.md` | 手改版本号必错 |
| 发版权 | 只有 Owner；Maintainer 不发版、不打 tag | `GOVERNANCE.md` §7 |

由此推出两条纪律：版本号只有一个（没有「某个包单独升号」这回事）；CHANGELOG 由工具生成，人只负责写 changeset 条目的措辞。

**实现注意**：`.changeset/config.json` 的 `fixed` 组要显式列出 13 个包名（不要靠通配符猜）；若将来真的给某个包加 `private: true`，changesets 默认会跳过它，届时要么把它移出 `fixed` 组，要么按当时版本允许 private 参与的配置项处理——建仓时按当时 changesets 的文档核对并写死，不要依赖默认值。

## 3. 完整发布步骤

1. **日常 PR 各自带 changeset**：改了 `packages/*` 的 PR 附一条 `.changeset/*.md`，写清改了什么、对用户有什么影响、按 patch 还是 minor 定级（`CONTRIBUTING.md` §7）；纯文档与纯 CI 改动不需要。
2. **准备发版时执行 `pnpm changeset version`**：它把 13 个包的版本号统一改成新版本，并生成或更新 `CHANGELOG.md`；随后在 `release/<版本>` 分支上开一个**只改版本号与 CHANGELOG** 的 PR，标题固定为 `chore: 发布 vX.Y.Z`（`release` 是分支类型，提交类型仍取 `chore`）。
3. **该 PR 通过 `pnpm check` 与构建后由 Owner 合并**：这个 PR 里不允许夹带功能改动；`pnpm check` 或构建任一失败就退回第 2 步，不在 PR 里手工修版本号。
4. **在 `main` 上打 tag `vX.Y.Z` 并推 tag**：tag 是「这一版」的唯一锚点，命名与该版本 `package.json` 一致；推送前确认 `main` 的 HEAD 就是第 3 步合并后的提交。
5. **用 tag 触发构建与校验，再建 GitHub Release**：Release 标题用 `vX.Y.Z`，正文取该版本 `CHANGELOG.md` 的内容。安装包已可产出（§9），但仍未签名（`ADR-0030` draft）；签名与发布渠道拍板前，Release 是否附安装包由 Owner 决定。构建失败就不发 Release，tag 保留，按 §5 处理。
6. **发布后在 `docs/records/` 写一条 `YYYY-MM-DD-发布-vX.Y.Z.md`**：必写四项——版本号、变更摘要（面向用户）、已知问题、验证方式（哪台机器、跑了哪条链路）。

第 6 步不是可选项：`docs/records/` 是只增不改的记录层（`docs/ARCHITECTURE.md` §8.1 / §8.6），下一次出问题时第一个要看的就是它。

## 4. 热修

- 从该版本的 tag 切 `hotfix/<主题>`（tag 就打在 `main` 上，所以从 `main` 切等价）。
- 只带这一处修复的一条 changeset，定级**必须是 patch**；同一条 hotfix 分支不允许夹带功能改动。
- 走 §3 的全流程，版本号只升 patch（`0.1.0` → `0.1.1`），tag 另打 `v0.1.1`。
- 热修也要写 `docs/records/`：写清是什么问题、影响哪个版本区间、怎么判断用户已经踩上。
- `hotfix` 与 `release` 同属 **Owner 专用**的发版分支（`CONTRIBUTING.md` §5 末句），贡献者不建这两类分支。

## 5. 回滚

| 动作 | 做什么 | 不做什么 |
| --- | --- | --- |
| 标记 yank | 在 GitHub Release 上把该版本标为 yank，保留 tag 与 Release 正文 | 不删 Release，不删 tag |
| 撤回安装包 | 从 Release 附件撤下安装包，避免继续被下载 | 不覆盖旧附件（覆盖后没人分得清哪份是坏的） |
| 留档 | 在 `docs/records/` 追加一条：撤回了什么、为什么、影响谁 | 不改既有记录，只追加 |
| 修好之后 | 发一个新的 patch 版本，走 §3 全流程 | **不回滚已推送的 tag** |

**为什么只能新发 patch**：tag 一旦推送就按不可变引用对待，改写它等于让同一个版本号对应两份代码，用户比对版本号时会得出错误结论；这条与 `SECURITY.md` §3「修复只出现在新版本里、不打补丁到旧 tag」是同一原则。

## 6. 版本号语义（0.x 阶段）

| 变化类型 | 落在哪一位 | 例子 | 说明 |
| --- | --- | --- | --- |
| 破坏性变化（数据 schema、项目目录、命令面、公开签名） | minor | `0.4.0` → `0.5.0` | 0.x 的 patch 位不能放破坏性改动，只能进 minor |
| 新增能力、向后兼容 | minor | `0.5.0` → `0.6.0` | 与上一条同号段，靠 CHANGELOG 与 release note 区分 |
| 修 bug、内部重构、纯文案 | patch | `0.6.0` → `0.6.1` | 不改变用户需要做的事 |

**不承诺 1.0 之前的 API 稳定**：0.x 期间公开签名、`project.json` 字段、模板契约都可能变；变化要配迁移器或 ADR，不允许静默改。`1.0` 起按 semver 严格执行（`GOVERNANCE.md` §7），届时本节整节重写。

模板契约的改动比上面多一道手续：除了按本表定级产品版本，还必须升 `contractVersion` 并开 ADR。

| 概念 | 编号方式 | 何时变 |
| --- | --- | --- |
| 产品版本号 | semver，13 包同号 | 每次发版 |
| `contractVersion` | **独立整数**，与产品版本号无换算关系 | 模板契约本身改动（新增插槽、字段、能力）时 +1 |

两者分开的理由：改契约是产品级变化，模板作者改自己的样式是模板级变化，不能共用一个号（`docs/specs/template-contract.md` §2）。`contractVersion` 是冻结契约里的条款，**改它必须开 ADR**（新增 `docs/adr/NNNN-*.md` 并在 `docs/ARCHITECTURE.md` §2 追加 D 编号），不允许在市场发版时顺手 +1。模板里的 `minRuntime` 才是产品 semver，两者不要混。

## 7. release note 写给谁

release note 是**面向用户的一句话**：说清「你现在能多做什么、不用再怕什么」，用用户的语言，不出现内部模块名与文件名。

| 该写 | 不该写 |
| --- | --- |
| 用户可见的结果：80 组组照可以一次导入，不再卡在第 9 张 | 内部重构：把 media 的哈希逻辑抽成纯函数 |
| 需要用户做的事：打开旧项目会提示迁移，按提示点一次即可 | 依赖升级：升级 zod 到某个版本 |
| 一句话；写不下说明这个版本切得太碎 | 多条并列分点（那是 CHANGELOG 的活） |

不需要发版的改动（文档、CI、纯内部重构）在 PR 模板的围栏里写 `NONE`。`GOVERNANCE.md` §6 用中文把它写作「无」，两者同义，机器可判的取值以模板里的 `NONE` 为准。`NONE` 的含义是「这一条不进 release note」，不是「这个版本不发版」——发不发版由第 2 步的 `pnpm changeset version` 决定。

## 8. 这条流程依赖哪些前置物

| 前置物 | 用途 | 缺少时的表现 |
| --- | --- | --- |
| `docs/records/` 目录 | 第 6 步的落点，热修与回滚也写这里 | 发完版无处留档，出问题只能翻 PR |
| 发布 workflow | `.github/workflows/release.yml`（tag 触发 Windows 打包上传）与 `.github/workflows/docker-publish.yml`（推送镜像至 GHCR） | tag 推上去什么也不发生 |
| Electron 壳与安装包 | 第 5 步上传的产物 | 已能产出未签名安装包（§9）；签名与发布渠道未定（`ADR-0030` draft） |
| `docs/contributing/cla-signees.md` 与 `docs/contributing/cla.md` | 合并时记录签署人（`GOVERNANCE.md` §3.1 / §3.3） | 外部 PR 只能停在「待补签」 |

这些前置物里，`docs/records/`、发布 workflow、CLA 正文与桌面安装包均已就位；后续新增规则只更新本节对应条目，规则正文不动。

## 9. 桌面安装包：版本化输出与产物清单

### 9.1 输出目录

`pnpm package` 与 `pnpm --filter @psb/desktop package:dir` 都输出到 `apps/desktop/release/<version>-<shortSha>`：版本取 `apps/desktop/package.json`，短 SHA 取仓库 `HEAD` 的 7 位。这样同一台机器上多次构建不会互相覆盖，产物目录本身就能对上提交。

- `PSB_RELEASE_ID` 可覆盖目录名（例如宿主锁住旧目录时换一个名字重打）；只接受 `release/` 下的单层目录名，拒绝 `.`、`..`、路径分隔符、控制字符与末尾点/空格。
- `pnpm package` 产出 Windows（NSIS 安装包、portable 便携版与 `win-unpacked`）或 macOS（按 `--arch arm64|x64` / `PSB_TARGET_ARCH` 产出 `.dmg`、`.zip` 与 `mac-arm64` / `mac`）；`package:dir` 只产对应平台的解包目录，用于快速验证。
- 打包目标、安装器语义与签名状态不变，配置仍以 `apps/desktop/electron-builder.yml` 为准（`ADR-0029`）。

### 9.2 产物清单

`pnpm package` 成功后自动执行 `apps/desktop/scripts/release-manifest.mjs`，在 `<releaseDir>/manifest.json` 写清单，并在 stdout 打印同样内容的 markdown 表格。**清单失败会让整次打包退出 1**：任何一件预期产物缺失都视为打包失败，不留下「看起来成功」的半套产物。

`package:dir` 不自动生成清单（它本来就不产安装包）；需要时单独跑 `pnpm --filter @psb/desktop manifest`，默认目录按 9.1 的规则计算，也可用 `--dir <releaseDir>` 指定。

清单字段：

| 字段 | 内容 |
| --- | --- |
| `releaseId` / `version` | 输出目录名与产品版本 |
| `commit.full` / `commit.short` | 打包时的 HEAD |
| `builtAt` | 三件产物中最新的 mtime（ISO 8601） |
| `platform` / `arch` | `win32` / `x64`，或 `darwin` / `arm64` \| `x64` |
| `artifacts[]` | `kind`、`file`、`bytes`、`sha256`、`signatureStatus` |
| `toolchain` | `node` / `pnpm` / `electronBuilder` 版本 |

`signatureStatus` 只来自平台原生工具实测：Windows 走 `Get-AuthenticodeSignature`、macOS 走 `codesign`（`.zip` 归档与 ad-hoc 签名统一记为 `NotSigned`），仅 `Valid` 与 `NotSigned` 原样写入，读不到或返回其它状态一律写 `unknown`，不推测。`PSB_POWERSHELL` / `PSB_CODESIGN` 可替换原生签名探测命令（测试用）；替换后仍按同一口径降级。

缺产物时清单脚本先删除旧 `manifest.json` 再退出 1，避免上一次的清单被误当成本次产物。

### 9.3 验收

自动化证据（产物冒烟、静默安装、安装目录冒烟、静默卸载与残留）与人工待办（SmartScreen、托盘菜单、系统通知、原生选择器、portable 首跑）统一记在 [`release-acceptance.md`](release-acceptance.md)。安装器必须用 Node `spawnSync(installer, ['/S', '/D=<dir>'])` 调用——Git Bash / MSYS 会改写 `/S`，Wave 8 已踩过。

### 9.4 已知问题：宿主锁住 Electron 的 `default_app.asar`

本机打包偶发 `EPERM: rename 'win-unpacked.tmp' -> 'win-unpacked'`：宿主进程持有 Electron 解压目录里的 `resources/default_app.asar`，导致整目录无法重命名（Wave 8 报 EBUSY，Wave 10 报 EPERM）。可用 Restart Manager 查持有进程；**不要杀用户进程、也不要反复重试**。

兜底：把已解压的 Electron 目录通过 `PSB_ELECTRON_DIST=<目录>` 传给 `pnpm package`，electron-builder 会以目录模式直接复制，跳过解压与重命名。该变量默认不设，标准机器行为不变；它是本机工具链问题的绕行，不是发布流程的一部分。
