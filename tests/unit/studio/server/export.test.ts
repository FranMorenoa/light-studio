/**
 * POST /api/export（studio-http.md §3，ADR-0050 / D-189；v2 放行 ADR-0085 / D-240）
 * ——同步直回的 endpoint 级验收：
 * 1. v2 站 + 仅预览构建（Studio 恒 preview:true → 只有 dist/.preview）→
 *    `dist-missing`：预览缓存不冒充正式导出的真实链路证据；
 * 2. 带参数的 body → usage（本路由不接受任何参数，与 /api/publish 同款纪律）；
 * 3. v2 站 + 正式 dist（手摆，manifest 指纹由 `loadBlockSource`+`computeSourceFingerprints`
 *    与产品同实现算出，toolVersion = PSB_VERSION 与服务注入同源）→ 成功载荷
 *    `{ out, files, bytes }`：out 是绝对路径、落在 <root>/exports/，zip 只含正式
 *    语言目录；成功后 `.gitignore` 幂等补 `exports/` 行；
 * 4. 同一 stamp 重名 → 加 `-2` 序号，第一份字节原样（body 省略变体）。
 *
 * 服务的时钟注入是 helpers.ts 的 FIXED_NOW（恒定），两次导出必然撞同一个
 * `site-<stamp>.zip` 名字——重名序号的判定不依赖真实时钟的秒界。
 */

import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PSB_VERSION } from '../../../../packages/skill-cli/src/deps.js';
import { writeFormalDist, V2_LOCALE } from '../../skill-cli/helpers.js';
import {
  api,
  readBytes,
  SseReader,
  startServerOnV2Site,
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
  readonly state?: { readonly found?: number; readonly supported?: number };
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg: string; readonly expected: string; readonly received: string };
  readonly value?: { readonly out?: string; readonly files?: number; readonly bytes?: number };
}

beforeAll(async () => {
  const started = await startServerOnV2Site('export-api-v2');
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

/** v2 站手摆正式 dist：指纹走 writeFormalDist（planBlockLocale 账本口径，
 * toolVersion 与服务注入的 runExport 同源）。 */
async function seedFormalDist(target: string): Promise<void> {
  await writeFormalDist(target, PSB_VERSION);
}

/** 正式 dist 的期望导出条目数：按清单自证动态计算（pages/resources/assets 声明条目
 * + site-manifest.json 自身 + writeFormalDist 摆的清单外杂散 index.html）。夹具改为
 * 按清单落盘后正式条目从 2 变多，硬编码 2 会随清单内容漂移（closure-1 收口复验修补）。 */
function expectedExportFileCount(target: string, locale: string): number {
  const manifest = JSON.parse(
    readFileSync(join(target, 'dist', locale, 'site-manifest.json'), 'utf8'),
  ) as {
    pages: { path: string }[];
    resources: { path: string }[];
    assets: { files: { path: string }[] }[];
  };
  return (
    manifest.pages.length +
    manifest.resources.length +
    manifest.assets.reduce((sum, asset) => sum + asset.files.length, 0) +
    4
  );
}

describe('POST /api/export 失败映射与参数纪律', () => {
  it('v1 站（typical）→ version 拒绝（found 1 supported 2）；拒绝后 exports/ 空目录被清理（ADR-0085）', async () => {
    const fresh = await startServerOnTypical('export-v1-reject');
    try {
      const opened = await api(fresh.server, 'POST', '/api/open', {
        body: { root: fresh.root },
      });
      expect((opened.json() as { ok: boolean }).ok).toBe(true);
      const response = await api(fresh.server, 'POST', '/api/export', { body: {} });
      expect(response.status).toBe(200);
      const body = response.json() as Envelope;
      expect(body.ok).toBe(false);
      expect(body.errorKind).toBe('version');
      expect(body.state).toMatchObject({ found: 1, supported: 2 });
      // v1 拒绝不落任何 zip，且本次创建的空 exports/ 已被清理（目录不存在）。
      expect(existsSync(join(fresh.root, 'exports'))).toBe(false);
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });

  it('v2 站 + 仅预览构建 → dist-missing（只有 dist/.preview，预览缓存不冒充正式导出）', async () => {
    // Studio 恒为预览构建（startBuild preview:true → dist/.preview/zh）。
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
    expect(existsSync(join(root, 'dist', '.preview', V2_LOCALE))).toBe(true);

    const response = await api(server, 'POST', '/api/export', { body: {} });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('precondition');
    expect(body.precondition?.reason).toBe('dist-missing');
    expect(body.precondition?.path).toBe('dist');
    // 失败不落任何 zip，且空 exports/ 被清理（v2 站此前无既有产物）。
    expect(existsSync(join(root, 'exports'))).toBe(false);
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

describe('POST /api/export 成功（v2 站 + 正式产物）', () => {
  it('正式 dist → 导出成功：exports/ 自动创建，载荷 { out, files, bytes } 与盘上事实一致，.gitignore 补 exports/ 行', async () => {
    await seedFormalDist(root);
    // typical/v2 夹具都没有 exports/：这次请求就是它的创建时刻。
    expect(existsSync(join(root, 'exports'))).toBe(false);
    const response = await api(server, 'POST', '/api/export', { body: {} });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(true);

    const value = body.value ?? {};
    expect(Object.keys(value).sort()).toEqual(['bytes', 'files', 'out']);
    const out = value.out ?? '';
    // --out 必须是绝对路径：runExport 对相对路径按 cwd 解析（commands/export.ts）。
    expect(isAbsolute(out)).toBe(true);
    expect(dirname(out)).toBe(join(root, 'exports'));
    expect(basename(out)).toMatch(/^site-\d{8}-\d{6}\.zip$/u); // 本地时间戳；首次导出无序号
    expect(existsSync(out)).toBe(true);
    // 只打包正式语言目录：条目数按清单自证动态计算（pages/resources/assets 声明条目
    // + manifest 自身 + 清单外杂散 index.html）。
    expect(value.files).toBe(expectedExportFileCount(root, V2_LOCALE));
    // bytes 就是 zip 在盘上的字节数。
    const onDisk = await readFile(out);
    expect(value.bytes).toBe(onDisk.byteLength);
    firstExportOut = out;

    // ADR-0085：成功后幂等补 `.gitignore` 的 exports/ 行（夹具原本没有该文件）。
    const gitignore = await readFile(join(root, '.gitignore'), 'utf8');
    const lines = gitignore.split(/\r?\n/u).filter((line) => line.trim() !== '');
    expect(lines).toEqual(['exports/']);
  });

  it('同一 stamp 重名 → 加 -2 序号，第一份字节原样；重复导出 .gitignore 幂等仍一行（body 省略变体）', async () => {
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

    // 幂等：第二次导出后 .gitignore 仍恰一行 exports/（不重复追加）。
    const gitignore = await readFile(join(root, '.gitignore'), 'utf8');
    expect(gitignore.split(/\r?\n/u).filter((line) => line.trim() === 'exports/')).toHaveLength(1);
  });
});
