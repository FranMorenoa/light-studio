/**
 * Studio 服务测试的公共脚手架。
 *
 * 三条约定与 `tests/unit/skill-cli/helpers.ts` 一致：
 * 1. 一切都落在 `tests/.tmp/studio-server/**`（仓库根 `.gitignore` 已忽略），绝不动真实目录；
 * 2. 时钟与 id 注入，测试里不出现「现在几点」；
 * 3. 走真实 HTTP（`listen(0)` 随机端口 + 全局 fetch），断言的是 studio-http.md 的契约，
 *    不是服务内部函数。
 */

import { cp, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';

import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';

export type { StudioServer };

export const REPO_ROOT = process.cwd();
export const TYPICAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
export const BUILTIN_TEMPLATES = join(REPO_ROOT, 'apps', 'site-runtime', 'templates');
export const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp', 'studio-server');

/** 固定时钟：`savedAt` / `startedAt` 只验 ISO 形状与确定性，不依赖真实时间。 */
export const FIXED_NOW = new Date('2026-10-18T00:00:00.000Z');

/** 每个用例一个干净目录。 */
export async function freshDir(name: string): Promise<string> {
  const dir = join(TMP_ROOT, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  return dir;
}

/**
 * 复制 `tests/fixtures/typical` 到临时目录并启动服务。
 *
 * 逐项复制而不是 `cp(fixture, dir)`：目标已存在时 fs.cp 会把源目录本身放进去，
 * 项目根就多出一层、被判成 not-a-project（skill-cli 的 helpers.ts 同款教训）。
 */
export async function startServerOnTypical(
  name: string,
): Promise<{ server: StudioServer; root: string }> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  let counter = 0;
  const server = await createStudioServer({
    root,
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
  });
  return { server, root };
}

export async function stopServer(server: StudioServer, root: string): Promise<void> {
  await server.close();
  await rm(root, { recursive: true, force: true });
}

export interface ApiResponse {
  readonly status: number;
  readonly contentType: string;
  readonly text: string;
  json(): unknown;
}

/** 服务上发起一个请求；`token: null` 表示故意不带 token。 */
export async function api(
  server: StudioServer,
  method: 'GET' | 'POST',
  path: string,
  options: {
    readonly token?: string | null;
    readonly body?: unknown;
    readonly headers?: Readonly<Record<string, string>>;
  } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token !== null) {
    headers['x-psb-token'] = options.token ?? server.token;
  }
  let bodyText: string | undefined;
  if (options.body !== undefined) {
    bodyText = JSON.stringify(options.body);
    headers['content-type'] = headers['content-type'] ?? 'application/json';
  }
  const response = await fetch(`${server.url}${path}`, {
    method,
    headers,
    ...(bodyText === undefined ? {} : { body: bodyText }),
  });
  const text = await response.text();
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    text,
    json: () => JSON.parse(text) as unknown,
  };
}

export interface SseEvent {
  readonly type: string;
  readonly [key: string]: unknown;
}

interface Waiter {
  readonly accept: (event: SseEvent) => boolean;
  readonly resolve: (event: SseEvent) => void;
  readonly timer: NodeJS.Timeout;
}

/**
 * SSE 订阅的最小客户端：`fetch` 流 + 逐帧解析（`event:`/`data:` 按 `\n\n` 分帧）。
 *
 * 界面以后也要这么连（EventSource 带不了 `x-psb-token`）；这里同时是在验证
 * 「token 放 header 的 SSE 连接真的可行」。
 */
export class SseReader {
  private readonly buffered: SseEvent[] = [];
  private readonly waiters: Waiter[] = [];
  private trailing = '';
  private failure: string | null = null;
  private stopped = false;

  private constructor(private readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  static async open(url: string, token: string): Promise<SseReader> {
    const response = await fetch(`${url}/api/events`, { headers: { 'x-psb-token': token } });
    if (response.status !== 200 || response.body === null) {
      throw new Error(`SSE 连接失败：status ${String(response.status)}`);
    }
    const reader = response.body.getReader();
    const session = new SseReader(reader);
    void session.pump();
    return session;
  }

  private async pump(): Promise<void> {
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const chunk = await this.reader.read();
        if (chunk.done) {
          break;
        }
        this.trailing += decoder.decode(chunk.value, { stream: true });
        for (;;) {
          const boundary = this.trailing.indexOf('\n\n');
          if (boundary < 0) {
            break;
          }
          const frame = this.trailing.slice(0, boundary);
          this.trailing = this.trailing.slice(boundary + 2);
          this.consume(frame);
        }
      }
    } catch (error) {
      this.failure = error instanceof Error ? error.message : String(error);
    }
    this.stopped = true;
  }

  private consume(frame: string): void {
    const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
    if (dataLine === undefined) {
      return; // `retry:` / `: ping` 心跳帧
    }
    try {
      this.dispatch(JSON.parse(dataLine.slice('data: '.length)) as SseEvent);
    } catch {
      // 非 JSON 的 data 帧不进队列
    }
  }

  private dispatch(event: SseEvent): void {
    const index = this.waiters.findIndex((waiter) => waiter.accept(event));
    if (index >= 0) {
      const waiter = this.waiters[index];
      if (waiter !== undefined) {
        this.waiters.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(event);
      }
      return;
    }
    this.buffered.push(event);
  }

  /** 等下一条满足条件的事件（已到的缓存也认）；超时按失败结束。 */
  async next(accept: (event: SseEvent) => boolean, timeoutMs = 120_000): Promise<SseEvent> {
    const cached = this.buffered.findIndex(accept);
    if (cached >= 0) {
      const event = this.buffered[cached];
      if (event !== undefined) {
        this.buffered.splice(cached, 1);
        return event;
      }
    }
    if (this.stopped && this.failure !== null) {
      throw new Error(`SSE 流中断：${this.failure}`);
    }
    return new Promise<SseEvent>((resolve, reject) => {
      const waiter: Waiter = {
        accept,
        resolve: (event) => {
          clearTimeout(waiter.timer);
          resolve(event);
        },
        timer: setTimeout(() => {
          const index = this.waiters.indexOf(waiter);
          if (index >= 0) {
            this.waiters.splice(index, 1);
          }
          reject(new Error('等待 SSE 事件超时'));
        }, timeoutMs),
      };
      waiter.timer.unref();
      this.waiters.push(waiter);
    });
  }

  /** 已缓存未消费的事件（做「某事件不该出现」的反向断言用）。 */
  events(): readonly SseEvent[] {
    return this.buffered;
  }

  /** 关闭订阅（取消底层流即可，服务端会自己摘除连接）。 */
  async close(): Promise<void> {
    this.stopped = true;
    try {
      await this.reader.cancel();
    } catch {
      // 服务端先断开时的竞态，忽略
    }
  }
}

/** 读一个文件的原始字节（断言「字节不变」用）。 */
export async function readBytes(file: string): Promise<Buffer> {
  return readFile(file);
}
