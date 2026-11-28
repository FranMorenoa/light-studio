import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ADAPTED_ROOT,
  EXPORT_ROOT,
  PARTITION_IDS,
  PRODUCTION_FAMILY_PATH,
  REPO_ROOT,
  readPartitionSource,
  runPartition,
  type BatchRecord,
  type PartitionId,
} from './batch-adaptation.js';

const WRITE = process.env.W16_S3_WRITE === '1';
const REQUESTED = process.env.W16_S3_PARTITION;
const SELECTED: readonly PartitionId[] =
  REQUESTED === undefined || REQUESTED === ''
    ? PARTITION_IDS
    : PARTITION_IDS.filter((partition) => partition === REQUESTED);

if (SELECTED.length === 0) {
  throw new Error(`unknown W16_S3_PARTITION: ${REQUESTED ?? ''}`);
}

const HEX = /^[a-f0-9]{64}$/u;

function assertDiagnosticShape(record: BatchRecord): void {
  for (const diagnostic of record.diagnostics) {
    expect(typeof diagnostic.code).toBe('string');
    expect(diagnostic.severity).toBe('error');
    expect(typeof diagnostic.params).toBe('object');
    expect(diagnostic.target.kind).toBe('artifact');
    expect(typeof diagnostic.target.id).toBe('string');
  }
}

describe('W16 S3 批量适配', () => {
  it('分片名单覆盖 design-exports 的 101 项且无重复', async () => {
    const source = await readPartitionSource();
    const listed = PARTITION_IDS.flatMap((partition) => source.partitions[partition]);
    expect(source.total).toBe(101);
    expect(listed).toHaveLength(101);
    expect(new Set(listed).size).toBe(101);

    const exported = (await readdir(join(REPO_ROOT, EXPORT_ROOT), { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(exported).toHaveLength(101);
    expect([...listed].sort()).toEqual(exported);
  });

  for (const partition of SELECTED) {
    it(`分片 ${partition} 适配/拒收可复核且顺序无关`, async () => {
      const source = await readPartitionSource();
      const declared = [...source.partitions[partition]].sort();
      const forward = await runPartition(partition, { write: WRITE, order: 'forward' });
      const reverse = await runPartition(partition, { write: false, order: 'reverse' });
      expect(reverse).toEqual(forward);

      const ids = forward.blocks.map((record) => record.blockId);
      expect(ids).toEqual(declared);
      expect(new Set(ids).size).toBe(ids.length);
      expect(forward.total).toBe(declared.length);
      expect(forward.adapted + forward.rejected).toBe(forward.total);
      expect(forward.adapter).toEqual({
        api: 'adaptBlock',
        manifestVersion: 1,
        renderContractVersion: 3,
        instanceIdTemplate: 'w16s3-<blockId>',
      });
      expect(forward.runId).toMatch(HEX);

      for (const record of forward.blocks) {
        expect(record.partition).toBe(partition);
        expect(record.provenanceStatus).toBe('quarantined');
        expect(record.licenseStatus).toBe('unknown');
        expect(record.productionStatus).toBe('production-quarantined');
        expect(record.scriptLoaded).toBe(false);
        expect(record.scriptStatus).toBe('excluded-static-audit-only');
        expect(record.rerunnable).toBe(true);
        expect(record.runId).toMatch(HEX);
        expect(record.sourcePath).toBe(`${EXPORT_ROOT}/${record.blockId}`);
        if (record.sourceHtmlSha256 !== null) expect(record.sourceHtmlSha256).toMatch(HEX);
        if (record.sourceCssSha256 !== null) expect(record.sourceCssSha256).toMatch(HEX);
        if (record.sourceScriptPath !== null) {
          expect(record.sourceScriptSha256).toMatch(HEX);
        }
        assertDiagnosticShape(record);

        if (record.adaptationStatus === 'adapted') {
          expect(record.inputVerified).toBe(true);
          expect(record.stage).toBe('complete');
          expect(record.nextStage).toBe('S4');
          expect(record.adaptedPath).toBe(`${ADAPTED_ROOT}/${record.blockId}`);
          expect(record.adaptedHtmlSha256).toMatch(HEX);
          expect(record.adaptedCssSha256).toMatch(HEX);
          expect(record.fontStatus).toBe('unknown');
          expect(record.diagnostics).toEqual([]);
          expect(record.retryable).toBeNull();
        } else {
          expect(record.adaptationStatus).toBe('adaptation-rejected');
          expect(record.adaptedPath).toBeNull();
          expect(record.adaptedHtmlSha256).toBeNull();
          expect(record.adaptedCssSha256).toBeNull();
          expect(record.fontStatus).toBe('not-reached');
          expect(record.diagnostics.length).toBeGreaterThan(0);
          expect(record.stage === 'input' || record.stage === 'adapt').toBe(true);
          expect(record.nextStage).not.toBe('S4');
          expect(typeof record.retryable).toBe('boolean');
        }
      }
      expect(forward.blocks.filter((record) => record.stage === 'input')).toHaveLength(0);
    }, 120_000);
  }

  it.runIf(SELECTED.length === PARTITION_IDS.length)('产物目录与正式 registry 隔离', async () => {
    const source = await readPartitionSource();
    const all = PARTITION_IDS.flatMap((partition) => source.partitions[partition]).sort();
    const entries = await readdir(join(REPO_ROOT, ADAPTED_ROOT), { withFileTypes: true });
    const dirs = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect(dirs).toEqual(all);
    expect(entries.some((entry) => entry.isFile() && entry.name === 'README.md')).toBe(true);

    const family = JSON.parse(await readFile(join(REPO_ROOT, PRODUCTION_FAMILY_PATH), 'utf8')) as {
      blocks?: unknown;
      compositions?: unknown;
      fonts?: unknown;
      provenance?: { status?: unknown };
    };
    expect(family.blocks).toEqual([]);
    expect(family.compositions).toEqual([]);
    expect(family.fonts).toEqual([]);
    expect(family.provenance?.status).toBe('quarantined');
  });
});
