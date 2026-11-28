import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import {
  DIAGNOSTIC_CODES,
  emit,
  getDiagnosticSpec,
  isDiagnosticCode,
} from '../../../packages/checks/src/index.js';
import type {
  Diagnostic,
  DiagnosticCode,
  DiagnosticParams,
  DiagnosticTarget,
  Severity,
  ParamValue,
} from '../../../packages/checks/src/index.js';

interface DocEntry {
  code: string;
  severity: Severity;
  category: 'save' | 'relation' | 'source' | 'publish';
  paramNames: string[];
  targetKinds: string[];
}

const CATEGORY_BY_DOC_LABEL = new Map<string, DocEntry['category']>([
  ['保存', 'save'],
  ['关系', 'relation'],
  ['源码', 'source'],
  ['发布', 'publish'],
]);

const diagnosticsUrl = new URL('../../../docs/specs/diagnostics.md', import.meta.url);
const checksUrl = new URL('../../../docs/specs/checks.md', import.meta.url);

const SECTION_START = '### 6.1';
const SECTION_END = '## 7.';

function readSection(url: URL, start: string, end: string): string {
  const text = readFileSync(url, 'utf8');
  const from = text.indexOf(start);
  const to = text.indexOf(end, from);
  if (from < 0 || to < 0) {
    throw new Error(`section not found: ${start}..${end}`);
  }
  return text.slice(from, to);
}

function parseType(raw: string): 'string' | 'number' | 'string[]' | 'boolean' {
  if (raw === 'string') {
    return 'string';
  }
  if (raw === 'number') {
    return 'number';
  }
  if (raw === 'string[]') {
    return 'string[]';
  }
  if (raw === 'boolean') {
    return 'boolean';
  }
  throw new Error(`unexpected param type: ${raw}`);
}

function parseTargetKinds(raw: string): string[] {
  if (raw.includes('受检实体本身')) {
    return [];
  }
  const match = /`([a-z]+)`/.exec(raw);
  if (match === null || match[1] === undefined) {
    throw new Error(`unexpected target cell: ${raw}`);
  }
  return [match[1]];
}

