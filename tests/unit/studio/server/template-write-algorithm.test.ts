/**
 * W16 S7 P3 · 模板两写入口算法受控回归（W01/W02）。
 *
 * ⚠️⚠️ 本文件是「**局部受控**权限下的换版 / 复制算法回归」，**不证明真实 HTTP
 * 或真实 v2 模板写已开放**（真实 v2 换版 / 复制在产品中被锁外旧 v1-only 读取与
 * HTTP 层拒绝，由 template-write-guard.test.ts 无 mock 固定；真实 v1 被新版本门
 * 拒绝，由守卫文件与本文件 v1 对照锚固定），也不解决 / 裁决 Q03 / P-A。
 *
 * 局部替身（仅本文件；门 / schema / 兼容性 / 模板加载 / 复制 / 改名 / 清理 /
 * 原子落盘 / 通知回调全部真实，不 mock）：
 * 1. `withWriteLock`（@psb/skill-cli 模块替身）→ 直接执行回调：只放行锁权限层。
 *    证据层级说明（验收返修 R3 勘误）：真实 HTTP 里两路请求在**锁外旧读取即
 *    被拒、未到锁层**（守卫文件实测的是锁外拒绝面，不是锁层拒绝）；锁层对 v2
 *    的 `supported=1` 上限只是静态代码依据（`resolveWritePermission` 默认
 *    `project` 用途、`SUPPORTED_SCHEMA_VERSION = 1`），本文件与其余测试均未
 *    对锁层 v2 拒绝做直接实测；
 * 2. `readProject`（@psb/project-io 模块替身）→ v1 盘面透传 `actual.readProject`
 *    真实读取；合法 v2 盘面返回**预备阶段真实 v1 元数据视图**（磁盘还是 v1 时
 *    `actual.readProject` 的真实读取结果；元数据按 root 复用，内容/素材不缓存）；
 * 3. `loadLayersTolerant`（@psb/skill-cli 模块替身）→ 每次动态走
 *    `actual.loadContentTolerant` + `actual.loadAssetFiles` 真实内容读取（不
 *    静态缓存，连续操作能看到上次写入），项目元数据复用预备阶段真实 v1 视图
 *    （work-collection-create-algorithm 同款）。
 *
 * **降版声明（验收返修裁定：保留本节与精确落盘断言）**：swap 正向在合法 v2
 * 盘面上经真实门放行后，产品既有 `writeProject` 是 v1-only 写手，落盘即回到
 * 「预备期 v1 元数据 + 新 preset」的 v1 形状——这是 legacy 写径的既有行为，
 * 本文件**显式断言**落盘结果（非静默）。该用例仅记录受控环境旧算法行为，
 * 不证明真实 v2 / HTTP 换版已开放，也不代表批准 v2 降版政策；生产
 * `writeProject` 不改、用例不删。duplicate 正向不涉 `project.json`，无此问题。
 *
 * 迁移说明：template.test.ts 原正向用例（换版成功、复制成功、校验失败、目标
 * 不覆盖、同名遮蔽）跑在 v1 夹具的真实 HTTP 上，被新政策（ADR-0078 / D-227）
 * 关闭后，业务断言一条不删地迁入本受控环境，改跑合法 v2 夹具、直调
 * swapTemplate / duplicateTemplate（不经 HTTP；路由层校验由真实 HTTP 守卫与
 * template.test.ts 保留用例覆盖）。末尾 v1 对照锚证明同一替身之下真实版本门
 * 仍在（两路照样拒写、盘面零变化、通知零调用）。
 */

import { existsSync } from 'node:fs';
import { cp, readdir, readFile, rm } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  duplicateTemplate,
  listTemplates,
  swapTemplate,
} from '../../../../apps/studio/src/server/template.js';
import { BUILTIN_TEMPLATES, freshDir, TYPICAL_FIXTURE } from './helpers.js';

// —— 受控共享状态：actual 模块 stash、loader 替身调用记录、预备阶段真实 v1 视图 ——
const h = vi.hoisted(() => {
  return {
    skillCli: null as SkillCliActual | null,
    projectIo: null as ProjectIoActual | null,
    /** loader 替身每次调用的 root 记录（新鲜读取证据 + 对照锚调用计数）。 */
    loaderCalls: [] as string[],
    /** 预备阶段（磁盘 v1 时）真实 `readProject` 读到的项目元数据视图，按 root 复用。 */
    v1Projects: new Map<string, unknown>(),
  };
});

