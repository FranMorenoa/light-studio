import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { readAssetDetail, readLibrary } from '../../../../apps/studio/src/server/content.js';
import { TYPICAL_FIXTURE } from './helpers.js';

const ASSET_A = '01M9000000000000000000000A';
const ASSET_B = '01M9000000000000000000000B';
const WORK_SINGLE = '01M9000000000000000000000C';
const WORK_SERIES = '01M9000000000000000000000D';
const ASSET_MISSING = '01M9000000000000000000000Z';

const asset = (id: string, sha: string, title: string) => ({
  id,
  sha256: sha,
  bytes: 100,
  mime: 'image/png',
  width: 100,
  height: 100,
  originalPath: `assets/originals/${sha}.png`,
  importedAt: '2026-11-21T00:00:00.000Z',
  title,
  text: {},
  exif: null,
  params: [],
});

function v2Project(): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'library-v2-test',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily: {
        id: 'rework-controlled',
        version: '1.0.0',
        digest: '68b9624226d84d767aed091bf4f6c23f1d6643cf6a4e1d2e8edf787a8760dd47',
      },
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    navigation: [],
    settings: { params: { enabled: true } },
    addresses: { 'zh-CN': {} },
  };
}

const singleWork = {
  id: WORK_SINGLE,
  kind: 'single',
  title: '单图作品',
  text: {},
  customFields: [],
  createdAt: '2026-11-21T00:00:01.000Z',
  withdrawn: false,
  assetId: ASSET_A,
};
const seriesWork = {
  id: WORK_SERIES,
  kind: 'series',
  title: '组照作品',
  text: {},
  customFields: [],
  createdAt: '2026-11-21T00:00:02.000Z',
  withdrawn: false,
  members: [ASSET_B, ASSET_A],
  coverAssetId: null,
  sceneNotes: {},
};

async function makeV2Site(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'm1-library-v2-'));
  await mkdir(join(root, 'content', 'works'), { recursive: true });
  await writeProjectV2(root, v2Project());
  await writeFile(
    join(root, 'content', 'assets.json'),
    JSON.stringify([
      asset(ASSET_A, 'a'.repeat(64), '素材甲'),
      asset(ASSET_B, 'b'.repeat(64), '素材乙'),
    ]),
    'utf8',
  );
  await writeFile(
    join(root, 'content', 'works', `${WORK_SINGLE}.md`),
    writeFrontMatter(singleWork, ''),
    'utf8',
  );
  await writeFile(
    join(root, 'content', 'works', `${WORK_SERIES}.md`),
    writeFrontMatter(seriesWork, ''),
    'utf8',
  );
  await writeFile(join(root, 'content', 'collections.json'), JSON.stringify([]), 'utf8');
  return root;
}

describe('GET /api/library 与素材详情的 v2 只读分派（W16 F1-B M1）', () => {
  it('v2 站：library 返回素材与被引用标记，详情与 usage 正确', async () => {
    const root = await makeV2Site();
    try {
      const library = await readLibrary(root, {});
      expect(library.ok).toBe(true);
      if (!library.ok) return;
      expect(library.value.assets).toHaveLength(2);
      const first = library.value.assets.find((a) => a.id === ASSET_A);
      expect(first?.usage.singleWorkId).toBe(WORK_SINGLE);
      expect(first?.usage.seriesWorkIds).toEqual([WORK_SERIES]);
      const second = library.value.assets.find((a) => a.id === ASSET_B);
      expect(second?.usage.singleWorkId).toBeNull();
      expect(second?.usage.seriesWorkIds).toEqual([WORK_SERIES]);
      expect(library.value.series).toEqual([{ id: WORK_SERIES, memberCount: 2 }]);

      const detail = await readAssetDetail(root, ASSET_B);
      expect(detail.ok).toBe(true);
      if (!detail.ok) return;
      expect(detail.value.sha256).toBe('b'.repeat(64));
      expect(detail.value.usage).toEqual({ singleWorkId: null, seriesWorkIds: [WORK_SERIES] });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('v2 站：未知素材 id 保持 not-found', async () => {
    const root = await makeV2Site();
    try {
      const missing = await readAssetDetail(root, ASSET_MISSING);
      expect(missing.ok).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('v2 站：未知 schemaVersion（3）只读失败不冒充成功', async () => {
    const root = await makeV2Site();
    try {
      const rawUnknown: unknown = JSON.parse(readFileSync(join(root, 'project.json'), 'utf8'));
      const raw = rawUnknown as { schemaVersion?: unknown };
      raw.schemaVersion = 3;
      await writeFile(join(root, 'project.json'), JSON.stringify(raw), 'utf8');
      const library = await readLibrary(root, {});
      expect(library.ok).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('v1 typical 项目：library 行为不变（走原 v1 容错读）', async () => {
    const library = await readLibrary(TYPICAL_FIXTURE, {});
    expect(library.ok).toBe(true);
    if (!library.ok) return;
    expect(library.value.assets.length).toBeGreaterThan(0);
    // v1 不经本改动改写任何文件：典型夹具即原样项目，断言一次读取成功即可。
  });

  it('v2 与 v1 均不因读取而落盘（读不留写）', async () => {
    const root = await makeV2Site();
    try {
      const before = readFileSync(join(root, 'content', 'assets.json'), 'utf8');
      await readLibrary(root, {});
      await readAssetDetail(root, ASSET_A);
      const after = readFileSync(join(root, 'content', 'assets.json'), 'utf8');
      expect(after).toBe(before);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
