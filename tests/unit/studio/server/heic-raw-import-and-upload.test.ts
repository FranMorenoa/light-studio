/**
 * Studio 服务端 HEIC 与相机 RAW（DNG / CR3 / NEF / ORF 等）端到端集成测试（ADR-0098）。
 *
 * 覆盖：
 * 1. `server-init.ts` 的 `.gitattributes` 声明含 `.heif` 与全部 8 种 RAW；
 * 2. 桌面模式 `POST /api/import/scan` + `POST /api/import/apply` 导入合成 RAW（CR3 / NEF / DNG / ORF）
 *    与可选真实 `tests/unit/media/fixtures/synthetic-sample.heic`（若存在），验证 Orientation 换算、
 *    EXIF 解析与 GPS/CMT4 严格脱敏（`location === null`）；
 * 3. 自托管模式 3 步断点分片上传（CR3 / DNG / HEIC / HEIF）全链、MIME 错配拒收、以及损坏伪造 RAW /
 *    损坏 HEVC 码流在 `commit` 阶段被真解码验证拦截并返回 `invalid-image`（绝不写入 `assets/originals/`）；
 * 4. `GET /api/asset/:id/image` 不可直渲原件（HEIC / TIFF / RAW）按需 WebP 回退、ETag 与 `304`，
 *    以及缺失原件返回 `not-found`；
 * 5. `POST /api/assets/rescan-exif` 对老资产补扫 CR3/NEF/ORF 参数并保留 manual 且强制 `location: null`。
 */

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { AssetSchema, type Asset } from '../../../../packages/core-schema/src/index.js';
import { canonicalJson, writeTextAtomic } from '../../../../packages/project-io/src/index.js';
import { createStudioServer, type StudioServer } from '../../../../apps/studio/src/server/index.js';
import { DEFAULT_PROJECT_GITATTRIBUTES } from '../../../../apps/studio/src/server/server-init.js';
import { createV2Site } from '../../skill-cli/helpers.js';
import {
  api,
  freshDir,
  gitCommitCount,
  initGitRepo,
  REPO_ROOT,
  startServerOnV2Site,
  stopServer,
} from './helpers.js';

interface SharpMetadata {
  readonly width?: number;
  readonly height?: number;
  readonly format?: string;
}

interface SharpInstance {
  jpeg(options?: { quality?: number }): SharpInstance;
  toBuffer(): Promise<Buffer>;
  metadata(): Promise<SharpMetadata>;
}

type SharpFactory = (
  input:
    | Buffer
    | {
        create: {
          width: number;
          height: number;
          channels: 3 | 4;
          background: { r: number; g: number; b: number; alpha?: number };
        };
      },
) => SharpInstance;

const MEDIA_PACKAGE_JSON = fileURLToPath(
  new URL('../../../../packages/media/package.json', import.meta.url),
);
const sharp = createRequire(MEDIA_PACKAGE_JSON)('sharp') as SharpFactory;

const ADMIN_ORIGIN = 'https://photos.example.com';
const SYNTHETIC_HEIC_PATH = join(
  REPO_ROOT,
  'tests',
  'unit',
  'media',
  'fixtures',
  'synthetic-sample.heic',
);

function sha256Hex(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

async function makeJpeg(
  width: number,
  height: number,
  background: { r: number; g: number; b: number },
): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

// —— 纯 TS 合成 TIFF / RAW / ISOBMFF 构造器 ——

interface IfdTagSpec {
  readonly tag: number;
  readonly type: 1 | 2 | 3 | 4 | 5; // 1=BYTE, 2=ASCII, 3=SHORT, 4=LONG, 5=RATIONAL
  readonly count: number;
  readonly data: Buffer;
}

function asciiTag(tag: number, value: string): IfdTagSpec {
  const buf = Buffer.from(`${value}\0`, 'ascii');
  return { tag, type: 2, count: buf.length, data: buf };
}

function shortTag(tag: number, value: number): IfdTagSpec {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value, 0);
  return { tag, type: 3, count: 1, data: buf };
}

function longArrayTag(tag: number, values: readonly number[]): IfdTagSpec {
  const buf = Buffer.alloc(values.length * 4);
  for (let i = 0; i < values.length; i += 1) {
    buf.writeUInt32LE(values[i] ?? 0, i * 4);
  }
  return { tag, type: 4, count: values.length, data: buf };
}

function bytesTag(tag: number, bytes: readonly number[]): IfdTagSpec {
  return { tag, type: 1, count: bytes.length, data: Buffer.from(bytes) };
}

function rationalTag(tag: number, pairs: readonly (readonly [number, number])[]): IfdTagSpec {
  const buf = Buffer.alloc(pairs.length * 8);
  for (let i = 0; i < pairs.length; i += 1) {
    const pair = pairs[i] ?? [0, 1];
    buf.writeUInt32LE(pair[0], i * 8);
    buf.writeUInt32LE(pair[1], i * 8 + 4);
  }
  return { tag, type: 5, count: pairs.length, data: buf };
}

interface TiffBlockPlan {
  readonly header?: readonly [number, number, number, number];
  readonly build: (allocData: (buf: Buffer) => number) => readonly IfdTagSpec[];
}

/**
 * 组装完整的小端 TIFF 文件（可指定自定义 4 字节魔数头，如 Olympus `IIRO`）。
 * 自动按 tag 升序排列条目、处理 <=4 字节内联与 >4 字节绝对偏移。
 */
