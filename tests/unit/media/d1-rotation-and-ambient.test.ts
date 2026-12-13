import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  AssetSchema,
  ProjectV2Schema,
  effectiveAssetDimensions,
} from '../../../packages/core-schema/src/index.js';
import {
  computeExifFrameTotalHeight,
  extractAmbientColors,
  inspectVariant,
  planVariants,
  readImageMeta,
  renderVariants,
  sha256File,
  variantParamsDigest,
  type VariantProtectionConfig,
  type VariantRotation,
} from '../../../packages/media/src/index.js';
import { ensureProjectProtectedVariants } from '../../../packages/skill-cli/src/commands/media-protection.js';
import { main as runCliMain } from '../../../packages/skill-cli/src/main.js';
import { makeDeps } from '../skill-cli/helpers.js';

import { makeScratchDir, removeScratchDir, sharp } from './helpers/scratch.js';

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await makeScratchDir(prefix);
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await removeScratchDir(dir);
  }
});

/**
 * Generates a 1200x800 asymmetric 4-quadrant test PNG:
 * - Top-Left: Red (220, 40, 40)
 * - Top-Right: Green (40, 190, 60)
 * - Bottom-Left: Blue (40, 80, 220)
 * - Bottom-Right: Yellow (230, 200, 40)
 */
async function writeQuadrantLandscapePng(
  targetPath: string,
  width = 1200,
  height = 800,
): Promise<void> {
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const isTop = y < halfH;
    for (let x = 0; x < width; x += 1) {
      const isLeft = x < halfW;
      const idx = (y * width + x) * 3;
      if (isTop && isLeft) {
        raw[idx] = 220;
        raw[idx + 1] = 40;
        raw[idx + 2] = 40;
      } else if (isTop && !isLeft) {
        raw[idx] = 40;
        raw[idx + 1] = 190;
        raw[idx + 2] = 60;
      } else if (!isTop && isLeft) {
        raw[idx] = 40;
        raw[idx + 1] = 80;
        raw[idx + 2] = 220;
      } else {
        raw[idx] = 230;
        raw[idx + 1] = 200;
        raw[idx + 2] = 40;
      }
    }
  }
  await sharp(raw, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(targetPath);
}

/** Generates a clean top-red / bottom-blue synthetic image. */
async function writeTopRedBottomBluePng(
  targetPath: string,
  width = 240,
  height = 160,
): Promise<void> {
  const halfH = Math.floor(height / 2);
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    const isTop = y < halfH;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 3;
      if (isTop) {
        raw[idx] = 235;
        raw[idx + 1] = 35;
        raw[idx + 2] = 45;
      } else {
        raw[idx] = 35;
        raw[idx + 1] = 85;
        raw[idx + 2] = 235;
      }
    }
  }
  await sharp(raw, { raw: { width, height, channels: 3 } })
    .png()
    .toFile(targetPath);
}

async function samplePixel(
  imagePath: string,
  x: number,
  y: number,
): Promise<{ r: number; g: number; b: number }> {
  const { data, info } = await sharp(await readFile(imagePath))
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const clampedX = Math.min(info.width - 1, Math.max(0, Math.floor(x)));
  const clampedY = Math.min(info.height - 1, Math.max(0, Math.floor(y)));
  const idx = (clampedY * info.width + clampedX) * info.channels;
  return {
    r: data[idx] ?? 0,
    g: data[idx + 1] ?? 0,
    b: data[idx + 2] ?? 0,
  };
}