interface ContentTolerantValue {
  readonly works: readonly unknown[];
  readonly pages: readonly unknown[];
  readonly assets: readonly { readonly id: string }[];
  readonly collections: readonly unknown[];
  readonly sourceFiles: readonly unknown[];
}

interface ProjectIoActual {
  readonly readProject: (root: string) => Promise<{ ok: boolean; value?: unknown }>;
  readonly readProjectDocument: (root: string) => Promise<unknown>;
  readonly writeProjectV2: (root: string, project: unknown) => Promise<void>;
}

interface SkillCliActual {
  readonly loadContentTolerant: (
    root: string,
  ) => Promise<{ value: ContentTolerantValue; issues: readonly unknown[] }>;
  readonly loadAssetFiles: (root: string, assets: readonly unknown[]) => Promise<unknown>;
}

// 受控替身：只把 withWriteLock（放行锁层）、loadLayersTolerant（版本适配边界）
// 与 readProject（版本适配边界）换掉，其余导出原样保留。用相对源码路径（与
// 产品侧 '@psb/skill-cli' / '@psb/project-io' 解析到同一模块；既有先例同款）。
vi.mock('../../../../packages/skill-cli/src/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  h.skillCli = actual as SkillCliActual;
  const mod = h.skillCli;
  return {
    ...(actual as Record<string, unknown>),
    withWriteLock: async <T>(
      _root: string,
      _context: unknown,
      _options: unknown,
      fn: () => Promise<T>,
    ): Promise<{ readonly ok: true; readonly value: T }> => ({ ok: true, value: await fn() }),
    loadLayersTolerant: async (
      root: string,
    ): Promise<
      | {
          readonly ok: true;
          readonly layers: Record<string, unknown>;
          readonly issues: readonly unknown[];
        }
      | { readonly ok: false; readonly failure: unknown }
    > => {
      h.loaderCalls.push(root);
      const loaded = await mod.loadContentTolerant(root);
      const project = h.v1Projects.get(root);
      if (project === undefined) {
        throw new Error(`loader 替身：root 未做预备阶段真实 v1 读取：${root}`);
      }
      return {
        ok: true as const,
        layers: {
          root,
          project,
          works: loaded.value.works,
          pages: loaded.value.pages,
          assets: loaded.value.assets,
          collections: loaded.value.collections,
          sourceFiles: loaded.value.sourceFiles,
          assetFiles: await mod.loadAssetFiles(root, loaded.value.assets),
        },
        issues: loaded.issues,
      };
    },
  };
});

vi.mock('../../../../packages/project-io/src/index.js', async (importOriginal) => {
  const actual = await importOriginal();
  h.projectIo = actual as ProjectIoActual;
  const mod = h.projectIo;
  return {
    ...(actual as Record<string, unknown>),
    readProject: async (root: string): Promise<{ ok: boolean; value?: unknown }> => {
      // v1 盘面透传真实读取；合法 v2 盘面回预备阶段真实 v1 元数据视图。
      const document = (await mod.readProjectDocument(root)) as {
        ok: boolean;
        value?: { kind?: string };
      };
      if (!document.ok || document.value?.kind !== 'v2') {
        return mod.readProject(root);
      }
      const captured = h.v1Projects.get(root);
      if (captured === undefined) {
        throw new Error(`readProject 替身：root 未做预备阶段真实 v1 读取：${root}`);
      }
      return { ok: true, value: captured };
    },
  };
});

function loaderCallsFor(root: string): number {
  return h.loaderCalls.filter((entry) => entry === root).length;
}

function resetLoaderCallsFor(root: string): void {
  h.loaderCalls = h.loaderCalls.filter((entry) => entry !== root);
}

/**
 * 受控 root：typical 副本 + 预备阶段真实 v1 读取（捕获项目元数据视图与原始
 * JSON），可选显式换合法 v2 项目文档（templates/ 夹具原样保留）。
 */
