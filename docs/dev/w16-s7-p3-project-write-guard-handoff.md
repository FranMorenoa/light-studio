---
title: W16 S7 P3 项目文档保存防护交接
summary: 本片只关闭 G01 中 POST /api/save kind=project 的 v1 拒写；其余 G01 写面、G09、Q08 与兼容窗口继续开放，验收与复跑入口在此
status: living
updated: 2026-11-09
sources:
  - docs/ROADMAP.md
  - docs/dev/w16-s7-p3-project-write-guard-plan.md
  - docs/dev/w16-s7-p3-project-write-guard-evidence.md
  - docs/dev/w16-s7-p3-page-version-guard-handoff.md
  - docs/adr/0078-w16-s7-p3-p4-conservative-policy.md
  - docs/specs/data-model.md
  - apps/studio/src/server/state.ts
---

# W16 S7 P3 项目文档保存防护交接

## 1. 一句话结论

`POST /api/save` 的 `kind=project` 入口对 v1 项目已关闭：`site` / `navigation` / `settings` / `addresses` / 其他顶层字段与空补丁全部返回既有 `precondition / invalid-state`（`path: project.json`），零写入、零镜像、`revision` 不增长；真实 v2 项目的设置保存与导航整表替换（含 `inNavigation` 镜像）保持可用。

**这只关闭 G01 的一个子集。S7 未整体完成，W16 未终验，生产未放行。**

## 2. 已关闭（本片）

- 矩阵 G01 的 `POST /api/save { kind: 'project' }` 写面（条目 E10 的 v1 半边）。
- 版本判定在产品写锁内、从当前 `project.json` 读盘；不依赖 `open` 缓存或 `save()` 锁外读取。
- 拒绝先于导航槽位校验、schema 校验、`project.json` 落盘、导航镜像回写与 `recordSaved`。

## 3. 仍然开放

| 项 | 现状 | 归属 |
| --- | --- | --- |
| G01 其余写面 | 页面建/复制/删除/撤下、页面地址与结构、作品/合集增删、素材导入在 v1 仍可写 | 后续切片 |
| G09 | 混合版本读取分支不对称 | 未处理 |
| Q08 | 混合版本修复策略 | 未裁决 |
| Q01、Q03～Q08 | 兼容窗口时长、退场触发条件、用户告知、数据保留 | 发布阻断项，待用户拍板 |
| G13 | 「v1 保存后断言 schemaVersion 仍为 1」——本片之后 v1 项目保存不再发生，该缺口前提消失 | 由盘点方决定是否销项，本片不改矩阵 |
| UI 禁用态 | v1 项目的设置页/导航页仍展示可编辑表单，保存会收到失败信封 | 后续 UI 切片 |
| 生产准入 / 字体 / 许可 / 人工视觉 / 安装器 | 未变 | 各自归属 |

## 4. 关键实现与失败语义

- 代码位置：`apps/studio/src/server/state.ts` 的 `applyProjectPatch`，`!current.ok` 分支之后、导航槽位查重之前。
- 失败形状：`{ ok: false, errorKind: 'precondition', precondition: { reason: 'invalid-state', path: 'project.json' } }`；无新增诊断 code、无新增文案。
- 版本过高：沿用既有路径，锁层 `blockedBy: 'version'` → `precondition / invalid-state`，在进入锁前返回。
- `project.json` 读不出 / 非法 JSON：沿用既有 `internal / stage=http`（`save()` 锁外读取先抛，HTTP 层兜底），不写盘。
- 锁冲突：沿用既有 `locked` + 原始锁快照，不写盘；删锁后同一补丁可成功。
- 门后不再保留 v1 写分支：`ProjectV2Schema` + `writeProjectV2`；`ProjectSchema` / `writeProject` 导入已移除。

## 5. 复跑入口

```bash
# Node 24.11.1（本机路径），仓库 engines 要求 >=24.11.0 <25
PATH="/e/software/develop/envs/nodejs-24.11.1:$PATH" pnpm install --frozen-lockfile

pnpm exec vitest run tests/unit/studio/server/save.test.ts tests/unit/studio/server/project-write-guard.test.ts tests/unit/studio/server/build.test.ts
pnpm exec vitest run tests/unit/studio/server/page-version-guard.test.ts tests/unit/studio/server/v2-page.test.ts tests/unit/studio/server/block-save.test.ts tests/unit/studio/server/migration.test.ts tests/unit/project-io/migration.test.ts

# 宿主注入了 safe-delete shim 时，测试收尾的批量删除会被拦（见证据 §6.1）；隔离后复跑：
CODEBUDDY_SAFE_DELETE_ENABLED=0 pnpm check
pnpm docs:check
git diff --check
```

若 `pnpm check` 在 `test` 环节出现 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`，先按 §6.1 判定为宿主 shim 干预，再用最后一条命令复跑；不要改测试清理代码去迁就 shim。

## 6. 验收关注点（主对话）

1. **产品 diff 只有 4 处 hunk + 2 行导入清理**，对照上一片树 `w16-s7-p3-page-version-guard` 复核。
2. **拒绝路径零副作用**：project.json、四个页面原始字节、正文、`schemaVersion` 全部不变；`revision` 不增长。
3. **v2 行为保持**：设置保存、导航镜像、槽位冲突、schema 失败。
4. **build 夹具**：地址准备改直写后，构建与 `manifest.assets` 断言未被削弱。
5. **边界表述**：不得把本片写成「v1 整项目只读完成」。

## 7. 已知风险与边界

- `build.test.ts` 的地址准备现在绕过 HTTP 保存入口直写 `project.json`。这是夹具级调整，目的是保留「导入 → 发布 → 构建 → assetFiles」原意；如果未来产品改为「导入即分配地址」，该段可删。
- 页面守卫与项目守卫是两条独立判断（前者在 `applyEntityPatch`，后者在 `applyProjectPatch`），没有抽公共 helper；两者失败形状一致，但读盘时机都在各自锁回调内。后续若新增第三种写面，再考虑收口，不在本片提前抽象。
- 本轮未跑 E2E / 视觉 / 桌面 / 打包 / 性能；相关结论不能引用本片。

## 8. 回滚

见计划 §10：按前像 SHA 逐字节还原 `state.ts` / `save.test.ts` / `build.test.ts` / `ROADMAP.md`，删除新增测试与四份文档，重新生成索引；全程不用 `reset` / `clean` / `checkout` / `restore` 或 HEAD 整文件覆盖。