function buildTiffDocument(
  ifds: readonly TiffBlockPlan[],
  headerMagic: readonly [number, number, number, number] = [0x49, 0x49, 0x2a, 0x00],
): Buffer {
  // 先为每个 IFD 预留 2 + N*12 + 4 字节，再依次追加 data 与 payload，最后回填各偏移。
  // 为简单起见，按两遍法：第一遍预估偏移=0 确定所有 IFD 长度与标签数，第二遍精确写入。
  const dummyAlloc = (): number => 0;
  const tagLists = ifds.map((plan) => [...plan.build(dummyAlloc)].sort((a, b) => a.tag - b.tag));

  const ifdOffsets: number[] = [];
  let cursor = 8;
  for (const tags of tagLists) {
    ifdOffsets.push(cursor);
    cursor += 2 + tags.length * 12 + 4;
  }

  const dataChunks: Buffer[] = [];
  let dataCursor = cursor;
  const allocData = (buf: Buffer): number => {
    const offset = dataCursor;
    dataChunks.push(buf);
    dataCursor += buf.length;
    if (buf.length % 2 === 1) {
      dataChunks.push(Buffer.alloc(1, 0));
      dataCursor += 1;
    }
    return offset;
  };

  // 第二遍使用真实 allocData 重新生成标签（此时标签里的指向偏移都是真实偏移）。
  const resolvedTagLists = ifds.map((plan) =>
    [...plan.build(allocData)].sort((a, b) => a.tag - b.tag),
  );

  const ifdBuffers: Buffer[] = resolvedTagLists.map((tags) => {
    const buf = Buffer.alloc(2 + tags.length * 12 + 4, 0);
    buf.writeUInt16LE(tags.length, 0);
    let pos = 2;
    for (const entry of tags) {
      buf.writeUInt16LE(entry.tag, pos);
      buf.writeUInt16LE(entry.type, pos + 2);
      buf.writeUInt32LE(entry.count, pos + 4);
      if (entry.data.length <= 4) {
        entry.data.copy(buf, pos + 8);
      } else {
        const off = allocData(entry.data);
        buf.writeUInt32LE(off, pos + 8);
      }
      pos += 12;
    }
    buf.writeUInt32LE(0, pos);
    return buf;
  });

  const header = Buffer.alloc(8);
  header[0] = headerMagic[0];
  header[1] = headerMagic[1];
  header[2] = headerMagic[2];
  header[3] = headerMagic[3];
  header.writeUInt32LE(ifdOffsets[0] ?? 8, 4);

  return Buffer.concat([header, ...ifdBuffers, ...dataChunks]);
}

function isoBox(type: string, payload: Buffer): Buffer {
  const box = Buffer.alloc(8 + payload.length);
  box.writeUInt32BE(box.length, 0);
  box.write(type, 4, 'ascii');
  payload.copy(box, 8);
  return box;
}

function uuidBox(uuidHex: string, payload: Buffer): Buffer {
  return isoBox('uuid', Buffer.concat([Buffer.from(uuidHex, 'hex'), payload]));
}

function buildCr3Sample(previewJpeg: Buffer): Buffer {
  const ftypPayload = Buffer.alloc(12);
  ftypPayload.write('crx ', 0, 'ascii');
  ftypPayload.writeUInt32BE(1, 4);
  ftypPayload.write('isom', 8, 'ascii');
  const ftyp = isoBox('ftyp', ftypPayload);

  const cmt1 = buildTiffDocument([
    {
      build: () => [
        asciiTag(0x010f, 'Canon'),
        asciiTag(0x0110, 'Canon EOS R5'),
        shortTag(0x0112, 1),
      ],
    },
  ]);

  const cmt2 = buildTiffDocument([
    {
      build: () => [
        rationalTag(0x829a, [[1, 250]]),
        rationalTag(0x829d, [[28, 10]]),
        shortTag(0x8827, 400),
        asciiTag(0x9003, '2026:12:01 14:15:20'),
        rationalTag(0x920a, [[85, 1]]),
        asciiTag(0xa434, 'RF85mm F1.2 L USM'),
      ],
    },
  ]);

  // GPS 陷阱盒（CMT4），绝不能被提取或写入 Asset
  const cmt4 = buildTiffDocument([
    {
      build: () => [
        asciiTag(0x0001, 'N'),
        rationalTag(0x0002, [
          [35, 1],
          [41, 1],
          [22, 1],
        ]),
        asciiTag(0x0003, 'E'),
        rationalTag(0x0004, [
          [139, 1],
          [41, 1],
          [30, 1],
        ]),
      ],
    },
  ]);

  const canonMetaUuid = uuidBox(
    '85c0b687820f11e08111f4ce462b6a48',
    Buffer.concat([isoBox('CMT1', cmt1), isoBox('CMT2', cmt2), isoBox('CMT4', cmt4)]),
  );

  const prvwHeader = Buffer.alloc(16, 0);
  prvwHeader.writeUInt16BE(64, 6);
  prvwHeader.writeUInt16BE(40, 8);
  prvwHeader.writeUInt32BE(previewJpeg.length, 12);
  const prvwBox = isoBox('PRVW', Buffer.concat([prvwHeader, previewJpeg]));
  const canonPreviewUuid = uuidBox('eaf42b5e1c984b88b9fbb7dc406e4d16', prvwBox);

  const moov = isoBox('moov', Buffer.concat([canonMetaUuid, canonPreviewUuid]));
  const mdat = isoBox('mdat', Buffer.from([0, 0, 0, 0]));
  return Buffer.concat([ftyp, moov, mdat]);
}

