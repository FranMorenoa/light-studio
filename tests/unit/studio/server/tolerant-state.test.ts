/**
 * S3：坏内容文件的容错边界（ADR-0023 / D-120～D-122）。
 *
 * 契约：一个 `content/works/<id>.md` 的 frontmatter 不合法时，
 * - `GET /api/state` 仍 200 ok，坏文件被跳过（不计数、不进列表），
 * - `problems` 报出文件路径与期望，其余作品原样返回；
 * - `check` 仍按严格契约失败（JSON 读层不松）——那是 skill-cli 的既有行为，不在这里改。
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const BAD_WORK = '01JD8Q2W3X4Y5Z6A7B8C9DW001.md';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('tolerant-state');
  server = started.server;
  root = started.root;

  const file = join(root, 'content', 'works', BAD_WORK);
  const text = await readFile(file, 'utf8');
  // 把 title 改成数字：frontmatter 仍是合法 YAML 映射，但过不了 WorkSchema。
  await writeFile(file, text.replace(/^title: .*$/mu, 'title: 42'), 'utf8');

  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect(opened.json()).toMatchObject({ ok: true });
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('坏作品文件：state 仍可用', () => {
  it('跳过坏文件、其余四件照常返回，problems 带路径与期望', async () => {
    const response = await api(server, 'GET', '/api/state');
    const envelope = response.json() as {
      ok: boolean;
      value: {
        counts: { works: number };
        works: { id: string }[];
        problems?: { path: string; expected: string }[];
      };
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value.counts.works).toBe(4);
    expect(envelope.value.works).toHaveLength(4);
    expect(envelope.value.works.map((work) => work.id)).not.toContain('01JD8Q2W3X4Y5Z6A7B8C9DW001');

    const problems = envelope.value.problems ?? [];
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe(`content/works/${BAD_WORK}`);
    expect(problems[0]?.expected.length).toBeGreaterThan(0);
  });

  it('坏文件仍可用 GET /api/content/work/:id 打开（交给编辑页修）', async () => {
    const response = await api(server, 'GET', '/api/content/work/01JD8Q2W3X4Y5Z6A7B8C9DW001');
    const envelope = response.json() as {
      ok: boolean;
      value?: { frontmatter: { title: unknown }; body: string };
    };
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.frontmatter.title).toBe(42);
    expect(envelope.value?.body.length).toBeGreaterThan(0);
  });
});
