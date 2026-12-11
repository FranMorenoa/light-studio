/**
 * Studio 服务测试的公共脚手架。
 *
 * 三条约定与 `tests/unit/skill-cli/helpers.ts` 一致：
 * 1. 一切都落在 `tests/.tmp/studio-server/**`（仓库根 `.gitignore` 已忽略），绝不动真实目录；
 * 2. 时钟与 id 注入，测试里不出现「现在几点」；
 * 3. 走真实 HTTP（`listen(0)` 随机端口 + 全局 fetch），断言的是 studio-http.md 的契约，
 *    不是服务内部函数。
 */

import { execFileSync } from 'node:child_process';
import { cp, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { afterAll } from 'vitest';

import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';
import { createV2Site } from '../../skill-cli/helpers.js';
import { makeOutsideRepoDir } from '../../../support/scene.js';

export type { StudioServer };

export const REPO_ROOT = process.cwd();
export const TYPICAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
export const BUILTIN_TEMPLATES = join(REPO_ROOT, 'tests', 'fixtures', 'legacy-test-templates');
export const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp', 'studio-server');

/** 固定时钟：`savedAt` / `startedAt` 只验 ISO 形状与确定性，不依赖真实时间。 */
export const FIXED_NOW = new Date('2026-10-18T00:00:00.000Z');

/** `freshDir` 建过的仓外目录；用例自己的 afterEach 没删干净的，由文件级钩子兜底。 */
const freshDirs = new Set<string>();

afterAll(async () => {
  for (const dir of [...freshDirs]) {
    try {
      await rm(dir, { recursive: true, force: true });
    } catch {
      // 句柄未释放：仓外唯一根，下一轮不会复用；本轮不把清理失败变成测试失败。
    }
    freshDirs.delete(dir);
  }
});

/**
 * 每个用例一个干净目录。
 *
 * r111：从固定 `tests/.tmp/studio-server/<name>` 改为系统临时目录下的唯一根
 * （`psb-tests/studio-server-<name>-*`）。import-* 的固定名会让两套测试互相
 * 删除（S3 的 EBUSY/cwd 失败）；唯一根同时避免清理抢跑时 Git 向上发现父仓。
 */
export async function freshDir(name: string): Promise<string> {
  const dir = await makeOutsideRepoDir(`studio-server-${name}`);
  freshDirs.add(dir);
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
  options: { readonly productionStyleFamilyRoots?: readonly string[] } = {},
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
    ...(options.productionStyleFamilyRoots === undefined
      ? {}
      : { productionStyleFamilyRoots: options.productionStyleFamilyRoots }),
    // 性能批：后台派生补全在路由层 fire-and-forget，单测关掉保确定性
    //（补全行为由用例显式调 import.ts 的 completePublicVariants 验证）。
    backgroundDerivation: false,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
  });
  return { server, root };
}

/**
 * v2 板块站启动服务（ADR-0085 导出批）：`createV2Site`（最小合法 v2，与 skill-cli
 * 侧同源形状）+ 可选 Git 仓库 + 真实 `createStudioServer`。注入口径与
 * `startServerOnTypical` 一致。
 */
