/**
 * `project.json` 的读入与写出。
 *
 * 契约点：project-layout.md §3（原子替换、不做局部 patch）、data-model.md §6.4（形状）、
 * ARCHITECTURE.md §11.4（临时文件 + rename）、testing.md §7.1 `F-TX-01` / `F-TX-02`、
 * G2-19（版本过高时只读打开、拒绝写入）。
 *
 * 失败模型的分工也在这里被钉住：`project.schema_too_new` 走 `Result.ok === false`，
 * 「读不出 / 不是 JSON / 形状不合法」走 `ProjectFileError`（理由见 errors.ts）。
 */

import { readFile, readdir, writeFile } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import {
  canonicalJson,
  lockFilePath,
  ProjectFileError,
  projectFilePath,
  readLockInfo,
  readProject,
  readSchemaVersion,
  stableJson,
  writeProject,
  writeProjectLocked,
  type Project,
} from '../../../packages/project-io/src/index.js';
import { makeTempDir, removeTempDir, sampleProject, writeSampleProject } from './helpers.js';

const created: string[] = [];

afterEach(async () => {
  for (const dir of created.splice(0)) await removeTempDir(dir);
});

/** `ProjectFileError` 的断言糖：同时钉住 reason 与 path（机器可读的两个字段）。 */
async function expectFileError(promise: Promise<unknown>, reason: string, file: string) {
  await expect(promise).rejects.toBeInstanceOf(ProjectFileError);
  await promise.catch((error: unknown) => {
    expect((error as ProjectFileError).reason).toBe(reason);
    expect((error as ProjectFileError).path).toBe(file);
  });
}

describe('readProject', () => {
  it('读回合法文档，内容与写入时等价', async () => {
    const root = await makeTempDir('project-file', created);
    await writeSampleProject(root);

    const result = await readProject(root);
    expect(result).toEqual(expect.objectContaining({ ok: true }));
    if (!result.ok) throw new Error('unreachable');
    expect(result.value).toEqual(sampleProject());
  });

  it('容忍 UTF-8 BOM', async () => {
    const root = await makeTempDir('project-file', created);
    await writeFile(projectFilePath(root), `\uFEFF${JSON.stringify(sampleProject())}`, 'utf8');

    const result = await readProject(root);
    expect(result.ok).toBe(true);
  });

  it('文件不存在时抛 unreadable', async () => {
    const root = await makeTempDir('project-file', created);
    await expectFileError(readProject(root), 'unreadable', projectFilePath(root));
  });

  it('内容不是 JSON 时抛 invalid-json', async () => {
    const root = await makeTempDir('project-file', created);
    await writeFile(projectFilePath(root), '{ not json', 'utf8');
    await expectFileError(readProject(root), 'invalid-json', projectFilePath(root));
  });

  it('JSON 合法但形状不合法时抛 invalid-shape', async () => {
    const root = await makeTempDir('project-file', created);
    await writeFile(projectFilePath(root), JSON.stringify({ schemaVersion: '1' }), 'utf8');
    await expectFileError(readProject(root), 'invalid-shape', projectFilePath(root));
  });

  it('schemaVersion 过高时返回 Result.ok === false 而不是抛异常', async () => {
    const root = await makeTempDir('project-file', created);
    await writeFile(projectFilePath(root), JSON.stringify({ schemaVersion: 2 }), 'utf8');

    const result = await readProject(root);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('unreachable');

    expect(result.diagnostics).toHaveLength(1);
    const diagnostic = result.diagnostics[0];
    expect(diagnostic).toEqual(
      expect.objectContaining({
        code: 'project.schema_too_new',
        severity: 'error',
        params: { found: 2, supported: 1 },
        target: { kind: 'project', id: 'project.json' },
      }),
    );
    // evidence.path 必须指到出错的那个文件，界面才能跳转。
    expect(diagnostic?.evidence?.path).toBe(projectFilePath(root));
  });
});

describe('readSchemaVersion', () => {
  it('读到版本号', async () => {
    const root = await makeTempDir('project-file', created);
    await writeSampleProject(root);
    expect(await readSchemaVersion(root)).toBe(1);
  });

  it('读不到时返回 null，不抛异常', async () => {
    const root = await makeTempDir('project-file', created);
    expect(await readSchemaVersion(root)).toBeNull();

    await writeFile(projectFilePath(root), '{ not json', 'utf8');
    expect(await readSchemaVersion(root)).toBeNull();
  });
});

