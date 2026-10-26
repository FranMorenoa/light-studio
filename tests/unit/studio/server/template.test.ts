/**
 * GET /api/templates + POST /api/template + POST /api/templates/duplicate
 * （studio-http.md §3，Wave 5 S4 / Wave 9 S2）。
 *
 * 覆盖任务书 S2/S4 验收的路由局面：
 * 1. 清单：全部有效内置/项目模板同列（Wave 9 起不再只列「当前用户模板」），
 *    `current` 与 project.json 同源；
 * 2. 换版：兼容 → `{ preset }` 真写盘；不兼容 / 未知 / 非法名分别回 precondition / usage；
 * 3. 复制：成功、非法 id、目标已存在、覆盖内置、源不存在/非内置源、校验失败不留临时目录。
 *
 * 不兼容模板的造法：复制夹具里合法的 `templates/user-xx` 成 `strict-swap`，只把
 * `page.body` 的 accepts 收窄到 `["catalog"]`——模板本身通过全部加载校验（14 条），
 * 但项目页面用到了 section / gallery 模块，`checkSwapCompatibility` 的第 3 条会命中。
 */

import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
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
    // Wave 9（ADR-0031 / D-163）：清单列**全部有效**项目模板，不再只列当前那一个；
    // strict-swap 因此也在这里（它是有效模板，只是换版时会被判不兼容）。
    // B2 T1：内置目录新增 editorial-ivory（apps/site-runtime/templates/editorial-ivory），
    // 按 templateId 稳定排序后插在 editorial-black 与 full-frame 之间（站长 2026-10-24
    // 拍板的第二套预设；清单按目录扫描自动收录，packages/templates/src/list.ts）。
    // B2 T2：同口径新增 editorial-mono（无彩黑白第三套），排序落在 ivory 之后。
    // B2 U1：同口径新增 editorial-cascade（Stitch 导出板块第四套），按 templateId
    // 稳定排序落在 editorial-black 之后（cascade < ivory）。
    // B2 U2：同口径新增 editorial-archival（Stitch 导出板块第五套），按 templateId
    // 稳定排序落在最前（archival < black）。
    // B2 柱廊批 U1（站长 2026-10-24 指令）：同口径新增 editorial-colonnade（编辑柱廊，
    // Stitch 导出板块第六套），按 templateId 稳定排序落在 cascade 之后、ivory 之前
    //（colonnade > cascade < ivory）。
    // B2 格窗批 U2（站长 2026-10-24 指令）：同口径新增 editorial-lattice（编辑格窗，
    // Stitch 导出板块第七套），按 templateId 稳定排序落在 ivory 之后、mono 之前
    //（ivory < lattice < mono）。
    // cimaise 迁移 M3：同口径新增 cimaise-portfolio（画轨，迁移任务书
    // docs/dev/cimaise-template-migration-brief.md §5-S3），c < e，排序仍落最前。
    const ids = value.presets.map((preset) => preset.templateId).sort();
    expect(ids).toEqual([
      'cimaise-portfolio',
      'editorial-archival',
      'editorial-black',
      'editorial-cascade',
      'editorial-colonnade',
      'editorial-ivory',
      'editorial-lattice',
      'editorial-mono',
      'full-frame',
      'strict-swap',
      'user-xx',
    ]);
    const user = value.presets.find((preset) => preset.templateId === 'user-xx');
    expect(user?.source).toBe('project');
    expect(user?.name['zh-CN']).toBe('用户模板 XX');
    const strict = value.presets.find((preset) => preset.templateId === 'strict-swap');
    expect(strict?.source).toBe('project');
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

