/**
 * Wave 2 作品内容链路（studio-http.md §3）：
 * - `GET /api/content/work/:id`：读 frontmatter + 正文，缺失/非 ULID/坏 frontmatter 的失败形状；
 * - `POST /api/save` 的 work 补丁带 `body`：正文整体替换、不进 WorkSchema、
 *   schema 失败与锁占用时一个字节都不动，保存后 revision 递增且 GET 立即可见。
 */

import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, readBytes, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const WORK_SERIES = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const WORK_SINGLE = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const WORK_RIVER = '01JD8Q2W3X4Y5Z6A7B8C9DW003';
const MISSING = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
/** 合法 ULID 形状、夹具里不存在的 id：给「坏 frontmatter」文件用。 */
const WORK_BROKEN = '01JD8Q2W3X4Y5Z6A7B8C9DW900';

let server: StudioServer;
let root: string;

interface Envelope {
  readonly ok: boolean;
  readonly value?: {
    readonly id?: string;
    readonly frontMatter?: Record<string, unknown>;
    readonly body?: string;
    readonly path?: string;
    readonly revision?: number;
  };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg?: string };
  readonly issues?: readonly unknown[];
}

async function getWork(id: string): Promise<{ status: number; envelope: Envelope }> {
  const response = await api(server, 'GET', `/api/content/work/${id}`);
  return { status: response.status, envelope: response.json() as Envelope };
}

async function workFile(id: string): Promise<string> {
  return readFile(join(root, 'content', 'works', `${id}.md`), 'utf8');
}

beforeAll(async () => {
  const started = await startServerOnTypical('content-routes');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
  // 「坏 frontmatter」文件：文件在、但 frontmatter 不是映射。必须在 open 之后种——
  // loadLayers 会校验全部实体，坏文件会让 open 本身失败（readWorkContent 不走它）。
  await writeFile(
    join(root, 'content', 'works', `${WORK_BROKEN}.md`),
    '只有正文，没有 frontmatter。\n',
    'utf8',
  );
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('GET /api/content/work/:id', () => {
  it('读真实夹具：frontmatter 字段、正文与相对路径都在', async () => {
    const { status, envelope } = await getWork(WORK_SERIES);
    expect(status).toBe(200);
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.id).toBe(WORK_SERIES);
    expect(envelope.value?.path).toBe(`content/works/${WORK_SERIES}.md`);
    expect(envelope.value?.frontMatter?.['title']).toBe('山径八帧');
    expect(envelope.value?.frontMatter?.['kind']).toBe('series');
    // 正文是 frontmatter 之后的原样字节：夹具行尾的 \n 也在里面
    expect(envelope.value?.body).toBe('山脊上的八帧，按拍摄顺序排列。\n');
  });

  it('文件不存在 → 200 { precondition: invalid-state, path 指向文件 }', async () => {
    const { status, envelope } = await getWork(MISSING);
    expect(status).toBe(200);
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({
      reason: 'invalid-state',
      path: `content/works/${MISSING}.md`,
    });
  });

  it('id 不是 ULID（路径逃逸尝试）→ 200 { errorKind: usage }', async () => {
    const response = await api(server, 'GET', '/api/content/work/..%2Fescaped');
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
  });

  it('frontmatter 不是映射 → 200 { errorKind: schema, issues[] }', async () => {
    const { status, envelope } = await getWork(WORK_BROKEN);
    expect(status).toBe(200);
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(Array.isArray(envelope.issues)).toBe(true);
    expect((envelope.issues ?? []).length).toBeGreaterThan(0);
  });

  it('项目未打开（服务刚起、没 POST /api/open）→ 200 { precondition: not-a-project }', async () => {
    const fresh = await startServerOnTypical('content-not-open');
    try {
      const response = await api(fresh.server, 'GET', `/api/content/work/${WORK_RIVER}`);
      expect(response.status).toBe(200);
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-a-project' },
      });
    } finally {
      await stopServer(fresh.server, fresh.root);
    }
  });
});

