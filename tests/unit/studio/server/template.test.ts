/**
 * GET /api/templates + POST /api/template + POST /api/templates/duplicate
 * （studio-http.md §3，Wave 5 S4 / Wave 9 S2）。
 *
 * 覆盖任务书 S2/S4 验收的路由局面：
 * 1. 清单：全部有效内置/项目模板同列（Wave 9 起不再只列「当前用户模板」），
 *    `current` 与 project.json 同源；
 * 2. 换版：no-op（幂等零写）/ 不兼容 / 未知 / 非法名分别回 200 /
 *    precondition / usage——**实际换版写分支已被 v1 只读版本门关闭**
 *    （W16 S7 P3，ADR-0078 / D-227），合法换版请求在 v1 项目下由
 *    template-write-guard.test.ts 固定为拒写；
 * 3. 复制：非法 id、目标已存在语义、源不存在/非内置源、路径形状——
 *    **实际复制写分支同样被版本门关闭**，正向复制算法回归迁入
 *    template-write-algorithm.test.ts（受控环境）。
 *
 * W16 S7 P3 迁移说明（原 13 条声明 → 新归属，映射表见
 * docs/dev/w16-s7-p3-template-write-guard-plan.md §5.3）：原「换版成功真写盘」
 * （#2）与复制四条正向（#7 成功、#8 校验失败清理、#9 目标不覆盖、#10 同名
 * 遮蔽）的业务断言在 v1 HTTP 上不可达，整条迁入受控算法文件，一条不删；
 * no-op（#3）准备不再依赖前例换版结果（直接对当前 user-xx）；不兼容（#4）
 * 删去「先换回」的不可达 HTTP 写准备，从夹具原 preset 直发。GET / usage /
 * not-found / 源不存在 / 清理五条原样保留。
 *
 * 不兼容模板的造法：复制夹具里合法的 `templates/user-xx` 成 `strict-swap`，只把
 * `page.body` 的 accepts 收窄到 `["catalog"]`——模板本身通过全部加载校验（14 条），
 * 但项目页面用到了 section / gallery 模块，`checkSwapCompatibility` 的第 3 条会命中。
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
  it('换成自己 → 200 且零字节变化（幂等 no-op；对夹具当前 user-xx 直发，不依赖前例换版）', async () => {
    const before = await readFile(join(root, 'project.json'), 'utf8');
    const response = await api(server, 'POST', '/api/template', {
      body: { preset: 'user-xx' },
    });
    expect(response.status).toBe(200);
    expect((response.json() as Envelope).ok).toBe(true);
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(before);
  });

  it('不兼容（模块类型不被接住）→ precondition / incompatible + diagnostics', async () => {
    // v1 只读门之下实际换版不可达，夹具 preset 恒为 user-xx：直接对 strict-swap
    // 发请求（原用例的「先换回」准备依赖不可达 HTTP 写，已按迁移说明删去）。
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
  it('源不存在 / 源不是内置模板 → precondition / not-found', async () => {
    for (const from of ['ghost-template', 'user-xx']) {
      const response = await api(server, 'POST', '/api/templates/duplicate', {
        body: { from, to: `${from}-copy` },
      });
      expect(response.status).toBe(200);
      const body = response.json() as Envelope;
      expect(body.ok, from).toBe(false);
      expect(body.errorKind).toBe('precondition');
      expect(body.precondition?.reason).toBe('not-found');
    }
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
      const response = await api(server, 'POST', '/api/templates/duplicate', { body });
      expect(response.status).toBe(200);
      const envelope = response.json() as Envelope;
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
