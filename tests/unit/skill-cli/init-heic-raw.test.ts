import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { AssetSchema, type Asset } from '../../../packages/core-schema/src/index.js';
import { sha256File } from '../../../packages/media/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';

import {
  freshDir,
  makeDeps,
  removeDir,
  setupApprovedFamily,
  type TestStyleFamily,
} from './helpers.js';

interface SharpFactory {
  (input: {
    create: {
      width: number;
      height: number;
      channels: 3;
      background: { r: number; g: number; b: number };
    };
  }): {
    jpeg(options?: { quality?: number }): { toBuffer(): Promise<Buffer> };
  };
}

const MEDIA_PACKAGE_JSON = fileURLToPath(
  new URL('../../../packages/media/package.json', import.meta.url),
);
const sharp = createRequire(MEDIA_PACKAGE_JSON)('sharp') as SharpFactory;
const SYNTHETIC_HEIC_PATH = fileURLToPath(
  new URL('../media/fixtures/synthetic-sample.heic', import.meta.url),
);

function isoBox(type: string, payload: Buffer): Buffer {
  const box = Buffer.alloc(8 + payload.byteLength);
  box.writeUInt32BE(box.byteLength, 0);
  box.write(type, 4, 'ascii');
  payload.copy(box, 8);
  return box;
}

function buildMinimalCr3(previewJpeg: Buffer): Buffer {
  const ftyp = isoBox('ftyp', Buffer.from('crx \x00\x00\x00\x01isom', 'ascii'));
  const prvw = isoBox('PRVW', Buffer.concat([Buffer.alloc(16, 0), previewJpeg]));
  const uuid = isoBox(
    'uuid',
    Buffer.concat([Buffer.from('eaf42b5e1c984b88b9fbb7dc406e4d16', 'hex'), prvw]),
  );
  return Buffer.concat([ftyp, isoBox('moov', uuid)]);
}