async function makeControlledRoot(
  name: string,
  upgradeToV2: boolean,
): Promise<{ root: string; originalParsed: Record<string, unknown> }> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  // 预备阶段：磁盘还是 v1 时用真实零替身链路读取（actual.readProject 与原始字节）。
  const pio = h.projectIo;
  if (pio === null) {
    throw new Error('受控替身：project-io 模块未被替换（mock 工厂未执行）');
  }
  const real = await pio.readProject(root);
  if (!real.ok) {
    throw new Error(`预备阶段真实 v1 读取失败：${JSON.stringify(real)}`);
  }
  h.v1Projects.set(root, real.value);
  const originalParsed = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as Record<
    string,
    unknown
  >;
  if (upgradeToV2) {
    await pio.writeProjectV2(root, {
      schemaVersion: 2,
      site: {
        name,
        author: 'test',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) },
        favicon: null,
        footer: { 'zh-CN': '' },
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [],
      addresses: { 'zh-CN': {} },
    });
  }
  return { root, originalParsed };
}

async function templateDirEntries(scopeRoot: string): Promise<string[]> {
  return readdir(join(scopeRoot, 'templates')).catch(() => [] as string[]);
}

async function diskPreset(scopeRoot: string): Promise<{ schemaVersion: number; preset: string }> {
  const parsed = JSON.parse(await readFile(join(scopeRoot, 'project.json'), 'utf8')) as {
    schemaVersion: number;
    site: { preset?: string };
  };
  return { schemaVersion: parsed.schemaVersion, preset: parsed.site.preset ?? '' };
}

