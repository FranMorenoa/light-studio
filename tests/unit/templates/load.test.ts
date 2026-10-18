/**
 * `loadTemplate`：docs/specs/template-contract.md §11 的 14 条加载校验。
 *
 * 每个 describe 对应表里的一条，名字带条目号；每条都有一正一反。反例只破坏一处，断言的是
 * **code + 定位参数**，不是「失败了就算」——只说失败，测不出「报错报到了别的条目上」。
 *
 * 顺序短路单独测一条：14 条必须按表序执行，遇 error 即停（§11 表头）。
 */

import { afterEach, describe, expect, it } from 'vitest';

import { loadTemplate, scanStyles } from '../../../packages/templates/src/index.js';
import type { Result, TemplateBundle } from '../../../packages/templates/src/index.js';
import {
  CONTRACT_VERSION,
  TEMPLATE_ID,
  failureCodes,
  failureParams,
  removeTempDir,
  validManifestJson,
  writeTemplateFixture,
} from './helpers.js';
import type { TemplateFixture } from './helpers.js';

/** 本文件造过的临时目录，`afterEach` 统一删。 */
let created: string[] = [];

afterEach(async () => {
  for (const dir of created) {
    await removeTempDir(dir);
  }
  created = [];
});

/** 造一个临时模板目录并按 §11 加载。 */
async function load(
  fixture: TemplateFixture = {},
  renderContractVersion: number = CONTRACT_VERSION,
): Promise<Result<TemplateBundle>> {
  const root = await writeTemplateFixture(created, fixture);
  return loadTemplate(root, { renderContractVersion });
}

/** 取成功结果里的模板束；失败时把诊断拼进断言消息，避免只看到一个 `undefined`。 */
function loaded(result: Result<TemplateBundle>): TemplateBundle {
  if (!result.ok) {
    throw new Error(`期望加载成功，实际诊断：${failureCodes(result).join(', ')}`);
  }
  return result.value;
}

describe('loadTemplate / §11 第 1 条：template.json 存在且是合法 JSON', () => {
  it('正例：目录里有合法 template.json 时加载成功', async () => {
    const bundle = loaded(await load());
    expect(bundle.manifest.templateId).toBe(TEMPLATE_ID);
    expect(bundle.dir.endsWith(TEMPLATE_ID)).toBe(true);
  });

  it('反例：没有 template.json → template.missing_manifest', async () => {
    const result = await load({ manifestText: null });
    expect(failureCodes(result)).toEqual(['template.missing_manifest']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      path: 'template.json',
    });
  });

  it('反例：JSON 语法错误 → template.invalid_json（reason=syntax，带行号）', async () => {
    const result = await load({ manifestText: '{\n  "templateId": 1\n  "version": "1.0.0"\n}\n' });
    expect(failureCodes(result)).toEqual(['template.invalid_json']);
    const [params] = failureParams(result);
    expect(params).toMatchObject({ path: 'template.json', reason: 'syntax' });
    expect(params?.['line']).toBeGreaterThan(0);
  });

  it('反例：JSON 合法但不符合 §4 → template.invalid_json（reason=schema:…）', async () => {
    const result = await load({ manifestText: '{"templateId": 42}\n' });
    expect(failureCodes(result)).toEqual(['template.invalid_json']);
    expect(String(failureParams(result)[0]?.['reason'])).toMatch(/^schema:/);
  });
});

describe('loadTemplate / §11 第 2 条：templateId 与目录名一致且格式合法', () => {
  it('正例：目录名与 templateId 相同', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：目录名与 templateId 不一致 → template.duplicate_id', async () => {
    const result = await load({ dirName: 'other-preset' });
    expect(failureCodes(result)).toEqual(['template.duplicate_id']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      directoryName: 'other-preset',
    });
  });

  it('反例：templateId 含下划线（§2 只许小写字母与连字符）→ template.duplicate_id', async () => {
    const manifest = validManifestJson();
    manifest['templateId'] = 'demo_preset';
    const result = await load({ manifest, dirName: 'demo_preset' });
    expect(failureCodes(result)).toEqual(['template.duplicate_id']);
  });
});

