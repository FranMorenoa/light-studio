# ADR-0035：模板是可改的项目文件，升级只覆盖没被改过的

- 状态：已接受（2026-10-20 站长拍板；契约正文修改列为 §4 落地项）
- 日期：2026-10-20
- 决策者：站长（产品负责人）
- 关联：`docs/specs/template-contract.md` §3.3（:75-77）、T-Q02、`docs/specs/project-layout.md` :67、`docs/adr/0027-wave5-publish.md` D-141

## 1. 背景

`template-contract.md` 已经定性：模板是用户项目里的一个目录（不是 npm 包）；用户项目里的 `templates/` 与内置同名时用户优先，**整目录覆盖、不合并、不继承**；T-Q02 的原话是「程序升级只影响没被覆盖的预设」。

但链路缺两段明文：① AI 改样式/版式应当改哪里（`.agents/skills/psb-skin`、`psb-frame` 会带用户改外观）；② `psb init` 与 CLI 升级遇到「已被改过的模板/说明书」时该怎么做。没有明文时，实现很容易在升级时覆盖用户资产。

## 2. 决定（D-170）

### 2.1 模板即项目文件，AI 直接改目录

改外观 = 改 `templates/<templateId>/` 下的文件（`layouts/`、CSS、`template.json`），改完走 `psb check --level save`。不碰 `packages/ui-tokens` 的令牌（TC-01/TC-02：模板侧只消费、不定义、不覆盖）。

### 2.2 init 不写 `templates/`

`init` 不创建用户模板（`project-layout.md` :67 原话是「init 不创建；第一次复制内置模板时创建」）。本 ADR 强化为：**任何命令都不覆盖已存在的 `templates/` 文件**；换版只走 `site.preset` 引用（D-141）。

### 2.3 升级只覆盖没被改过的

说明书（`.agents/`）与模板同一条规则：与出厂摘要一致才更新，摘要不一致即视为用户资产，保留并提示「已改过，未覆盖」。出厂摘要记在 `.agents/_shared/version.json`；模板的出厂摘要随内置模板发布，不写进用户项目。

### 2.4 提示而不阻断

升级发现被改过的文件，输出一行人话提示（走 stderr，不改 stdout 的信封），继续完成其余文件的更新。

## 3. 与冻结契约的冲突点

无正面冲突。`template-contract.md` §3.3 / T-Q02 已给出「用户优先、整目录覆盖」；本 ADR 是把「AI 可改」与「升级不覆盖」写成明文，并约束 `init` / 升级的实现。

## 4. 落地清单

1. `template-contract.md` §3.3 补一句「AI 与用户改模板都直接改目录，命令不代写」。
2. `packages/templates` 的复制/换版路径：确认不覆盖已存在目录。
3. `packages/skill-cli` `init.ts`：不写 `templates/`；升级路径按摘要判断。
4. `.agents/skills/psb-skin` / `psb-frame`：只写「改模板目录里的哪个文件」，不抄令牌表。

## 5. 未决

- 模板改坏后如何回到内置（删目录再复制？还是新增 `psb template reset`）：命令面已冻结为 15 条，新增命令要另开 ADR，本轮不做，记入待办。
- 模板的「出厂摘要」是否随内置模板进 manifest：实现轮定，避免把摘要写死进用户项目。

## W16 S6 适配（2026-11-05）

ADR-0076 / D-225 将用户任务卡的 v2 页面操作对齐单一板块草稿和声明输入；v1 保持只读与显式升级入口。CLI 沿用现有 session/check/build，锁持有者及收尾纪律不变，不新增虚构换肤或组合命令。真源仍为 `.agents/skills`，版本摘要和出厂载体由既有生成流程同步。
