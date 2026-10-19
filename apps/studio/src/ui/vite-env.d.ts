/**
 * Vite 在编译期把 `import.meta.env.VITE_*` 静态替换（SFC 之外的 TS 也要能过
 * 类型检查）。根 tsconfig 没有 include vite/client 类型（脚手架钉住），
 * 本树自带界面实际用到的最小声明；新增键先在这里登记。
 */
interface ImportMetaEnv {
  /** `VITE_MOCK=1`：数据层换内存 mock，服务（B 树）没起也能跑 dev。 */
  readonly VITE_MOCK?: string;
  /** 开发期被 `vite.config.mjs` 注入的项目根；界面挂载时用它 `POST /api/open`。 */
  readonly VITE_STUDIO_PROJECT?: string;
  /** Vite 内置：dev 为 true、build 为 false（本树只在缺键告警里用）。 */
  readonly DEV?: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/**
 * 桌面壳经 contextBridge 暴露的桥（ADR-0028 D-147/D-149）。只在 Electron 壳里
 * 存在，浏览器与 Playwright 里是 undefined——用到的地方都要可选链兜底。
 */
interface PsbDesktopSession {
  readonly root: string;
  readonly apiPort: number;
  readonly token: string;
  readonly uiUrl: string;
}

interface PsbDesktopBridge {
  /** 启动时同步取一次会话（壳路径下非 null）。 */
  getSession(): PsbDesktopSession | null;
  /** 原生目录选择器选一个项目根；取消返回 null。 */
  pickProject(): Promise<string | null>;
  /** 打开/切换项目（无参走选择器）；完成返回是否成功。 */
  openProject(root?: string): Promise<{ ok: boolean }>;
}

interface Window {
  readonly psbDesktop?: PsbDesktopBridge;
}
