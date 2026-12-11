/**
 * Vite 在编译期把 `import.meta.env.VITE_*` 静态替换（SFC 之外的 TS 也要能过
 * 类型检查）。根 tsconfig 没有 include vite/client 类型（脚手架钉住），
 * 本树自带界面实际用到的最小声明；新增键先在这里登记。
 */
interface ImportMetaEnv {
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
  /** 启动时同步获取桌面端界面语言偏好（可选，未提供时回退本地偏好）。 */
  getUiLanguage?: () => string;
  /** 界面切换语言后通知桌面端主进程持久化并刷新托盘/标题。 */
  setUiLanguage?: (lang: string) => Promise<void>;
  /** 原生目录选择器选一个项目根；取消返回 null。 */
  pickProject(): Promise<string | null>;
  /** 导入页：原生目录选择器选一个照片来源目录；取消返回 null。 */
  pickDirectory(): Promise<string | null>;
  /** 打开/切换项目（无参走选择器）；完成返回是否成功。 */
  openProject(root?: string): Promise<{ ok: boolean }>;
  /** 在资源管理器里显示项目根内的文件；越界/不存在返回 false。 */
  revealInFolder(target: string): Promise<boolean>;
  /** 拖入的 File 的绝对路径（Electron webUtils；浏览器无此能力）。 */
  getPathForFile(file: File): string;
  /** 拖入路径 → 校验并收敛到一个可扫描的来源目录。 */
  importPaths(
    paths: readonly string[],
  ): Promise<
    | { ok: true; directory: string }
    | { ok: false; reason: 'no-project' | 'outside-root' | 'expect-one-directory' }
  >;
  /** 构建任务成功完成：主进程在窗口不可见时发系统通知，返回是否发出。 */
  notifyBuildDone(): Promise<boolean>;
  /**
   * 检查更新·手动提示（ADR-0060）：只读清单 + 比版本，不下载不执行；失败收敛为
   * 形态枚举（UpdateCheckFailure 同形于 apps/desktop/src/update.ts，界面侧独立
   * 声明保持包边界）。
   */
  checkUpdate(url: string): Promise<UpdateCheckResult>;
  /** 打开清单给的下载页地址；主进程校验协议（仅 http/https），越界返回 false。 */
  openUpdatePage(url: string): Promise<boolean>;
  /** AI 协作说明（ADR-0089）：本机生成的纯文本；没有打开的站点时为空串。 */
  getAiInstructions(): Promise<string>;
}

/** 检查更新失败的固定形态（文案查表键；同形于壳侧 update.ts）。 */
type UpdateCheckFailure = 'bad-input' | 'unreachable' | 'bad-shape' | 'timeout';

/** 桥 `checkUpdate` 的统一结果信封（同形于壳侧 update.ts）。 */
type UpdateCheckResult =
  | Readonly<{
      ok: true;
      manifest: Readonly<{ latest: string; notes: string | null; url: string | null }>;
      current: string;
      updateAvailable: boolean;
    }>
  | Readonly<{ ok: false; reason: UpdateCheckFailure }>;

interface Window {
  readonly psbDesktop?: PsbDesktopBridge;
}
