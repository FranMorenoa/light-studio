/**
 * ULID 生成器（`buildId` / `sessionId` 的形状要求见 `build-output.md` §3 与 §3.1）。
 *
 * 为什么手写而不是加依赖：`toolchain.md` §4.2 的内核运行时依赖白名单里没有 ULID 库，
 * 而 ULID 的字符表与位布局是公开固定的（48 位毫秒时间 + 80 位随机，Crockford base32），
 * 二十行就能写完，没必要为此开 ADR。手记里把它记为可见的技术债：
 * 若将来需要单调递增（同毫秒内保序），要换成带 `monotonicFactory` 的实现。
 *
 * 形状：26 位、大写、只含 Crockford 字母表（不含 I / L / O / U），与 `core-schema` 的
 * `zId` 一致。
 */

import { randomBytes } from 'node:crypto';

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 时间部分是 10 位（48 位毫秒）。 */
const TIME_CHARS = 10;
/** 随机部分是 16 位（80 位）。 */
const RANDOM_CHARS = 16;

/** 生成一个 ULID；`now` 可注入以便测试固定时间前缀。 */
export function createUlid(now: Date = new Date()): string {
  let time = BigInt(now.getTime());
  const timePart: string[] = [];
  for (let index = 0; index < TIME_CHARS; index += 1) {
    timePart.unshift(CROCKFORD[Number(time % 32n)] ?? '0');
    time /= 32n;
  }

  let random = 0n;
  for (const byte of randomBytes(10)) {
    random = (random << 8n) | BigInt(byte);
  }
  const randomPart: string[] = [];
  for (let index = 0; index < RANDOM_CHARS; index += 1) {
    randomPart.unshift(CROCKFORD[Number(random % 32n)] ?? '0');
    random /= 32n;
  }

  return `${timePart.join('')}${randomPart.join('')}`;
}
