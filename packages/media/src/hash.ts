import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';

import { MEDIA_ERROR_CODES, asMediaError } from './errors.js';

/**
 * 内容指纹原语。
 *
 * 契约里 `sha256File` 的唯一实现放在 media（docs/specs/build-output.md §4.2、
 * docs/architecture/packages.md F9）：project-io 计算文本摘要时只把字节交给
 * `sha256Hex`，不要另写一份哈希实现。
 *
 * 语义：**按原始字节**做 SHA-256，二进制安全，不做换行归一、不 trim、不转码。
 * 需要「文本归一后哈希」的是 project-io 的 canonical 序列化，先归一再用这里的原语。
 */

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** 判断字符串是否是小写十六进制的 SHA-256（64 位）。 */
export function isSha256Hex(value: string): boolean {
  return SHA256_HEX.test(value);
}

/** 对内存中的字节求 SHA-256，返回小写十六进制。 */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * 对文件原始字节流式求 SHA-256（不整文件读进内存）。
 *
 * 失败统一抛 `MediaError`：文件不存在是 `MEDIA_MISSING_FILE`，读写失败是
 * `MEDIA_IO_FAILED`。上层拿到原图指纹后与 Asset.sha256 不一致时映射
 * media.sha256_mismatch；这里不做比较，也不碰 assets.json。
 */
export async function sha256File(absPath: string): Promise<string> {
  const hash = createHash('sha256');
  try {
    for await (const chunk of createReadStream(absPath)) {
      hash.update(chunk as Buffer);
    }
  } catch (error) {
    throw asMediaError(
      error,
      MEDIA_ERROR_CODES.ioFailed,
      `读取文件计算指纹失败（${absPath}）`,
      absPath,
    );
  }
  return hash.digest('hex');
}
