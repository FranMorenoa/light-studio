/**
 * v1 模板合约测试夹具目录：tests/fixtures/legacy-test-templates/<preset>/（v1 模板已于 ADR-0101 退役）。
 *
 * 这里读盘加载最小 legacy 夹具，验证 templates 包对 v1 manifest 与样式扫描的契约行为。
 */

import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { BREAKPOINTS } from '../../../packages/ui-tokens/src/index.js';

import {
  SLOT_NAMES,
  collectPresetFiles,
  loadTemplate,
  scanStyles,
} from '../../../packages/templates/src/index.js';
import { BUILTIN_TEMPLATES_DIR, CONTRACT_VERSION, failureCodes } from './helpers.js';

/** 真实内置预设目录名（升序）。 */
const PRESETS: string[] = readdirSync(BUILTIN_TEMPLATES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

/** 加载某套预设；失败时把 code 拼进断言消息。 */
async function loadPreset(preset: string) {
  const result = await loadTemplate(`${BUILTIN_TEMPLATES_DIR}/${preset}`, {
    renderContractVersion: CONTRACT_VERSION,
  });
  if (!result.ok) {
    throw new Error(`预设 ${preset} 未通过加载校验：${failureCodes(result).join(', ')}`);
  }
  return result.value;
}

describe('v1 模板合约夹具 / §3.2 至少两套', () => {
  it('tests/fixtures/legacy-test-templates/ 下至少有 2 个预设目录', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(2);
  });
});

for (const preset of PRESETS) {
  describe(`内置预设 ${preset}`, () => {
    it('真实目录能过 §11 的 14 条校验', async () => {
      const bundle = await loadPreset(preset);
      expect(bundle.manifest.templateId).toBe(preset);
      expect(bundle.manifest.contractVersion).toBe(CONTRACT_VERSION);
    });

    it('声明了全部 10 个插槽，且 page.body 能吃下三类模块', async () => {
      const bundle = await loadPreset(preset);
      const declared = bundle.manifest.slots.map((slot) => slot.name).sort();
      expect(declared).toEqual([...SLOT_NAMES].sort());

      const body = bundle.manifest.slots.find((slot) => slot.name === 'page.body');
      expect(body?.accepts).toEqual(['catalog', 'section', 'gallery']);
    });

    it('样式通过 scanStyles：断点都在白名单、无写死颜色', async () => {
      const bundle = await loadPreset(preset);
      const findings = scanStyles(bundle);
      expect(findings.ok).toBe(true);
      if (!findings.ok) {
        return;
      }
      const allowed = new Set<number>(BREAKPOINTS);
      expect(findings.value.breakpoints.filter((item) => !allowed.has(item.breakpoint))).toEqual(
        [],
      );
      expect(findings.value.colorLiterals).toEqual([]);
      expect(findings.value.photoFilters).toEqual([]);
      expect(findings.value.importantOverrides).toEqual([]);
    });

    it('collectPresetFiles 只含 digest 白名单内的文件', async () => {
      const bundle = await loadPreset(preset);
      const paths = collectPresetFiles(bundle).map((file) => file.path);

      expect(paths).toContain('template.json');
      for (const style of bundle.manifest.styles) {
        expect(paths).toContain(style);
      }
      expect(paths.filter((path) => !/\.(?:json|css|svg|woff2)$/i.test(path))).toEqual([]);
    });
  });
}