function parseHexRgb(hex: string): { r: number; g: number; b: number } {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

describe('ADR-0104 / D-305 lossless 90-degree rotation & watermark/EXIF-frame composition', () => {
  it('rotates 1200x800 original across 0/90/180/270 without touching original bytes, places EXIF frame upright at bottom, and restores 0° cleanly', async () => {
    const dir = await makeTempDir('psb-d1-media-rot-');
    const srcPath = join(dir, 'quadrant-1200x800.png');
    await writeQuadrantLandscapePng(srcPath, 1200, 800);

    const originalShaBefore = await sha256File(srcPath);
    const originalBytesBefore = await readFile(srcPath);
    const meta = await readImageMeta(srcPath);
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(800);

    const protection: VariantProtectionConfig = {
      watermark: {
        enabled: true,
        mode: 'text',
        text: '© Light Studio',
        position: 'bottom-right',
        opacity: 0.5,
      },
      exifFrame: {
        enabled: true,
        theme: 'paper',
        borderRatio: 0.12,
        meta: {
          title: '山海经纬',
          author: '林晚',
          camera: 'Leica M11',
          lens: '35mm Summilux',
          focalLength: '35mm',
          aperture: 'f/2',
          shutter: '1/500s',
          iso: 100,
        },
      },
    };

    const outDir = join(dir, 'public-cache');
    const checkRotation = async (rotation: VariantRotation) => {
      const effective = effectiveAssetDimensions({
        width: meta.width,
        height: meta.height,
        rotation,
      });
      const plan = planVariants({ ...meta, width: effective.width, height: effective.height });
      const res = await renderVariants(
        {
          absPath: srcPath,
          sha256: originalShaBefore,
          outDir,
          naming: 'public',
          rotation,
          protection,
        },
        plan,
      );
      expect(res.paramsDigest).toBe(
        variantParamsDigest(plan.widths, plan.formats, protection, rotation),
      );
      // Original bytes must NEVER be modified
      expect(await sha256File(srcPath)).toBe(originalShaBefore);
      expect(await readFile(srcPath)).toEqual(originalBytesBefore);
      return { effective, plan, res };
    };

    // 1. Rotation 90° clockwise: 1200x800 -> 800x1200 portrait + upright bottom paper EXIF frame
    const rot90 = await checkRotation(90);
    expect(rot90.effective).toEqual({ width: 800, height: 1200 });
    expect(rot90.plan.widths).toEqual([480, 800]);

    const webp480At90 = join(outDir, '480.webp');
    const webp800At90 = join(outDir, '800.webp');
    const meta480At90 = await sharp(await readFile(webp480At90)).metadata();
    const meta800At90 = await sharp(await readFile(webp800At90)).metadata();
    expect(meta480At90.width).toBe(480);
    expect(meta480At90.height).toBe(computeExifFrameTotalHeight(480, 720, 0.12));
    expect(meta800At90.width).toBe(800);
    expect(meta800At90.height).toBe(computeExifFrameTotalHeight(800, 1200, 0.12));

    // Clockwise 90° quadrant verification on 800x1200 photo area:
    // Old Bottom-Left (Blue) moves to New Top-Left; Old Top-Left (Red) moves to New Top-Right!
    const topLeft90 = await samplePixel(webp800At90, 120, 120);
    expect(topLeft90.b).toBeGreaterThan(160);
    expect(topLeft90.r).toBeLessThan(90);
    const topRight90 = await samplePixel(webp800At90, 680, 120);
    expect(topRight90.r).toBeGreaterThan(160);
    expect(topRight90.b).toBeLessThan(90);

    // Paper EXIF frame (#f7f6f2) must sit upright at the bottom y > 1200 of the portrait canvas!
    const bottomStripCorner = await samplePixel(webp800At90, 6, 1204);
    expect(bottomStripCorner.r).toBeGreaterThan(230);
    expect(bottomStripCorner.g).toBeGreaterThan(230);
    expect(bottomStripCorner.b).toBeGreaterThan(225);

    // inspectVariant directly supports rotation parameter against unrotated source dimensions
    const outPlainDir = join(dir, 'plain-rot90');
    await renderVariants(
      {
        absPath: srcPath,
        sha256: originalShaBefore,
        outDir: outPlainDir,
        naming: 'public',
        rotation: 90,
      },
      rot90.plan,
    );
    expect(existsSync(join(outPlainDir, '.psb-digest'))).toBe(true);
    const inspect90 = await inspectVariant(join(outPlainDir, '480.webp'), {
      width: 480,
      format: 'webp',
      sourceWidth: 1200,
      sourceHeight: 800,
      rotation: 90,
    });
    expect(inspect90).toMatchObject({ fresh: true, height: 720 });
    const inspectWrongRot = await inspectVariant(join(outPlainDir, '480.webp'), {
      width: 480,
      format: 'webp',
      sourceWidth: 1200,
      sourceHeight: 800,
      rotation: 0,
    });
    expect(inspectWrongRot).toEqual({ fresh: false, reason: 'aspect' });

    // 2. Rotation 180° and 270°
    const rot180 = await checkRotation(180);
    expect(rot180.plan.widths).toEqual([480, 960, 1200]);
    const meta1200At180 = await sharp(await readFile(join(outDir, '1200.webp'))).metadata();
    expect(meta1200At180.width).toBe(1200);
    expect(meta1200At180.height).toBe(computeExifFrameTotalHeight(1200, 800, 0.12));

    const rot270 = await checkRotation(270);
    expect(rot270.plan.widths).toEqual([480, 800]);
    const meta800At270 = await sharp(await readFile(join(outDir, '800.webp'))).metadata();
    expect(meta800At270.width).toBe(800);
    expect(meta800At270.height).toBe(computeExifFrameTotalHeight(800, 1200, 0.12));

    // 3. ensureProjectProtectedVariants round-trip: rotated 90° (without global protection) -> reset back to 0°
    const projectRoot = join(dir, 'site-root');
    const origRel = `assets/originals/${originalShaBefore}.png`;
    await mkdir(join(projectRoot, 'assets', 'originals'), { recursive: true });
    await mkdir(join(projectRoot, 'assets', 'public'), { recursive: true });
    await writeFile(join(projectRoot, origRel), originalBytesBefore);

    const project = ProjectV2Schema.parse({
      schemaVersion: 2,
      site: {
        name: 'Rot Site',
        author: 'Lin',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: null,
        favicon: null,
        footer: {},
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [],
      addresses: { 'zh-CN': {} },
    });
    const baseAsset = AssetSchema.parse({
      id: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
      sha256: originalShaBefore,
      bytes: originalBytesBefore.length,
      mime: 'image/png',
      width: 1200,
      height: 800,
      originalPath: origRel,
      importedAt: '2026-12-13T00:00:00.000Z',
      title: '测试横图',
      text: {},
      exif: null,
      params: [],
      rotation: 90,
    });

    const run90 = await ensureProjectProtectedVariants(projectRoot, project, [baseAsset], []);
    expect(run90.rebuilt).toBe(1);
    const assetPublicDir = join(projectRoot, 'assets', 'public', originalShaBefore);
    expect(existsSync(join(assetPublicDir, '.psb-digest'))).toBe(true);
    const portrait800 = await sharp(await readFile(join(assetPublicDir, '800.webp'))).metadata();
    expect(portrait800.width).toBe(800);
    expect(portrait800.height).toBe(1200);

    // Reset rotation back to 0°: must detect existing .psb-digest, rebuild back to 1200x800, prune stale 800.*, and remove .psb-digest!
    const resetAsset = { ...baseAsset, rotation: 0 as const };
    const run0 = await ensureProjectProtectedVariants(projectRoot, project, [resetAsset], []);
    expect(run0.rebuilt).toBe(1);
    expect(existsSync(join(assetPublicDir, '.psb-digest'))).toBe(false);
    const filesAfterReset = await readdir(assetPublicDir);
    expect(filesAfterReset.some((f) => f.startsWith('800.'))).toBe(false);
    const restored1200 = await sharp(await readFile(join(assetPublicDir, '1200.webp'))).metadata();
    expect(restored1200.width).toBe(1200);
    expect(restored1200.height).toBe(800);
    expect(await sha256File(join(projectRoot, origRel))).toBe(originalShaBefore);
  });

  it('orients EXIF non-1 JPEG before applying user clockwise rotation', async () => {
    const dir = await makeTempDir('psb-d1-exif-orient-');
    // Raw buffer is 600x900, tagged with EXIF Orientation 6 (90° CW -> display 900x600 landscape)
    const exifJpgPath = join(dir, 'exif6.jpg');
    await sharp({
      create: { width: 600, height: 900, channels: 3, background: { r: 210, g: 50, b: 60 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg({ quality: 92 })
      .toFile(exifJpgPath);

    const meta = await readImageMeta(exifJpgPath);
    // Display dimensions after EXIF Orientation 6 are 900x600
    expect(meta.width).toBe(900);
    expect(meta.height).toBe(600);

    // User adds +90° CW on top of EXIF-oriented 900x600 -> effective 600x900 portrait
    const eff90 = effectiveAssetDimensions({
      width: meta.width,
      height: meta.height,
      rotation: 90,
    });
    expect(eff90).toEqual({ width: 600, height: 900 });
    const plan90 = planVariants({ ...meta, width: eff90.width, height: eff90.height });
    const outDir = join(dir, 'out-exif6-rot90');
    const sha = await sha256File(exifJpgPath);
    await renderVariants(
      {
        absPath: exifJpgPath,
        sha256: sha,
        outDir,
        naming: 'public',
        rotation: 90,
      },
      plan90,
    );
    const rendered600 = await sharp(await readFile(join(outDir, '600.webp'))).metadata();
    expect(rendered600.width).toBe(600);
    expect(rendered600.height).toBe(900);
    expect(await sha256File(exifJpgPath)).toBe(sha);
  });
});

describe('ADR-0104 / D-305 extractAmbientColors dual-tone sampling & init --assets', () => {
  it('samples top-red / bottom-blue colors accurately and reverses top/bottom at rotation: 180', async () => {
    const dir = await makeTempDir('psb-d1-ambient-');
    const dualColorPath = join(dir, 'top-red-bottom-blue.png');
    await writeTopRedBottomBluePng(dualColorPath);

    const colors0 = await extractAmbientColors(dualColorPath, { rotation: 0 });
    expect(colors0.top).toMatch(/^#[0-9a-f]{6}$/u);
    expect(colors0.bottom).toMatch(/^#[0-9a-f]{6}$/u);

    const topRgb0 = parseHexRgb(colors0.top);
    const bottomRgb0 = parseHexRgb(colors0.bottom);
    expect(topRgb0.r).toBeGreaterThan(topRgb0.b + 80);
    expect(topRgb0.r).toBeGreaterThan(topRgb0.g + 80);
    expect(bottomRgb0.b).toBeGreaterThan(bottomRgb0.r + 80);
    expect(bottomRgb0.b).toBeGreaterThan(bottomRgb0.g + 80);

    const colors180 = await extractAmbientColors(dualColorPath, { rotation: 180 });
    expect(colors180.top).toBe(colors0.bottom);
    expect(colors180.bottom).toBe(colors0.top);
  });

  it('extracts and persists ambientColors during psb init --assets', async () => {
    const dir = await makeTempDir('psb-d1-init-ambient-');
    const sourceAssetsDir = join(dir, 'incoming');
    const projectDir = join(dir, 'new-site');
    await mkdir(sourceAssetsDir, { recursive: true });
    await writeTopRedBottomBluePng(join(sourceAssetsDir, 'dual.png'));

    const { deps, out, err } = makeDeps(projectDir);
    const exitCode = await runCliMain(
      ['init', '--root', projectDir, '--assets', sourceAssetsDir, '--no-commit'],
      deps,
    );
    expect(exitCode, out.join('') + err.join('')).toBe(0);

    const storedAssets = AssetSchema.array().parse(
      JSON.parse(await readFile(join(projectDir, 'content', 'assets.json'), 'utf8')) as unknown,
    );
    expect(storedAssets).toHaveLength(1);
    expect(storedAssets[0]?.ambientColors).toBeDefined();
    expect(storedAssets[0]?.ambientColors?.top).toMatch(/^#[0-9a-f]{6}$/u);
    expect(storedAssets[0]?.ambientColors?.bottom).toMatch(/^#[0-9a-f]{6}$/u);
  });
});