describe('loadTemplate / §11 第 3 条：contractVersion 等于运行时支持版本', () => {
  it('正例：模板写的版本与调用方传的一致', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：模板写的版本比运行时新 → template.contract_mismatch', async () => {
    const manifest = { ...validManifestJson(), contractVersion: CONTRACT_VERSION + 1 };
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.contract_mismatch']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      found: CONTRACT_VERSION + 1,
      supported: CONTRACT_VERSION,
    });
  });
});

describe('loadTemplate / §11 第 4 条：slots 名在封闭集内、无重复', () => {
  it('正例：声明的插槽都在 §6.1 的 10 个之内', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：自造插槽名 page.unknown → template.slot_unknown', async () => {
    const manifest = validManifestJson();
    const slots = manifest['slots'] as unknown[];
    slots.push({ name: 'page.unknown', accepts: [], required: false });
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.slot_unknown']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      slot: 'page.unknown',
      location: 'slots[3].name',
    });
  });

  it('反例：同一插槽重复声明 → template.slot_unknown', async () => {
    const manifest = validManifestJson();
    const slots = manifest['slots'] as unknown[];
    slots.push({ name: 'site.header', accepts: [], required: false });
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.slot_unknown']);
    expect(failureParams(result)[0]).toMatchObject({ slot: 'site.header' });
  });
});

describe('loadTemplate / §11 第 5 条：accepts 只含三类模块', () => {
  it('正例：page.body 接受 catalog/section/gallery', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：accepts 里出现 video → template.module_not_accepted', async () => {
    const manifest = validManifestJson();
    const slots = manifest['slots'] as { name: string; accepts: string[] }[];
    slots[1]?.accepts.push('video');
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.module_not_accepted']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      slot: 'page.body',
      moduleType: 'video',
    });
  });
});

describe('loadTemplate / §11 第 6 条：layouts 覆盖五类页面 kind', () => {
  it('正例：五类 kind 各有 layout', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：缺 custom → template.missing_layout', async () => {
    const manifest = validManifestJson();
    delete (manifest['layouts'] as Record<string, unknown>)['custom'];
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.missing_layout']);
    expect(failureParams(result)[0]).toMatchObject({ templateId: TEMPLATE_ID, pageKind: 'custom' });
  });
});

describe('loadTemplate / §11 第 7 条：layouts 引用的插槽都已声明', () => {
  it('正例：layout 里的插槽都出现在 slots[]', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：home 引用了未声明的 list.empty → template.slot_unknown', async () => {
    const manifest = validManifestJson();
    const layouts = manifest['layouts'] as Record<string, string[]>;
    layouts['home']?.push('list.empty');
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.slot_unknown']);
    expect(failureParams(result)[0]).toMatchObject({
      slot: 'list.empty',
      location: 'layouts.home',
    });
  });
});

describe('loadTemplate / §11 第 8 条：required 插槽至少被一种 layout 用到', () => {
  it('正例：所有 required 插槽都被 layout 用到时加载成功', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例（warning 级）：required 插槽没被任何 layout 用到，仍可加载', async () => {
    const manifest = validManifestJson();
    const slots = manifest['slots'] as unknown[];
    slots.push({ name: 'site.nav', accepts: [], required: true });
    // 第 8 条是 warning：不阻塞加载，也不进 Result 的 diagnostics（Result 只载 error，
    // 见 docs/records/2026-10-18-C-工作树手记.md A-03）。反例的判据就是「仍能加载」。
    expect((await load({ manifest })).ok).toBe(true);
  });
});

describe('loadTemplate / §11 第 9 条：tokens.allowed 全部存在于 ui-tokens', () => {
  it('正例：allowed 都是 ui-tokens 的 36 个令牌名', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例：自造令牌 --tpl-accent → template.token_unknown', async () => {
    const manifest = validManifestJson();
    (manifest['tokens'] as { allowed: string[] }).allowed.push('--tpl-accent');
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.token_unknown']);
    expect(failureParams(result)[0]).toMatchObject({ token: '--tpl-accent' });
  });
});

describe('loadTemplate / §11 第 10 条：styles 里的文件都存在且能被读', () => {
  it('正例：styles[] 列出的文件都在磁盘上', async () => {
    const bundle = loaded(await load());
    expect(bundle.styles.map((style) => style.path)).toEqual(['styles/main.css']);
  });

  it('反例：styles 指向不存在的文件 → template.style_missing', async () => {
    const manifest = { ...validManifestJson(), styles: ['styles/missing.css'] };
    const result = await load({ manifest });
    expect(failureCodes(result)).toEqual(['template.style_missing']);
    expect(failureParams(result)[0]).toMatchObject({ path: 'styles/missing.css' });
  });
});

