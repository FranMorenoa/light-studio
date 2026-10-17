---
'@psb/core-schema': patch
'@psb/project-io': patch
'@psb/media': patch
'@psb/git-service': patch
'@psb/validation': patch
'@psb/compose': patch
'@psb/site-runtime': patch
'@psb/templates': patch
'@psb/ui-tokens': patch
'@psb/ui-kit': patch
'@psb/checks': patch
'@psb/skill-cli': patch
'@psb/i18n': patch
---

阶段 0：把 13 个包的空壳与 exports 白名单落进仓，还没有任何实现。

这一版只证明「包边界、导出形状、工作区解析」是通的，不代表任何能力可用；
version 字段仍是 0.0.0 占位，第一次真实能力落地时再定基线。
