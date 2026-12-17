import { extname } from 'node:path';

const IV = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const MSG_PERMUTATION = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8] as const;

const CHUNK_LEN = 1024;
const BLOCK_LEN = 64;

const CHUNK_START = 1 << 0;
const CHUNK_END = 1 << 1;
const PARENT = 1 << 2;
const ROOT = 1 << 3;

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

function g(
  state: Uint32Array,
  a: number,
  b: number,
  c: number,
  d: number,
  mx: number,
  my: number,
): void {
  let va = state[a] ?? 0;
  let vb = state[b] ?? 0;
  let vc = state[c] ?? 0;
  let vd = state[d] ?? 0;
  va = (va + vb + mx) >>> 0;
  vd = rotr(vd ^ va, 16);
  vc = (vc + vd) >>> 0;
  vb = rotr(vb ^ vc, 12);
  va = (va + vb + my) >>> 0;
  vd = rotr(vd ^ va, 8);
  vc = (vc + vd) >>> 0;
  vb = rotr(vb ^ vc, 7);
  state[a] = va;
  state[b] = vb;
  state[c] = vc;
  state[d] = vd;
}

function round(state: Uint32Array, m: Uint32Array): void {
  g(state, 0, 4, 8, 12, m[0]!, m[1]!);
  g(state, 1, 5, 9, 13, m[2]!, m[3]!);
  g(state, 2, 6, 10, 14, m[4]!, m[5]!);
  g(state, 3, 7, 11, 15, m[6]!, m[7]!);

  g(state, 0, 5, 10, 15, m[8]!, m[9]!);
  g(state, 1, 6, 11, 12, m[10]!, m[11]!);
  g(state, 2, 7, 8, 13, m[12]!, m[13]!);
  g(state, 3, 4, 9, 14, m[14]!, m[15]!);
}

function permute(m: Uint32Array, next: Uint32Array): void {
  for (let i = 0; i < 16; i += 1) {
    next[i] = m[MSG_PERMUTATION[i]!]!;
  }
  m.set(next);
}

function compress(
  chainingValue: Uint32Array,
  blockWords: Uint32Array,
  counter: number,
  blockLen: number,
  flags: number,
): Uint32Array {
  const counterLow = counter >>> 0;
  const counterHigh = Math.floor(counter / 0x1_0000_0000) >>> 0;
  const state = new Uint32Array([
    chainingValue[0]!,
    chainingValue[1]!,
    chainingValue[2]!,
    chainingValue[3]!,
    chainingValue[4]!,
    chainingValue[5]!,
    chainingValue[6]!,
    chainingValue[7]!,
    IV[0]!,
    IV[1]!,
    IV[2]!,
    IV[3]!,
    counterLow,
    counterHigh,
    blockLen >>> 0,
    flags >>> 0,
  ]);

  const m = new Uint32Array(blockWords);
  const scratch = new Uint32Array(16);

  for (let r = 0; r < 7; r += 1) {
    round(state, m);
    if (r < 6) {
      permute(m, scratch);
    }
  }

  for (let i = 0; i < 8; i += 1) {
    state[i] = (state[i]! ^ state[i + 8]!) >>> 0;
    state[i + 8] = (state[i + 8]! ^ chainingValue[i]!) >>> 0;
  }

  return state;
}

function wordsFromBytes(block: Uint8Array): Uint32Array {
  const words = new Uint32Array(16);
  const len = block.length;
  for (let i = 0; i < 16; i += 1) {
    const base = i * 4;
    const b0 = base < len ? block[base]! : 0;
    const b1 = base + 1 < len ? block[base + 1]! : 0;
    const b2 = base + 2 < len ? block[base + 2]! : 0;
    const b3 = base + 3 < len ? block[base + 3]! : 0;
    words[i] = (b0 | (b1 << 8) | (b2 << 16) | (b3 << 24)) >>> 0;
  }
  return words;
}

function first8Words(state: Uint32Array): Uint32Array {
  return state.slice(0, 8);
}

interface OutputNode {
  readonly inputCv: Uint32Array;
  readonly blockWords: Uint32Array;
  readonly counter: number;
  readonly blockLen: number;
  readonly flags: number;
}

