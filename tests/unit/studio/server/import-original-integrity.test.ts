/**
 * 原件完整性回归（W16 F1-02 Stage B 返修）。
 *
 * 固定三条口径：
 * 1. 内容寻址目录里已有文件必须实算字节；与索引指纹一致才复用。
 * 2. 名字对、字节坏的原件必须拒绝，不覆盖、不写成功索引。
 * 3. 源文件在指纹计算之后、复制读取之前变化时，临时文件字节与指纹不符，
 *    必须按环境失败返回并清理临时文件。
 *
 * 这里直接测 `ensureOriginal` 的字节边界；apply 层的“派生失败 → 遗留原件 →
 * 改坏字节 → 重导拒绝”链在 `import-v2-apply.test.ts` T7b 固定。
 */
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { sha256File } from '../../../../packages/media/src/index.js';

import { describe, expect, it } from 'vitest';

import { ensureOriginal } from '../../../../apps/studio/src/server/import-original.js';
import { freshDir, makePng } from './helpers.js';

async function setup(): Promise<{
  root: string;
  originalsDir: string;
  sourcePath: string;
  sha256: string;
  sourceBytes: Buffer;
}> {
  const root = await freshDir('import-original-integrity');
  const sourcePath = join(root, 'source.png');
  const sourceBytes = makePng(9, 7, 120);
  await writeFile(sourcePath, sourceBytes);
  await mkdir(join(root, 'assets', 'originals'), { recursive: true });
  const sha256 = await sha256File(sourcePath);
  return {
    root,
    originalsDir: join(root, 'assets', 'originals'),
    sourcePath,
    sha256,
    sourceBytes,
  };
}

describe('ensureOriginal 字节边界', () => {
  it('原件不存在：复制、实算落盘指纹、bytes 取落盘大小', async () => {
    const input = await setup();
    const result = await ensureOriginal({
      originalsDir: input.originalsDir,
      sha256: input.sha256,
      extension: '.png',
      sourcePath: input.sourcePath,
      relPath: `assets/originals/${input.sha256}.png`,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const target = join(input.originalsDir, `${input.sha256}.png`);
    expect(result.value.path).toBe(target);
    expect(await readFile(target)).toEqual(input.sourceBytes);
    expect(result.value.bytes).toBe((await stat(target)).size);
    expect(await sha256File(target)).toBe(input.sha256);
  });

  it('原件已存在且字节一致：复用，不重写', async () => {
    const input = await setup();
    const target = join(input.originalsDir, `${input.sha256}.png`);
    await writeFile(target, input.sourceBytes, { flag: 'w' });
    const before = await stat(target);

    const result = await ensureOriginal({
      originalsDir: input.originalsDir,
      sha256: input.sha256,
      extension: '.png',
      sourcePath: input.sourcePath,
      relPath: `assets/originals/${input.sha256}.png`,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.bytes).toBe(input.sourceBytes.length);
    expect((await stat(target)).mtimeMs).toBe(before.mtimeMs);
    expect(await readFile(target)).toEqual(input.sourceBytes);
  });

  it('原件已存在但字节不匹配：precondition/invalid-state，坏原件保留、不覆盖', async () => {
    const input = await setup();
    const target = join(input.originalsDir, `${input.sha256}.png`);
    const junk = Buffer.from('bad-original-bytes');
    await writeFile(target, junk);

    const result = await ensureOriginal({
      originalsDir: input.originalsDir,
      sha256: input.sha256,
      extension: '.png',
      sourcePath: input.sourcePath,
      relPath: `assets/originals/${input.sha256}.png`,
    });
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: {
        reason: 'invalid-state',
        path: `assets/originals/${input.sha256}.png`,
      },
    });
    expect(await readFile(target)).toEqual(junk);
  });

  it('源文件在复制期间变化：env/io-error，目标不落盘、临时文件清理', async () => {
    const input = await setup();
    const changed = makePng(9, 7, 240);

    const result = await ensureOriginal(
      {
        originalsDir: input.originalsDir,
        sha256: input.sha256,
        extension: '.png',
        sourcePath: input.sourcePath,
        relPath: `assets/originals/${input.sha256}.png`,
      },
      async (source, destination) => {
        // 模拟：指纹算完后、复制读取前源文件被改写。临时文件因此与指纹不符。
        await writeFile(source, changed);
        await copyFile(source, destination);
      },
    );
    expect(result).toMatchObject({
      ok: false,
      errorKind: 'env',
      params: { reason: 'io-error' },
    });
    const target = join(input.originalsDir, `${input.sha256}.png`);
    await expect(stat(target)).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(
      stat(join(input.originalsDir, `.${input.sha256}.importing`)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
