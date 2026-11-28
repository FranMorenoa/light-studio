import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { DIAGNOSTIC_CODES } from '../../../packages/checks/src/index.js';
import {
  VALIDATION_CODES,
  codesBySegment,
  codesByStage,
  getDiagnosticSpec,
  getParamKeys,
  getSegment,
  getSeverity,
  getStage,
  getTargetKinds,
  isKnownCode,
} from '../../../packages/validation/src/index.js';
import type {
  DiagnosticStage,
  DiagnosticSeverity,
} from '../../../packages/validation/src/index.js';

interface DocRow {
  readonly code: string;
  readonly severity: string;
  readonly stage: string;
  readonly params: readonly string[];
}

const STAGE_BY_LABEL: Readonly<Record<string, DiagnosticStage>> = {
  保存: 'save',
  关系: 'relation',
  源码: 'source',
  发布: 'publish',
};

/** 直接解析冻结契约里的 code 表，保证镜像目录不会与 docs 漂移。 */
function parseDocTable(): DocRow[] {
  const text = readFileSync(new URL('../../../docs/specs/diagnostics.md', import.meta.url), 'utf8');
  const rows: DocRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    const head = /^\| `([a-z0-9_.]+)` \| (error|warning|info) \|/.exec(line);
    if (head === null) {
      continue;
    }
    const cells = line.split('|').map((cell) => cell.trim());
    const paramsCell = cells[4] ?? '';
    const params = [...paramsCell.matchAll(/`([A-Za-z][A-Za-z0-9]*):/g)].map(
      (match) => match[1] ?? '',
    );
    rows.push({
      code: head[1] ?? '',
      severity: head[2] ?? '',
      stage: cells[6] ?? '',
      params,
    });
  }
  return rows;
}

describe('62 条 code 目录', () => {
  it('数量、唯一性与冻结契约的诊断表逐条一致', () => {
    const rows = parseDocTable();
    expect(rows).toHaveLength(62);
    expect(VALIDATION_CODES).toHaveLength(62);
    expect(new Set(VALIDATION_CODES.map((spec) => spec.code)).size).toBe(62);
    expect(VALIDATION_CODES.map((spec) => spec.code)).toEqual(rows.map((row) => row.code));

    for (const [index, row] of rows.entries()) {
      const spec = VALIDATION_CODES[index];
      expect(spec).toBeDefined();
      if (spec === undefined) {
        continue;
      }
      expect(spec.severity, spec.code).toBe(row.severity);
      expect(spec.stage, spec.code).toBe(STAGE_BY_LABEL[row.stage]);
      expect(spec.params, spec.code).toEqual(row.params);
    }
  });

  it('严重级与时机分布符合 diagnostics.md', () => {
    const bySeverity: Record<DiagnosticSeverity, number> = { error: 0, warning: 0, info: 0 };
    for (const spec of VALIDATION_CODES) {
      bySeverity[spec.severity] += 1;
    }
    expect(bySeverity).toEqual({ error: 51, warning: 10, info: 1 });
    expect(codesByStage('save')).toHaveLength(17);
    expect(codesByStage('relation')).toHaveLength(14);
    expect(codesByStage('source')).toHaveLength(22);
    expect(codesByStage('publish')).toHaveLength(9);
    expect(codesBySegment('template')).toHaveLength(17);
    expect(codesBySegment('address')).toHaveLength(5);
    expect(codesBySegment('block')).toHaveLength(11);
    expect(codesBySegment('migration')).toHaveLength(1);
  });

  it('与 packages/checks 的注册表逐条对拍', () => {
    expect(DIAGNOSTIC_CODES).toHaveLength(VALIDATION_CODES.length);
    expect(DIAGNOSTIC_CODES.map((spec) => spec.code)).toEqual(
      VALIDATION_CODES.map((spec) => spec.code),
    );
    for (const [index, spec] of VALIDATION_CODES.entries()) {
      const checksSpec = DIAGNOSTIC_CODES[index];
      expect(checksSpec).toBeDefined();
      if (checksSpec === undefined) {
        continue;
      }
      expect(checksSpec.severity, spec.code).toBe(spec.severity);
      expect(checksSpec.params, spec.code).toEqual(spec.params);
      expect(checksSpec.category, spec.code).toBe(spec.stage);
      for (const kind of checksSpec.targets) {
        expect(spec.targets, spec.code).toContain(kind);
      }
    }
  });

  it('查表入口按 code 返回严重级、时机、段名、字段与 target 种类', () => {
    expect(getSeverity('media.sha256_mismatch')).toBe('error');
    expect(getStage('media.sha256_mismatch')).toBe('relation');
    expect(getSegment('media.sha256_mismatch')).toBe('media');
    expect(getParamKeys('media.sha256_mismatch')).toEqual(['assetId', 'expected', 'actual']);
    expect(getTargetKinds('media.sha256_mismatch')).toEqual(['asset']);

    const spec = getDiagnosticSpec('check.result_stale');
    expect(spec).toEqual({
      code: 'check.result_stale',
      severity: 'warning',
      stage: 'relation',
      segment: 'check',
      params: ['checkId', 'ruleId', 'scopes'],
      targets: ['check'],
    });

    expect(getSeverity('no.such_code')).toBeUndefined();
    expect(getDiagnosticSpec('no.such_code')).toBeUndefined();
    expect(isKnownCode('build.stale')).toBe(true);
    expect(isKnownCode('build.href_strategy_mismatch')).toBe(false);
  });

  it('每个 code 的 params 都是 camelCase 字段名', () => {
    for (const spec of VALIDATION_CODES) {
      for (const key of spec.params) {
        expect(key, spec.code).toMatch(/^[a-z][A-Za-z0-9]*$/u);
      }
    }
  });
});
