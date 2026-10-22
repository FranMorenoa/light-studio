/**
 * SSR 测试助手（不进公开面；`src/index.ts` 不导出本文件）。
 *
 * 为什么存在：pnpm 严格 node_modules 下，react-dom 只在声明了它的包里可解析，
 * `tests/**` 位置解析不到 react/react-dom；SSR 渲染断言需要的
 * `renderToStaticMarkup` 由本文件从包内转发给单测使用。
 * 业务代码不得 import 本文件。
 */
export { createElement } from 'react';
export { renderToStaticMarkup } from 'react-dom/server';
