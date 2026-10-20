/**
 * `listTemplates`（ADR-0031 / D-163）：内置与项目模板合并、同 id 项目优先、无效跳过。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { listTemplates } from '../../../packages/templates/src/index.js';
import {
  CONTRACT_VERSION,
  DEFAULT_STYLE,
  makeTempDir,
  removeTempDir,
  validManifestJson,
} from './helpers.js';

let created: string[] = [];

afterEach(async () => {
  for (const dir of created) {
    await removeTempDir(dir);
  }
  created = [];
});

async function writeTemplate(
  root: string,
  id: string,
  name: string,
  overrides: Readonly<Record<string, unknown>> = {},
): Promise<void> {
  const dir = join(root, id);
  await mkdir(join(dir, 'styles'), { recursive: true });
  const manifest = {
    ...validManifestJson(),
    templateId: id,
    name: { 'zh-CN': name, en: name },
    ...overrides,
  };
  await writeFile(join(dir, 'template.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  await writeFile(join(dir, 'styles', 'main.css'), DEFAULT_STYLE, 'utf8');
}

describe('listTemplates / 合并口径', () => {
  it('内置与项目同列，按 templateId 排序；同 id 项目模板覆盖内置', async () => {
    const builtin = await makeTempDir('templates-list-builtin', created);
    const user = await makeTempDir('templates-list-user', created);
    await writeTemplate(builtin, 'alpha-preset', '内置 Alpha');
    await writeTemplate(builtin, 'shared-preset', '内置 Shared');
    await writeTemplate(user, 'shared-preset', '项目 Shared');
    await writeTemplate(user, 'zeta-preset', '项目 Zeta');

    const listed = await listTemplates({
      builtinTemplatesDir: builtin,
      userTemplatesDir: user,
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(listed.map((entry) => entry.templateId)).toEqual([
      'alpha-preset',
      'shared-preset',
      'zeta-preset',
    ]);
    expect(listed.map((entry) => entry.source)).toEqual(['builtin', 'project', 'project']);
    expect(listed.find((entry) => entry.templateId === 'shared-preset')?.name['zh-CN']).toBe(
      '项目 Shared',
    );
    expect(listed.every((entry) => entry.valid)).toBe(true);
    const alpha = listed[0];
    expect(alpha?.contractVersion).toBe(CONTRACT_VERSION);
    expect(alpha?.slots.some((slot) => slot.name === 'page.body')).toBe(true);
  });

  it('无效项目模板跳过；同 id 覆盖内置时也不回退展示内置', async () => {
    const builtin = await makeTempDir('templates-list-builtin', created);
    const user = await makeTempDir('templates-list-user', created);
    await writeTemplate(builtin, 'shared-preset', '内置 Shared');
    await writeTemplate(builtin, 'good-preset', '内置 Good');
    await writeTemplate(user, 'shared-preset', '坏 Shared', {
      contractVersion: CONTRACT_VERSION + 1,
    });
    await writeTemplate(user, 'broken-preset', '坏 Good', { layouts: {} });

    const listed = await listTemplates({
      builtinTemplatesDir: builtin,
      userTemplatesDir: user,
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(listed.map((entry) => entry.templateId)).toEqual(['good-preset']);
    expect(listed[0]?.source).toBe('builtin');
  });

  it('目录不存在按空处理；点开头目录不进清单', async () => {
    const user = await makeTempDir('templates-list-user', created);
    await writeTemplate(user, 'visible-preset', '可见');
    await writeTemplate(user, '.hidden-preset', '隐藏');

    const listed = await listTemplates({
      builtinTemplatesDir: join(user, 'missing-builtin'),
      userTemplatesDir: user,
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(listed.map((entry) => entry.templateId)).toEqual(['visible-preset']);
  });
});