function buildBrokenCr3(): Buffer {
  const ftypPayload = Buffer.alloc(12);
  ftypPayload.write('crx ', 0, 'ascii');
  ftypPayload.writeUInt32BE(1, 4);
  ftypPayload.write('isom', 8, 'ascii');
  const prvwHeader = Buffer.alloc(16, 0);
  prvwHeader.writeUInt16BE(64, 6);
  prvwHeader.writeUInt16BE(40, 8);
  const badBytes = Buffer.from('NOT_A_VALID_JPEG_PREVIEW_STREAM', 'ascii');
  prvwHeader.writeUInt32BE(badBytes.length, 12);
  const prvwBox = isoBox('PRVW', Buffer.concat([prvwHeader, badBytes]));
  const canonPreviewUuid = uuidBox('eaf42b5e1c984b88b9fbb7dc406e4d16', prvwBox);
  return Buffer.concat([
    isoBox('ftyp', ftypPayload),
    isoBox('moov', canonPreviewUuid),
    isoBox('mdat', Buffer.from([0, 0, 0, 0])),
  ]);
}

function buildNefWithOrientation6Sample(previewJpeg: Buffer): Buffer {
  // IFD0 + SubIFD0(RAW CFA) + SubIFD1(Preview JPEG) + ExifIFD + GPSIFD(陷阱)
  // 用两阶段方式把 SubIFD / ExifIFD / GPSIFD 偏移准确写入主文档：
  // 通过构建器把子 IFD 作为独立块分配进 dataChunks！
  // 先算每个子 IFD 的静态偏移：这里直接复用 buildTiffDocument，把子 IFD 写进固定位置更简单——
  // 让 IFD0 为单表，SubIFD/Exif/GPS 直接由 allocData 分配（因为 allocData 返回从文件 0 起的绝对偏移）。
  return buildTiffDocument([
    {
      build: (allocData) => {
        const jpegOffset = allocData(previewJpeg);

        // SubIFD0: RAW CFA 帧
        const subRawBuf = Buffer.alloc(2 + 4 * 12 + 4, 0);
        subRawBuf.writeUInt16LE(4, 0);
        const writeEntry = (
          buf: Buffer,
          idx: number,
          tag: number,
          type: number,
          count: number,
          val: number,
        ): void => {
          const p = 2 + idx * 12;
          buf.writeUInt16LE(tag, p);
          buf.writeUInt16LE(type, p + 2);
          buf.writeUInt32LE(count, p + 4);
          buf.writeUInt32LE(val, p + 8);
        };
        writeEntry(subRawBuf, 0, 0x0100, 4, 1, 48); // ImageWidth
        writeEntry(subRawBuf, 1, 0x0101, 4, 1, 32); // ImageLength
        writeEntry(subRawBuf, 2, 0x0103, 3, 1, 34713); // Nikon NEF Compressed
        writeEntry(subRawBuf, 3, 0x0106, 3, 1, 32803); // CFA
        const subRawOffset = allocData(subRawBuf);

        // SubIFD1: JPEG 预览帧
        const subPreviewBuf = Buffer.alloc(2 + 3 * 12 + 4, 0);
        subPreviewBuf.writeUInt16LE(3, 0);
        writeEntry(subPreviewBuf, 0, 0x0103, 3, 1, 7); // JPEG
        writeEntry(subPreviewBuf, 1, 0x0201, 4, 1, jpegOffset);
        writeEntry(subPreviewBuf, 2, 0x0202, 4, 1, previewJpeg.length);
        const subPreviewOffset = allocData(subPreviewBuf);

        // ExifIFD
        const shutterOffset = allocData(rationalTag(0x829a, [[1, 500]]).data);
        const fnumOffset = allocData(rationalTag(0x829d, [[28, 10]]).data);
        const dtBuf = Buffer.from('2026:11:15 09:30:00\0', 'ascii');
        const dtOffset = allocData(dtBuf);
        const focalOffset = allocData(rationalTag(0x920a, [[50, 1]]).data);
        const lensBuf = Buffer.from('NIKKOR Z 50mm f/1.2 S\0', 'ascii');
        const lensOffset = allocData(lensBuf);

        const exifBuf = Buffer.alloc(2 + 6 * 12 + 4, 0);
        exifBuf.writeUInt16LE(6, 0);
        writeEntry(exifBuf, 0, 0x829a, 5, 1, shutterOffset);
        writeEntry(exifBuf, 1, 0x829d, 5, 1, fnumOffset);
        writeEntry(exifBuf, 2, 0x8827, 3, 1, 64);
        writeEntry(exifBuf, 3, 0x9003, 2, dtBuf.length, dtOffset);
        writeEntry(exifBuf, 4, 0x920a, 5, 1, focalOffset);
        writeEntry(exifBuf, 5, 0xa434, 2, lensBuf.length, lensOffset);
        const exifOffset = allocData(exifBuf);

        // GPS IFD 陷阱
        const latOffset = allocData(
          rationalTag(0x0002, [
            [31, 1],
            [14, 1],
            [12, 1],
          ]).data,
        );
        const lonOffset = allocData(
          rationalTag(0x0004, [
            [121, 1],
            [28, 1],
            [36, 1],
          ]).data,
        );
        const gpsBuf = Buffer.alloc(2 + 4 * 12 + 4, 0);
        gpsBuf.writeUInt16LE(4, 0);
        writeEntry(gpsBuf, 0, 0x0001, 2, 2, 0x0000004e); // 'N\0'
        writeEntry(gpsBuf, 1, 0x0002, 5, 3, latOffset);
        writeEntry(gpsBuf, 2, 0x0003, 2, 2, 0x00000045); // 'E\0'
        writeEntry(gpsBuf, 3, 0x0004, 5, 3, lonOffset);
        const gpsOffset = allocData(gpsBuf);

        return [
          asciiTag(0x010f, 'NIKON CORPORATION'),
          asciiTag(0x0110, 'NIKON Z8'),
          shortTag(0x0112, 6), // Orientation=6（顺时针 90°）
          longArrayTag(0x014a, [subRawOffset, subPreviewOffset]),
          longArrayTag(0x8769, [exifOffset]),
          longArrayTag(0x8825, [gpsOffset]),
        ];
      },
    },
  ]);
}

