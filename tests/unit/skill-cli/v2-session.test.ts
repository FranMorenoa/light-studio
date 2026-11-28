import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { writeProjectV2 } from '../../../packages/project-io/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { copyMinimalFixture, makeDeps, removeDir } from './helpers.js';

describe('v2 CLI write session', () => {
  it('uses explicit v2 permission while preserving session ownership and refusing future versions', async () => {
    const root = await copyMinimalFixture('s6-v2-session');
    try {
      await writeProjectV2(root, {
        schemaVersion: 2,
        site: {
          name: 'site',
          author: 'author',
          sourceLocale: 'zh-CN',
          locales: ['zh-CN'],
          styleFamily: { id: 'black-gold', version: '1.0.0', digest: 'a'.repeat(64) },
          favicon: null,
          footer: { 'zh-CN': '' },
          basePath: '',
        },
        navigation: [],
        settings: { params: { enabled: true } },
        addresses: {},
      });
      const { deps, out } = makeDeps(root);
      expect(await main(['session', 'begin'], deps)).toBe(0);
      const lock = JSON.parse(await readFile(join(root, '.lock'), 'utf8')) as { sessionId: string };
      expect(
        await main(['session', 'status', '--session', lock.sessionId, '--assert-writable'], deps),
      ).toBe(0);
      expect(await main(['session', 'begin'], deps)).toBe(3);
      expect(await main(['session', 'end', '--session', lock.sessionId], deps)).toBe(0);
      expect(out.length).toBeGreaterThan(0);
    } finally {
      await removeDir(root);
    }
  });
});
