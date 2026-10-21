/**
 * `psb export` 的命令面测试（ADR-0037 §2.3 ⑬）。
 *
 * happy path 之外的半个用例是**用测试自己写的迷你 zip 读取器解包验货**：EOCD → 中央
 * 目录 → 本地头 → 按方法解出字节并逐一比对。能被第三方解压的 zip 才算打包成功。
 * `dist/` 不必真构建——export 的契约是「打包既有 dist/」，手摆两个文件就是它的输入。
 */

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';
import { inflateRawSync } from 'node:zlib';

import { main } from '../../../packages/skill-cli/src/main.js';
import { copyMinimalFixture, makeDeps, removeDir } from './helpers.js';

interface Envelope {
  readonly exitCode: number;
  readonly ok: boolean;
  readonly value?: Record<string, unknown>;
  readonly errorKind?: string;
  readonly usage?: { readonly arg: string };
  readonly precondition?: { readonly reason: string };
}

async function run(argv: string[], cwd: string): Promise<{ code: number; envelope: Envelope }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main([...argv], deps);
  return { code, envelope: JSON.parse(out.join('')) as Envelope };
}

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

async function fixtureWithDist(name: string): Promise<{ dir: string; files: Map<string, string> }> {
  const dir = await copyMinimalFixture(name);
  dirs.push(dir);
  const files = new Map<string, string>([
    ['zh-CN/index.html', '<!doctype html><html><body>首页</body></html>'],
    ['zh-CN/site-manifest.json', '{"buildId":"TEST"}'],
    ['build-index.json', '{"schemaVersion":1}'],
  ]);
  await mkdir(join(dir, 'dist', 'zh-CN'), { recursive: true });
  for (const [name, content] of files) {
    await writeFile(join(dir, 'dist', ...name.split('/')), content, 'utf8');
  }
  return { dir, files };
}

/** 迷你 zip 读取器：EOCD → 中央目录 → 本地头 → 数据。只认本实现产出的形状。 */
function readZip(bytes: Buffer): Map<string, Buffer> {
  const eocdSig = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocdSig).toBeGreaterThan(0);
  const entryCount = bytes.readUInt16LE(eocdSig + 10);
  let offset = bytes.readUInt32LE(eocdSig + 16);

  const out = new Map<string, Buffer>();
  for (let index = 0; index < entryCount; index += 1) {
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');

    expect(bytes.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    out.set(name, method === 8 ? Buffer.from(inflateRawSync(data)) : Buffer.from(data));
    offset += 46 + nameLength;
  }
  return out;
}

describe('⑬ psb export', () => {
  it('happy：打包既有 dist/，zip 解包后布局与字节一致，不产生提交', async () => {
    const { dir, files } = await fixtureWithDist('export-happy');
    const outZip = join(dir, '..', 'export-happy.zip');
    // --out 落在夹具父目录（不在每次 freshDir 的清理范围内）：先清掉上一轮的残留。
    await rm(outZip, { force: true });
    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);

    expect(code).toBe(0);
    expect(envelope.value?.['files']).toBe(files.size);
    expect(Number(envelope.value?.['bytes'])).toBeGreaterThan(0);
    expect(existsSync(outZip)).toBe(true);

    const unzipped = readZip(readFileSync(outZip));
    expect([...unzipped.keys()].sort()).toEqual([...files.keys()].sort());
    for (const [name, content] of files) {
      expect(unzipped.get(name)?.toString('utf8')).toBe(content);
    }
  });

  it('参数错：--out 已存在 → usage（不静默覆盖）；缺 --out → usage', async () => {
    const { dir } = await fixtureWithDist('export-exists');
    const outZip = join(dir, '..', 'export-exists.zip');
    await writeFile(outZip, '占位', 'utf8');
    const { code, envelope } = await run(['export', '--root', dir, '--out', outZip], dir);
    expect(code).toBe(2);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('--out');
    expect(readFileSync(outZip, 'utf8')).toBe('占位');

    const missing = await run(['export', '--root', dir], dir);
    expect(missing.code).toBe(2);
    expect(missing.envelope.usage?.arg).toBe('--out');
  });

  it('dist 缺失 → precondition dist-missing 退出码 2（不构建、不联网）', async () => {
    const dir = await copyMinimalFixture('export-nodist');
    dirs.push(dir);
    const { code, envelope } = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'nope.zip')],
      dir,
    );
    expect(code).toBe(2);
    expect(envelope.precondition?.reason).toBe('dist-missing');
    expect(existsSync(join(dir, 'dist'))).toBe(false);
  });

  it('只读命令纪律：--no-commit / --wait 都是 usage', async () => {
    const { dir } = await fixtureWithDist('export-readonly-flags');
    const noCommit = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'a.zip'), '--no-commit'],
      dir,
    );
    expect(noCommit.code).toBe(2);
    expect(noCommit.envelope.errorKind).toBe('usage');

    const wait = await run(
      ['export', '--root', dir, '--out', join(dir, '..', 'b.zip'), '--wait', '5'],
      dir,
    );
    expect(wait.code).toBe(2);
    expect(wait.envelope.errorKind).toBe('usage');
  });
});