describe('受控 v2 夹具：换版算法完整回归（替身锁 + 版本适配读取，门/schema/兼容/落盘真实）', () => {
  let root: string;
  let originalParsed: Record<string, unknown>;

  beforeEach(async () => {
    const made = await makeControlledRoot('template-algo-swap', true);
    root = made.root;
    originalParsed = made.originalParsed;
    resetLoaderCallsFor(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('换版（user-xx → editorial-black）：ok 且只改 site.preset，其余字段深等于预备期 v1 原值，真写盘（legacy 写径落 v1 形状，显式断言）', async () => {
    const result = await swapTemplate(
      root,
      { preset: 'editorial-black' },
      {
        builtinTemplatesDir: BUILTIN_TEMPLATES,
        appVersion: '0.0.0-test',
      },
    );
    // 真实版本门（readProjectDocument）对合法 v2 放行；兼容性真实判定通过后
    // 真实 writeProject 落盘。兼容前置（user-xx → editorial-black 与夹具内容
    // 兼容）由 template.test.ts 原基线成功换版证实，此处同链路复用。
    expect(result).toMatchObject({ ok: true, value: { preset: 'editorial-black' } });

    // 仅改 preset：与预备期 v1 原始 JSON 深比较，除 site.preset 外全等。
    const onDisk = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    const expected = {
      ...originalParsed,
      site: { ...(originalParsed['site'] as Record<string, unknown>), preset: 'editorial-black' },
    };
    expect(onDisk).toEqual(expected);
    // legacy 写径的既有行为：writeProject 是 v1-only 写手（降版声明见文件头）。
    expect(onDisk['schemaVersion']).toBe(1);
    expect((await diskPreset(root)).preset).toBe('editorial-black');
    // 兼容前置的 loader 替身被真实调到（锁外兼容检查在门之前，产品调用链原样）。
    expect(loaderCallsFor(root)).toBe(1);
  });

  it('换版落盘后紧随换回（editorial-black → user-xx）：真实门按当前盘面（v1）拒写 invalid-state + path project.json（新鲜读取，非缓存旧状态）', async () => {
    const first = await swapTemplate(
      root,
      { preset: 'editorial-black' },
      {
        builtinTemplatesDir: BUILTIN_TEMPLATES,
        appVersion: '0.0.0-test',
      },
    );
    expect(first).toMatchObject({ ok: true });

    // 第一次换版真实落盘后盘面回到 v1（legacy 写径、preset=editorial-black）：
    // 换回 user-xx 不是同名 no-op（目标 ≠ 当前），真实门重读当前盘面拒写——
    // 若门缓存了第一次的 v2 判定，这里会再次放行。
    const filesBefore = await snapshotTreeLocal(root);
    const second = await swapTemplate(
      root,
      { preset: 'user-xx' },
      {
        builtinTemplatesDir: BUILTIN_TEMPLATES,
        appVersion: '0.0.0-test',
      },
    );
    expect(second).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state', path: 'project.json' },
    });
    expectTreesEqualLocal(filesBefore, await snapshotTreeLocal(root));
    // 盘面停在第一次换版的结果：拒绝没有再动它。
    expect((await diskPreset(root)).preset).toBe('editorial-black');
  });
});

describe('受控 v2 夹具：复制算法完整回归（替身锁 + 版本适配读取，复制/改名/校验/清理/落盘真实）', () => {
  let root: string;

  beforeEach(async () => {
    const made = await makeControlledRoot('template-algo-dup', true);
    root = made.root;
    resetLoaderCallsFor(root);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('成功：整目录复制、templateId 改写、清单出现项目模板、不自动换版、通知路径正确', async () => {
    const written: string[] = [];
    const projectBefore = await readFile(join(root, 'project.json'));
    const result = await duplicateTemplate(
      root,
      { from: 'editorial-black', to: 'my-black' },
      {
        builtinTemplatesDir: BUILTIN_TEMPLATES,
        appVersion: '0.0.0-test',
        onFilesWritten: (paths) => {
          written.push(...paths);
        },
      },
    );
    expect(result).toMatchObject({
      ok: true,
      value: { templateId: 'my-black', source: 'project', shadowsBuiltin: false },
    });
    const manifest = JSON.parse(
      await readFile(join(root, 'templates', 'my-black', 'template.json'), 'utf8'),
    ) as { templateId: string };
    expect(manifest.templateId).toBe('my-black');
    // 整目录复制：内置模板的样式文件跟着过来。
    expect(existsSync(join(root, 'templates', 'my-black', 'styles', 'base.css'))).toBe(true);
    // 不自动换版：project.json 一字节不动（复制路不涉项目文档）。
    expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);

    // 清单收录（真实 listTemplates）：该 id 变为 project 来源。
    const listed = await listTemplates(root, { builtinTemplatesDir: BUILTIN_TEMPLATES });
    expect(listed.ok).toBe(true);
    const presets = (
      listed as { ok: true; value: { presets: readonly { templateId: string; source: string }[] } }
    ).value.presets;
    expect(presets.find((entry) => entry.templateId === 'my-black')?.source).toBe('project');
    // 真实通知回调收到复制出的文件（相对项目根、POSIX、带 templates/my-black/ 前缀）。
    expect(written.length).toBeGreaterThan(0);
    for (const path of written) {
      expect(path.startsWith('templates/my-black/')).toBe(true);
    }
    // 无临时暂存残留。
    const entries = await templateDirEntries(root);
    expect(entries.some((entry) => entry.startsWith('.duplicate-'))).toBe(false);
  });

  it('目标 id 过模板校验失败（my-black2）→ precondition / invalid-state + template.duplicate_id，不留半成品与临时目录', async () => {
    const result = await duplicateTemplate(
      root,
      { from: 'editorial-black', to: 'my-black2' },
      { builtinTemplatesDir: BUILTIN_TEMPLATES, appVersion: '0.0.0-test' },
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-state' },
    });
    const diagnostics = (
      result as {
        ok: false;
        diagnostics?: readonly { code: string }[];
      }
    ).diagnostics;
    expect((diagnostics ?? []).map((entry) => entry.code)).toContain('template.duplicate_id');
    expect(existsSync(join(root, 'templates', 'my-black2'))).toBe(false);
    const entries = await templateDirEntries(root);
    expect(entries.some((entry) => entry.startsWith('.duplicate-'))).toBe(false);
  });

  it('目标已存在（user-xx）→ precondition / target-not-empty + path templates/user-xx，旧模板一字节不改', async () => {
    const manifestPath = join(root, 'templates', 'user-xx', 'template.json');
    const before = await readFile(manifestPath);
    const result = await duplicateTemplate(
      root,
      { from: 'editorial-black', to: 'user-xx' },
      { builtinTemplatesDir: BUILTIN_TEMPLATES, appVersion: '0.0.0-test' },
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'target-not-empty', path: 'templates/user-xx' },
    });
    expect(await readFile(manifestPath)).toEqual(before);
    const entries = await templateDirEntries(root);
    expect(entries.some((entry) => entry.startsWith('.duplicate-'))).toBe(false);
  });

  it('同名遮蔽（full-frame → editorial-black）→ 允许，shadowsBuiltin true，清单该 id 变为 project 且唯一', async () => {
    const result = await duplicateTemplate(
      root,
      { from: 'full-frame', to: 'editorial-black' },
      { builtinTemplatesDir: BUILTIN_TEMPLATES, appVersion: '0.0.0-test' },
    );
    expect(result).toMatchObject({
      ok: true,
      value: { templateId: 'editorial-black', source: 'project', shadowsBuiltin: true },
    });
    const listed = await listTemplates(root, { builtinTemplatesDir: BUILTIN_TEMPLATES });
    const presets = (
      listed as { ok: true; value: { presets: readonly { templateId: string; source: string }[] } }
    ).value.presets;
    const matches = presets.filter((entry) => entry.templateId === 'editorial-black');
    expect(matches).toHaveLength(1);
    expect(matches[0]?.source).toBe('project');
  });

  it('连续复制同一目标：第二条 target-not-empty（替身每次新鲜读盘，第一条真实复制可见）', async () => {
    const first = await duplicateTemplate(
      root,
      { from: 'editorial-black', to: 'twice-copy' },
      { builtinTemplatesDir: BUILTIN_TEMPLATES, appVersion: '0.0.0-test' },
    );
    expect(first).toMatchObject({ ok: true });
    const second = await duplicateTemplate(
      root,
      { from: 'editorial-black', to: 'twice-copy' },
      { builtinTemplatesDir: BUILTIN_TEMPLATES, appVersion: '0.0.0-test' },
    );
    expect(second).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'target-not-empty', path: 'templates/twice-copy' },
    });
  });
});