function buildMinimalNefOrientation6(previewJpeg: Buffer): Buffer {
  const make = Buffer.from('NIKON CORPORATION\0', 'ascii');
  const subRaw = Buffer.alloc(2 + 2 * 12 + 4, 0);
  subRaw.writeUInt16LE(2, 0);
  subRaw.writeUInt16LE(0x0103, 2);
  subRaw.writeUInt16LE(3, 4);
  subRaw.writeUInt32LE(1, 6);
  subRaw.writeUInt32LE(34713, 10);
  subRaw.writeUInt16LE(0x0106, 14);
  subRaw.writeUInt16LE(3, 16);
  subRaw.writeUInt32LE(1, 18);
  subRaw.writeUInt32LE(32803, 22);

  const header = Buffer.alloc(8);
  header.write('II*\0', 0, 'latin1');
  header.writeUInt32LE(8, 4);

  const ifd0Size = 2 + 5 * 12 + 4;
  const makeOff = 8 + ifd0Size;
  const subOff = makeOff + make.byteLength;
  const jpgOff = subOff + subRaw.byteLength;
  const ifd0 = Buffer.alloc(ifd0Size, 0);
  ifd0.writeUInt16LE(5, 0);
  const writeEntry = (idx: number, tag: number, type: number, count: number, val: number): void => {
    const p = 2 + idx * 12;
    ifd0.writeUInt16LE(tag, p);
    ifd0.writeUInt16LE(type, p + 2);
    ifd0.writeUInt32LE(count, p + 4);
    ifd0.writeUInt32LE(val, p + 8);
  };
  writeEntry(0, 0x010f, 2, make.byteLength, makeOff);
  writeEntry(1, 0x0112, 3, 1, 6);
  writeEntry(2, 0x014a, 4, 1, subOff);
  writeEntry(3, 0x0201, 4, 1, jpgOff);
  writeEntry(4, 0x0202, 4, 1, previewJpeg.byteLength);

  return Buffer.concat([header, ifd0, make, subRaw, previewJpeg]);
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

describe('psb init --assets 支持 HEIC / HEIF 与相机 RAW 导入及 .gitattributes 声明', () => {
  let family: TestStyleFamily;
  beforeAll(async () => {
    family = await setupApprovedFamily();
  });
  afterAll(async () => {
    await family.cleanup();
  });

  it('导入 .heic / .heif / .cr3 / .nef 写进 content/assets.json，并生成含新格式二进制条目的 .gitattributes', async () => {
    const projectDir = await freshDir('init-heic-raw-proj');
    const assetsSourceDir = await freshDir('init-heic-raw-src');
    dirs.push(projectDir, assetsSourceDir);
    await mkdir(assetsSourceDir, { recursive: true });

    const heicPath = join(assetsSourceDir, 'iphone.heic');
    await copyFile(SYNTHETIC_HEIC_PATH, heicPath);
    const heicSha = await sha256File(heicPath);

    const heifPath = join(assetsSourceDir, 'live.heif');
    await writeFile(
      heifPath,
      Buffer.concat([await readFile(SYNTHETIC_HEIC_PATH), isoBox('free', Buffer.from('heif-ext'))]),
    );
    const heifSha = await sha256File(heifPath);

    const preview48x32 = await sharp({
      create: { width: 48, height: 32, channels: 3, background: { r: 80, g: 140, b: 190 } },
    })
      .jpeg({ quality: 90 })
      .toBuffer();

    const cr3Path = join(assetsSourceDir, 'canon.cr3');
    await writeFile(cr3Path, buildMinimalCr3(preview48x32));
    const cr3Sha = await sha256File(cr3Path);

    const nefPath = join(assetsSourceDir, 'nikon.nef');
    await writeFile(nefPath, buildMinimalNefOrientation6(preview48x32));
    const nefSha = await sha256File(nefPath);

    const { deps } = makeDeps(projectDir, { productionStyleFamilyRoots: [family.root] });
    const exitCode = await main(
      ['init', '--root', projectDir, '--assets', assetsSourceDir, '--no-commit'],
      deps,
    );
    expect(exitCode).toBe(0);

    const gitattributes = await readFile(join(projectDir, '.gitattributes'), 'utf8');
    for (const line of [
      '*.heic binary',
      '*.heif binary',
      '*.dng binary',
      '*.cr2 binary',
      '*.cr3 binary',
      '*.nef binary',
      '*.arw binary',
      '*.raf binary',
      '*.orf binary',
      '*.rw2 binary',
    ]) {
      expect(gitattributes.split(/\r?\n/u)).toContain(line);
    }

    const rawAssets: unknown = JSON.parse(
      await readFile(join(projectDir, 'content', 'assets.json'), 'utf8'),
    );
    const parsed = AssetSchema.array().safeParse(rawAssets);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      throw new Error(parsed.error.message);
    }

    const assets: readonly Asset[] = parsed.data;
    expect(assets).toHaveLength(4);

    const heicAsset = assets.find((a) => a.sha256 === heicSha);
    const heifAsset = assets.find((a) => a.sha256 === heifSha);
    const cr3Asset = assets.find((a) => a.sha256 === cr3Sha);
    const nefAsset = assets.find((a) => a.sha256 === nefSha);

    expect(heicAsset).toMatchObject({
      mime: 'image/heic',
      width: 64,
      height: 48,
      originalPath: `assets/originals/${heicSha}.heic`,
    });
    expect(heifAsset).toMatchObject({
      mime: 'image/heic',
      width: 64,
      height: 48,
      originalPath: `assets/originals/${heifSha}.heic`,
    });
    expect(cr3Asset).toMatchObject({
      mime: 'image/x-canon-cr3',
      width: 48,
      height: 32,
      originalPath: `assets/originals/${cr3Sha}.cr3`,
    });
    expect(nefAsset).toMatchObject({
      mime: 'image/x-nikon-nef',
      width: 32,
      height: 48,
      originalPath: `assets/originals/${nefSha}.nef`,
    });

    expect(existsSync(join(projectDir, 'assets', 'originals', `${heicSha}.heic`))).toBe(true);
    expect(existsSync(join(projectDir, 'assets', 'originals', `${heifSha}.heic`))).toBe(true);
    expect(existsSync(join(projectDir, 'assets', 'originals', `${cr3Sha}.cr3`))).toBe(true);
    expect(existsSync(join(projectDir, 'assets', 'originals', `${nefSha}.nef`))).toBe(true);
  });
});
