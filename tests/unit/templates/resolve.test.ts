/**
 * `resolveTemplate`：docs/specs/template-contract.md §3.3（用户 `templates/` 与同名内置预设
 * **整目录覆盖、不合并、不继承**）+ T-Q02（覆盖要能让调用方提示用户）。
 *
 * 契约没写内置预设的根目录从哪来，本实现用可选字段 `builtinTemplatesDir` 兜住（手记 A-01），
 * 所以这里同时测「给了内置根」与「没给内置根」两种调用。
 */

import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { resolveTemplate } from '../../../packages/templates/src/index.js';
import type { Result, TemplateBundle } from '../../../packages/templates/src/index.js';
import {
  CONTRACT_VERSION,
  TEMPLATE_ID,
  failureCodes,
  failureParams,
  makeTempDir,
  removeTempDir,
  validManifestJson,
  writeTemplateFixture,
} from './helpers.js';

/** `resolveTemplate` 成功时的载荷。 */
interface Resolved {
  bundle: TemplateBundle;
  overridesBuiltin: boolean;
}

let created: string[] = [];

afterEach(async () => {
  for (const dir of created) {
    await removeTempDir(dir);
  }
  created = [];
});

/** 取成功载荷；失败时把 code 拼进消息。 */
function resolved(result: Result<Resolved>): Resolved {
  if (!result.ok) {
    throw new Error(`期望解析成功，实际诊断：${failureCodes(result).join(', ')}`);
  }
  return result.value;
}

/** 造一个「内置预设根」：其下唯一的模板目录名就是 `TEMPLATE_ID`。 */
async function makeBuiltinRoot(): Promise<string> {
  return dirname(await writeTemplateFixture(created));
}

/** 造一个「用户模板根」，同名目录里放一份可区分的声明（显示名 = marker）。 */
async function makeUserRoot(marker: string): Promise<string> {
  const manifest = { ...validManifestJson(), name: { 'zh-CN': marker, 'en-US': marker } };
  return dirname(await writeTemplateFixture(created, { manifest }));
}

describe('resolveTemplate / §3.3 用户整目录覆盖内置', () => {
  it('正例：用户目录有同名模板时用它，并标记 overridesBuiltin', async () => {
    const builtinTemplatesDir = await makeBuiltinRoot();
    const userTemplatesDir = await makeUserRoot('用户覆盖');

    const result = resolved(
      await resolveTemplate({
        preset: TEMPLATE_ID,
        userTemplatesDir,
        builtinTemplatesDir,
        renderContractVersion: CONTRACT_VERSION,
      }),
    );

    expect(result.overridesBuiltin).toBe(true);
    expect(result.bundle.manifest.name['zh-CN']).toBe('用户覆盖');
    expect(result.bundle.dir.startsWith(userTemplatesDir)).toBe(true);
  });

  it('反例：用户侧模板不合法时**不**回退到内置（§11.1 绝不静默退回默认模板）', async () => {
    const builtinTemplatesDir = await makeBuiltinRoot();
    const brokenManifest = { ...validManifestJson(), contractVersion: CONTRACT_VERSION + 1 };
    const userTemplatesDir = dirname(
      await writeTemplateFixture(created, { manifest: brokenManifest }),
    );

    const result = await resolveTemplate({
      preset: TEMPLATE_ID,
      userTemplatesDir,
      builtinTemplatesDir,
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(failureCodes(result)).toEqual(['template.contract_mismatch']);
  });
});

describe('resolveTemplate / 内置回退', () => {
  it('正例：用户目录里没有同名模板时用内置，overridesBuiltin 为 false', async () => {
    const builtinTemplatesDir = await makeBuiltinRoot();
    const userTemplatesDir = await makeTempDir('templates-user', created);

    const result = resolved(
      await resolveTemplate({
        preset: TEMPLATE_ID,
        userTemplatesDir,
        builtinTemplatesDir,
        renderContractVersion: CONTRACT_VERSION,
      }),
    );

    expect(result.overridesBuiltin).toBe(false);
    expect(result.bundle.dir.startsWith(builtinTemplatesDir)).toBe(true);
  });

  it('正例：用户模板根整个不存在时也回退内置', async () => {
    const builtinTemplatesDir = await makeBuiltinRoot();
    const missingUserRoot = join(builtinTemplatesDir, 'no-such-user-templates');

    const result = resolved(
      await resolveTemplate({
        preset: TEMPLATE_ID,
        userTemplatesDir: missingUserRoot,
        builtinTemplatesDir,
        renderContractVersion: CONTRACT_VERSION,
      }),
    );

    expect(result.overridesBuiltin).toBe(false);
  });

  it('反例：不传 builtinTemplatesDir 且用户目录没有同名模板 → template.missing_manifest', async () => {
    const userTemplatesDir = await makeTempDir('templates-user', created);

    const result = await resolveTemplate({
      preset: TEMPLATE_ID,
      userTemplatesDir,
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(failureCodes(result)).toEqual(['template.missing_manifest']);
    expect(failureParams(result)[0]).toMatchObject({ templateId: TEMPLATE_ID });
  });
});

describe('resolveTemplate / 入参防御', () => {
  it('反例：preset 不是合法 templateId（含路径分隔符）时直接拒绝，不拼路径', async () => {
    const result = await resolveTemplate({
      preset: '../../etc',
      userTemplatesDir: await makeTempDir('templates-user', created),
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(failureCodes(result)).toEqual(['template.missing_manifest']);
    expect(failureParams(result)[0]).toMatchObject({ templateId: '../../etc' });
  });

  it('反例：preset 为空串时拒绝', async () => {
    const result = await resolveTemplate({
      preset: '',
      userTemplatesDir: await makeTempDir('templates-user', created),
      renderContractVersion: CONTRACT_VERSION,
    });

    expect(failureCodes(result)).toEqual(['template.missing_manifest']);
  });
});