describe('POST /api/save 的 work 补丁带 body', () => {
  it('带 body：标题进 frontmatter、正文整体替换，body 键不出现在 frontmatter', async () => {
    const response = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'work',
        id: WORK_SINGLE,
        patch: { title: '旷野独帧（改）', body: '新的正文第一行\n\n第二段。' },
      },
    });
    expect(response.status).toBe(200);
    expect((response.json() as Envelope).ok).toBe(true);

    const text = await workFile(WORK_SINGLE);
    expect(text).toContain('title: 旷野独帧（改）');
    expect(text).toContain('---\n\n新的正文第一行\n\n第二段。');
    // 正文不是 frontmatter 字段：YAML 区不许出现 body 键
    const frontmatter = text.slice(0, text.indexOf('\n---\n', 4));
    expect(frontmatter).not.toContain('body');
  });

  it('GET 回读：保存后的标题与正文立即可见', async () => {
    const { envelope } = await getWork(WORK_SINGLE);
    expect(envelope.value?.frontMatter?.['title']).toBe('旷野独帧（改）');
    expect(envelope.value?.body).toBe('新的正文第一行\n\n第二段。');
  });

  it('连续两次保存：revision 递增', async () => {
    const first = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_SINGLE, patch: { title: '旷野独帧（再改）' } },
    });
    const second = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_SINGLE, patch: { title: '旷野独帧（三改）' } },
    });
    const firstRevision = (first.json() as Envelope).value?.revision ?? 0;
    const secondRevision = (second.json() as Envelope).value?.revision ?? 0;
    expect(secondRevision).toBe(firstRevision + 1);
  });

  it('不带 body 的补丁：正文原样保留', async () => {
    const before = await workFile(WORK_RIVER);
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_RIVER, patch: { title: '河岸速写（改）' } },
    });
    expect((response.json() as Envelope).ok).toBe(true);
    const after = await workFile(WORK_RIVER);
    expect(after).toContain('title: 河岸速写（改）');
    // frontmatter 之外逐字保留（save 路由既有语义，body 支持不得回归它）
    expect(after.slice(after.indexOf('\n---\n', 4) + 1)).toBe(
      before.slice(before.indexOf('\n---\n', 4) + 1),
    );
  });

  it('body 不是字符串 → 200 { errorKind: usage, arg: body }，文件不动', async () => {
    const before = await readBytes(join(root, 'content', 'works', `${WORK_SINGLE}.md`));
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_SINGLE, patch: { body: 42 } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('body');
    expect(await readBytes(join(root, 'content', 'works', `${WORK_SINGLE}.md`))).toEqual(before);
  });

  it('补丁不过 schema（title 非法 + body）→ 200 schema，文件字节不动', async () => {
    const before = await readBytes(join(root, 'content', 'works', `${WORK_SINGLE}.md`));
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: WORK_SINGLE, patch: { title: 42, body: '不该被写进去' } },
    });
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('schema');
    expect(await readBytes(join(root, 'content', 'works', `${WORK_SINGLE}.md`))).toEqual(before);
  });

  it('.lock 被他人持有 → 200 { errorKind: locked }，文件不动', async () => {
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
    const before = await workFile(WORK_SINGLE);
    try {
      const response = await api(server, 'POST', '/api/save', {
        body: { kind: 'work', id: WORK_SINGLE, patch: { body: '不该被写进去' } },
      });
      expect(response.status).toBe(200);
      const envelope = response.json() as Envelope;
      expect(envelope.ok).toBe(false);
      expect(envelope.errorKind).toBe('locked');
      expect(await workFile(WORK_SINGLE)).toBe(before);
    } finally {
      await rm(lockFile, { force: true });
    }
  });

  it('body 保存到不存在的作品 → 200 { precondition: invalid-state }', async () => {
    const response = await api(server, 'POST', '/api/save', {
      body: { kind: 'work', id: MISSING, patch: { body: '无处可写' } },
    });
    expect(response.status).toBe(200);
    expect(response.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state' },
    });
  });
});