describe('POST /api/templates/duplicate', () => {
  async function duplicate(body: unknown): Promise<Envelope> {
    const response = await api(server, 'POST', '/api/templates/duplicate', { body });
    expect(response.status).toBe(200);
    return response.json() as Envelope;
  }

  async function listed(): Promise<readonly { templateId: string; source: string }[]> {
    const response = await api(server, 'GET', '/api/templates');
    const value = (response.json() as Envelope).value as {
      presets: readonly { templateId: string; source: string }[];
    };
    return value.presets;
  }

  async function tempLeftovers(): Promise<readonly string[]> {
    const entries = await readdir(join(root, 'templates'));
    return entries.filter((entry) => entry.startsWith('.duplicate-'));
  }

  async function exists(path: string): Promise<boolean> {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  }

  it('成功：整目录复制、templateId 改写、清单出现项目模板、不自动换版', async () => {
    const beforePreset = await readProjectPreset();
    const body = await duplicate({ from: 'editorial-black', to: 'my-black' });

    expect(body.ok).toBe(true);
    expect(body.value).toMatchObject({
      templateId: 'my-black',
      source: 'project',
      shadowsBuiltin: false,
    });
    const manifest = JSON.parse(
      await readFile(join(root, 'templates', 'my-black', 'template.json'), 'utf8'),
    ) as { templateId: string };
    expect(manifest.templateId).toBe('my-black');
    // 整目录复制：内置模板的样式文件跟着过来。
    expect(await exists(join(root, 'templates', 'my-black', 'styles', 'base.css'))).toBe(true);
    expect(await readProjectPreset()).toBe(beforePreset);

    const presets = await listed();
    expect(presets.find((entry) => entry.templateId === 'my-black')?.source).toBe('project');
    expect(await tempLeftovers()).toEqual([]);
  });

  it('目标 id 过路由但过不了模板校验 → precondition / invalid-state，且不留半成品', async () => {
    // `[a-z0-9-]+` 放行数字，templates 的 TEMPLATE_ID_PATTERN 不放行：走进临时目录 + 校验失败路径。
    const body = await duplicate({ from: 'editorial-black', to: 'my-black2' });

    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('precondition');
    expect(body.precondition?.reason).toBe('invalid-state');
    expect((body.diagnostics ?? []).map((entry) => entry.code)).toContain('template.duplicate_id');
    expect(await exists(join(root, 'templates', 'my-black2'))).toBe(false);
    expect(await tempLeftovers()).toEqual([]);
  });

  it('目标已存在于项目 → precondition / target-not-empty，旧模板一个字节不改', async () => {
    const path = join(root, 'templates', 'user-xx', 'template.json');
    const before = await readFile(path, 'utf8');
    const body = await duplicate({ from: 'editorial-black', to: 'user-xx' });

    expect(body.ok).toBe(false);
    expect(body.errorKind).toBe('precondition');
    expect(body.precondition?.reason).toBe('target-not-empty');
    expect(await readFile(path, 'utf8')).toBe(before);
    expect(await tempLeftovers()).toEqual([]);
  });

  it('与内置同名 → 允许，shadowsBuiltin 为 true，清单里该 id 变为 project', async () => {
    const body = await duplicate({ from: 'full-frame', to: 'editorial-black' });

    expect(body.ok).toBe(true);
    expect(body.value).toMatchObject({ templateId: 'editorial-black', shadowsBuiltin: true });
    const presets = await listed();
    const matches = presets.filter((entry) => entry.templateId === 'editorial-black');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.source).toBe('project');
  });

  it('源不存在 / 源不是内置模板 → precondition / not-found', async () => {
    for (const from of ['ghost-template', 'user-xx']) {
      const body = await duplicate({ from, to: `${from}-copy` });
      expect(body.ok, from).toBe(false);
      expect(body.errorKind).toBe('precondition');
      expect(body.precondition?.reason).toBe('not-found');
    }
    expect(await exists(join(root, 'templates', 'ghost-template-copy'))).toBe(false);
    expect(await exists(join(root, 'templates', 'user-xx-copy'))).toBe(false);
  });

  it('路径分隔符 / 大写 / 空串 → usage，不拼路径', async () => {
    const cases: readonly Record<string, unknown>[] = [
      { from: '../escape', to: 'ok-id' },
      { from: 'editorial-black', to: '../escape' },
      { from: 'editorial-black', to: 'My Black' },
      { from: 'editorial-black', to: '' },
      { from: 42, to: 'ok-id' },
    ];
    for (const body of cases) {
      const envelope = await duplicate(body);
      expect(envelope.ok, JSON.stringify(body)).toBe(false);
      expect(envelope.errorKind).toBe('usage');
    }
  });
});

describe('清理', () => {
  it('strict-swap 模板随工作目录清理（防夹具污染）', async () => {
    await rm(join(root, 'templates', 'strict-swap'), { recursive: true, force: true });
    expect(true).toBe(true);
  });
});