function buildDngSample(previewJpeg: Buffer): Buffer {
  return buildTiffDocument([
    {
      build: (allocData) => {
        const jpegOffset = allocData(previewJpeg);
        const subRawBuf = Buffer.alloc(2 + 4 * 12 + 4, 0);
        subRawBuf.writeUInt16LE(4, 0);
        const writeEntry = (
          buf: Buffer,
          idx: number,
          tag: number,
          type: number,
          count: number,
          val: number,
        ): void => {
          const p = 2 + idx * 12;
          buf.writeUInt16LE(tag, p);
          buf.writeUInt16LE(type, p + 2);
          buf.writeUInt32LE(count, p + 4);
          buf.writeUInt32LE(val, p + 8);
        };
        writeEntry(subRawBuf, 0, 0x0100, 4, 1, 40);
        writeEntry(subRawBuf, 1, 0x0101, 4, 1, 30);
        writeEntry(subRawBuf, 2, 0x0103, 3, 1, 1);
        writeEntry(subRawBuf, 3, 0x0106, 3, 1, 32803);
        const subRawOffset = allocData(subRawBuf);

        const subPreviewBuf = Buffer.alloc(2 + 3 * 12 + 4, 0);
        subPreviewBuf.writeUInt16LE(3, 0);
        writeEntry(subPreviewBuf, 0, 0x0103, 3, 1, 7);
        writeEntry(subPreviewBuf, 1, 0x0201, 4, 1, jpegOffset);
        writeEntry(subPreviewBuf, 2, 0x0202, 4, 1, previewJpeg.length);
        const subPreviewOffset = allocData(subPreviewBuf);

        return [
          asciiTag(0x010f, 'LEICA CAMERA AG'),
          asciiTag(0x0110, 'LEICA Q3'),
          shortTag(0x0112, 1),
          longArrayTag(0x014a, [subRawOffset, subPreviewOffset]),
          bytesTag(0xc612, [1, 4, 0, 0]), // DNGVersion
        ];
      },
    },
  ]);
}

function buildOrfSample(previewJpeg: Buffer): Buffer {
  return buildTiffDocument(
    [
      {
        build: (allocData) => {
          const jpegOffset = allocData(previewJpeg);
          const shutterOffset = allocData(rationalTag(0x829a, [[1, 200]]).data);
          const fnumOffset = allocData(rationalTag(0x829d, [[4, 1]]).data);
          const focalOffset = allocData(rationalTag(0x920a, [[12, 1]]).data);
          const lensBuf = Buffer.from('M.ZUIKO 12-40mm F2.8 PRO II\0', 'ascii');
          const lensOffset = allocData(lensBuf);

          const exifBuf = Buffer.alloc(2 + 5 * 12 + 4, 0);
          exifBuf.writeUInt16LE(5, 0);
          const writeEntry = (
            buf: Buffer,
            idx: number,
            tag: number,
            type: number,
            count: number,
            val: number,
          ): void => {
            const p = 2 + idx * 12;
            buf.writeUInt16LE(tag, p);
            buf.writeUInt16LE(type, p + 2);
            buf.writeUInt32LE(count, p + 4);
            buf.writeUInt32LE(val, p + 8);
          };
          writeEntry(exifBuf, 0, 0x829a, 5, 1, shutterOffset);
          writeEntry(exifBuf, 1, 0x829d, 5, 1, fnumOffset);
          writeEntry(exifBuf, 2, 0x8827, 3, 1, 200);
          writeEntry(exifBuf, 3, 0x920a, 5, 1, focalOffset);
          writeEntry(exifBuf, 4, 0xa434, 2, lensBuf.length, lensOffset);
          const exifOffset = allocData(exifBuf);

          return [
            asciiTag(0x010f, 'OM Digital Solutions'),
            asciiTag(0x0110, 'OM-1'),
            shortTag(0x0112, 1),
            longArrayTag(0x0201, [jpegOffset]),
            longArrayTag(0x0202, [previewJpeg.length]),
            longArrayTag(0x8769, [exifOffset]),
          ];
        },
      },
    ],
    [0x49, 0x49, 0x52, 0x4f], // 'IIRO'
  );
}

/**
 * 构建带合法 `ftyp/heic` 与最小结构盒、但 HEVC `mdat` 负载完全损坏的伪造 HEIC。
 * 无论在元数据阶段或像素解码阶段失败，自托管 commit 都必须拦截为 invalid-image。
 */
