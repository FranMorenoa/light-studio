/**
 * GET /api/templates + POST /api/template（studio-http.md §3，Wave 5 S4）。
 *
 * 覆盖任务书 S4 验收的三个路由局面：
 * 1. 兼容 → 200 `{ preset }`，`project.json` 的 `site.preset` 真的被换；
 * 2. 不兼容 → `precondition` / `incompatible` + 顶层 `diagnostics`（模块类型不被接住）；
 * 3. 未知 preset → `precondition` / `not-found` + `diagnostics`。
 *
 * 不兼容模板的造法：复制夹具里合法的 `templates/user-xx` 成 `strict-swap`，只把
 * `page.body` 的 accepts 收窄到 `["catalog"]`——模板本身通过全部加载校验（14 条），
 * 但项目页面用到了 section / gallery 模块，`checkSwapCompatibility` 的第 3 条会命中。
 * 清单用例另锁：内置预设 + 用户模板同列、`current` 与 project.json 同源。
 */

import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  api,
  startServerOnTypical,
  stopServer,
  TYPICAL_FIXTURE,
  type StudioServer,
} from './helpers.js';

let server: StudioServer;
let root: string;

beforeAll(async () => {
  const started = await startServerOnTypical('template-api');
  server = started.server;
  root = started.root;
  // 不兼容模板在起服务**前**放进项目：它与夹具内容同源，只收窄 accepts。
  const strict = join(root, 'templates', 'strict-swap');
  await mkdir(join(root, 'templates'), { recursive: true });
  for (const entry of await readdir(join(TYPICAL_FIXTURE, 'templates', 'user-xx'))) {
    await cp(join(TYPICAL_FIXTURE, 'templates', 'user-xx', entry), join(strict, entry), {
      recursive: true,
    });
  }
  const manifestPath = join(strict, 'template.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    templateId: string;
    slots: { name: string; accepts: string[] }[];
  };
  manifest.templateId = 'strict-swap';
  for (const slot of manifest.slots) {
    if (slot.name === 'page.body') {
      slot.accepts = ['catalog'];
    }
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

interface Envelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string };
  readonly diagnostics?: readonly { readonly code: string }[];
  readonly value?: Record<string, unknown>;
}

async function readProjectPreset(): Promise<string> {
  const text = await readFile(join(root, 'project.json'), 'utf8');
  return (JSON.parse(text) as { site: { preset: string } }).site.preset;
}

describe('GET /api/templates', () => {
  it('内置预设与用户模板同列，current 与 project.json 同源', async () => {
    const response = await api(server, 'GET', '/api/templates');
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(true);
    const value = body.value as {
      readonly current: string;
      readonly presets: readonly {
        readonly templateId: string;
        readonly name: Readonly<Record<string, string>>;
        readonly contractVersion: number;
        readonly slots: readonly { readonly name: string; readonly accepts: readonly string[] }[];
        readonly source: string;
      }[];
    };
    expect(value.current).toBe('user-xx');
    // 契约口径（studio-http.md §3）：内置预设 + **当前**预设（用户模板时），不列其它
    // 用户模板——strict-swap 只为不兼容用例存在，不在清单里。
    const ids = value.presets.map((preset) => preset.templateId).sort();
    expect(ids).toEqual(['editorial-black', 'full-frame', 'user-xx']);
    const user = value.presets.find((preset) => preset.templateId === 'user-xx');
    expect(user?.source).toBe('project');
    expect(user?.name['zh-CN']).toBe('用户模板 XX');
    const builtin = value.presets.find((preset) => preset.templateId === 'editorial-black');
    expect(builtin?.source).toBe('builtin');
    expect(builtin?.contractVersion).toBe(1);
    expect(builtin?.slots.some((slot) => slot.name === 'page.body')).toBe(true);
  });
});

describe('POST /api/template', () => {
  it('兼容 → 200 `{ preset }`，project.json 的 site.preset 真的被换', async () => {
    const response = await api(server, 'POST', '/api/template', {
      body: { preset: 'editorial-black' },
    });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(true);
    expect(body.value?.['preset']).toBe('editorial-black');
    expect(await readProjectPreset()).toBe('editorial-black');
  });

  it('换成自己 → 200 且零字节变化（幂等 no-op）', async () => {
    const before = await readFile(join(root, 'project.json'), 'utf8');
    const response = await api(server, 'POST', '/api/template', {
      body: { preset: 'editorial-black' },
    });
    expect(response.status).toBe(200);
    expect((response.json() as Envelope).ok).toBe(true);
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(before);
  });

  it('不兼容（模块类型不被接住）→ precondition / incompatible + diagnostics', async () => {
    // 先换回 user-xx（上一用例把 preset 换成了 editorial-black），再试 strict-swap。
    const back = await api(server, 'POST', '/api/template', { body: { preset: 'user-xx' } });
    expect((back.json() as Envelope).ok).toBe(true);

    const response = await api(server, 'POST', '/api/template', {
      body: { preset: 'strict-swap' },
    });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('precondition');
    expect(body.precondition?.reason).toBe('incompatible');
    const codes = (body.diagnostics ?? []).map((item) => item.code);
    expect(codes).toContain('template.module_not_accepted');
    // 拒绝了就不写盘：project.json 仍是 user-xx。
    expect(await readProjectPreset()).toBe('user-xx');
  });

  it('未知 preset → precondition / not-found + 模板加载诊断', async () => {
    const response = await api(server, 'POST', '/api/template', {
      body: { preset: 'ghost-template' },
    });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('precondition');
    expect(body.precondition?.reason).toBe('not-found');
    expect((body.diagnostics ?? []).map((item) => item.code)).toContain(
      'template.missing_manifest',
    );
  });

  it('形状不合法的 preset → usage', async () => {
    const response = await api(server, 'POST', '/api/template', {
      body: { preset: '../escape' },
    });
    expect(response.status).toBe(200);
    const body = response.json() as Envelope;
    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('usage');
  });
});

describe('清理', () => {
  it('strict-swap 模板随工作目录清理（防夹具污染）', async () => {
    await rm(join(root, 'templates', 'strict-swap'), { recursive: true, force: true });
    expect(true).toBe(true);
  });
});
