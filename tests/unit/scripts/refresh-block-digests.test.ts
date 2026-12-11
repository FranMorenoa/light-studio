import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createNodeResourceSource } from '../../../packages/skill-cli/src/index.js';
import {
  computeFileSha256 as templatesComputeFileSha256,
  computeManifestDigest as templatesComputeManifestDigest,
  loadBlock,
  loadStyleFamily,
} from '../../../packages/templates/src/index.js';
import { describe, expect, it } from 'vitest';

interface DigestMismatch {
  readonly family: string;
  readonly scope: string;
  readonly target: string;
  readonly field: string;
  readonly expected: string;
  readonly actual: string;
}

interface RefreshResult {
  readonly ok: boolean;
  readonly check: boolean;
  readonly mismatches: readonly DigestMismatch[];
  readonly updatedFiles: readonly string[];
  readonly summary: Readonly<
    Record<
      string,
      {
        readonly blocksChecked: number;
        readonly compositionsChecked: number;
        readonly digest: string;
      }
    >
  >;
}

interface RefreshBlockDigestsModule {
  readonly computeManifestDigest: (manifest: Record<string, unknown>) => string;
  readonly computeFileSha256: (bytes: Uint8Array) => string;
  readonly parseArgs: (argv: readonly string[]) => {
    readonly family: 'all' | 'swiss-editorial' | 'soft-minimal';
    readonly check: boolean;
    readonly repoRoot?: string;
  };
  readonly refreshBlockDigests: (options?: {
    readonly repoRoot?: string;
    readonly family?: 'all' | 'swiss-editorial' | 'soft-minimal';
    readonly check?: boolean;
  }) => Promise<RefreshResult>;
}

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const SCRIPT_PATH = join(REPO_ROOT, 'scripts', 'refresh-block-digests.mjs');

async function loadScript(): Promise<RefreshBlockDigestsModule> {
  return (await import(pathToFileURL(SCRIPT_PATH).href)) as RefreshBlockDigestsModule;
}

