/**
 * 让 `import '….css'` 通过 tsc（nodenext 解析不认识 .css 后缀）。
 * 实际加载由打包器（Vite）完成；vitest 侧 CSS 会替换成空模块，不影响 SSR 断言。
 */
declare module '*.css';
