/**
 * `checkSwapCompatibility`：docs/specs/template-contract.md §10.1 的三条切换前检查。
 *
 * 三条的顺序是契约写死的：契约版本 → 页面 kind → 模块类型。短路顺序错的话，用户会在
 * 「版本不兼容」的报错里看到一堆无关的「缺 layout」，判断不了该先修哪个。
 */

import { describe, expect, it } from 'vitest';

import { checkSwapCompatibility } from '../../../packages/templates/src/index.js';
import type { TemplateBundle } from '../../../packages/templates/src/index.js';
import { bundleOf, failureCodes, failureParams, validManifest } from './helpers.js';

/** 造一个新模板束，只覆盖指定字段。 */
function nextBundle(patch: Record<string, unknown>): TemplateBundle {
  return bundleOf('', { ...validManifest(), ...patch });
}

/** 旧的当前模板：只提供 contractVersion 作为「运行时支持的版本」。 */
const current = bundleOf('');

describe('checkSwapCompatibility / 第 1 条：contractVersion 被支持', () => {
  it('正例：同契约版本可以切换', () => {
    const result = checkSwapCompatibility(current, nextBundle({}), {
      kinds: ['home'],
      moduleTypes: [],
    });
    expect(result.ok).toBe(true);
  });

  it('反例：新模板 contractVersion 更高 → template.contract_mismatch', () => {
    const result = checkSwapCompatibility(current, nextBundle({ contractVersion: 2 }), {
      kinds: [],
      moduleTypes: [],
    });
    expect(failureCodes(result)).toEqual(['template.contract_mismatch']);
    expect(failureParams(result)[0]).toMatchObject({ found: 2, supported: 1 });
  });
});

describe('checkSwapCompatibility / 第 2 条：layouts 覆盖本站实际用到的 kind', () => {
  it('正例：本站只用 home/about，新模板缺 custom 也能切', () => {
    const layouts = { ...validManifest().layouts } as Record<string, unknown>;
    delete layouts['custom'];
    const result = checkSwapCompatibility(current, nextBundle({ layouts }), {
      kinds: ['home', 'about'],
      moduleTypes: [],
    });
    expect(result.ok).toBe(true);
  });

  it('反例：本站用到 custom 而新模板没有该 layout → template.missing_layout', () => {
    const layouts = { ...validManifest().layouts } as Record<string, unknown>;
    delete layouts['custom'];
    const result = checkSwapCompatibility(current, nextBundle({ layouts }), {
      kinds: ['home', 'custom'],
      moduleTypes: [],
    });
    expect(failureCodes(result)).toEqual(['template.missing_layout']);
    expect(failureParams(result)[0]).toMatchObject({ pageKind: 'custom' });
  });
});

describe('checkSwapCompatibility / 第 3 条：accepts 覆盖实际模块类型', () => {
  it('正例：本站只有 catalog，新模板接受 catalog 即可', () => {
    const slots = [{ name: 'page.body', accepts: ['catalog'], required: true }];
    const result = checkSwapCompatibility(current, nextBundle({ slots }), {
      kinds: [],
      moduleTypes: ['catalog'],
    });
    expect(result.ok).toBe(true);
  });

  it('反例：本站有 section 而新模板只接受 catalog → template.module_not_accepted', () => {
    const slots = [{ name: 'page.body', accepts: ['catalog'], required: true }];
    const result = checkSwapCompatibility(current, nextBundle({ slots }), {
      kinds: [],
      moduleTypes: ['catalog', 'section'],
    });
    expect(failureCodes(result)).toEqual(['template.module_not_accepted']);
    expect(failureParams(result)[0]).toMatchObject({ moduleType: 'section' });
  });
});

describe('checkSwapCompatibility / §10.1 顺序短路', () => {
  it('三条同时不满足时只报第 1 条', () => {
    const layouts = { ...validManifest().layouts } as Record<string, unknown>;
    delete layouts['custom'];
    const slots = [{ name: 'page.body', accepts: ['catalog'], required: true }];
    const result = checkSwapCompatibility(
      current,
      nextBundle({ contractVersion: 2, layouts, slots }),
      {
        kinds: ['custom'],
        moduleTypes: ['section'],
      },
    );
    expect(failureCodes(result)).toEqual(['template.contract_mismatch']);
  });
});