describe('对照锚：同一替身之下真实版本门仍在（受控环境不软化门，v1 盘面照样拒写）', () => {
  it('纯 v1 夹具 → swapTemplate 仍 precondition/invalid-state path project.json，盘面零变化，通知零调用', async () => {
    const made = await makeControlledRoot('template-algo-v1-anchor-swap', false);
    const root = made.root;
    try {
      resetLoaderCallsFor(root);
      const projectBefore = await readFile(join(root, 'project.json'));
      const result = await swapTemplate(
        root,
        { preset: 'editorial-black' },
        {
          builtinTemplatesDir: BUILTIN_TEMPLATES,
          appVersion: '0.0.0-test',
        },
      );
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'project.json' },
      });
      // 锁外兼容链路真实走完（loader 替身恰好一次），拒绝发生在锁内首个业务
      // 步骤（真实版本门）；writeProject 未执行 → project.json 一字节不变。
      expect(loaderCallsFor(root)).toBe(1);
      expect(await readFile(join(root, 'project.json'))).toEqual(projectBefore);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('纯 v1 夹具 → duplicateTemplate 门先于 mkdir：templates/ 不被创建，盘面零变化，通知零调用', async () => {
    const made = await makeControlledRoot('template-algo-v1-anchor-dup', false);
    const root = made.root;
    try {
      const filesBefore = await snapshotTreeLocal(root);
      const written: string[] = [];
      const result = await duplicateTemplate(
        root,
        { from: 'editorial-black', to: 'anchor-copy' },
        {
          builtinTemplatesDir: BUILTIN_TEMPLATES,
          appVersion: '0.0.0-test',
          onFilesWritten: (paths) => {
            written.push(...paths);
          },
        },
      );
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: 'templates/anchor-copy' },
      });
      // 门先于 mkdir 的直接观测：目标目录、临时暂存、整个 templates/ 树都未创建。
      expect(existsSync(join(root, 'templates', 'anchor-copy'))).toBe(false);
      const entries = await templateDirEntries(root);
      expect(entries.some((entry) => entry.startsWith('.duplicate-'))).toBe(false);
      expectTreesEqualLocal(filesBefore, await snapshotTreeLocal(root));
      expect(written).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// —— 本文件局部快照工具（与守卫文件同口径；不引 helpers 之外的共享实现） ——

async function snapshotTreeLocal(root: string): Promise<Map<string, Buffer>> {
  const out = new Map<string, Buffer>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else {
        out.set(relative(root, full).split(sep).join('/'), await readFile(full));
      }
    }
  }
  await walk(root);
  return out;
}

function expectTreesEqualLocal(before: Map<string, Buffer>, after: Map<string, Buffer>): void {
  const beforeKeys = [...before.keys()].sort();
  const afterKeys = [...after.keys()].sort();
  expect(afterKeys).toEqual(beforeKeys);
  for (const key of beforeKeys) {
    expect(after.get(key)?.equals(before.get(key) as Buffer)).toBe(true);
  }
}