export async function startServerOnV2Site(
  name: string,
  options: {
    readonly git?: boolean;
    readonly productionStyleFamilyRoots?: readonly string[];
  } = {},
): Promise<{ server: StudioServer; root: string }> {
  // createV2Site 落在 skill-cli 的 tmp 根下；studio 断言只针对返回的 root，位置无关。
  const root = await createV2Site(`studio-${name}`);
  if (options.git === true) {
    initGitRepo(root);
  }
  let counter = 0;
  const server = await createStudioServer({
    root,
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    ...(options.productionStyleFamilyRoots === undefined
      ? {}
      : { productionStyleFamilyRoots: options.productionStyleFamilyRoots }),
    backgroundDerivation: false,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9DT${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
  });
  return { server, root };
}

/**
 * 给临时项目初始化一个真实 Git 仓库（导入自动记录需要 HEAD 与本地身份）。
 * 只用于测试目录；不碰真实项目，也不依赖执行者的全局 Git 配置。
 */
export function initGitRepo(root: string): void {
  const run = (args: readonly string[]): string =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  run(['init', '-q']);
  run(['config', 'user.name', 'psb-test']);
  run(['config', 'user.email', 'psb-test@example.invalid']);
  run(['add', '-A']);
  run(['commit', '-q', '-m', 'init']);
}

/** 读 HEAD 或某提交里的文件内容（验收「同版本可解析」用）。 */
export function gitShow(root: string, spec: string): string {
  return execFileSync('git', ['show', spec], { cwd: root, encoding: 'utf8' });
}

export function gitHead(root: string): string {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
}

/** 某路径的提交数（断言失败/重复导入不产生历史用）。 */
export function gitCommitCount(root: string, path?: string): number {
  const args = ['rev-list', '--count', 'HEAD', ...(path === undefined ? [] : ['--', path])];
  return Number(execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim());
}

/** 某提交实际改动的路径（排序；断言自动记录不夹带其他文件用）。 */
export function gitChangedPaths(root: string, spec = 'HEAD'): string[] {
  const out = execFileSync('git', ['show', '--name-only', '--format=', spec], {
    cwd: root,
    encoding: 'utf8',
  });
  return out
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .sort();
}

/** 当前暂存区路径（排序；断言隔离提交不回显用户暂存用）。 */
export function gitStagedPaths(root: string): string[] {
  const out = execFileSync('git', ['diff', '--cached', '--name-only'], {
    cwd: root,
    encoding: 'utf8',
  });
  return out
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .sort();
}

export async function stopServer(server: StudioServer, root: string): Promise<void> {
  await server.close();
  // Windows 收尾清场（性能批 2026-10-26，根因与定案见 w11 手记 §10/§13——sharp
  // 句柄滞留已修，这里是防御层）：
  // 1. sharp/杀软对刚写完的派生图会滞留句柄——800px 导入样张的 480.webp 稳定
  //    EBUSY（8px 小图无此象）；
  // 2. 给 rm 配 maxRetries/retryDelay 在这个状态下**不再返回**（30s/120s 钩子
  //    超时复现三轮；不带重试的逐条 unlink 是快速 EBUSY）——所以这里不重试。
  // 处置：删不掉就放弃——tests/.tmp 是一次性目录，进程退出后句柄自释，下轮
  // freshDir 的 rm 会成功；收尾清场是锦上添花，不该把绿灯拖成超时/红。
  try {
    await rm(root, { recursive: true, force: true });
  } catch {
    // 留给下一轮 freshDir。
  }
}

export interface ApiResponse {
  readonly status: number;
  readonly contentType: string;
  readonly text: string;
  json(): unknown;
}

/** 二进制响应（断言「产物字节」用）：`api()` 的 text 会按 utf8 解码，字节早变了。 */
export interface ApiBinaryResponse {
  readonly status: number;
  readonly contentType: string;
  readonly bytes: Buffer;
}

/** 服务上发起一个 GET 并按原始字节读回（预览产物与清单 sha256 比对用）。 */
export async function apiBytes(server: StudioServer, path: string): Promise<ApiBinaryResponse> {
  const response = await fetch(`${server.url}${path}`, {
    headers: { 'x-psb-token': server.token },
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    status: response.status,
    contentType: response.headers.get('content-type') ?? '',
    bytes,
  };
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

// —— 手写的最小 PNG（8 位灰度）：zlib + CRC32，不引第三方 ——

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(bytes: Buffer): number {
  let c = 0xffffffff;
  for (const byte of bytes) {
    const entry = CRC_TABLE[(c ^ byte) & 0xff] ?? 0;
    c = entry ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

/**
 * 造一张 sharp 真的能解码的最小灰度 PNG：每行开头一个 filter 字节（0 = None），
 * 其余是像素；fill 不能连 filter 一起填，否则 libpng 报 invalid filter type，
 * 而 sharp 只在真正解码时才拒绝（scan 阶段读元数据不报错）。
 */
export function makePng(width: number, height: number, fill: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // color type：灰度
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const start = y * (width + 1);
    raw[start] = 0;
    raw.fill(fill, start + 1, start + 1 + width);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
