---
title: ADR-0010 地址保留字：12 词按契约冻结，落点收进 core-schema，且不允许任何调用方或用户覆盖
summary: D-054 留下的两问本轮拍板（清单按已冻结的 12 词、不支持自定义）；核实实况时又发现清单根本不在契约指定的 core-schema/src/address-reserved.ts，而是写在 checks 里另一组 12 词，并留着 reservedAddresses 覆盖口子。本 ADR 定下落点与不可覆盖，代码在 P1 批内收口
status: accepted
date: 2026-10-18
deciders: 站长（直接指令：按 12 词冻结、保留字只由契约定义、先开 P1 单树）
sources:
  - docs/specs/checks.md
  - docs/specs/diagnostics.md
  - docs/architecture/packages.md
  - docs/adr/0009-stage-1-integration-decisions.md
  - docs/ARCHITECTURE.md
---

# ADR-0010 地址保留字的落点与不可覆盖

## 1. 背景

### 1.1 留给站长的两问（D-054）

`ADR-0009` 的 D-054 只裁定「暂定 12 词、加词不改签名」，把两件事留给站长：完整清单是不是就这 12 个、用户能不能自己往里加词。本轮站长两问都答了：**按 12 词冻结，阶段 2 修订 `data-model.md` 时再补全；不允许自定义，保留字只由契约定义。**

### 1.2 核实时发现三处不一致

1. **契约点名的落点不存在**。`packages.md` §1 的表把 `core-schema` 的源文件写成 `packages/core-schema/{primitives,diagnostics,address-reserved}.ts`，§5.1 要求导出 `RESERVED_ADDRESSES`；`diagnostics.md` §10 的 D-Q05 也写「清单写进 `packages/core-schema/src/address-reserved.ts`」。**该文件从未创建**，`core-schema` 的导出面里也没有 `RESERVED_ADDRESSES`。
2. **清单实际落在 `checks`，而且是另一组 12 词**。`packages/checks/src/index.ts:1017` 的 `DEFAULT_RESERVED_ADDRESSES` 是 `admin` / `api` / `assets` / `build` / `content` / `dist` / `drafts` / `lock` / `preview` / `robots` / `sitemap` / `templates`；而 D-054 记的是 `index` / `about` / `works` / `work` / `collections` / `collection` / `contact` / `journal` / `posts` / `home` / `page` / `assets`。两组只有 `assets` 一个词重合。
3. **留了一个覆盖口子**。`CheckInput.reservedAddresses?: readonly string[]`（`checks/src/index.ts:967`，取用于 `:1165`）让调用方整份替换清单——这与「保留字只由契约定义」直接冲突。

### 1.3 两组词挡的不是同一个风险

- **路由组**（D-054 那 12 个）挡的是「用户把某页地址设成固定页面路由」：`/works` 既是作品列表页又可能是某作品，静态站只能留一个，另一个静默消失。
- **系统组**（checks 里那 12 个）挡的是「与产物目录撞车」。但产物根是 `dist`，其中唯一真目录是 `dist/assets/`——`assets` 两组都有；`robots` / `sitemap` 在产物里是 `robots.txt` / `sitemap.xml` 两个**文件**，与「`sitemap/` 目录」不同名、不冲突；`content` / `drafts` / `lock` / `preview` 是项目侧目录，从不进产物；`build` / `dist` / `api` / `admin` / `templates` 在产物里根本不占目录。

结论：系统组大部分是**过度拦截**（把无害的词ban掉，用户想起名叫「日记」却被 `content` 挡住），而真风险（固定路由）一个都没挡。路由组才是该冻的那一组。

## 2. 决定

1. **canonical 清单 = D-054 的 12 个路由词**，一字不改：`index` / `about` / `works` / `work` / `collections` / `collection` / `contact` / `journal` / `posts` / `home` / `page` / `assets`。
2. **落点 = `packages/core-schema/src/address-reserved.ts`**，导出 `RESERVED_ADDRESSES`；`checks` 改为从包名引用（L4 → L0，D-049 允许），`checks` 里的那份常量删除。
3. **不可覆盖**：删掉 `CheckInput.reservedAddresses`，调用方与用户都没有改清单的口子；要加词开 ADR（沿用 D-Q05 的「增补开 ADR」）。
4. **顺带补齐 `core-schema` 冻结公开面里缺的两项**：`RESERVED_ADDRESSES` 与 `checkAddressFormat`（`packages.md` §5.1 要求，实现里一直缺；地址判定另有一半依赖它）。

## 3. 后果

1. **11 个系统目录词不再被禁**：`admin` / `api` / `build` / `content` / `dist` / `drafts` / `lock` / `preview` / `robots` / `sitemap` / `templates` 从此可以是用户地址。理由见 §1.3：这些词在产物里不占目录，或只与 `.txt` / `.xml` 文件同名。若日后实测发现真撞车，走「增补开 ADR」，不偷偷加。
2. **`tests/unit/checks/rules.test.ts:201` 会红**（它断言 `DEFAULT_RESERVED_ADDRESSES` 含 `admin`）——P1 批内改为逐词断言 12 个路由词。
3. **`docs/specs/checks.md:141` 的举例词不一致**：那里举的是 `admin` / `api` / `sitemap`。该文件 `status: frozen`，本轮不改；阶段 2 修订 `data-model.md` 时一并开 ADR 对齐（`data-model.md` 增「保留字地址」一节，把清单写进契约正文，代码常量变成它的镜像）。
4. **清单从此只有一个落点**：`address-reserved.ts`。`checks` 不再有自己的清单，`validation` / `compose` 将来要判地址时也只引用这一份。
5. **UI 永远不做「自定义保留字」入口**：将来做设置页时这条是硬约束，不是默认值。

## 4. 验证（在 P1 批内执行，不在本 ADR 里做）

1. `grep -rn "reservedAddresses" packages tests` 无命中。
2. `packages/core-schema/src/address-reserved.ts` 的 12 个词与 `ADR-0009` §3.10 逐字一致，单测逐词断言（多一个少一个都红）。
3. `grep -rn "DEFAULT_RESERVED_ADDRESSES" packages` 无命中（旧名不留，避免两套叫法）。
4. `pnpm deps:check` 出现 `checks → core-schema` 一条合法边，无 F5 / F4 违规。

## 5. 被否决的方案

- **A 允许项目自定义加词**：站长已否。同一项目换台机器重新生成就可能分叉，而这种分叉在产物里看不出来——正是本项目最怕的一类静默失败。
- **B 两组词合并成 22 个**：超出契约写的「v1 写死 12 个」，且系统组大多无害（§1.3），等于用用户可见的拦截成本，换一个不存在的风险。
- **C 清单留在 `checks`、只把词换掉**：契约点名落点是 `core-schema`；更实际的是 `checks` 在 L4，将来 `validation`（L5）与 `compose`（L6）也要判地址，放在 L4 等于让上层反向依赖，直接违 F5。
