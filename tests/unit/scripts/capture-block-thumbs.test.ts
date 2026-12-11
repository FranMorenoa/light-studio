import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

interface CaptureModule {
  readonly parseArgs: (argv: readonly string[]) => {
    readonly family: 'all' | 'swiss-editorial' | 'soft-minimal';
    readonly blocks?: readonly string[];
    readonly concurrency: number;
    readonly skipExisting: boolean;
    readonly refreshDigests: boolean;
    readonly targetRoot?: string;
  };
  readonly captureBlockThumbs: (options?: {
    readonly targetRoot?: string;
    readonly family?: 'all' | 'swiss-editorial' | 'soft-minimal';
    readonly blocks?: readonly string[];
    readonly concurrency?: number;
    readonly skipExisting?: boolean;
    readonly refreshDigests?: boolean;
  }) => Promise<{
    readonly captured: number;
    readonly skipped: number;
    readonly failed: readonly {
      readonly familyId: string;
      readonly blockId: string;
      readonly error: string;
    }[];
    readonly total: number;
  }>;
}

interface RefreshModule {
  readonly refreshBlockDigests: (options?: {
    readonly repoRoot?: string;
    readonly family?: 'all' | 'swiss-editorial' | 'soft-minimal';
    readonly check?: boolean;
  }) => Promise<{ readonly ok: boolean; readonly mismatches: readonly unknown[] }>;
}

const REPO_ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const CAPTURE_SCRIPT = join(REPO_ROOT, 'scripts', 'capture-block-thumbs.mjs');
const REFRESH_SCRIPT = join(REPO_ROOT, 'scripts', 'refresh-block-digests.mjs');

async function loadModules(): Promise<{ capture: CaptureModule; refresh: RefreshModule }> {
  const [capture, refresh] = await Promise.all([
    import(pathToFileURL(CAPTURE_SCRIPT).href) as Promise<CaptureModule>,
    import(pathToFileURL(REFRESH_SCRIPT).href) as Promise<RefreshModule>,
  ]);
  return { capture, refresh };
}

describe('scripts/capture-block-thumbs.mjs', () => {
  it('parses CLI arguments and rejects invalid flags', async () => {
    const { capture } = await loadModules();
    expect(capture.parseArgs([])).toEqual({
      family: 'all',
      blocks: undefined,
      concurrency: 4,
      skipExisting: false,
      refreshDigests: true,
    });
    expect(
      capture.parseArgs([
        '--family',
        'swiss-editorial',
        '--blocks',
        'hero-scroll-aperture,sm-open-stage',
        '--concurrency',
        '2',
        '--skip-existing',
        '--no-refresh-digests',
      ]),
    ).toEqual({
      family: 'swiss-editorial',
      blocks: ['hero-scroll-aperture', 'sm-open-stage'],
      concurrency: 2,
      skipExisting: true,
      refreshDigests: false,
    });
    expect(() => capture.parseArgs(['--family', 'invalid'])).toThrow(/Unsupported --family/);
    expect(() => capture.parseArgs(['--concurrency', '0'])).toThrow(/Invalid --concurrency/);
    expect(() => capture.parseArgs(['--bogus'])).toThrow(/Unknown argument/);
  });

  it('captures dark/light 480px WebP thumbnails for hero-scroll-aperture & sm-open-stage, updates block.json, passes digest check, and honors --skip-existing', async () => {
    const { capture, refresh } = await loadModules();
    const tmpRepo = mkdtempSync(join(tmpdir(), 'psb-capture-thumbs-test-'));
    try {
      const pairs = [
        ['swiss-editorial', 'hero-scroll-aperture'],
        ['soft-minimal', 'sm-open-stage'],
      ] as const;

      for (const [fam, blockId] of pairs) {
        const srcFam = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', fam);
        const dstFam = join(tmpRepo, 'apps', 'site-runtime', 'style-families', fam);
        mkdirSync(join(dstFam, 'blocks', blockId, '1.0.0'), { recursive: true });
        mkdirSync(join(dstFam, 'compositions'), { recursive: true });
        cpSync(join(srcFam, 'blocks', blockId, '1.0.0'), join(dstFam, 'blocks', blockId, '1.0.0'), {
          recursive: true,
        });
        const famJson = JSON.parse(readFileSync(join(srcFam, 'family.json'), 'utf8')) as {
          blocks: Array<{ id: string }>;
          compositions: unknown[];
        };
        famJson.blocks = famJson.blocks.filter((b) => b.id === blockId);
        famJson.compositions = [];
        writeFileSync(join(dstFam, 'family.json'), JSON.stringify(famJson, null, 2) + '\n', 'utf8');
      }

      mkdirSync(join(tmpRepo, 'packages', 'skill-cli', 'src'), { recursive: true });
      cpSync(
        join(REPO_ROOT, 'packages', 'skill-cli', 'src', 'site-templates.ts'),
        join(tmpRepo, 'packages', 'skill-cli', 'src', 'site-templates.ts'),
      );

      // Seed valid digests for the trimmed 2-block temp family
      const prep = await refresh.refreshBlockDigests({
        repoRoot: tmpRepo,
        family: 'all',
        check: false,
      });
      expect(prep.ok).toBe(true);

      // Run real capture
      const run1 = await capture.captureBlockThumbs({
        targetRoot: tmpRepo,
        family: 'all',
        blocks: ['hero-scroll-aperture', 'sm-open-stage'],
        concurrency: 2,
        skipExisting: false,
        refreshDigests: true,
      });
      expect(run1.failed).toEqual([]);
      expect(run1.captured).toBe(2);
      expect(run1.skipped).toBe(0);

      for (const [fam, blockId] of pairs) {
        const blockDir = join(
          tmpRepo,
          'apps',
          'site-runtime',
          'style-families',
          fam,
          'blocks',
          blockId,
          '1.0.0',
        );
        for (const thumbName of ['thumb-dark.webp', 'thumb-light.webp']) {
          const thumbPath = join(blockDir, thumbName);
          expect(existsSync(thumbPath)).toBe(true);
          const buf = readFileSync(thumbPath);
          expect(buf.byteLength).toBeGreaterThan(2048);
          expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
          expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');
        }
        const manifest = JSON.parse(readFileSync(join(blockDir, 'block.json'), 'utf8')) as {
          preview?: {
            thumbnail?: string;
            thumbnailDark?: string;
            thumbnailLight?: string;
            sourceViewport?: string;
          };
        };
        expect(manifest.preview).toMatchObject({
          thumbnail: 'thumb-dark.webp',
          thumbnailDark: 'thumb-dark.webp',
          thumbnailLight: 'thumb-light.webp',
          sourceViewport: 'desktop-1280',
        });
      }

      // Digests must match 100% after capture
      const verified = await refresh.refreshBlockDigests({
        repoRoot: tmpRepo,
        family: 'all',
        check: true,
      });
      expect(verified.ok).toBe(true);
      expect(verified.mismatches).toEqual([]);

      // Second run with --skip-existing skips both cleanly
      const run2 = await capture.captureBlockThumbs({
        targetRoot: tmpRepo,
        family: 'all',
        blocks: ['hero-scroll-aperture', 'sm-open-stage'],
        concurrency: 2,
        skipExisting: true,
        refreshDigests: true,
      });
      expect(run2.failed).toEqual([]);
      expect(run2.captured).toBe(0);
      expect(run2.skipped).toBe(2);
    } finally {
      rmSync(tmpRepo, { recursive: true, force: true });
    }
  }, 60_000);
});