describe('scripts/refresh-block-digests.mjs', () => {
  it('matches @psb/templates computeManifestDigest and computeFileSha256 100% byte-for-byte', async () => {
    const { computeManifestDigest, computeFileSha256 } = await loadScript();
    const sampleObj = {
      z: [1, true, null, { b: 'two', a: 'one' }],
      a: 'alpha',
      nested: { y: 2, x: 1 },
      digest: 'f'.repeat(64),
    };
    expect(computeManifestDigest(sampleObj)).toBe(templatesComputeManifestDigest(sampleObj));

    const payload = new TextEncoder().encode('hello-psb-digest-check');
    expect(computeFileSha256(payload)).toBe(templatesComputeFileSha256(payload));
  });

  it('parses valid CLI args and rejects invalid ones', async () => {
    const { parseArgs } = await loadScript();
    expect(parseArgs([])).toEqual({ family: 'all', check: false });
    expect(parseArgs(['--family', 'swiss-editorial', '--check'])).toEqual({
      family: 'swiss-editorial',
      check: true,
    });
    expect(parseArgs(['--family=soft-minimal'])).toEqual({
      family: 'soft-minimal',
      check: false,
    });
    expect(() => parseArgs(['--family', 'black-gold'])).toThrow(/Unsupported --family/);
    expect(() => parseArgs(['--unknown'])).toThrow(/Unknown argument/);
  });

  it('passes --check on the untouched baseline via API and CLI subprocess', async () => {
    const { refreshBlockDigests } = await loadScript();
    const result = await refreshBlockDigests({
      repoRoot: REPO_ROOT,
      family: 'all',
      check: true,
    });
    expect(result.ok).toBe(true);
    expect(result.mismatches).toEqual([]);
    expect(result.updatedFiles).toEqual([]);
    expect(result.summary['swiss-editorial']?.blocksChecked).toBe(270);
    expect(result.summary['soft-minimal']?.blocksChecked).toBe(327);

    const cliRun = spawnSync(process.execPath, [SCRIPT_PATH, '--family', 'all', '--check'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(cliRun.status).toBe(0);
    expect(cliRun.stdout).toContain('CHECK PASSED');
  });

  it('detects mismatches in --check mode without writing, then refreshes all 3 tiers + site-templates.ts so @psb/templates loads cleanly', async () => {
    const { refreshBlockDigests } = await loadScript();
    const tempRepo = mkdtempSync(join(tmpdir(), 'psb-refresh-digests-'));
    try {
      const familyDir = join(tempRepo, 'apps', 'site-runtime', 'style-families', 'swiss-editorial');
      const blockDir = join(familyDir, 'blocks', 'demo-hero', '1.0.0');
      const compDir = join(familyDir, 'compositions');
      const skillCliDir = join(tempRepo, 'packages', 'skill-cli', 'src');
      mkdirSync(blockDir, { recursive: true });
      mkdirSync(compDir, { recursive: true });
      mkdirSync(skillCliDir, { recursive: true });

      const htmlText = '<div class="demo-hero"><h1>{{text.title}}</h1></div>\n';
      const cssText = '.demo-hero { display: block; }\n';
      const scriptText = 'export function mount() { return () => {}; }\n';
      writeFileSync(join(blockDir, 'index.html'), htmlText, 'utf8');
      writeFileSync(join(blockDir, 'style.css'), cssText, 'utf8');
      writeFileSync(join(blockDir, 'script.mjs'), scriptText, 'utf8');

      const staleHash = '0'.repeat(64);
      const blockManifest = {
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'demo-hero',
        version: '1.0.0',
        styleFamilyId: 'swiss-editorial',
        familyVersion: '1.0.0',
        name: { 'zh-CN': '示例开场', 'en-US': 'Demo Hero' },
        category: 'hero',
        provenance: {
          status: 'approved',
          archiveBatch: 'test-batch',
          sourceSha256: {
            'index.html': staleHash,
            'style.css': staleHash,
          },
        },
        preview: {
          thumbnail: 'thumb-dark.webp',
          sourceViewport: 'desktop-1280',
        },
        pageKinds: ['home'],
        inputs: [
          { name: 'title', type: 'text', required: false, role: 'content', localizable: true },
        ],
        fonts: [],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认', 'en-US': 'Default' },
            files: {
              html: { path: 'index.html', sha256: staleHash, bytes: 1 },
              css: { path: 'style.css', sha256: staleHash, bytes: 1 },
              script: { path: 'script.mjs', sha256: staleHash, bytes: 1 },
            },
          },
        ],
        digest: staleHash,
      };
      const blockManifestPath = join(blockDir, 'block.json');
      const initialBlockRaw = JSON.stringify(blockManifest, null, 2) + '\n';
      writeFileSync(blockManifestPath, initialBlockRaw, 'utf8');

      const compId = '01JH8SE0000000000000000T01';
      const compManifest = {
        schemaVersion: 1,
        id: compId,
        version: '1.0.0',
        styleFamilyId: 'swiss-editorial',
        name: { 'zh-CN': '示例组合', 'en-US': 'Demo Composition' },
        preview: '',
        pageKinds: ['home'],
        entries: [
          {
            key: 'hero',
            blockId: 'demo-hero',
            blockVersion: '1.0.0',
            variantId: 'default',
            params: {},
            bindingSlots: {},
          },
        ],
      };
      writeFileSync(
        join(compDir, `${compId}.json`),
        JSON.stringify(compManifest, null, 2) + '\n',
        'utf8',
      );

      const familyManifest = {
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'swiss-editorial',
        version: '1.0.0',
        name: { 'zh-CN': '瑞士编辑风', 'en-US': 'Swiss Editorial' },
        blocks: [{ id: 'demo-hero', version: '1.0.0', digest: staleHash }],
        compositions: [{ id: compId, version: '1.0.0', digest: staleHash }],
        tokens: { definitions: {}, defaults: {} },
        fonts: [],
        provenance: { status: 'approved', archiveBatch: 'test-batch' },
        digest: staleHash,
      };
      const familyManifestPath = join(familyDir, 'family.json');
      writeFileSync(familyManifestPath, JSON.stringify(familyManifest, null, 2) + '\n', 'utf8');

      const siteTemplatesPath = join(skillCliDir, 'site-templates.ts');
      writeFileSync(
        siteTemplatesPath,
        `const swissEditorial: StyleFamilyReference = {\n  id: 'swiss-editorial',\n  version: '1.0.0',\n  digest: '${staleHash}',\n};\n`,
        'utf8',
      );

      // 1) --check must fail and leave disk untouched
      const checkBefore = await refreshBlockDigests({
        repoRoot: tempRepo,
        family: 'swiss-editorial',
        check: true,
      });
      expect(checkBefore.ok).toBe(false);
      expect(checkBefore.mismatches.length).toBeGreaterThan(0);
      expect(checkBefore.updatedFiles).toEqual([]);
      expect(readFileSync(blockManifestPath, 'utf8')).toBe(initialBlockRaw);

      // 2) Refresh writes all 3 tiers + site-templates.ts
      const refreshed = await refreshBlockDigests({
        repoRoot: tempRepo,
        family: 'swiss-editorial',
        check: false,
      });
      expect(refreshed.ok).toBe(true);
      expect(refreshed.updatedFiles).toHaveLength(3);

      // 3) --check now passes with 0 mismatches
      const checkAfter = await refreshBlockDigests({
        repoRoot: tempRepo,
        family: 'swiss-editorial',
        check: true,
      });
      expect(checkAfter.ok).toBe(true);
      expect(checkAfter.mismatches).toEqual([]);

      // 4) Real @psb/templates loaders verify the refreshed manifests & files
      const source = createNodeResourceSource(familyDir);
      const loadedFamily = await loadStyleFamily(source);
      expect(loadedFamily.ok).toBe(true);
      if (loadedFamily.ok) {
        expect(readFileSync(siteTemplatesPath, 'utf8')).toContain(
          `digest: '${loadedFamily.value.digest}'`,
        );
      }

      const loadedBlock = await loadBlock(source, {
        blockId: 'demo-hero',
        version: '1.0.0',
        variantId: 'default',
      });
      expect(loadedBlock.ok).toBe(true);
      if (loadedBlock.ok) {
        expect(loadedBlock.value.manifest.provenance.sourceSha256?.['script.mjs']).toBe(
          templatesComputeFileSha256(new TextEncoder().encode(scriptText)),
        );
      }
    } finally {
      rmSync(tempRepo, { recursive: true, force: true });
    }
  });
});
