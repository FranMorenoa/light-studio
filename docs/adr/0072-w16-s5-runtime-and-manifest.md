---
title: W16 S5 构建分派、产物 v2 与受审增强协议
summary: 保留 v1，固定同快照 SSR 和资源提升、按页清单、中性状态及原脚本继续隔离
status: accepted
date: 2026-11-04
---

# ADR-0072：W16 S5 运行时与产物协议

## 原结论、授权与取舍

ADR-0061/0070 留 S5 实现真实 SSR 与产物 v2，既有 manifest schema 仍为 1；原 12 脚本只有静态审计。
用户本次明确授权通用机制、合成测试资源、真实审查构建与失败保护，不授权原脚本执行、生产资产准入或 P3 退出政策。
本决策把已授权机制具体化，无新增依赖、不改四棵保护资产、不新增产品目录或 CLI 开关。

## D-220：四个版本轴与产物 v2

- 项目 schemaVersion 1/2 分派；资源 renderContractVersion 3；旧 RENDER_CONTRACT_VERSION 1 保留；产物 schemaVersion 1/2 独立。
- 新产物 schemaVersion=2，renderContractVersion=3；继承 v1 的 buildId/locale/sourceLocale/site/pages/assets/sourceFingerprints/inputCounts/warnings。
  删除 preset/presetDigest，新增 styleFamily={id,version,digest}、purpose=production|review、resources。
- resources 项为 {path,kind,sha256,bytes,usedBy}，kind=style|script|font|image；path 为产物相对路径，usedBy 为页面 ID。
  pages 在既有 PageArtifact 上增加 blocks=[{instanceId,blockId,blockVersion,variantId,adapterVersion,digest}]、resources=[path]。
  inputs/inputDigest/inputScopes 继续唯一消费 S4 blockPageArtifactInputs；sourceFingerprints 仍为五 scope。
- 资源按实际页面消费与最终隔离字节摘要去重；CSS 的实例命名空间不能按源摘要错误合并。
- 同一快照驱动解析和检查；writer 在提升前复核文件、资源和历史地址输入。缺失/摘要不符与漂移失败，旧合法 dist 保留。
- v2 产物写入使用显式 block-artifacts 权限目的，仅在完整解析为 v2 后接受版本 2；默认项目写权限仍以版本 1 为上限。两者共享同一锁判定，不允许绕过占用锁或写入 v2 用户项目文件。
- review 只写既有 dist/.preview 或测试临时目录；正式构建强制 production-approved，不能透传 review 开关。
  v1 reader 保持原协议；v2 清单只能由显式 v2 reader 读取，不伪装 v1。

## D-221：SSR、中性状态与增强准入

- SSR 完整输出有序板块，文本属性转义、图片 URL 来自闭包。复用 S3 AST 与 S4 items 标记语法，不解释任意表达式。
  legacy 正文维持转义可读文本边界；当前无富 Markdown 解释链，不新增 HTML 解释器。
- 中性导航/main/页脚与 D5 状态沿用设计及 P2-A，auto 仅由唯一有效 capabilities 替代，neutral 不接受系统替代块。
  普通装饰 header/footer 不改变系统骨架。withdrawn/moved/noindex 不携带旧照片与正文。
- 本阶段 12 原脚本全部排除。机制只接受宿主在代码中审核并按摘要登记的本地 ESM；用户项目 script.mjs 不能凭文件存在或静态扫描自动执行。
  合成测试模块有明确 test-only 身份，不进入正式 registry 或生产脚本准入。
- 模块按摘要去重、实例 init({root,inputs,params,signal,reducedMotion})；返回可选 cleanup，重复挂载去重，换页/移除 abort。
  同步抛错、异步拒绝及清理失败逐实例捕获；不清空 SSR，不把 DOM 作用域描述为安全沙箱。
- 脚本不得 eval/new Function/远程 import/注入用户脚本；资源和 CSP 仅允许本地受控依赖，样式属性精确 hash，外部样式和脚本同源。
- 原字体、许可、字形闭包与人工视觉继续阻源稿视觉及生产准入。测试字体若需新增，必须为有明示来源和许可的测试资源，不能冒充源字体。

## 影响与回滚

实现自检补充：沿用 build-output §9 的旧地址结转和删除落点规则，回收区元数据与上一版 manifest 纳入提升前辅助快照；不增加目录。已适配源稿的 main 在渲染 AST 内改为等价容器并同步对应 selector，页面保持唯一主地标；保护资产字节不变。CSS image-set 等函数中的字符串 URL 与 url() 一样必须映射到登记的本地资源。测试字体为本阶段自行绘制的单字形 CC0 资源，仅验本地加载，不能证明源稿字体一致。

影响 build-output §15、template-contract §16、packages 公共面及 S5 文件；不改 P2-A、S4-B1、D-209、P3/P4。
逐 S5 hunk 逆向移除新分派和协议，保留所有继承成果及旧合法产物；本阶段不提交。

