/**
 * SSE 事件总线与构建任务队列（studio-http.md §4、ARCHITECTURE.md §11.3）。
 *
 * EventHub：所有 `/api/events` 连接都在这里登记，事件一条不落广播出去；断开的
 * 连接由 `close` 事件自己摘除。心跳用注释行（`: ping`）——它是 SSE 里「连接还活着」
 * 的标准写法，客户端收不到任何事件字段。
 *
 * TaskRunner：重活不占请求线程。`POST /api/build` 只发一个 taskId（202）就返回，
 * 真正的构建在提交后排着队跑；同一时刻最多一个构建（不排队、不抢占，与 `.lock`
 * 的 G2-12 口径一致），后来的请求直接拿到 `locked`。
 */

import type { ServerResponse } from 'node:http';

import type { StudioEvent } from './types.js';

const HEARTBEAT_MS = 15_000;

export class EventHub {
  private readonly clients = new Set<ServerResponse>();
  private heartbeat: NodeJS.Timeout | null = null;

  /** 当前连接数（测试用来等订阅生效）。 */
  get size(): number {
    return this.clients.size;
  }

  /** 响应头已由路由写好；这里只登记并挂断开清理。 */
  add(res: ServerResponse): void {
    res.on('error', () => {
      this.remove(res);
    });
    res.on('close', () => {
      this.remove(res);
    });
    this.clients.add(res);
    if (this.heartbeat === null) {
      this.heartbeat = setInterval(() => this.ping(), HEARTBEAT_MS);
      this.heartbeat.unref();
    }
  }

  broadcast(event: StudioEvent): void {
    const frame = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of [...this.clients]) {
      try {
        res.write(frame);
      } catch {
        this.remove(res);
      }
    }
  }

  /** 关服务时用：断开所有订阅者并停掉心跳。 */
  closeAll(): void {
    if (this.heartbeat !== null) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    for (const res of [...this.clients]) {
      res.destroy();
    }
    this.clients.clear();
  }

  private ping(): void {
    for (const res of [...this.clients]) {
      try {
        res.write(': ping\n\n');
      } catch {
        this.remove(res);
      }
    }
  }

  private remove(res: ServerResponse): void {
    this.clients.delete(res);
    if (this.heartbeat !== null && this.clients.size === 0) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
  }
}

/** 构建任务的执行结果：成功带 buildId / 语言 / 产物目录；失败只带 errorKind。 */
export type BuildExecution =
  | {
      readonly ok: true;
      readonly buildId: string;
      readonly locales: readonly string[];
      readonly artifacts: readonly string[];
    }
  | { readonly ok: false; readonly errorKind: string };

export class TaskRunner {
  private busy = false;

  constructor(private readonly hub: EventHub) {}

  get isBusy(): boolean {
    return this.busy;
  }

  /**
   * 提交一个构建任务。忙时返回 `false`（调用方回 `locked`），否则立刻返回并后台执行。
   *
   * 进度是**阶段性**的（studio-http.md §4）：排队 → 前置检查 → 写完 → 结束。
   * 更细的逐语言进度需要 `runBuild` 暴露进度钩子，当前没有——不编造进度。
   */
  submit(taskId: string, total: number, execute: () => Promise<BuildExecution>): boolean {
    if (this.busy) {
      return false;
    }
    this.busy = true;
    this.hub.broadcast({ type: 'task.progress', taskId, phase: 'queued', done: 0, total });
    void (async () => {
      try {
        this.hub.broadcast({ type: 'task.progress', taskId, phase: 'precheck', done: 0, total });
        const outcome = await execute();
        if (outcome.ok) {
          this.hub.broadcast({
            type: 'task.progress',
            taskId,
            phase: 'write',
            done: total,
            total,
          });
          this.hub.broadcast({
            type: 'task.done',
            taskId,
            ok: true,
            artifacts: [...outcome.artifacts],
          });
          this.hub.broadcast({
            type: 'preview.ready',
            buildId: outcome.buildId,
            locales: [...outcome.locales],
          });
        } else {
          this.hub.broadcast({
            type: 'task.done',
            taskId,
            ok: false,
            errorKind: outcome.errorKind,
          });
        }
      } catch {
        // execute 里不该抛（runBuild 自己返回值化失败）；抛了就是程序 bug（§3.4 internal）。
        this.hub.broadcast({ type: 'task.done', taskId, ok: false, errorKind: 'internal' });
      } finally {
        this.busy = false;
      }
    })();
    return true;
  }
}
