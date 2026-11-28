/**
 * W16 F1-B Stage B · 「锁外判 v2 → 锁内盘面被换」窗口的防线固定
 * （ADR-0084 / D-235；import.ts 的 applyImport + importWriteGate）。
 *
 * `applyImport` 锁外读一次 `project.json` 只为选锁用途（v2 → `block-project`），
 * 锁内 `importWriteGate` 基于**它自己那次读盘**把关。两次读盘之间盘面若被换成
 * 非 v2，锁外判定已经过时——本文件固定「此时锁内门必须拒绝且零写入」。
 *
 * 真实文件系统无法在两次同步读盘之间插手，故按 import-algorithm.test.ts:36-47 的
 * **受控替身先例**包 `readProjectDocument`：第 1 次调用（锁外选锁用途）透传真实
 * 实现（盘面确实是合法 v2 → 走 block-project、锁层放行），第 2 次调用（锁内版本
 * 门）返回非 v2。替身只替换这一层；锁、锁内门之后的全部路径在替身触发前就已被
 * 拒绝——拒绝先于素材索引读取与任何落盘，由全树零副作用断言证明。
 * 其他用例的窗口防线在 import-v2-apply.test.ts（无 mock）。
 */

import { cp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import type * as ProjectIo from '../../../../packages/project-io/src/index.js';
import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { applyImport, type ImportDeps } from '../../../../apps/studio/src/server/import.js';
import { freshDir, makePng, TYPICAL_FIXTURE } from './helpers.js';

// —— 受控替身状态（vi.hoisted：vi.mock 工厂引用的外部状态必须同层提升） ——
const windowState = vi.hoisted(() => ({ armed: false, calls: 0 }));

// 只包 readProjectDocument 的第 2 次调用，其余导出原样保留。用相对源码路径
//（与产品侧 '@psb/project-io' 解析到同一模块；根 node_modules 没有 @psb 链接，
// 包说明符从测试文件不可解析——import-algorithm.test.ts 同款先例）。
vi.mock('../../../../packages/project-io/src/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof ProjectIo>();
  return {
    ...actual,
    readProjectDocument: async (root: string) => {
      const real = async () => actual.readProjectDocument(root);
      if (!windowState.armed) {
        return real();
      }
      windowState.calls += 1;
      if (windowState.calls === 1) {
        return real(); // 锁外选锁用途：真实盘面（合法 v2）。
      }
      // 锁内版本门：盘面「已被换成非 v2」。importWriteGate 只读 kind，
      // 返回最小的非 v2 文档形状即可（测试替身，不构造完整 Project）。
      return {
        ok: true,
        value: { kind: 'v1', value: {}, rawText: '', rawDocument: {} },
      } as Awaited<ReturnType<typeof actual.readProjectDocument>>;
    },
  };
});

const LEGACY_FAMILY = { id: 'legacy', version: '1.0.0', digest: '0'.repeat(64) };

/** 全树递归快照：相对路径（POSIX 风格）→ 原始字节（与守卫测试同款口径）。 */
async function snapshotTree(root: string): Promise<Map<string, Buffer>> {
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

const roots: string[] = [];

async function makeV2Root(name: string): Promise<string> {
  const root = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
  }
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name,
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: LEGACY_FAMILY,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {} },
  });
  roots.push(root);
  return root;
}

afterEach(async () => {
  windowState.armed = false;
  windowState.calls = 0;
  for (const root of roots.splice(0)) {
    try {
      await rm(root, { recursive: true, force: true });
    } catch {
      // 留给下一轮 freshDir。
    }
  }
});

describe('真实锁 + 受控读盘窗口（锁外 v2 → 锁内非 v2）', () => {
  it('T9 锁内门拒写：precondition/invalid-state path=project.json，零写入、无锁残留', async () => {
    const root = await makeV2Root('v2-window-t9');
    const photos = await freshDir('v2-window-t9-photos');
    const photo = join(photos, 'golf.png');
    await writeFile(photo, makePng(8, 8, 140));

    const before = await snapshotTree(root);
    windowState.armed = true;
    windowState.calls = 0;
    const deps: ImportDeps = {
      appVersion: '0.0.0-test',
      now: () => new Date('2026-11-20T00:00:00.000Z'),
      newId: () => '01JD8Q2W3X4Y5Z6A7B8C9EY001',
      onFilesWritten: () => undefined,
    };

    const result = await applyImport(root, { directory: photos, files: [photo] }, deps);
    expect(result.ok).toBe(false);
    const failure = result as { precondition?: { reason?: string; path?: string } };
    expect(failure.precondition?.reason).toBe('invalid-state');
    expect(failure.precondition?.path).toBe('project.json');

    // 替身确实制造了窗口：第 1 次读盘真实（v2），第 2 次读盘非 v2。
    expect(windowState.calls).toBe(2);

    // 零写入：全树逐字节一致；产品锁已随命令结束释放。
    const after = await snapshotTree(root);
    expect([...after.keys()].sort()).toEqual([...before.keys()].sort());
    for (const [key, bytes] of before) {
      expect(after.get(key)?.equals(bytes)).toBe(true);
    }
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });
});
