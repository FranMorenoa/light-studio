---
title: W16 S4 source snapshot 与按页依赖接口
summary: 固定只读内容快照、实际输入闭包、按页五类指纹和构建提升保护接口
status: accepted
date: 2026-11-04
---

# ADR-0070：W16 S4 source snapshot 与按页依赖接口

## 背景与原结论

ADR-0061 已要求单一内容解析入口、五类 scope、按页资源闭包和构建 snapshot 漂移保护；旧 v1 manifest
只有文件级 inputs，不能用整份 assets/collections 索引代表每页实际取材。S4 需要固定 S5 可消费的接口，
同时保持旧 manifest 和 renderer 的兼容边界。

## D-218：接口与字段归属

- core-schema 声明 `BlockSourceSnapshot`、`BlockResourceView`、`ResolvedBlock`、`ResolvedPageBlocks` 和
  `BlockDependencySet`。这些是只读编译视图，实体仍使用既有 ProjectV2/PageV2/BlockInstance/Binding/Work/Asset/Collection。
- snapshot 由宿主捕获并复制冻结；templates 把已加载 BlockBundle 投影为资源视图，并注入唯一的参数校验器。
  compose 不增加运行时依赖，不读文件、不执行脚本、不绕过生产加载与资源准入。
- CLI 的结论输入包含 project.json、实际资源文件和内容索引；各声明语言使用同一 snapshot 解析。
  只把 schemaVersion 改成 2 的旧 v1 形状继续由旧版本门拒绝，具有 styleFamily 的 v2 形状进入严格只读检查。
- 每页 `dependencies.entries` 为 `{scope,path,sha256}`；path 可为受控的虚拟输入键，内容为实际消费字段的规范化摘要，
  不含实体原图路径或本机路径。`fingerprints` 仍只使用 content/project/templates/renderer/assets 五类。
- 页级 artifact 输入投影固定为 `{inputs,inputDigest,inputScopes}`；`inputScopes` 是五 scope 摘要。
  旧 v1 `PageArtifact` 可选携带该字段，旧清单缺省不推断新语义；v2 manifest 的最终装配留 S5。
- `ResolvedPageBlocks` 同时区分内容可用与生产准入：review-only 解析成功不获得生产授权。
- `resolvePageBlocks` 是单页唯一解析入口；`composeBlockPages` 仅编排普通页和自动详情上下文，不渲染 HTML。
  检查侧按诊断登记阶段筛选该结果，不重新解析内容；删除守卫消费同一实例模型的真实引用清单。
- W16 内容检查在现有十二条 v1 规则之外按所选阶段生成 `W16-BLOCK-<stage>` 结论；
  `--only` 保持显式既有规则的选择，不暗中执行新检查。v2 的 CHK-10 消费同一解析结果中的
  save/source 资源与契约诊断，显式选择它不能生成未经执行的通过结论。
- 依赖中的 references 保存守卫所需的真实引用，包括缺失目标；assetIds/workIds/collectionIds
  仅记录实际消费的实体。只有像素输入进入 assetIds，纯字段和链接不会把原图带入资源闭包。
- v2 删除命令在既有写版本门前执行只读引用预检；未引用对象仍由原写版本门阻止，S4 不扩展 v2 写协议。
- 旧 v1 路径保持原 renderer。构建计划记录读入 snapshot，staging 完成后、提升 dist 前重新核验；
  任何内容/资源漂移使用已登记 `build.stale` 并拒绝提升，旧 dist 保留。
  旧地址/删除落点的回收清单、回收作品解析值和上次 manifest 也属于本轮实际输入，提升前一并核验。
- legacy catalog 的 `section.index` 按迁移保留的 system.legacy-module 顺序映射为 `#block-<instanceId>`；
  正文块不占旧 module index。绑定中不允许自由原图路径、代码或表达式。

## 下游与回滚

影响 build-output.md §15、template-contract.md §16、packages.md 对应公开面与 S4 执行记录。
不批准任何 S3 资源，不实现 S5 中性骨架或 SSR。回滚时仅移除 S4 接口和调用点的精确增补，
旧 v1 代码与继承的 S0-S3 资产保留；语义不同的 v2 输入缓存须重建。