function compressChunk(chunkBytes: Uint8Array, chunkCounter: number): OutputNode {
  let cv: Uint32Array = new Uint32Array(IV);
  const totalLen = chunkBytes.length;

  if (totalLen === 0) {
    return {
      inputCv: cv,
      blockWords: new Uint32Array(16),
      counter: chunkCounter,
      blockLen: 0,
      flags: CHUNK_START | CHUNK_END,
    };
  }

  let offset = 0;
  let blockIndex = 0;
  while (true) {
    const remaining = totalLen - offset;
    const blockLen = Math.min(BLOCK_LEN, remaining);
    const blockWords = wordsFromBytes(chunkBytes.subarray(offset, offset + blockLen));
    let flags = 0;
    if (blockIndex === 0) flags |= CHUNK_START;
    const isLast = offset + blockLen >= totalLen;
    if (isLast) {
      flags |= CHUNK_END;
      return {
        inputCv: cv,
        blockWords,
        counter: chunkCounter,
        blockLen,
        flags,
      };
    }
    cv = first8Words(compress(cv, blockWords, chunkCounter, blockLen, flags));
    offset += blockLen;
    blockIndex += 1;
  }
}

function parentNode(leftCv: Uint32Array, rightCv: Uint32Array): OutputNode {
  const blockWords = new Uint32Array(16);
  blockWords.set(leftCv, 0);
  blockWords.set(rightCv, 8);
  return {
    inputCv: new Uint32Array(IV),
    blockWords,
    counter: 0,
    blockLen: BLOCK_LEN,
    flags: PARENT,
  };
}

function chainingValueOf(node: OutputNode): Uint32Array {
  return first8Words(
    compress(node.inputCv, node.blockWords, node.counter, node.blockLen, node.flags),
  );
}

function rootBytes(node: OutputNode): Uint8Array {
  const out = new Uint8Array(32);
  const words = compress(
    node.inputCv,
    node.blockWords,
    node.counter,
    node.blockLen,
    node.flags | ROOT,
  );
  for (let i = 0; i < 8; i += 1) {
    const w = words[i]!;
    out[i * 4] = w & 0xff;
    out[i * 4 + 1] = (w >>> 8) & 0xff;
    out[i * 4 + 2] = (w >>> 16) & 0xff;
    out[i * 4 + 3] = (w >>> 24) & 0xff;
  }
  return out;
}

/** 计算标准无密钥 BLAKE3-256 摘要（32 字节）。 */
export function blake3(input: Uint8Array): Uint8Array {
  if (input.length <= CHUNK_LEN) {
    return rootBytes(compressChunk(input, 0));
  }

  const cvStack: Uint32Array[] = [];
  let chunkCounter = 0;
  let offset = 0;

  while (input.length - offset > CHUNK_LEN) {
    const chunk = input.subarray(offset, offset + CHUNK_LEN);
    let newCv = chainingValueOf(compressChunk(chunk, chunkCounter));
    chunkCounter += 1;
    let totalChunks = chunkCounter;
    while ((totalChunks & 1) === 0) {
      const leftCv = cvStack.pop()!;
      newCv = chainingValueOf(parentNode(leftCv, newCv));
      totalChunks >>>= 1;
    }
    cvStack.push(newCv);
    offset += CHUNK_LEN;
  }

  let output = compressChunk(input.subarray(offset), chunkCounter);
  while (cvStack.length > 0) {
    const leftCv = cvStack.pop()!;
    output = parentNode(leftCv, chainingValueOf(output));
  }
  return rootBytes(output);
}

export function blake3Hex(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = blake3(bytes);
  return Buffer.from(digest).toString('hex');
}

/**
 * Cloudflare Pages Direct Upload 资产摘要规则：
 * `blake3Hex(base64(bytes) + extWithoutLeadingDot).slice(0, 32)`。
 */
export function cloudflareAssetHash(bytes: Uint8Array | Buffer, filePath: string): string {
  const base64 = Buffer.from(bytes).toString('base64');
  const rawExt = extname(filePath);
  const ext = rawExt.startsWith('.') ? rawExt.slice(1) : rawExt;
  return blake3Hex(`${base64}${ext}`).slice(0, 32);
}
