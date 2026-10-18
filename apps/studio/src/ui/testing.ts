/**
 * 测试专用转发出口：`react` 与 `react-dom/server` 的再导出。
 *
 * 为什么存在：单测在 `tests/unit/studio/ui/**`（Node 环境），而 react /
 * react-dom 只声明在 `apps/studio`（根 package.json 被脚手架钉住）——tests
 * 直接 import 会沿目录向上解析到根 node_modules 而落空。测试经本文件
 * （apps/studio 源码树）取符号，解析落回 apps/studio 自己的依赖。
 * 仅测试 import；产品代码不要碰这个文件。
 */
export { createElement } from 'react';
export { renderToStaticMarkup } from 'react-dom/server';
