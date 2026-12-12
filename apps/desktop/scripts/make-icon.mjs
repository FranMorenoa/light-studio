/**
 * 生成桌面安装包与系统托盘图标（Wave 7 S3 / ADR-0029，Light Studio 官方品牌更新）：
 * 输出 512×512 RGBA PNG 至 `apps/desktop/build/icon.png`（进 `.gitignore`）。
 *
 * 优先复用仓库单源真透明底官方标志 `.github/assets/logo.png`（暖铂金象牙亮框 ×
 * 暖琥珀金前框 × 柔白叠透画窗与圆日，512×512 RGBA）；当独立目录构建不存在该文件时，
 * 自动退回零外部依赖的距离场矢量绘制同款双画幅叠透圆日标志。
 */
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const SIZE = 512;
const scriptDir = dirname(fileURLToPath(import.meta.url));
const outFile = resolve(scriptDir, '..', 'build', 'icon.png');
const officialLogo = resolve(scriptDir, '..', '..', '..', '.github', 'assets', 'logo.png');

mkdirSync(dirname(outFile), { recursive: true });

if (existsSync(officialLogo)) {
  copyFileSync(officialLogo, outFile);
  const { size } = statSync(outFile);
  if (size < 1024) {
    throw new Error(`图标产物过小（${size} B）：${outFile}`);
  }
  console.log(`[make-icon] ${outFile} (${size} bytes, from .github/assets/logo.png)`);
  process.exit(0);
}

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const lerp = (a, b, t) => a + (b - a) * clamp01(t);

/** 任意中心与半宽高的圆角矩形有符号距离：负数在内部。 */
function sdBoxRound(px, py, cx, cy, hx, hy, radius) {
  const qx = Math.abs(px - cx) - (hx - radius);
  const qy = Math.abs(py - cy) - (hy - radius);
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

    // 外层深蓝黑微渐变圆角矩形底板（留 16px 透明边距）
    const bgDist = sdBoxRound(px, py, center, center, 240, 240, 108);
    const bgAlpha = clamp01(0.5 - bgDist);
    if (bgAlpha <= 0) {
      continue;
    }
    const diag = (px + py) / (SIZE * 2);
    blend(pixels, offset, lerp(29, 15, diag), lerp(34, 18, diag), lerp(50, 26, diag), bgAlpha);

    // 后框（左上）：(222, 226)，半宽高 (114, 86)，圆角 26，线宽半径 11
    const backDist = sdBoxRound(px, py, 222, 226, 114, 86, 26);
    // 前框（右下）：(290, 286)，半宽高 (114, 86)，圆角 26，线宽半径 11
    const frontDist = sdBoxRound(px, py, 290, 286, 114, 86, 26);

    // 两框交叠内部柔白画窗（#FFF6E3）
    const interDist = Math.max(backDist + 11, frontDist + 11);
    const interAlpha = clamp01(0.5 - interDist);
    if (interAlpha > 0) {
      blend(pixels, offset, 255, 246, 227, interAlpha);
    }

    // 交叠窗中心深墨圆日
    const sunDist = Math.hypot(px - 256, py - 256) - 24;
    const sunAlpha = clamp01(0.5 - sunDist);
    if (sunAlpha > 0) {
      blend(pixels, offset, 20, 23, 34, sunAlpha);
    }

    // 后框暖铂金象牙亮线框（#F0EAD8 -> #B8B09C）
    const backStroke = clamp01(11.5 - Math.abs(backDist));
    if (backStroke > 0) {
      const bt = clamp01((px - 108 + (py - 140)) / 400);
      blend(pixels, offset, lerp(240, 184, bt), lerp(234, 176, bt), lerp(216, 156, bt), backStroke);
    }

    // 前框暖香槟金至落日琥珀亮线框（#FFD875 -> #EE8833）
    const frontStroke = clamp01(11.5 - Math.abs(frontDist));
    if (frontStroke > 0) {
      const ft = clamp01((px - 176 + (py - 200)) / 400);
      blend(pixels, offset, lerp(255, 238, ft), lerp(216, 136, ft), lerp(117, 51, ft), frontStroke);
    }
  }
}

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
header[8] = 8;
header[9] = 6;
header[10] = 0;
header[11] = 0;
header[12] = 0;

const rowBytes = SIZE * 4;
const raw = Buffer.alloc((rowBytes + 1) * SIZE);
for (let y = 0; y < SIZE; y += 1) {
  raw[y * (rowBytes + 1)] = 0;
  pixels.copy(raw, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes);
}

const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);

writeFileSync(outFile, png);

const { size } = statSync(outFile);
if (size < 1024) {
  throw new Error(`图标产物过小（${size} B）：${outFile}`);
}
console.log(`[make-icon] ${outFile} (${size} bytes, procedural fallback)`);