function buildBrokenHeic(): Buffer {
  const ftypPayload = Buffer.alloc(12);
  ftypPayload.write('heic', 0, 'ascii');
  ftypPayload.writeUInt32BE(0, 4);
  ftypPayload.write('heic', 8, 'ascii');
  const ispePayload = Buffer.alloc(12, 0);
  ispePayload.writeUInt32BE(64, 4);
  ispePayload.writeUInt32BE(64, 8);
  const ipco = isoBox('ipco', isoBox('ispe', ispePayload));
  const iprp = isoBox('iprp', ipco);
  const metaHeader = Buffer.alloc(4, 0);
  const meta = isoBox('meta', Buffer.concat([metaHeader, iprp]));
  const mdat = isoBox('mdat', Buffer.from('CORRUPT_HEVC_NAL_PAYLOAD_0123456789', 'ascii'));
  return Buffer.concat([isoBox('ftyp', ftypPayload), meta, mdat]);
}

async function setupServerAuthed(name: string): Promise<{
  server: StudioServer;
  root: string;
  cookie: string;
}> {
  const root = await createV2Site(`heic-raw-${name}`);
  initGitRepo(root);
  let counter = 0;
  const server = await createStudioServer({
    root,
    appVersion: '0.0.0-test',
    runtimeMode: 'server',
    authMode: 'server-session',
    adminOrigin: ADMIN_ORIGIN,
    backgroundDerivation: false,
    now: () => new Date('2026-12-09T08:00:00.000Z'),
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9HR${String(counter).padStart(3, '0')}`.slice(0, 26);
    },
    authFailDelaysMs: [],
  });

  const setupRes = await fetch(`${server.url}/api/auth/setup`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: ADMIN_ORIGIN,
      'x-forwarded-proto': 'https',
    },
    body: JSON.stringify({ password: 'heic-raw-password' }),
  });
  expect(setupRes.status).toBe(200);
  const raw = setupRes.headers.get('set-cookie') ?? '';
  const cookie = raw.slice(0, raw.indexOf(';'));
  return { server, root, cookie };
}

async function uploadViaChunks(options: {
  readonly serverUrl: string;
  readonly cookie: string;
  readonly fileName: string;
  readonly mime: string;
  readonly bytes: Buffer;
  readonly chunkSize?: number;
}): Promise<{
  readonly initJson: Record<string, unknown>;
  readonly commitJson?: Record<string, unknown>;
}> {
  const chunkSize = options.chunkSize ?? Math.max(256, Math.ceil(options.bytes.length / 2));
  const totalChunks = Math.max(1, Math.ceil(options.bytes.length / chunkSize));
  const sha = sha256Hex(options.bytes);

  const initRes = await fetch(`${options.serverUrl}/api/upload/init`, {
    method: 'POST',
    headers: {
      cookie: options.cookie,
      origin: ADMIN_ORIGIN,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      fileName: options.fileName,
      bytes: options.bytes.length,
      mime: options.mime,
      totalChunks,
      chunkSize,
      sha256: sha,
    }),
  });
  const initJson = (await initRes.json()) as Record<string, unknown>;
  if (!initJson['ok']) {
    return { initJson };
  }
  const initValue = initJson['value'] as { status: string; uploadId?: string };
  if (initValue.status !== 'ready' || initValue.uploadId === undefined) {
    return { initJson };
  }

  for (let i = 0; i < totalChunks; i += 1) {
    const start = i * chunkSize;
    const end = Math.min(options.bytes.length, start + chunkSize);
    const putRes = await fetch(
      `${options.serverUrl}/api/upload/${encodeURIComponent(initValue.uploadId)}/chunk/${String(i)}`,
      {
        method: 'PUT',
        headers: {
          cookie: options.cookie,
          origin: ADMIN_ORIGIN,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/octet-stream',
        },
        body: new Uint8Array(options.bytes.subarray(start, end)),
      },
    );
    expect(putRes.status).toBe(200);
  }

  const commitRes = await fetch(
    `${options.serverUrl}/api/upload/${encodeURIComponent(initValue.uploadId)}/commit`,
    {
      method: 'POST',
      headers: {
        cookie: options.cookie,
        origin: ADMIN_ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ createWorks: false }),
    },
  );
  const commitJson = (await commitRes.json()) as Record<string, unknown>;
  return { initJson, commitJson };
}

describe('`.gitattributes` 模板与服务端配置一致性', () => {
  it('DEFAULT_PROJECT_GITATTRIBUTES 包含 .heif 与全部 8 种相机 RAW 的 binary 声明', () => {
    for (const ext of [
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
      expect(DEFAULT_PROJECT_GITATTRIBUTES).toContain(ext);
    }
  });
});

describe('HEIC 与相机 RAW 全端导入、分片上传、预览回退与 EXIF 补扫（ADR-0098）', () => {
  const cleanups: Array<{ server: StudioServer; root: string }> = [];

  afterEach(async () => {
    for (const entry of cleanups.splice(0)) {
      await stopServer(entry.server, entry.root);
    }
  });

  it('桌面端 scanDirectory + applyImport：CR3 / NEF(Orientation=6) / DNG / ORF 入库、派生与脱敏（跳过 CMT4/GPS）', async () => {
    const { server, root } = await startServerOnV2Site('desktop-raw', { git: true });
    cleanups.push({ server, root });
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });

    const photosDir = await freshDir('desktop-raw-src');
    await mkdir(photosDir, { recursive: true });
    const preview64x40 = await makeJpeg(64, 40, { r: 210, g: 130, b: 60 });
    const preview48x32 = await makeJpeg(48, 32, { r: 60, g: 120, b: 200 });
    const preview40x30 = await makeJpeg(40, 30, { r: 90, g: 180, b: 90 });
    const preview32x24 = await makeJpeg(32, 24, { r: 160, g: 100, b: 170 });

    await writeFile(join(photosDir, 'canon.cr3'), buildCr3Sample(preview64x40));
    await writeFile(join(photosDir, 'nikon.nef'), buildNefWithOrientation6Sample(preview48x32));
    await writeFile(join(photosDir, 'leica.dng'), buildDngSample(preview40x30));
    await writeFile(join(photosDir, 'olympus.orf'), buildOrfSample(preview32x24));

    const scanRes = await api(server, 'POST', '/api/import/scan', {
      body: { directory: photosDir },
    });
    const scanJson = scanRes.json() as {
      ok: boolean;
      value: {
        total: number;
        candidates: Array<{
          path: string;
          fileName: string;
          mime: string;
          width: number;
          height: number;
        }>;
      };
    };
    expect(scanJson.ok).toBe(true);
    expect(scanJson.value.total).toBe(4);
    expect(scanJson.value.candidates).toHaveLength(4);

    const cr3Cand = scanJson.value.candidates.find((c) => c.fileName === 'canon.cr3');
    const nefCand = scanJson.value.candidates.find((c) => c.fileName === 'nikon.nef');
    const dngCand = scanJson.value.candidates.find((c) => c.fileName === 'leica.dng');
    const orfCand = scanJson.value.candidates.find((c) => c.fileName === 'olympus.orf');

    expect(cr3Cand?.mime).toBe('image/x-canon-cr3');
    expect(cr3Cand?.width).toBe(64);
    expect(cr3Cand?.height).toBe(40);
    // NEF 内嵌 48×32，外层 Orientation=6 → 显示尺寸应互换为 32×48
    expect(nefCand?.mime).toBe('image/x-nikon-nef');
    expect(nefCand?.width).toBe(32);
    expect(nefCand?.height).toBe(48);
    expect(dngCand?.mime).toBe('image/x-adobe-dng');
    expect(orfCand?.mime).toBe('image/x-olympus-orf');

    const applyRes = await api(server, 'POST', '/api/import/apply', {
      body: {
        directory: photosDir,
        files: scanJson.value.candidates.map((c) => c.path),
        createWorks: false,
      },
    });
    const applyJson = applyRes.json() as {
      ok: boolean;
      value: {
        imported: Array<{ assetId: string; sha256: string; originalPath: string }>;
        skipped: unknown[];
      };
    };
    expect(applyJson.ok).toBe(true);
    expect(applyJson.value.imported).toHaveLength(4);
    expect(applyJson.value.skipped).toEqual([]);

    const assets = JSON.parse(
      await readFile(join(root, 'content', 'assets.json'), 'utf8'),
    ) as Asset[];
    const cr3Asset = assets.find((a) => a.mime === 'image/x-canon-cr3');
    const nefAsset = assets.find((a) => a.mime === 'image/x-nikon-nef');
    const orfAsset = assets.find((a) => a.mime === 'image/x-olympus-orf');

    expect(cr3Asset?.exif?.readOk).toBe(true);
    expect(cr3Asset?.exif?.location).toBeNull();
    expect(cr3Asset?.exif?.camera).toContain('EOS R5');
    expect(cr3Asset?.exif?.iso).toBe(400);

    expect(nefAsset?.exif?.readOk).toBe(true);
    expect(nefAsset?.exif?.location).toBeNull();
    expect(nefAsset?.exif?.camera).toContain('Z8');

    expect(orfAsset?.exif?.readOk).toBe(true);
    expect(orfAsset?.exif?.location).toBeNull();
    expect(orfAsset?.exif?.camera).toContain('OM-1');

    // CMT4 与 GPS IFD 坐标绝不得落盘
    const assetsText = JSON.stringify(assets);
    expect(assetsText).not.toMatch(/35\.|139\.|31\.2|121\.4|gps/iu);

    // 验证派生图目录实际生成了可读的 WebP（且 NEF 派生图宽高亦按 Orientation=6 旋转为竖图）
    for (const item of applyJson.value.imported) {
      const pubDir = join(root, 'assets', 'public', item.sha256);
      const files = await readdir(pubDir);
      expect(files.some((name) => name.endsWith('.webp'))).toBe(true);
    }
    const nefWebpName = (await readdir(join(root, 'assets', 'public', nefAsset!.sha256))).find(
      (n) => n.endsWith('.webp'),
    )!;
    const nefMeta = await sharp(
      await readFile(join(root, 'assets', 'public', nefAsset!.sha256, nefWebpName)),
    ).metadata();
    expect(nefMeta.width).toBe(32);
    expect(nefMeta.height).toBe(48);
  });

  it('自托管 3 步分片上传：CR3 成功入库；损坏 RAW 与损坏 HEVC 被拦截返回 invalid-image 且零落盘', async () => {
    const { server, root, cookie } = await setupServerAuthed('upload-raw-and-corrupt');
    cleanups.push({ server, root });

    // 1. MIME 不匹配被拒
    const cr3Bytes = buildCr3Sample(await makeJpeg(64, 40, { r: 200, g: 120, b: 80 }));
    const mismatch = await uploadViaChunks({
      serverUrl: server.url,
      cookie,
      fileName: 'canon.cr3',
      mime: 'image/jpeg',
      bytes: cr3Bytes,
    });
    expect(mismatch.initJson).toMatchObject({ ok: false, errorKind: 'usage' });

    // 2. 合法 CR3 完整 3 步上传成功
    const commitsBefore = gitCommitCount(root, 'content/assets.json');
    const cr3Upload = await uploadViaChunks({
      serverUrl: server.url,
      cookie,
      fileName: 'street-r5.cr3',
      mime: 'image/x-canon-cr3',
      bytes: cr3Bytes,
    });
    expect(cr3Upload.initJson).toMatchObject({ ok: true });
    expect(cr3Upload.commitJson).toMatchObject({
      ok: true,
      value: {
        sha256: sha256Hex(cr3Bytes),
        originalPath: `assets/originals/${sha256Hex(cr3Bytes)}.cr3`,
        workId: null,
      },
    });
    expect(gitCommitCount(root, 'content/assets.json')).toBe(commitsBefore + 1);

    // 3. 损坏无预览 CR3 与损坏 HEVC 码流均必须返回 invalid-image，绝不写入 assets/originals/
    const badCr3 = buildBrokenCr3();
    const badCr3Sha = sha256Hex(badCr3);
    const badCr3Res = await uploadViaChunks({
      serverUrl: server.url,
      cookie,
      fileName: 'corrupt.cr3',
      mime: 'image/x-canon-cr3',
      bytes: badCr3,
    });
    expect(badCr3Res.commitJson).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-image' },
    });
    expect(existsSync(join(root, 'assets', 'originals', `${badCr3Sha}.cr3`))).toBe(false);

    const badHeic = buildBrokenHeic();
    const badHeicSha = sha256Hex(badHeic);
    const badHeicRes = await uploadViaChunks({
      serverUrl: server.url,
      cookie,
      fileName: 'corrupt.heic',
      mime: 'image/heic',
      bytes: badHeic,
    });
    expect(badHeicRes.commitJson).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-image' },
    });
    expect(existsSync(join(root, 'assets', 'originals', `${badHeicSha}.heic`))).toBe(false);
    expect(await readdir(join(root, '.studio', 'uploads')).catch(() => [])).toEqual([]);
    expect(gitCommitCount(root, 'content/assets.json')).toBe(commitsBefore + 1);
  });

  it('GET /api/asset/:id/image：无派生图时对 RAW/HEIC 按需生成 WebP 回退与 ETag，原件缺失返 not-found', async () => {
    const { server, root, cookie } = await setupServerAuthed('media-fallback');
    cleanups.push({ server, root });

    const nefBytes = buildNefWithOrientation6Sample(
      await makeJpeg(48, 32, { r: 70, g: 140, b: 190 }),
    );
    const nefSha = sha256Hex(nefBytes);
    const uploadRes = await uploadViaChunks({
      serverUrl: server.url,
      cookie,
      fileName: 'fallback-test.nef',
      mime: 'image/x-nikon-nef',
      bytes: nefBytes,
    });
    const assetId = (uploadRes.commitJson?.['value'] as { assetId: string }).assetId;

    // 清空 assets/public/<sha>/ 模拟缺派生目录场景
    await rm(join(root, 'assets', 'public', nefSha), { recursive: true, force: true });

    const fallbackRes = await fetch(`${server.url}/api/asset/${assetId}/image?width=480`, {
      headers: { cookie, origin: ADMIN_ORIGIN },
    });
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.headers.get('content-type')).toBe('image/webp');
    const expectedEtag = `"${nefSha}-480-fallback"`;
    expect(fallbackRes.headers.get('etag')).toBe(expectedEtag);
    const webpBytes = Buffer.from(await fallbackRes.arrayBuffer());
    expect(webpBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webpBytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const webpMeta = await sharp(webpBytes).metadata();
    expect(webpMeta.width).toBe(32);
    expect(webpMeta.height).toBe(48);

    // If-None-Match 命中 → 304
    const notModified = await fetch(`${server.url}/api/asset/${assetId}/image?width=480`, {
      headers: { cookie, origin: ADMIN_ORIGIN, 'if-none-match': expectedEtag },
    });
    expect(notModified.status).toBe(304);

    // 原件缺失时必须明确返回 not-found（不进渲染报错）
    await rm(join(root, 'assets', 'originals', `${nefSha}.nef`), { force: true });
    const missingRes = await fetch(`${server.url}/api/asset/${assetId}/image?width=480`, {
      headers: { cookie, origin: ADMIN_ORIGIN },
    });
    expect(missingRes.status).toBe(200);
    expect(await missingRes.json()).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found' },
    });
  });

  it('POST /api/assets/rescan-exif：对历史导入 CR3 / ORF 补扫参数，保留 manual 且强制 location === null', async () => {
    const { server, root } = await startServerOnV2Site('rescan-raw', { git: false });
    cleanups.push({ server, root });

    await mkdir(join(root, 'assets', 'originals'), { recursive: true });
    const cr3Bytes = buildCr3Sample(await makeJpeg(64, 40, { r: 220, g: 160, b: 100 }));
    const cr3Sha = sha256Hex(cr3Bytes);
    await writeFile(join(root, 'assets', 'originals', `${cr3Sha}.cr3`), cr3Bytes);

    const orfBytes = buildOrfSample(await makeJpeg(32, 24, { r: 80, g: 120, b: 160 }));
    const orfSha = sha256Hex(orfBytes);
    await writeFile(join(root, 'assets', 'originals', `${orfSha}.orf`), orfBytes);

    const initialAssets: Asset[] = [
      AssetSchema.parse({
        id: '01JD8Q2W3X4Y5Z6A7B8C9RAW01',
        sha256: cr3Sha,
        bytes: cr3Bytes.length,
        mime: 'image/x-canon-cr3',
        width: 64,
        height: 40,
        originalPath: `assets/originals/${cr3Sha}.cr3`,
        importedAt: '2026-12-09T00:00:00.000Z',
        title: 'old-cr3',
        text: {},
        exif: null,
        params: [{ key: 'camera', label: '相机', value: '手填佳能 R5', source: 'manual' }],
      }),
      AssetSchema.parse({
        id: '01JD8Q2W3X4Y5Z6A7B8C9RAW02',
        sha256: orfSha,
        bytes: orfBytes.length,
        mime: 'image/x-olympus-orf',
        width: 32,
        height: 24,
        originalPath: `assets/originals/${orfSha}.orf`,
        importedAt: '2026-12-09T00:00:00.000Z',
        title: 'old-orf',
        text: {},
        exif: null,
        params: [],
      }),
    ];

    const assetsPath = join(root, 'content', 'assets.json');
    await writeTextAtomic(assetsPath, canonicalJson(initialAssets));
    initGitRepo(root);
    expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
      ok: true,
    });

    const rescanRes = await api(server, 'POST', '/api/assets/rescan-exif', { body: {} });
    expect(rescanRes.json()).toEqual({
      ok: true,
      value: {
        scanned: 2,
        updated: 2,
        skipped: 0,
        failed: 0,
        updatedIds: ['01JD8Q2W3X4Y5Z6A7B8C9RAW01', '01JD8Q2W3X4Y5Z6A7B8C9RAW02'],
      },
    });

    const updated = JSON.parse(await readFile(assetsPath, 'utf8')) as Asset[];
    const cr3 = updated.find((a) => a.id === '01JD8Q2W3X4Y5Z6A7B8C9RAW01');
    const orf = updated.find((a) => a.id === '01JD8Q2W3X4Y5Z6A7B8C9RAW02');
    expect(cr3?.exif?.readOk).toBe(true);
    expect(cr3?.exif?.location).toBeNull();
    expect(cr3?.params.filter((p) => p.key === 'camera')).toEqual([
      { key: 'camera', label: '相机', value: '手填佳能 R5', source: 'manual' },
    ]);
    expect(cr3?.params.some((p) => p.key === 'iso' && p.source === 'exif')).toBe(true);

    expect(orf?.exif?.readOk).toBe(true);
    expect(orf?.exif?.location).toBeNull();
    expect(orf?.exif?.camera).toContain('OM-1');
    expect(JSON.stringify(updated)).not.toMatch(/35\.|139\.|gps/iu);
  });

  it('真实 HEIC（synthetic-sample.heic）：桌面扫描导入、自托管 .heic/.heif 上传与 WebP 按需回退', async () => {
    expect(existsSync(SYNTHETIC_HEIC_PATH)).toBe(true);
    const heicBytes = await readFile(SYNTHETIC_HEIC_PATH);
    const heicSha = sha256Hex(heicBytes);

    // 1. 桌面 scan + apply
    const desk = await startServerOnV2Site('desktop-heic', { git: true });
    cleanups.push(desk);
    expect(
      (await api(desk.server, 'POST', '/api/open', { body: { root: desk.root } })).json(),
    ).toMatchObject({ ok: true });
    const srcDir = await freshDir('desktop-heic-src');
    await mkdir(srcDir, { recursive: true });
    const deskHeicPath = join(srcDir, 'iphone.heic');
    await writeFile(deskHeicPath, heicBytes);

    const scan = (
      await api(desk.server, 'POST', '/api/import/scan', { body: { directory: srcDir } })
    ).json() as {
      ok: boolean;
      value: { candidates: Array<{ path: string; mime: string; width: number; height: number }> };
    };
    expect(scan.ok).toBe(true);
    expect(scan.value.candidates).toHaveLength(1);
    expect(scan.value.candidates[0]?.mime).toBe('image/heic');

    const apply = (
      await api(desk.server, 'POST', '/api/import/apply', {
        body: { directory: srcDir, files: [deskHeicPath], createWorks: false },
      })
    ).json() as { ok: boolean; value: { imported: Array<{ sha256: string }> } };
    expect(apply.ok).toBe(true);
    expect(apply.value.imported[0]?.sha256).toBe(heicSha);

    // 2. 自托管 .heif 上传 + GET /api/asset/:id/image WebP 按需回退
    const srv = await setupServerAuthed('upload-heic');
    cleanups.push({ server: srv.server, root: srv.root });
    const up = await uploadViaChunks({
      serverUrl: srv.server.url,
      cookie: srv.cookie,
      fileName: 'iphone.heif',
      mime: 'image/heic',
      bytes: heicBytes,
    });
    expect(up.commitJson).toMatchObject({
      ok: true,
      value: { sha256: heicSha, originalPath: `assets/originals/${heicSha}.heif` },
    });
    const heicId = (up.commitJson?.['value'] as { assetId: string }).assetId;

    await rm(join(srv.root, 'assets', 'public', heicSha), { recursive: true, force: true });
    const imgRes = await fetch(`${srv.server.url}/api/asset/${heicId}/image?width=480`, {
      headers: { cookie: srv.cookie, origin: ADMIN_ORIGIN },
    });
    expect(imgRes.status).toBe(200);
    expect(imgRes.headers.get('content-type')).toBe('image/webp');
    expect(imgRes.headers.get('etag')).toBe(`"${heicSha}-480-fallback"`);
  });
});
