/**
 * `collectPresetFiles`：docs/specs/template-contract.md §14 T-Q10 的 `presetDigest` 白名单。
 *
 * 白名单是行为契约：digest 里多一个 `README.md`，用户改一行说明文字就会触发「预设被修改」。
 * 这里既测「该进的进了」，也测「不该进的一个都没进」——后者才是 digest 稳定的关键。
 */

import { afterEach, describe, expect, it } from 'vitest';

import { collectPresetFiles, loadTemplate } from '../../../packages/templates/src/index.js';
import {
  CONTRACT_VERSION,
  DEFAULT_STYLE,
  failureCodes,
  removeTempDir,
  validManifestJson,
  writeTemplateFixture,
} from './helpers.js';

let created: string[] = [];

afterEach(async () => {
  for (const dir of created) {
    await removeTempDir(dir);
  }
  created = [];
});

/** 加载夹具并把文件清单投影成路径数组。 */
async function presetPaths(fixture: Parameters<typeof writeTemplateFixture>[1]): Promise<string[]> {
  const dir = await writeTemplateFixture(created, fixture);
  const loaded = await loadTemplate(dir, { renderContractVersion: CONTRACT_VERSION });
  if (!loaded.ok) {
    throw new Error(`期望加载成功，实际诊断：${failureCodes(loaded).join(', ')}`);
  }
  return collectPresetFiles(loaded.value).map((file) => file.path);
}

describe('collectPresetFiles / T-Q10 白名单', () => {
  it('正例：只收 .json / .css / .svg / .woff2，按路径升序', async () => {
    const paths = await presetPaths({
      files: {
        'styles/main.css': DEFAULT_STYLE,
        'assets/font.woff2': 'fake-font',
        'assets/mark.svg': '<svg xmlns="http://www.w3.org/2000/svg" />',
        'thumbs/cover.svg': '<svg xmlns="http://www.w3.org/2000/svg" />',
      },
    });

    expect(paths).toEqual([
      'assets/font.woff2',
      'assets/mark.svg',
      'styles/main.css',
      'template.json',
      'thumbs/cover.svg',
    ]);
  });

  it('反例：照片、说明文件、编辑器临时文件都不进 digest', async () => {
    const paths = await presetPaths({
      files: {
        'styles/main.css': DEFAULT_STYLE,
        'assets/photo.jpg': 'jpeg',
        'README.md': '# 说明',
        'notes.txt': 'todo',
        '.DS_Store': 'junk',
        'assets/.gitkeep': '',
      },
    });

    expect(paths).toEqual(['styles/main.css', 'template.json']);
  });

  it('正例：template.json 的 styles[] 列出的文件即使扩展名不在白名单里也收', async () => {
    const manifest = { ...validManifestJson(), styles: ['styles/main.css', 'styles/theme.txt'] };
    const paths = await presetPaths({
      manifest,
      files: { 'styles/main.css': DEFAULT_STYLE, 'styles/theme.txt': DEFAULT_STYLE },
    });

    expect(paths).toContain('styles/theme.txt');
  });

  it('正例：bytes 是磁盘原文（digest 拿到的是字节，不是转码后的字符串）', async () => {
    const dir = await writeTemplateFixture(created);
    const loaded = await loadTemplate(dir, { renderContractVersion: CONTRACT_VERSION });
    if (!loaded.ok) {
      throw new Error('夹具应当能加载');
    }
    const style = collectPresetFiles(loaded.value).find((file) => file.path === 'styles/main.css');

    expect(style?.bytes).toBeInstanceOf(Uint8Array);
    expect(Buffer.from(style?.bytes ?? new Uint8Array()).toString('utf8')).toBe(DEFAULT_STYLE);
  });
});