describe('writeProject', () => {
  it('落盘内容等于 stableJson：键序固定、两空格缩进、末尾一个 LF、无 BOM', async () => {
    const root = await makeTempDir('project-file', created);
    const project = sampleProject();

    await writeProject(root, project);

    const bytes = await readFile(projectFilePath(root));
    // F-TX-01：不得有 BOM。
    expect([bytes[0], bytes[1], bytes[2]]).not.toEqual([0xef, 0xbb, 0xbf]);

    const text = bytes.toString('utf8');
    expect(text).toBe(stableJson(project));
    expect(text.endsWith('\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(false);
  });

  it('写完后目录里不留 *.tmp（F-TX-01）', async () => {
    const root = await makeTempDir('project-file', created);
    await writeProject(root, sampleProject());

    const entries = await readdir(root);
    expect(entries).toEqual(['project.json']);
  });

  it('覆盖写是整文件替换，不产生局部 patch', async () => {
    const root = await makeTempDir('project-file', created);
    await writeProject(root, sampleProject());
    await writeProject(root, sampleProject({ site: { ...sampleProject().site, name: '新名字' } }));

    const result = await readProject(root);
    if (!result.ok) throw new Error('unreachable');
    expect(result.value.site.name).toBe('新名字');
  });

  it('写入前先做形状校验：坏数据不落盘，旧内容保持不变（F-TX-02 的同一思路）', async () => {
    const root = await makeTempDir('project-file', created);
    await writeSampleProject(root);
    const before = await readFile(projectFilePath(root), 'utf8');

    const broken = { ...sampleProject(), schemaVersion: 7 } as unknown as Project;
    await expect(writeProject(root, broken)).rejects.toBeInstanceOf(ProjectFileError);

    expect(await readFile(projectFilePath(root), 'utf8')).toBe(before);
    // 校验失败发生在写盘之前，所以连临时文件都不该出现。
    expect(await readdir(root)).toEqual(['project.json']);
  });

  it('写入的键序是排序后的（与 canonicalJson 同口径，只是带缩进）', async () => {
    const root = await makeTempDir('project-file', created);
    await writeProject(root, sampleProject());

    const text = await readFile(projectFilePath(root), 'utf8');
    // 顶层键按码元序：addresses < navigation < schemaVersion < settings < site
    const order = ['addresses', 'navigation', 'schemaVersion', 'settings', 'site'].map((key) =>
      text.indexOf(`"${key}"`),
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // 缩进是两空格，不是 tab。
    expect(text).toContain('\n  "schemaVersion": 1,');
  });

  it('round-trip：写出去再读回来与原对象等价', async () => {
    const root = await makeTempDir('project-file', created);
    const project = sampleProject();

    await writeProject(root, project);
    const result = await readProject(root);
    if (!result.ok) throw new Error('unreachable');

    // 用 canonicalJson 比较：忽略 undefined 与键序，只看语义。
    expect(canonicalJson(result.value)).toBe(canonicalJson(project));
  });
});

describe('writeProjectLocked：写之前先取锁（AGENTS.md 红线 7）', () => {
  const context = { appVersion: '0.1.0' };

  /** 直接放一把别人的锁，绕开被测的获取逻辑（构造前置状态）。 */
  async function writeForeignLock(root: string): Promise<void> {
    const record = {
      pid: 4242,
      host: 'OTHER-PC',
      startedAt: '2026-10-18T09:00:00.000Z',
      appVersion: '0.1.0',
    };
    await writeFile(lockFilePath(root), `${JSON.stringify(record, null, 2)}\n`, 'utf8');
  }

  it('没人持锁时写完即释放：内容落盘，锁文件消失', async () => {
    const root = await makeTempDir('project-file', created);
    await writeSampleProject(root);

    const result = await writeProjectLocked(root, sampleProject(), context);
    expect(result.ok).toBe(true);

    expect(await readLockInfo(root)).toEqual({ ok: true, value: null });
    expect(await readProject(root)).toMatchObject({ ok: true });
  });

  it('别人持锁时返回 git.lock_conflict，且 project.json 一个字节都不动', async () => {
    const root = await makeTempDir('project-file', created);
    await writeSampleProject(root);
    const before = await readFile(projectFilePath(root), 'utf8');
    await writeForeignLock(root);

    const result = await writeProjectLocked(root, sampleProject(), context);
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error('预期被锁拦下');

    expect(result.diagnostics[0]).toMatchObject({
      code: 'git.lock_conflict',
      params: { lockPath: lockFilePath(root), pid: 4242, holder: 'OTHER-PC' },
    });

    expect(await readFile(projectFilePath(root), 'utf8')).toBe(before);
  });

  it('session 模式：写完锁仍在（界面刷新不自动解锁，红线 7）', async () => {
    const root = await makeTempDir('project-file', created);

    const result = await writeProjectLocked(root, sampleProject(), {
      ...context,
      mode: 'session',
      sessionId: 'SESSION-1',
    });
    expect(result.ok).toBe(true);

    const held = await readLockInfo(root);
    expect(held.ok && held.value).toMatchObject({
      mode: 'session',
      sessionId: 'SESSION-1',
      appVersion: '0.1.0',
    });
  });

  it('形状不合法时抛 ProjectFileError，且失败后不占着锁', async () => {
    const root = await makeTempDir('project-file', created);

    await expectFileError(
      writeProjectLocked(root, { schemaVersion: 1 } as unknown as Project, context),
      'invalid-shape',
      projectFilePath(root),
    );
    expect(await readLockInfo(root)).toEqual({ ok: true, value: null });
  });
});
