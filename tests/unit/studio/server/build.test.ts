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
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { AssetSchema, WorkSchema } from '../../../../packages/core-schema/src/index.js';
import {
  planVariants,
  readImageMeta,
  renderVariants,
  sha256File,
} from '../../../../packages/media/src/index.js';
import {
  assetsIndexFilePath,
  canonicalJson,
  originalsDirPath,
  publicDirPath,
  withProjectLock,
  worksDirPath,
  writeFrontMatter,
  writeProjectLocked,
  writeTextAtomic,
} from '../../../../packages/project-io/src/index.js';
import { createUlid } from '../../../../packages/skill-cli/src/index.js';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { readProject } from '../../../../packages/project-io/src/index.js';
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

  /**
   * 夹具准备：按导入算法的真实产物形状直接落一套「已导入素材 + 单图作品」。
   * W16 S7 P3（ADR-0078 / D-227）起 v1 项目的 `POST /api/import/apply` 一律版本
   * 拒写（真实 v2 也被默认锁用途拦在锁层），HTTP 导入不再可达；本用例主体是
   * 构建清单的 D-094 行为，导入只是前置数据——沿用本文件「政策关闭的路径改
   * 直写器做夹具准备」的先例（下方地址写入同款），逐字节复刻导入产物：
   * originals 原件、public 派生档、assets.json 追加、单图作品 .md。全部走真实
   * 产品写入器（writeTextAtomic / renderVariants）并在产品锁内执行。
   */
  async function seedImportedAsset(
    projectRoot: string,
    sourcePath: string,
  ): Promise<{ assetId: string; sha256: string; workId: string }> {
    const sha256 = await sha256File(sourcePath);
    const extension = '.png';
    const meta = await readImageMeta(sourcePath);
    const assetId = createUlid();
    const workId = createUlid();
    const importedAt = new Date('2026-11-10T00:00:00.000Z').toISOString();
    const assetsFile = assetsIndexFilePath(projectRoot);
    const seeded = await withProjectLock(projectRoot, { appVersion: '0.0.0-test' }, async () => {
      // 原件：assets/originals/<sha256>.<ext>（导入用临时名 + rename；夹具直接复制同字节）。
      await mkdir(originalsDirPath(projectRoot), { recursive: true });
      await copyFile(sourcePath, join(originalsDirPath(projectRoot), `${sha256}${extension}`));
      // 派生档：8×8 只有一档（原宽），webp + avif 共 2 个文件——与导入期产物一致。
      await renderVariants(
        {
          absPath: sourcePath,
          sha256,
          outDir: join(publicDirPath(projectRoot), sha256),
          naming: 'public',
        },
        planVariants(meta),
      );
      // assets.json 追加一条（与 import.ts 同形状，过 AssetSchema）。
      const current = JSON.parse(await readFile(assetsFile, 'utf8')) as unknown[];
      const asset = {
        id: assetId,
        sha256,
        bytes: (await stat(sourcePath)).size,
        mime: 'image/png',
        width: meta.width,
        height: meta.height,
        originalPath: `assets/originals/${sha256}${extension}`,
        importedAt,
        title: 'wired',
        text: {},
        exif: null,
        params: [],
      };
      const parsed = AssetSchema.safeParse(asset);
      expect(parsed.success, '夹具素材应过 AssetSchema').toBe(true);
      current.push(parsed.data);
      await writeTextAtomic(assetsFile, canonicalJson(current));
      // 单图作品：content/works/<ulid>.md（与 import.ts createSingleWorks 同形状）。
      const work = {
        id: workId,
        kind: 'single',
        title: 'wired',
        text: {},
        customFields: [],
        createdAt: importedAt,
        assetId,
      } as const;
      const workParsed = WorkSchema.safeParse(work);
      expect(workParsed.success, '夹具作品应过 WorkSchema').toBe(true);
      await mkdir(worksDirPath(projectRoot), { recursive: true });
      await writeTextAtomic(
        join(worksDirPath(projectRoot), `${workId}.md`),
        writeFrontMatter(workParsed.data, ''),
      );
    });
    expect(seeded.ok, '夹具种子写入应成功').toBe(true);
    return { assetId, sha256, workId };
  }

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
    // 1) 夹具准备：按导入产物形状直写素材与单图作品（HTTP 导入在 v1 已被版本门
    //    关闭、真实 v2 被默认锁用途拦截——见 seedImportedAsset 注释）。
    const seeded = await seedImportedAsset(root, join(photosDir, 'wired.png'));
    const assetId = seeded.assetId;
    const sha256 = seeded.sha256;
    const workId = seeded.workId;
    expect(workId, '夹具应带单图作品').not.toBe('');

    // 2) 发布该作品：给单图作品分配 zh-CN 地址，素材随之进入引用闭包。
    //    W16 S7 P3（ADR-0078 / D-227）起 v1 项目的 POST /api/save kind=project 一律拒写，
    //    所以这里只做夹具准备：读现状（整对象替换，双语都要带上，否则 en 的地址会被抹掉），
    //    再用同一 writer 与产品锁写回 project.json；构建 / assetFiles 的原有断言不受影响。
    const current = await readProject(root);
    expect(current.ok, 'v1 夹具项目应可读').toBe(true);
    if (!current.ok) {
      throw new Error('v1 fixture project unreadable');
    }
    const addresses = current.value.addresses;
    const prepared = await writeProjectLocked(
      root,
      {
        ...current.value,
        addresses: {
          ...addresses,
          'zh-CN': { ...(addresses['zh-CN'] ?? {}), [workId]: 'wired-fresh' },
        },
      },
      { appVersion: '0.0.0-test' },
    );
    expect(prepared.ok, '夹具地址写入应成功').toBe(true);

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
