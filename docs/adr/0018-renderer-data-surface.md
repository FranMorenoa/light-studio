---
title: ADR-0018 渲染器数据面定为 ComposedPage 全量 JSON
summary: A-10（`renderer.mjs` 的 `render(data)` 到底能看到什么）在 ADR-0017 里被留成待拍板。站长拍板取**全量**：渲染器拿到的是 `ComposedPage` 的完整 JSON 快照，而不是受限摘要视图；理由是模板更自由，且 `ComposedPage` 已是 `core-schema` 的公共形状，再定义第二套「渲染视图」必然与它漂移。约束维持 JSON-only、只读、深拷贝、不进宿主对象；字段随 `ComposedPage` 走，删改字段要升 `contractVersion`。
status: accepted
date: 2026-10-18
deciders: 站长（A-10 产品取舍：暴露全量，让模板更自由）
sources:
  - docs/adr/0017-render-chain-integration.md
  - docs/specs/template-contract.md
  - docs/specs/data-model.md
  - docs/architecture/packages.md
  - docs/ARCHITECTURE.md
---

# ADR-0018 渲染器数据面定为 ComposedPage 全量 JSON

## 1 背景

`template-contract.md` §12 只写了「只传只读的数据对象」，没有说这个对象长什么样。P3 实现时 `site-runtime/src/page.ts` 的 `rendererData()` 给的是受限摘要（`page` 的 id/kind/address/path/title/layout/locale 与 `modules[].type`，加 `site` 的少量字段），原因是当时不想在契约未定前先冻结数据面。

手记把它记为 A-10，`ADR-0017` §4 明确「P4 的 `build` 编排定稿前必须单独开 ADR」。站长本次拍板：**暴露全量**。

## 2 决定（D-084）

渲染器 `render(data)` 的 `data` 是 **`ComposedPage` 的完整 JSON 快照**：

- 字段集合以 `core-schema` 的 `ComposedPage`（`docs/specs/data-model.md` §6 + `docs/specs/build-output.md`）为准，不再维护第二套「渲染视图」类型。
- 传入沙箱前做 `JSON.parse(JSON.stringify(...))` 深拷贝；失败即 `template.renderer_invalid`（`reason: 'data.not-serializable'`），原有行为不变。
- 模板**只读**；沙箱里的对象是快照，模板改了也传不回来，更不影响构建产物。

## 3 理由

1. **模板需要真实内容**：受限摘要只给 `modules[].type`，模板无法渲染文字、图片与目录条目，`renderer.mjs` 的用处会被砍掉一半。
2. **一处权威**：`ComposedPage` 已经是为渲染准备的数据形状（`compose` 产出、`site-runtime` 消费）。再定义一套「渲染视图」就是第三份字段副本，必然与 `data-model.md` / `build-output.md` 漂移——`ADR-0017` 的教训就是「重述即分叉」。
3. **可演进**：新增字段对模板向后兼容（模板忽略即可）；删字段或改语义必须升 `contractVersion`（`template-contract.md` §6.1 的既有纪律），模板作者有明确升级信号。

## 4 约束（写进正文的只有这些）

- **JSON-only**：不传函数、类实例、路径对象、Buffer、宿主引用；不可序列化即失败，不降级。
- **快照语义**：数据是渲染那一刻的深拷贝，模板对它的修改不回流。
- **安全边界不变**：无 `fs` / `net` / `child_process` / `require` / `process` / `import()`；逃逸检测与 5s 超时照旧（`ADR-0002`、`ADR-0017` / D-077）。
- **版本纪律**：字段集合随 `ComposedPage`；删字段、改字段语义要升 `contractVersion`，新增字段不升。
- **不承诺顺序以外的加工**：`compose` 给什么就传什么，`site-runtime` 不做二次裁剪或重排（导航、计数等投影已在 `compose` 侧完成，D-078 / D-080）。

## 5 影响

| 文件 | 改动 |
| --- | --- |
| `docs/specs/template-contract.md` §12 第 2 条 | 写明数据面 = `ComposedPage` 全量 JSON，并指向本 ADR |
| `docs/architecture/packages.md` §5.9 | `runRendererScript` 的 `data` 参数注释指向 D-084 |
| `packages/site-runtime/src/page.ts` | `rendererData()` 由受限摘要改为 `ComposedPage` 全量投影（P4 树实施） |
| `tests/unit/site-runtime/` | 渲染器用例改为断言「能读到模块文字/图片/目录条目」；不可序列化用例保留 |
| `docs/ARCHITECTURE.md` §2 | 追加 D-084 |

## 6 未决

无。数据面已定；剩余待拍板只有 `CheckInput` 扩展字段转正（D-056）与 `NavigationItem.slug`（D-057），与渲染器无关。
