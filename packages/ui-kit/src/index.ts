/**
 * @psb/ui-kit 的公开面（`docs/architecture/packages.md` §5.11）。
 *
 * - 组件实现在 `components/`，签名与契约桩一致；行为基元封装 `@base-ui/react`
 *   （全仓唯一允许 import 它的地方），外观只用 `@psb/ui-tokens` 的 CSS 变量。
 * - 三个样式导入是外观层的入口，顺序固定：公开站令牌 → 工作台角色 →
 *   组件样式（sideEffects: ['*.css'] 保证不被摇掉）；宿主（apps/studio）
 *   无需再单独引样式。
 * - `test-ssr.ts` 是 SSR 单测助手，刻意不进本 barrel，不属于公开面。
 */
import '@psb/ui-tokens/tokens.css';
import './workbench-theme.css';
import './ui-kit.css';

export * from './components/index.js';
