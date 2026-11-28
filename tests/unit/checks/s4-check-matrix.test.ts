import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Diagnostic, ResolvedPageBlocks } from '../../../packages/core-schema/src/index.js';
import { buildBlockCheckInput } from '../../../packages/skill-cli/src/check-input.js';
import { runChecks } from '../../../packages/skill-cli/src/check-run.js';
import { isKnownCode } from '../../../packages/validation/src/index.js';
import { hash, instance, page, resource, review, snapshot } from '../compose/block-helpers.js';

const CHECKED_AT = '2026-11-04T00:00:00.000Z';

const BLOCK_CODES = [
  'block.incompatible',
  'block.params_invalid',
  'block.binding_missing',
  'block.content_insufficient',
  'block.empty',
  'block.overflow',
  'block.fallback_unconfirmed',
] as const;

const EN_DIAGNOSTICS = 'packages/i18n/src/messages/en/diagnostics.json';
const ZH_DIAGNOSTICS = 'packages/i18n/src/messages/zh-CN/diagnostics.json';
const AUDIT_PATH = 'docs/dev/w16-s4-reference-audit.json';

/** 诊断字段是契约（checks.md §5）：只允许这四个键，多一个少一个都算改契约。 */
function expectFourFields(diagnostics: readonly Diagnostic[]): void {
  for (const diagnostic of diagnostics) {
    expect(Object.keys(diagnostic).sort()).toEqual(['code', 'params', 'severity', 'target']);
    expect(isKnownCode(diagnostic.code)).toBe(true);
  }
}

/** 跑一条规则（`only` 赢过 `level`），用来证明「条件真的成立」。 */
function runOnly(input: Awaited<ReturnType<typeof buildBlockCheckInput>>, ruleId: string) {
  return runChecks(input, {
    only: [ruleId],
    levels: [],
    checkedAt: CHECKED_AT,
    inputs: [],
    sha256Hex: hash,
  });
}

function linksInput() {
  const selected = page([
    instance({
      type: 'links',
      entries: [
        {
          label: { zh: '链接', en: 'link' },
          target: { type: 'page', pageId: 'P2' },
        },
      ],
    }),
  ]);
  const content = snapshot([selected, page([], 'P2')]);
  return {
    ...content,
    project: {
      ...content.project,
      addresses: {
        zh: { P1: 'index', P2: 'photos' },
        en: { P1: 'index' },
      },
    },
    resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'links' as const }] })],
  };
}

/** 页面结构（与 locale 文本无关的那部分）：用来断言两门语言解析的是同一份内容。 */
function structure(resolved: ResolvedPageBlocks) {
  return resolved.blocks.map((block) => ({
    instanceId: block.instanceId,
    blockId: block.blockId,
    blockVersion: block.blockVersion,
    variantId: block.variantId,
    params: block.params,
    inputs: Object.fromEntries(
      Object.entries(block.inputs).map(([name, input]) => [name, input.type]),
    ),
  }));
}

function pagesByLocale(
  blockPages: readonly ResolvedPageBlocks[],
  locale: string,
): readonly ResolvedPageBlocks[] {
  return blockPages.filter((resolved) => resolved.locale === locale);
}

async function readI18n(relativePath: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(process.cwd(), relativePath), 'utf8')) as Record<
    string,
    unknown
  >;
}

function placeholders(message: string): readonly string[] {
  return [...message.matchAll(/\{([A-Za-z0-9_]+)\}/gu)].map((match) => match[1]!);
}

interface AuditRecord {
  readonly id: string;
  readonly status: 'covered' | 'existing-coverage' | 'not-applicable';
  readonly pixelClosure: boolean | 'partial';
  readonly guardOnly: boolean;
  readonly expectedCodes: readonly string[];
  readonly test: string | null;
  readonly notes: string;
}

interface AuditDocument {
  readonly schema: string;
  readonly referenceScenarios: readonly AuditRecord[];
  readonly checkScenarios: readonly AuditRecord[];
  readonly diagnostics: {
    readonly fields: readonly string[];
    readonly blockCodes: readonly string[];
    readonly i18n: {
      readonly locales: readonly { readonly locale: string; readonly path: string }[];
    };
    readonly coverage: readonly { readonly code: string; readonly test: string }[];
  };
}

