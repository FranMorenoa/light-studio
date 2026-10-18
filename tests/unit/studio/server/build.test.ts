/**
 * POST /api/build + SSE（studio-http.md §3/§4：202 + taskId，进度走事件流）。
 *
 * 覆盖四条链：
 * 1. 构建成功：task.progress 阶段帧 → task.done ok:true（artifacts）→ preview.ready
 *    （buildId + locales）→ 预览路由拿到真实产物（只读静态）；
 * 2. 构建被锁：预置他人 `.lock`，task.done ok:false 带 errorKind: locked；
 * 3. 预览路由防逃逸：`%2e%2e` 解码后不落盘外路径，回 404；
 * 4. 构建不写 project.json / content（输入侧字节不变）。
 */

import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  apiBytes,
  freshDir,
  makePng,
  readBytes,
  SseReader,
  startServerOnTypical,
  stopServer,
  type StudioServer,
} from './helpers.js';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('build-sse');
  server = started.server;
  root = started.root;
  const opened = await api(started.server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('构建成功 → preview.ready → 预览路由', () => {
  it('202 起 task，SSE 报进度与完成，预览可读', async () => {
    const sse = await SseReader.open(server.url, server.token);
    try {
      const projectBytes = await readBytes(join(root, 'project.json'));
      const workBytes = await readBytes(
        join(root, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW002.md'),
      );

      const response = await api(server, 'POST', '/api/build', { body: {} });
      expect(response.status).toBe(202);
      const envelope = response.json() as { ok: boolean; value?: { taskId: string } };
      expect(envelope.ok).toBe(true);
      const taskId = envelope.value?.taskId ?? '';
      expect(typeof taskId).toBe('string');
      expect(taskId.length).toBeGreaterThan(0);

      const progress = await sse.next(
        (event) => event.type === 'task.progress' && event['taskId'] === taskId,
      );
      expect(typeof progress['phase']).toBe('string');

      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(true);
      const artifacts = done['artifacts'] as string[];
      expect(artifacts).toContain('dist/.preview/zh-CN');
      expect(artifacts).toContain('dist/.preview/en');

      const ready = await sse.next((event) => event.type === 'preview.ready');
      expect(typeof ready['buildId']).toBe('string');
      expect(ready['locales']).toEqual(['zh-CN', 'en']);

      // 输入侧字节不变：构建只写 dist
      expect(await readBytes(join(root, 'project.json'))).toEqual(projectBytes);
      expect(
        await readBytes(join(root, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW002.md')),
      ).toEqual(workBytes);

      // 预览路由：目录请求落 index.html；清单可读
      const index = await api(server, 'GET', '/api/preview/zh-CN/');
      expect(index.status).toBe(200);
      expect(index.contentType).toContain('text/html');
      expect(index.text).toContain('<');

      const manifest = await api(server, 'GET', '/api/preview/zh-CN/site-manifest.json');
      expect(manifest.status).toBe(200);
      expect(manifest.contentType).toContain('application/json');
      const manifestBody = manifest.json() as { buildId?: string };
      expect(manifestBody['buildId']).toBe(ready['buildId']);
    } finally {
      await sse.close();
    }
  });
});

describe('预览路由防逃逸（只读边界）', () => {
  it('locale 目录外的文件（编码的 ..）→ 404', async () => {
    await mkdir(join(root, 'dist', '.preview'), { recursive: true });
    await writeFile(join(root, 'dist', '.preview', 'secret.txt'), 'secret', 'utf8');
    const response = await api(server, 'GET', '/api/preview/zh-CN/%2e%2e/secret.txt');
    expect(response.status).toBe(404);
  });

  it('locale 段形状不合法 → 404', async () => {
    const response = await api(server, 'GET', '/api/preview/..%2findex.html');
    expect(response.status).toBe(404);
  });
});

describe('构建被锁 → task.done ok:false', () => {
  it('预置他人 .lock：任务结束带 errorKind: locked，且不产生产物', async () => {
    const lockFile = join(root, '.lock');
    await writeFile(
      lockFile,
      JSON.stringify({
        pid: 999_999,
        host: 'OTHER-HOST',
        startedAt: '2026-10-17T00:00:00.000Z',
        appVersion: '0.0.0-other',
        mode: 'process',
      }),
      'utf8',
    );
    const sse = await SseReader.open(server.url, server.token);
    try {
      const response = await api(server, 'POST', '/api/build', { body: {} });
      expect(response.status).toBe(202);
      const taskId = (response.json() as { value?: { taskId?: string } }).value?.taskId ?? '';

      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(false);
      expect(done['errorKind']).toBe('locked');
    } finally {
      await sse.close();
      await rm(lockFile, { force: true });
    }
  });
});

/**
 * S5 / D-094（assetFiles 接线）的端到端断言：导入的图经「发布 → 构建」后，要能在
 * **本次**构建的预览清单里按 assetId 查到派生档位，且产物文件真的可取。预览清单是
 * 异步构建产物，必须等 task.done / preview.ready 再读，不能拿上一轮旧产物（硬规则 7）。
 *
 * 两个口径说明（第 1 轮红测的结论，链路四段逐段核实过，产品侧没有断点）：
 * 1. manifest.assets 只收「引用闭包内」的图（build-output.md §3.2，冻结）：导入的单图
 *    作品要先用 /api/save 分配本语言地址（真实发布动作），compose 才会给它出详情页、
 *    把素材带进闭包（compose-site.ts:557-577）。导入即自动分配地址属产品取舍，待拍板，
 *    不在测试里替产品拍。
 * 2. 清单 files[].path 是 D-099 的产物路径 `assets/<sha12>-<w>.<format>`
 *    （compose-site.ts:94-96）；项目内路径 `assets/public/<sha256>/<w>.<ext>` 只在
 *    loadAssetFiles ↔ copyAssets 之间出现，不进清单。
 *
 * 独立起一个服务：上面的用例断言「构建不改输入侧字节」，这里要先导入（写输入侧），
 * 共用同一份项目根会互相污染。
 */
describe('导入 → 发布 → 构建 → manifest.assets[].files（S5 / D-094）', () => {
  let server: StudioServer;
  let root: string;
  let photosDir: string;

  interface PreviewManifest {
    buildId?: string;
    assets?: readonly {
      assetId: string;
      files: readonly { path: string; w: number; format: string; sha256: string }[];
    }[];
  }

  beforeAll(async () => {
    const started = await startServerOnTypical('build-import-assets');
    server = started.server;
    root = started.root;
    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect((opened.json() as { ok: boolean }).ok).toBe(true);
    photosDir = await freshDir('build-import-photos');
    await mkdir(photosDir, { recursive: true });
    // 8×8：低于最小固定档 480，planVariants 只出一档（原尺寸），webp + avif 共 2 个派生文件。
    await writeFile(join(photosDir, 'wired.png'), makePng(8, 8, 128));
  });

  afterAll(async () => {
    if (server !== undefined && root !== undefined) {
      await stopServer(server, root);
    }
  });

  it('导入的图经发布其单图作品后，本次清单按 assetId 带上 2 个 D-099 档位路径，产物可取', async () => {
    // 1) 走现有导入接口（createWorks: true，生成引用新素材的单图作品）。
    const apply = await api(server, 'POST', '/api/import/apply', {
      body: { directory: photosDir, files: [join(photosDir, 'wired.png')], createWorks: true },
    });
    expect(apply.status).toBe(200);
    const applyEnvelope = apply.json() as {
      ok: boolean;
      value?: {
        imported: readonly { assetId: string; sha256: string; workId: string | null }[];
      };
    };
    expect(applyEnvelope.ok).toBe(true);
    const entry = applyEnvelope.value?.imported[0];
    expect(entry, '导入应成功').toBeDefined();
    const assetId = entry?.assetId ?? '';
    const sha256 = entry?.sha256 ?? '';
    const workId = entry?.workId ?? '';
    expect(workId, '导入应建单图作品').not.toBe('');

    // 2) 发布该作品：给单图作品分配 zh-CN 地址，素材随之进入引用闭包。
    //    applyProjectPatch 是整对象合并（state.ts applyProjectPatch），地址表要先读现状、
    //    双语都带上，否则 en 的地址会被整个抹掉。
    const state = await api(server, 'GET', '/api/state');
    const addresses =
      (
        state.json() as {
          value?: { project?: { addresses?: Record<string, Record<string, string>> } };
        }
      ).value?.project?.addresses ?? {};
    const saved = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'project',
        id: 'project',
        patch: {
          addresses: {
            ...addresses,
            'zh-CN': { ...(addresses['zh-CN'] ?? {}), [workId]: 'wired-fresh' },
          },
        },
      },
    });
    expect(saved.status).toBe(200);
    expect((saved.json() as { ok: boolean }).ok).toBe(true);

    // 3) 构建 + SSE 等到本次的 task.done → preview.ready（拿本次 buildId）。
    const sse = await SseReader.open(server.url, server.token);
    try {
      const response = await api(server, 'POST', '/api/build', { body: {} });
      expect(response.status).toBe(202);
      const taskId = (response.json() as { value?: { taskId?: string } }).value?.taskId ?? '';
      expect(taskId.length).toBeGreaterThan(0);

      const done = await sse.next(
        (event) => event.type === 'task.done' && event['taskId'] === taskId,
      );
      expect(done['ok']).toBe(true);
      const ready = await sse.next((event) => event.type === 'preview.ready');
      const buildId = ready['buildId'];
      expect(typeof buildId).toBe('string');

      // 4) 用本次 buildId 的清单断言（buildId 不匹配 = 读到旧产物）。
      const manifest = await api(server, 'GET', '/api/preview/zh-CN/site-manifest.json');
      expect(manifest.status).toBe(200);
      const body = manifest.json() as PreviewManifest;
      expect(body['buildId']).toBe(buildId);

      const artifact = (body['assets'] ?? []).find((asset) => asset.assetId === assetId);
      expect(artifact, `manifest.assets 里应有新素材 ${assetId}`).toBeDefined();
      expect(artifact?.files, '新素材应有 webp + avif 两个档位').toHaveLength(2);
      const sha12 = sha256.slice(0, 12);
      for (const file of artifact?.files ?? []) {
        // D-099：清单里是产物路径 `assets/<sha12>-<w>.<format>`，与页面引用同一口径。
        expect(
          file.path.startsWith(`assets/${sha12}-`),
          `派生路径应以 assets/${sha12}- 开头，实际 ${file.path}`,
        ).toBe(true);
        // copyAssets 把项目内 `assets/public/<sha256>/<w>.<format>` 搬到产物路径。预览路由的
        // content-type 按扩展名取值、看不出字节对错，所以对响应体算 sha256 与清单比对：
        // files[].sha256 是 loadAssetFiles 逐文件读源算的（project.ts），同宽 webp/avif 错拷
        // 会在这里现形。
        const served = await apiBytes(server, `/api/preview/zh-CN/${file.path}`);
        expect(served.status, `产物应可取：${file.path}`).toBe(200);
        const digest = createHash('sha256').update(served.bytes).digest('hex');
        expect(digest, `产物字节应与清单 sha256 一致：${file.path}`).toBe(file.sha256);
        expect(served.contentType, `产物 content-type：${file.path}`).toContain(
          `image/${file.format}`,
        );
      }
    } finally {
      await sse.close();
    }
  });
});
