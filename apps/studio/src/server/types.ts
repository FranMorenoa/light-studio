/**
 * Studio 本机服务的公共形状（studio-http.md §1–§4）。
 *
 * 本文只冻结「路径、方法、载荷形状、错误码与 SSE 事件」；业务语义仍在各契约里。
 * 失败载荷直接复用 `skill-cli` 的 `Failure`（九个 `errorKind` 与附带字段一一对应，
 * skill-commands.md §3.4），本文件不另造第二套失败形状。
 */

import type { Failure } from '@psb/skill-cli';

/** 信封的失败半边：`{ ok: false, ...Failure }`（HTTP 层统一 200，界面按 errorKind 分支）。 */
export type StudioFailure = Failure & { readonly ok: false };

/** 任一路由的返回信封（studio-http.md §2）。 */
export type StudioEnvelope = { readonly ok: true; readonly value: unknown } | StudioFailure;

/** 鉴权/路由层失败（studio-http.md §1：仅这两类用 401/403/404）。 */
export interface TransportFailure {
  readonly status: 401 | 403 | 404;
  readonly body: { readonly ok: false; readonly errorKind: 'precondition' | 'usage' } & Record<
    string,
    unknown
  >;
}

/** studio-http.md §4：SSE 的四种事件；`data:` 里的 JSON 自带 `type` 字段。 */
export interface TaskProgressEvent {
  readonly type: 'task.progress';
  readonly taskId: string;
  readonly phase: string;
  readonly done: number;
  readonly total: number;
}

export interface TaskDoneEvent {
  readonly type: 'task.done';
  readonly taskId: string;
  readonly ok: boolean;
  readonly artifacts?: readonly string[];
  readonly errorKind?: string;
}

export interface PreviewReadyEvent {
  readonly type: 'preview.ready';
  readonly buildId: string;
  readonly locales: readonly string[];
}

export interface FileChangedEvent {
  readonly type: 'file.changed';
  readonly path: string;
}

export type StudioEvent = TaskProgressEvent | TaskDoneEvent | PreviewReadyEvent | FileChangedEvent;

/** `.studio/session.json` 的形状（studio-http.md §1；git 忽略由 init 侧负责，本服务不碰 .gitignore）。 */
export interface SessionRecord {
  readonly token: string;
  readonly pid: number;
  readonly startedAt: string;
  readonly port: number;
}

export interface StudioServerOptions {
  /** 项目根：服务从这里启动；`.studio/session.json` 写在这里。 */
  readonly root: string;
  /** 监听端口；缺省 0（由内核选空闲端口，测试依赖这一点）。 */
  readonly port?: number;
  /** 进锁记录与 /api/health 的 `appVersion`；缺省取 `@psb/skill-cli` 的版本。 */
  readonly appVersion?: string;
  /** 内置模板根（`apps/site-runtime/templates`）；生产入口显式传，测试也显式传。 */
  readonly builtinTemplatesDir?: string;
  /** W16 S6 生产风格族根；不接受 review/quarantined 资产目录。 */
  readonly productionStyleFamilyRoots?: readonly string[];
  /**
   * 生产模式界面目录（Wave 7 S1）：有值时非 `/api/*` 的 GET 由本服务提供静态
   * 文件与 SPA 兜底；缺省（开发 / 测试）不提供静态面。
   */
  readonly uiDir?: string;
  /** 注入时钟/ULID：只为了测试可复现，生产用真实时钟。 */
  readonly now?: () => Date;
  readonly newId?: () => string;
  /**
   * 导入成功后是否后台补全完整派生档（性能批，默认开）。单测传 false 保确定性，
   * 补全行为由用例显式调 import.ts 的 completePublicVariants 验证。
   */
  readonly backgroundDerivation?: boolean;
}

export interface StudioServer {
  readonly token: string;
  readonly port: number;
  readonly url: string;
  readonly startedAt: string;
  close(): Promise<void>;
}
