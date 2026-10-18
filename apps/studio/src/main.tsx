/**
 * Studio 的浏览器入口。
 *
 * 这里只做 React 挂载，任何界面结构都在 `src/ui/` 里——C 树按 feature 目录扩展
 * 时不需要动这个文件，避免三棵树抢同一个入口。
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { mountStudio } from './ui/bootstrap.js';

const container = document.getElementById('root');

if (container === null) {
  throw new Error('index.html 缺少 #root 容器');
}

createRoot(container).render(<StrictMode>{mountStudio()}</StrictMode>);
