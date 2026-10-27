/**
 * POST /api/export（studio-http.md §3，ADR-0050 / D-189）——同步直回的 endpoint 级验收：
 * 1. dist/ 缺失 → precondition / dist-missing（reason 与 skill-cli 同源，零加工透传）；
 * 2. 带参数的 body → usage（本路由不接受任何参数，与 /api/publish 同款纪律）；
 * 3. 成功载荷 { out, files, bytes }：out 是绝对路径、落在 <root>/exports/，
 *    exports/ 目录由本次请求自动创建（typical 夹具没有它）；
 * 4. 同一 stamp 重名 → 加 `-2` 序号，第一份字节原样（绝不覆盖）；顺带覆盖 body 省略变体。
 *
 * 服务的时钟注入是 helpers.ts 的 FIXED_NOW（恒定），两次导出必然撞同一个
 * `site-<stamp>.zip` 名字——重名序号的判定不依赖真实时钟的秒界。
 */

import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  readBytes,
  SseReader,
  startServerOnTypical,
  stopServer,
  type StudioServer,
} from './helpers.js';

let server: StudioServer;
let root: string;
/** 第一个成功用例留下的导出路径（重名用例在它旁边落 `-2` 并比对字节）。 */
let firstExportOut = '';

interface Envelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg: string; readonly expected: string; readonly received: string };
  readonly value?: { readonly out?: string; readonly files?: number; readonly bytes?: number };
}

beforeAll(async () => {
  const started = await startServerOnTypical('export-api');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('POST /api/export 失败映射与参数纪律', () => {
  it('dist/ 缺失 → precondition / dist-missing（reason 与 skill-cli 一致）', async () => {
    const fresh = await startServerOnTypical('export-dist-missing');
    try {
      const opened = await api(fresh.server, 'POST', '/api/open', {
        body: { root: fresh.root },
      });
      expect((opened.json() as { ok: boolean }).ok).toBe(true);
      const response = await api(fresh.server, 'POST', '/api/export', { body: {} });
      expect(response.status).toBe(200);
      const body = response.json() as Envelope;
      expect(body.ok).toBe(false);
      expect(body.errorKind).toBe('precondition');
      expect(body.precondition?.reason).toBe('dist-missing');
      // 与 skill-cli 的 preconditionError('dist-missing', 'dist') 对齐（commands/export.ts:50）。
      expect(body.precondition?.path).toBe('dist');
      // 失败不落任何 zip：exports/ 里保持空。
      expect(await readdir(join(fresh.root, 'exports'))).toEqual([]);
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });

  it('带参数的 body → usage（本路由不接受任何参数，不留假开关）', async () => {
    const response = await api(server, 'POST', '/api/export', {
      body: { out: 'C:/elsewhere/site.zip' },
    });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('usage');
  });
});

describe('POST /api/export 成功（先经 /api/build 产出 dist/）', () => {
  it('构建 → 导出：exports/ 自动创建，载荷 { out, files, bytes } 与盘上事实一致', async () => {
    // 先构建（Studio 恒为预览构建，写 dist/.preview/）：没有 dist/ 本用例无从谈起。
    const sse = await SseReader.open(server.url, server.token);
    try {
      const build = await api(server, 'POST', '/api/build', { body: {} });
      expect(build.status).toBe(202);
      const taskId = (build.json() as { value?: { taskId?: string } }).value?.taskId ?? '';
      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(true);
    } finally {
      await sse.close();
    }

    // typical 夹具没有 exports/：这次请求就是它的创建时刻。
    expect(existsSync(join(root, 'exports'))).toBe(false);
    const response = await api(server, 'POST', '/api/export', { body: {} });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(true);

    const value = body.value ?? {};
    expect(Object.keys(value).sort()).toEqual(['bytes', 'files', 'out']);
    const out = value.out ?? '';
    // --out 必须是绝对路径：runExport 对相对路径按 cwd 解析（commands/export.ts:56-58）。
    expect(isAbsolute(out)).toBe(true);
    expect(dirname(out)).toBe(join(root, 'exports'));
    expect(basename(out)).toMatch(/^site-\d{8}-\d{6}\.zip$/u); // 本地时间戳；首次导出无序号
    expect(existsSync(out)).toBe(true);
    expect(value.files ?? 0).toBeGreaterThan(0);
    // bytes 就是 zip 在盘上的字节数。
    const onDisk = await readFile(out);
    expect(value.bytes).toBe(onDisk.byteLength);
    firstExportOut = out;
  });

  it('同一 stamp 重名 → 加 -2 序号，第一份字节原样（body 省略变体）', async () => {
    expect(firstExportOut).not.toBe('');
    const before = await readBytes(firstExportOut);
    // body 省略的变体也在本用例覆盖（契约行「body 可省略」）。
    const bare = await fetch(`${server.url}/api/export`, {
      method: 'POST',
      headers: { 'x-psb-token': server.token, 'content-type': 'application/json' },
    });
    expect(bare.status).toBe(200);
    const body = (await bare.json()) as Envelope;
    expect(body.ok).toBe(true);
    const out = body.value?.out ?? '';
    // FIXED_NOW 恒定 → 时间戳与第一份相同 → 自动加 -2，绝不覆盖。
    expect(basename(out)).toMatch(/^site-\d{8}-\d{6}-2\.zip$/u);
    expect(existsSync(out)).toBe(true);
    expect(await readBytes(firstExportOut)).toEqual(before);
  });
});