describe('S4 check matrix', () => {
  it('resolves both locales from one snapshot and changes only the locale address fact', async () => {
    const input = await buildBlockCheckInput(linksInput(), { ...review, locales: ['zh', 'en'] });
    const blockPages = input.blockPages ?? [];
    const zhPages = pagesByLocale(blockPages, 'zh');
    const enPages = pagesByLocale(blockPages, 'en');

    // 同一 snapshot ⇒ 页面序列与快照摘要一致；两门语言的页面/块内容同构。
    expect(zhPages.map((resolved) => resolved.pageId)).toEqual(['P1', 'P2']);
    expect(enPages.map((resolved) => resolved.pageId)).toEqual(['P1', 'P2']);
    expect(new Set(blockPages.map((resolved) => resolved.snapshotDigest)).size).toBe(1);

    const zhP1 = zhPages.find((resolved) => resolved.pageId === 'P1')!;
    const enP1 = enPages.find((resolved) => resolved.pageId === 'P1')!;
    expect(structure(enP1)).toEqual(structure(zhP1));
    // state 的差异同样只来自地址事实：中文 ready，英文因缺地址被 blocked。
    expect(zhP1.blocks[0]!.state).toBe('ready');
    expect(enP1.blocks[0]!.state).toBe('blocked');
    expect(enP1.dependencies.assetIds).toEqual(zhP1.dependencies.assetIds);
    expect(enP1.dependencies.workIds).toEqual(zhP1.dependencies.workIds);
    expect(enP1.dependencies.collectionIds).toEqual(zhP1.dependencies.collectionIds);
    // 链接引用只进 references（守卫），不消费像素。
    expect(enP1.dependencies.references).toEqual(zhP1.dependencies.references);
    expect(zhP1.dependencies.references).toMatchObject([
      { kind: 'page', entityId: 'P2', pageId: 'P1' },
    ]);

    // 差异只来自地址事实：中文 href 有值，英文 href 为空；target 与条目数相同。
    const zhLink = zhP1.blocks[0]!.inputs['content']!;
    const enLink = enP1.blocks[0]!.inputs['content']!;
    expect(zhLink.value).toMatchObject([{ target: { type: 'page', pageId: 'P2' } }]);
    expect(enLink.value).toMatchObject([{ target: { type: 'page', pageId: 'P2' } }]);
    const zhHref = (zhLink.value as { href: string | null }[])[0]!.href;
    const enHref = (enLink.value as { href: string | null }[])[0]!.href;
    expect(zhHref).toBe('/photos/photos/');
    expect(enHref).toBeNull();
    expect(zhLink.status).toBe('ready');
    expect(enLink.status).toBe('missing');

    // 诊断差异也只有这一条：英文缺 P2 地址 ⇒ 一条 binding_missing（kind=address）。
    expect(zhP1.diagnostics).toEqual([]);
    expect(enP1.diagnostics).toHaveLength(1);
    expectFourFields(enP1.diagnostics);
    expect(enP1.diagnostics[0]).toMatchObject({
      code: 'block.binding_missing',
      severity: 'error',
      target: { kind: 'page', id: 'P1' },
      params: {
        blockId: 'wall',
        instanceId: 'I1',
        inputName: 'content',
        kind: 'address',
        entityId: 'P2',
      },
    });
    expect(zhP1.contentReady).toBe(true);
    expect(enP1.contentReady).toBe(false);
    expect(zhPages.find((resolved) => resolved.pageId === 'P2')!.diagnostics).toEqual([]);
    expect(enPages.find((resolved) => resolved.pageId === 'P2')!.diagnostics).toEqual([]);
  });

  it('returns only CHK-10 when selected and still proves its conditions are live', async () => {
    const base = snapshot([page([instance(undefined, { variantId: 'absent' })])]);
    const input = await buildBlockCheckInput(
      {
        ...base,
        // CHK-03 条件：同一语言下 W1/W2 共用 slug 'one'。
        project: {
          ...base.project,
          addresses: {
            zh: { P1: 'index', W1: 'one', W2: 'one' },
            en: { P1: 'index', W1: 'one', W2: 'one' },
          },
        },
        // CHK-08 条件：单成员组照 W4。
        works: [
          ...base.works,
          {
            id: 'W4',
            kind: 'series',
            title: 'lonely',
            members: ['A2'],
            coverAssetId: null,
            sceneNotes: {},
            text: { zh: '单成员' },
            customFields: [],
            createdAt: '2026-11-04T00:00:00.000Z',
            withdrawn: false,
          },
        ],
      },
      review,
    );

    // 先证明这些条件确实会触发：否则下一条「只返回 CHK-10」可能只是没条件。
    const addressRun = runOnly(input, 'CHK-03');
    expect(addressRun.conclusions.map((item) => item.ruleId)).toEqual(['CHK-03']);
    expect(addressRun.diagnostics.map((item) => item.code)).toContain('address.duplicate');
    const workRun = runOnly(input, 'CHK-08');
    expect(workRun.conclusions.map((item) => item.ruleId)).toEqual(['CHK-08']);
    expect(workRun.diagnostics.map((item) => item.code)).toContain('work.series_single_member');

    const run = runOnly(input, 'CHK-10');
    expect(run.conclusions).toHaveLength(1);
    const conclusion = run.conclusions[0]!;
    expect(conclusion).toMatchObject({
      checkId: `CHK-10:${CHECKED_AT}`,
      ruleId: 'CHK-10',
      level: 'source',
      verdict: 'fail',
      checkedAt: CHECKED_AT,
      inputs: [],
      externalInputs: [],
    });
    expect(conclusion.inputDigest).toMatch(/^[0-9a-f]{64}$/u);
    // 不是「没执行的通过」：CHK-10 真的跑了 block 的 save/source 内容检查。
    expect(conclusion.diagnostics.length).toBeGreaterThan(0);
    expect(conclusion.diagnostics.map((item) => item.code)).toContain('block.incompatible');
    expect(run.diagnostics.map((item) => item.code)).not.toContain('address.duplicate');
    expect(run.diagnostics.map((item) => item.code)).not.toContain('work.series_single_member');
    expect(run.conclusions.some((item) => item.ruleId.startsWith('W16-BLOCK-'))).toBe(false);
    expect(run.conclusions.every((item) => item.ruleId === 'CHK-10')).toBe(true);
  });

  it('reports the seven S4 block diagnostics with four fields, known codes and localized messages', async () => {
    const defaultResource = resource();
    const base = snapshot([
      page([instance(undefined, { variantId: 'absent' })], 'P1'),
      page([instance(undefined, { params: { zoom: 2 } })], 'P2'),
      page([instance({ type: 'works', workIds: ['absent'] })], 'P3'),
      page([instance({ type: 'works', workIds: [] })], 'P4'),
      page([instance({ type: 'works', workIds: ['W1'] }, { variantId: 'tight' })], 'P5'),
      page([instance({ type: 'works', workIds: ['W1', 'W2'] }, { variantId: 'max' })], 'P6'),
      page(
        [
          instance(
            { type: 'works', workIds: ['W1'] },
            {
              variantId: 'loose',
              fallbacks: {
                content: { mode: 'neutral-insufficient', acknowledgedDigest: '0'.repeat(64) },
              },
            },
          ),
        ],
        'P7',
      ),
    ]);
    const content = {
      ...base,
      // 不给作品配地址：否则 composeBlockPages 会为每件作品合成详情页（system legacy gallery），
      // 引入与七个 block code 无关的 detail-preset 诊断。
      project: {
        ...base.project,
        addresses: { zh: { P1: 'index' }, en: { P1: 'index' } },
      },
      resources: [
        defaultResource,
        resource({
          variantId: 'tight',
          contentRequirements: { content: { minItems: 4 } },
        }),
        resource({
          variantId: 'max',
          contentRequirements: { content: { maxItems: 1 } },
        }),
        resource({
          variantId: 'loose',
          contentRequirements: {
            content: { minItems: 4, insufficient: 'neutral-insufficient' },
          },
        }),
      ],
    };
    const input = await buildBlockCheckInput(content, review);
    const run = runChecks(input, {
      levels: ['save', 'relation', 'publish'],
      checkedAt: CHECKED_AT,
      inputs: [],
      sha256Hex: hash,
    });

    expectFourFields(run.diagnostics);
    for (const code of BLOCK_CODES) {
      expect(run.diagnostics.some((item) => item.code === code)).toBe(true);
    }

    const byCode = (code: string): readonly Diagnostic[] =>
      run.diagnostics.filter((item) => item.code === code);

    expect(byCode('block.incompatible').map((item) => item.target)).toEqual([
      { kind: 'page', id: 'P1' },
    ]);
    expect(byCode('block.incompatible')[0]!.params).toMatchObject({ reason: 'resource-missing' });
    expect(byCode('block.params_invalid').map((item) => item.target)).toEqual([
      { kind: 'page', id: 'P2' },
    ]);
    expect(byCode('block.params_invalid')[0]!.params).toMatchObject({
      field: 'zoom',
      reason: 'schema',
    });
    expect(byCode('block.binding_missing').map((item) => item.target)).toEqual([
      { kind: 'page', id: 'P3' },
    ]);
    expect(byCode('block.binding_missing')[0]!.params).toMatchObject({
      kind: 'work',
      entityId: 'absent',
    });
    expect(byCode('block.empty').map((item) => item.target)).toEqual([{ kind: 'page', id: 'P4' }]);
    expect(byCode('block.empty')[0]).toMatchObject({ severity: 'warning' });
    expect(byCode('block.empty')[0]!.params).toMatchObject({ mode: 'neutral-empty' });
    expect(byCode('block.content_insufficient').map((item) => item.target)).toEqual([
      { kind: 'page', id: 'P5' },
      { kind: 'page', id: 'P7' },
    ]);
    expect(byCode('block.content_insufficient')[0]!.params).toMatchObject({ actual: 1, min: 4 });
    expect(byCode('block.overflow').map((item) => item.target)).toEqual([
      { kind: 'page', id: 'P6' },
    ]);
    expect(byCode('block.overflow')[0]!.params).toMatchObject({ actual: 2, max: 1 });
    expect(byCode('block.fallback_unconfirmed').map((item) => item.target)).toEqual([
      { kind: 'page', id: 'P7' },
    ]);
    expect(byCode('block.fallback_unconfirmed')[0]!.params).toMatchObject({
      reason: 'digest-mismatch',
    });

    // 文案查表：两门语言都存在且非空；模板占位符必须都能在 params 里找到。
    expect(existsSync(join(process.cwd(), EN_DIAGNOSTICS))).toBe(true);
    expect(existsSync(join(process.cwd(), ZH_DIAGNOSTICS))).toBe(true);
    const en = await readI18n(EN_DIAGNOSTICS);
    const zh = await readI18n(ZH_DIAGNOSTICS);
    for (const code of BLOCK_CODES) {
      const enMessage = en[code];
      const zhMessage = zh[code];
      expect(typeof enMessage).toBe('string');
      expect(typeof zhMessage).toBe('string');
      expect((enMessage as string).length).toBeGreaterThan(0);
      expect((zhMessage as string).length).toBeGreaterThan(0);
      expect(new Set(placeholders(enMessage as string))).toEqual(
        new Set(placeholders(zhMessage as string)),
      );
      const params = byCode(code)[0]!.params;
      for (const name of placeholders(enMessage as string)) {
        expect(Object.hasOwn(params, name)).toBe(true);
      }
    }
  });

  it('keeps the static audit matrix consistent with the tests and diagnostic catalogue', async () => {
    const audit = JSON.parse(
      await readFile(join(process.cwd(), AUDIT_PATH), 'utf8'),
    ) as AuditDocument;
    expect(audit.schema).toBe('w16-s4-reference-audit/1');
    const records = [...audit.referenceScenarios, ...audit.checkScenarios];
    expect(records.length).toBeGreaterThan(0);
    const ids = records.map((record) => record.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const record of records) {
      expect(['covered', 'existing-coverage', 'not-applicable']).toContain(record.status);
      expect([true, false, 'partial']).toContain(record.pixelClosure);
      expect(typeof record.guardOnly).toBe('boolean');
      expect(record.notes.length).toBeGreaterThan(0);
      for (const code of record.expectedCodes) {
        expect(isKnownCode(code)).toBe(true);
      }
      if (record.status === 'not-applicable') {
        expect(record.test).toBeNull();
        continue;
      }
      expect(typeof record.test).toBe('string');
      const parts = (record.test as string).split(' › ');
      expect(parts).toHaveLength(3);
      const [file, describeTitle, itTitle] = parts as [string, string, string];
      const absolute = join(process.cwd(), file);
      expect(existsSync(absolute)).toBe(true);
      const text = await readFile(absolute, 'utf8');
      expect(text).toContain(describeTitle);
      expect(text).toContain(itTitle);
    }

    expect(audit.diagnostics.fields).toEqual(['code', 'params', 'severity', 'target']);
    expect([...audit.diagnostics.blockCodes].sort()).toEqual([...BLOCK_CODES].sort());
    expect(audit.diagnostics.coverage.map((entry) => entry.code).sort()).toEqual(
      [...BLOCK_CODES].sort(),
    );
    const union = new Set(records.flatMap((record) => record.expectedCodes));
    for (const code of audit.diagnostics.blockCodes) {
      expect(union.has(code)).toBe(true);
    }
    expect(audit.diagnostics.i18n.locales.map((entry) => entry.locale).sort()).toEqual([
      'en',
      'zh-CN',
    ]);
    for (const locale of audit.diagnostics.i18n.locales) {
      const table = await readI18n(locale.path);
      for (const code of audit.diagnostics.blockCodes) {
        expect(typeof table[code]).toBe('string');
        expect((table[code] as string).length).toBeGreaterThan(0);
      }
    }
  });
});
