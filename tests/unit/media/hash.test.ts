import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  MEDIA_ERROR_CODES,
  MediaError,
  isSha256Hex,
  sha256File,
  sha256Hex,
} from '../../../packages/media/src/index.js';

/**
 * 内容指纹原语：已知向量、二进制安全（不做换行归一）、流式跨块、失败错误码。
 * 产物只写 tests/.tmp/（已 gitignore），不提交任何真实照片。
 */
const TMP_DIR = fileURLToPath(new URL('../../../tests/.tmp/media-hash/', import.meta.url));

function toHex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

describe('sha256Hex', () => {
  it('与 node:crypto 的已知向量一致', () => {
    expect(sha256Hex(Buffer.from('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(sha256Hex(new Uint8Array(0))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('二进制安全：0x00 / 0xff / 换行字节原样参与哈希', () => {
    const bytes = Uint8Array.from([0x00, 0xff, 0x0a, 0x0d, 0x80, 0x7f]);
    expect(sha256Hex(bytes)).toBe(toHex(bytes));
  });

  it('不做换行归一：CRLF 与 LF 是不同内容', () => {
    expect(sha256Hex(Buffer.from('a\r\nb'))).not.toBe(sha256Hex(Buffer.from('a\nb')));
  });
});

describe('isSha256Hex', () => {
  it('只接受 64 位小写十六进制', () => {
    expect(isSha256Hex('0'.repeat(64))).toBe(true);
    expect(isSha256Hex('a'.repeat(63))).toBe(false);
    expect(isSha256Hex('a'.repeat(65))).toBe(false);
    expect(isSha256Hex('A'.repeat(64))).toBe(false);
    expect(isSha256Hex('g'.repeat(64))).toBe(false);
  });
});

describe('sha256File', () => {
  beforeAll(async () => {
    await mkdir(TMP_DIR, { recursive: true });
  });

  afterAll(async () => {
    await rm(TMP_DIR, { recursive: true, force: true });
  });

  it('对原始字节求指纹，与内存哈希一致', async () => {
    const bytes = Buffer.from('同一份内容，两次读取必须同名', 'utf8');
    const absPath = path.join(TMP_DIR, 'same-content.txt');
    await writeFile(absPath, bytes);

    const first = await sha256File(absPath);
    const second = await sha256File(absPath);
    expect(first).toBe(sha256Hex(bytes));
    expect(second).toBe(first);
    expect(isSha256Hex(first)).toBe(true);
  });

  it('跨读取块的大文件也结果一致（流式实现）', async () => {
    // 1MB + 1 字节：故意不对齐 sharp 的读取块，覆盖跨块拼接。
    const bytes = Buffer.alloc(1024 * 1024 + 1);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = index % 251;
    }
    const absPath = path.join(TMP_DIR, 'large-bytes.bin');
    await writeFile(absPath, bytes);

    expect(await sha256File(absPath)).toBe(sha256Hex(bytes));
  });

  it('文件不存在时抛 MEDIA_MISSING_FILE', async () => {
    const absPath = path.join(TMP_DIR, 'no-such-file.bin');
    const error = await sha256File(absPath).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(MediaError);
    expect((error as MediaError).code).toBe(MEDIA_ERROR_CODES.missingFile);
    expect((error as MediaError).path).toBe(absPath);
  });
});