describe('loadTemplate / §11 第 11 条：CSS 不用 !important 覆盖布局（TC-08）', () => {
  it('正例：没有 !important 的样式加载成功', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例（warning 级）：display: flex !important 仍可加载，但 scanStyles 能看见它', async () => {
    const result = await load({
      files: { 'styles/main.css': '.tpl-item {\n  display: flex !important;\n}\n' },
    });
    const bundle = loaded(result);
    const findings = scanStyles(bundle);
    expect(findings.ok).toBe(true);
    expect(findings.ok ? findings.value.importantOverrides : []).toMatchObject([
      { path: 'styles/main.css', line: 2, property: 'display' },
    ]);
  });
});

describe('loadTemplate / §11 第 12 条：样式体积 ≤ 200KB', () => {
  it('正例：小样式文件不触发预算告警', async () => {
    expect((await load()).ok).toBe(true);
  });

  it('反例（warning 级）：CSS 超过 200KB 仍可加载', async () => {
    const padding = `/*${'x'.repeat(210 * 1024)}*/\n`;
    const result = await load({
      files: { 'styles/main.css': `${padding}.tpl-canvas {\n  color: var(--ink);\n}\n` },
    });
    expect(result.ok).toBe(true);
  });
});

describe('loadTemplate / §11 第 13 条：CSS 无颜色字面量（TC-01）', () => {
  it('正例：颜色全走 var()，不产生 color_literal', async () => {
    const bundle = loaded(await load());
    const findings = scanStyles(bundle);
    expect(findings.ok ? findings.value.colorLiterals : []).toEqual([]);
  });

  it('反例（warning 级）：写死 #ddc28e 仍可加载，但 scanStyles 报出字面量与行号', async () => {
    const result = await load({
      files: { 'styles/main.css': '.tpl-canvas {\n  color: #ddc28e;\n}\n' },
    });
    const bundle = loaded(result);
    const findings = scanStyles(bundle);
    expect(findings.ok ? findings.value.colorLiterals : []).toMatchObject([
      { path: 'styles/main.css', line: 2, property: 'color', literal: '#ddc28e' },
    ]);
  });
});

describe('loadTemplate / §11 第 14 条：@media 断点落在白名单内（§7.2）', () => {
  it('正例：只用 480/767/1120/1600 四个断点', async () => {
    const result = await load({
      files: {
        'styles/main.css':
          '@media (max-width: 767px) {\n  .tpl-canvas {\n    color: var(--ink);\n  }\n}\n',
      },
    });
    expect(result.ok).toBe(true);
  });

  it('反例：900px 不在白名单 → template.breakpoint_unknown', async () => {
    const result = await load({
      files: {
        'styles/main.css':
          '@media (max-width: 900px) {\n  .tpl-canvas {\n    color: var(--ink);\n  }\n}\n',
      },
    });
    expect(failureCodes(result)).toEqual(['template.breakpoint_unknown']);
    expect(failureParams(result)[0]).toMatchObject({
      templateId: TEMPLATE_ID,
      breakpoint: 900,
    });
  });

  it('反例：断点单位不是 px（48em）→ template.breakpoint_unknown', async () => {
    const result = await load({
      files: {
        'styles/main.css':
          '@media (min-width: 48em) {\n  .tpl-canvas {\n    color: var(--ink);\n  }\n}\n',
      },
    });
    expect(failureCodes(result)).toEqual(['template.breakpoint_unknown']);
    expect(failureParams(result)[0]).toMatchObject({ breakpoint: 48 });
  });
});

describe('loadTemplate / §11 表头：遇 error 即停（顺序短路）', () => {
  it('第 2 条与第 3 条同时不满足时，只报第 2 条', async () => {
    const manifest = { ...validManifestJson(), contractVersion: CONTRACT_VERSION + 1 };
    const result = await load({ manifest, dirName: 'other-preset' });
    expect(failureCodes(result)).toEqual(['template.duplicate_id']);
  });
});
