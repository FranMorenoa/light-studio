/**
 * 生成安装包图标（Wave 7 S3，ADR-0029）：零依赖写出 512×512 RGBA PNG。
 *
 * 为什么不入库 PNG：二进制图标没法在评审里看 diff，样式也会和代码分叉。图标是
 * 构建产物，`package` / `package:dir` 每次先生成再交给 electron-builder；PNG 本身
 * 进 `.gitignore`，换配色只改本文件。
 *
 * 画面：深色圆角方块 + 金色镜圈 + 六叶光圈（全部用距离场画，自带 1px 抗锯齿）。
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 512;
const outFile = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'build', 'icon.png');

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/** 圆角矩形有符号距离：负数在内部。 */
function sdRoundRect(px, py, center, half, radius) {
  const qx = Math.abs(px - center) - (half - radius);
  const qy = Math.abs(py - center) - (half - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

/** 直通道 alpha 合成；通道按 0–255 存，alpha 参数是 0–1。 */
function blend(dst, offset, r, g, b, a) {
  if (a <= 0) {
    return;
  }
  const alpha = clamp01(a);
  const dstAlpha = dst[offset + 3] / 255;
  const outA = alpha + dstAlpha * (1 - alpha);
  if (outA <= 0) {
    return;
  }
  dst[offset] = (r * alpha + dst[offset] * dstAlpha * (1 - alpha)) / outA;
  dst[offset + 1] = (g * alpha + dst[offset + 1] * dstAlpha * (1 - alpha)) / outA;
  dst[offset + 2] = (b * alpha + dst[offset + 2] * dstAlpha * (1 - alpha)) / outA;
  dst[offset + 3] = Math.round(outA * 255);
}

const pixels = Buffer.alloc(SIZE * SIZE * 4);
const center = SIZE / 2;

for (let y = 0; y < SIZE; y += 1) {
  for (let x = 0; x < SIZE; x += 1) {
    const offset = (y * SIZE + x) * 4;
    const px = x + 0.5;
    const py = y + 0.5;

    // 背景：深色圆角方块（外边留 8px 透明，避免某些环境裁切阴影）。
    const bgDistance = sdRoundRect(px, py, center, 248, 112);
    const bgAlpha = clamp01(0.5 - bgDistance);
    if (bgAlpha <= 0) {
      continue;
    }
    const vertical = py / SIZE;
    blend(
      pixels,
      offset,
      18 + 10 * (1 - vertical),
      22 + 12 * (1 - vertical),
      27 + 14 * (1 - vertical),
      bgAlpha,
    );

    const dx = px - center;
    const dy = py - center;
    const radius = Math.hypot(dx, dy);

    // 镜圈：金色圆环。
    if (radius < 185) {
      const ring = clamp01(radius - 142) * clamp01(176 - radius);
      if (ring > 0) {
        blend(pixels, offset, 232, 190, 118, ring);
      }
    }

    // 镜片：径向渐变的深青。
    if (radius < 150) {
      const t = Math.min(1, radius / 150);
      blend(
        pixels,
        offset,
        20 + 22 * (1 - t),
        40 + 32 * (1 - t),
        48 + 36 * (1 - t),
        clamp01(150 - radius),
      );
    }

    // 六叶光圈：六个半平面拼出中央六边形开口，叶面压暗，叶缘描一条暖线。
    if (radius < 146) {
      let covered = 0;
      let edgeDistance = Infinity;
      for (let blade = 0; blade < 6; blade += 1) {
        const angle = (blade * Math.PI) / 3;
        const projection = dx * Math.cos(angle) + dy * Math.sin(angle);
        covered = Math.max(covered, clamp01(projection - 47));
        edgeDistance = Math.min(edgeDistance, Math.abs(projection - 47));
      }
      if (covered > 0) {
        blend(pixels, offset, 13, 24, 30, covered * 0.85);
      }
      if (edgeDistance < 1.1) {
        blend(pixels, offset, 214, 168, 96, (1 - edgeDistance / 1.1) * 0.55);
      }
    }

    // 左上高光：让镜片不是一块死色。
    const highlight = Math.hypot(px - (center - 46), py - (center - 52));
    if (highlight < 76) {
      blend(pixels, offset, 236, 224, 198, (1 - highlight / 76) ** 2 * 0.16);
    }
  }
}

/** CRC32（PNG 每个 chunk 都要）。 */
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let value = n;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  crcTable[n] = value >>> 0;
}

function crc32(buffer) {
  let value = 0xffffffff;
  for (const byte of buffer) {
    value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8);
  }
  return (value ^ 0xffffffff) >>> 0;
}

function chunk(type, payload) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(payload.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), payload]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, crc]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(SIZE, 0);
header.writeUInt32BE(SIZE, 4);
header[8] = 8; // 位深
header[9] = 6; // RGBA
header[10] = 0;
header[11] = 0;
header[12] = 0;

// 每行前面加过滤器字节 0（None）。
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y += 1) {
  const rowStart = y * (SIZE * 4 + 1);
  raw[rowStart] = 0;
  pixels.copy(raw, rowStart + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, png);
process.stdout.write(`icon: ${outFile} (${SIZE}×${SIZE}, ${statSync(outFile).size} bytes)\n`);
