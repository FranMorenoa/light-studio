/**
 * @psb/ui-kit 的公开面（契约桩，见 `docs/architecture/packages.md` §5.11）。
 *
 * 实现放在 `components.tsx`：`.ts` 文件里不能写 JSX，而公开面必须能被
 * 根 tsconfig 与 typescript-eslint 同时接住（两者都按 `.tsx` 处理）。
 */
export * from './components.js';
