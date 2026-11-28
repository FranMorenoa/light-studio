---
title: W16 S6 真实预览资源挂载
summary: 同一构建渲染器为宿主预览生成可解析的资源与页面链接
status: accepted
date: 2026-11-05
---

# ADR-0077：真实预览链接

## 缺口

S5 已有真实构建链，Studio 挂载在 /api/preview/:locale；直接使用生产 basePath 会让 iframe 内资源请求离开预览目录。首页地址 index 也必须落 index.html。不能用前端替代渲染来掩盖请求失败。

## D-226

- KernelDeps 可注入 previewBasePath；Studio 注入 /api/preview。只有 preview 构建使用该挂载点，CLI 普通生产构建及项目文件不变。
- planBlockLocale 在只读渲染快照中按语言挂载点解析链接，通过同一 compose 与 SSR 生成 HTML。正式源快照、写前摘要复核与 manifest 的项目来源仍来自原对象。
- BlockPageView 可携带 hreflangBasePath 供语言切换使用预览总挂载点；它是内存渲染视图，不进入 core 持久化模型。
- 页面预览将首页地址 index 映射为根路径，其余带层级的地址按分段编码。构建完成与 buildId 防旧覆盖仍遵守 D-198。

## 验证与回滚

隔离浏览器检查真实构建后的 iframe、图片/CSS 和语言链接请求。回滚只撤注入与视图 hunk，保留所有用户文件及既有构建产物。
