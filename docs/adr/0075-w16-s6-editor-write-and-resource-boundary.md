---
title: W16 S6 v2 编辑写入与宿主资源接线
summary: 在显式 v2 权限下编辑页面，保存和命令共用 S4 解析校验及宿主族资源
status: accepted
date: 2026-11-05
---

# ADR-0075：v2 编辑写入与资源边界

## 原结论与实现缺口

D-220 只允许 v2 构建产物写入，普通写入仍以 schemaVersion 1 为上限。S6 已授权编辑与保存 v2 页面，因此需要独立、显式的 v2 项目写入用途；不能借用构建用途或扩大旧调用方的版本上限。S5 的隔离测试通过项目内快照供资源，正式宿主尚未把生产族根传给同一构建链；project-layout §15 已规定资源不写入用户项目。

## D-224：编辑写入、校验和资源注入

- 新增显式 `block-project` 写权限用途，只在严格解析成功的 v2 项目上接受版本 2；仍遵守同一锁的持有者、会话和中断语义，默认 `project` 与 `block-artifacts` 含义不变。普通保存不升级 v1 项目。
- Studio 保存候选页面在锁内调用 `skill-cli` 公共面 `validateBlockPageDraft`，复用 S4 `resolvePageBlocks`、资源 `blockResourceView` 和既有参数 schema。保存类/资源结构错误拒绝写入；关系与发布类问题仍允许草稿保存并由原检查链呈现。诊断保持既有四字段结构及实例/输入定位参数。
- `KernelDeps.productionStyleFamilyRoots` 接收宿主显式注入；CLI 生产依赖从既有 `PSB_PRODUCTION_STYLE_FAMILIES` 或仓内宿主目录发现族根。检查、保存、构建和构建前复核消费同一根集合，严格匹配 family 的 id/version/digest 和 approved 状态，不复制资源到用户项目。既有直接调用的隔离测试快照读取保留为测试兼容，不成为新的安装写路径。
- `loadBlockSource` 可用候选页面覆盖只读快照供保存校验；不先落盘再撤回，不造第二套判定。公开读取面与校验面由 `skill-cli` 转出，包边界不变。
- 组合安装发生在唯一 PageDraft 中；目录配方复制为新实例后仅保存 layout，不保存运行时配方依赖。参数与绑定继续由相同保存校验兜底，不新增安装 HTTP 写路由或 CLI 命令。

- 页面创建、复制、结构、地址和回收区删除按真实项目版本分派；v2 创建空 layout，复制仍重建实例并只映射本页锚点。回收区读取和导航更新接受两版本，不改变已有删除保护和恢复语义。

## 影响与回滚

影响 packages 公共面、project-layout/skill-commands 的显式 v2 写权限说明、Studio 服务和宿主接线。无新增诊断 code、依赖、资源准入或发布政策。按本轮精确 hunk 撤销 `block-project` 调用与实现、宿主根注入和校验转口；保留用户 v2 文件、已保存草稿、原构建用途及所有继承资产。
