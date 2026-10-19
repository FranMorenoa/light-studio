/*
 * Electron preload（沙箱模式，ADR-0028 / D-147～D-149）。
 *
 * 为什么是纯 CJS 的 .cjs 而不是 .ts：探针实测 Electron 44 的沙箱 preload 不走
 * Node 的类型剥离（main.ts 能直接加载，preload.ts 直接语法错误），见 ADR-0028
 * 执行记录。构建时 sync-preload.mjs 把本文件拷进 dist，与编译产物同目录。
 *
 * S3/S4 在这里经 contextBridge 暴露 getSession / pickProject / revealInFolder /
 * getPathForFile 四个具名方法（D-149：不提供通用 invoke 透传）。
 */
'use strict';

const { contextBridge } = require('electron');

// S1 占位：先证明沙箱 preload 能加载；S3 换成四个具名通道。
contextBridge.exposeInMainWorld('psbDesktop', {
  ready: true,
});