function parseDoc(): DocEntry[] {
  const section = readSection(diagnosticsUrl, SECTION_START, SECTION_END);
  const entries: DocEntry[] = [];
  for (const line of section.split(/\r?\n/u)) {
    if (!line.startsWith('| `')) {
      continue;
    }
    const cells = line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());
    if (cells.length !== 6) {
      throw new Error(`unexpected table row: ${line}`);
    }
    const [codeCell, severityCell, , paramsCell, targetCell, categoryCell] = cells;
    if (
      codeCell === undefined ||
      severityCell === undefined ||
      paramsCell === undefined ||
      targetCell === undefined ||
      categoryCell === undefined
    ) {
      continue;
    }
    const code = /^`([^`]+)`$/u.exec(codeCell)?.[1];
    if (code === undefined) {
      throw new Error(`unexpected code cell: ${codeCell}`);
    }
    const severity = severityCell as Severity;
    if (severity !== 'error' && severity !== 'warning' && severity !== 'info') {
      throw new Error(`unexpected severity: ${severityCell}`);
    }
    const category = CATEGORY_BY_DOC_LABEL.get(categoryCell);
    if (category === undefined) {
      throw new Error(`unexpected category cell: ${categoryCell}`);
    }
    const paramNames = [...paramsCell.matchAll(/`([a-zA-Z][a-zA-Z0-9]*): ([a-zA-Z[\]]+)`/gu)].map(
      (match) => {
        const name = match[1];
        const type = match[2];
        if (name === undefined || type === undefined) {
          throw new Error(`unexpected params cell: ${paramsCell}`);
        }
        parseType(type);
        return name;
      },
    );
    entries.push({
      code,
      severity,
      category,
      paramNames,
      targetKinds: parseTargetKinds(targetCell),
    });
  }
  return entries;
}

const DOC_ENTRIES = parseDoc();

function sampleValue(type: 'string' | 'number' | 'string[]' | 'boolean'): ParamValue {
  switch (type) {
    case 'string':
      return 'x';
    case 'number':
      return 0;
    case 'string[]':
      return ['a', 'b'];
    case 'boolean':
      return true;
  }
}

function parseParamTypes(
  paramsCell: string,
): Map<string, 'string' | 'number' | 'string[]' | 'boolean'> {
  const map = new Map<string, 'string' | 'number' | 'string[]' | 'boolean'>();
  for (const match of paramsCell.matchAll(/`([a-zA-Z]+): ([a-zA-Z[\]]+)`/gu)) {
    const name = match[1];
    const type = match[2];
    if (name !== undefined && type !== undefined) {
      map.set(name, parseType(type));
    }
  }
  return map;
}

const looseEmit = emit as unknown as (
  code: DiagnosticCode,
  params: DiagnosticParams,
  target: DiagnosticTarget,
) => Diagnostic;

describe('diagnostics.md §6 code 表对齐', () => {
  it('文档恰好 62 条，checks 的镜像与逐行一致', () => {
    expect(DOC_ENTRIES).toHaveLength(62);
    expect(DIAGNOSTIC_CODES).toHaveLength(62);
    expect(DOC_ENTRIES.map((entry) => entry.code)).toEqual(
      DIAGNOSTIC_CODES.map((spec) => spec.code),
    );
  });

  it('severity / 归类 / params 键集合 / target kind 与文档一致', () => {
    for (const entry of DOC_ENTRIES) {
      const spec = DIAGNOSTIC_CODES.find((candidate) => candidate.code === entry.code);
      expect(spec).toBeDefined();
      expect(spec?.severity).toBe(entry.severity);
      expect(spec?.category).toBe(entry.category);
      expect(spec?.params).toEqual(entry.paramNames);
      for (const kind of entry.targetKinds) {
        expect(spec?.targets).toContain(kind);
      }
    }
  });

  it('code 语法与 12 个段清单', () => {
    const segments = new Set([
      'address',
      'media',
      'work',
      'collection',
      'page',
      'project',
      'build',
      'git',
      'check',
      'template',
      'block',
      'migration',
    ]);
    for (const spec of DIAGNOSTIC_CODES) {
      const match = /^([a-z]+)\.([a-z0-9_]+)$/u.exec(spec.code);
      expect(match, spec.code).not.toBeNull();
      const segment = match?.[1];
      expect(segment !== undefined && segments.has(segment), spec.code).toBe(true);
      expect(spec.params.every((name) => /^[a-z][a-zA-Z0-9_]*$/u.test(name))).toBe(true);
    }
  });

  it('每条 code 都能用文档声明的类型构造诊断', () => {
    const paramsCellByCode = new Map<string, string>();
    const section = readSection(diagnosticsUrl, SECTION_START, SECTION_END);
    for (const line of section.split(/\r?\n/u)) {
      if (!line.startsWith('| `')) {
        continue;
      }
      const cells = line.split('|').slice(1, -1);
      const code = cells[0]?.trim().replaceAll('`', '');
      const paramsCell = cells[3];
      if (code !== undefined && paramsCell !== undefined) {
        paramsCellByCode.set(code, paramsCell);
      }
    }

    for (const entry of DOC_ENTRIES) {
      const spec = getDiagnosticSpec(entry.code as DiagnosticCode);
      const types = parseParamTypes(paramsCellByCode.get(entry.code) ?? '');
      const params: Record<string, ParamValue> = {};
      for (const name of spec.params) {
        params[name] = sampleValue(types.get(name) ?? 'string');
      }
      const targetKind = entry.targetKinds[0] ?? spec.targets[0];
      const diagnostic = looseEmit(entry.code as DiagnosticCode, params, {
        kind: (targetKind ?? 'project') as DiagnosticTarget['kind'],
        id: 'x',
      });
      expect(diagnostic.severity).toBe(entry.severity);
      expect(Object.keys(diagnostic.params).sort()).toEqual([...spec.params].sort());
    }
  });

  it('emit 拒绝未知 code、缺参数、错 target', () => {
    expect(isDiagnosticCode('address.too_long')).toBe(true);
    expect(isDiagnosticCode('nope.nope')).toBe(false);
    expect(() =>
      looseEmit('address.too_long', { slug: 'a', length: 1 }, { kind: 'address', id: 'zh:a' }),
    ).toThrow(/params mismatch/u);
    expect(() =>
      looseEmit('address.too_long', { slug: 'a', length: 1, max: 60 }, { kind: 'work', id: 'w1' }),
    ).toThrow(/target kind mismatch/u);
    expect(
      looseEmit(
        'address.too_long',
        { slug: 'a', length: 1, max: 60 },
        { kind: 'address', id: 'zh:a' },
      ),
    ).toMatchObject({ code: 'address.too_long', severity: 'error' });
    expect(() => getDiagnosticSpec('nope.nope' as DiagnosticCode)).toThrow(/unknown/u);
  });
});

describe('checks.md 与 code 表反向对齐', () => {
  it('规则引用的 code 都在 62 条表内', () => {
    const segments = new Set([
      'address',
      'media',
      'work',
      'collection',
      'page',
      'project',
      'build',
      'git',
      'check',
      'template',
      'block',
      'migration',
    ]);
    const text = readFileSync(checksUrl, 'utf8');
    const fileNameLike = /\.(json|md|css|mjs|ts|mts)$/u;
    const codes = new Set<string>();
    for (const match of text.matchAll(/`([a-z]+)\.([a-z0-9_]+)`/gu)) {
      const segment = match[1];
      const token = match[0].slice(1, -1);
      if (segment !== undefined && segments.has(segment) && !fileNameLike.test(token)) {
        codes.add(token);
      }
    }
    // CHK-10 用 `template.*`（15 条）概括，逐条引用的是其余 31 条。
    expect(codes.size).toBe(38);
    for (const code of codes) {
      expect(isDiagnosticCode(code), code).toBe(true);
    }
  });
});
