import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ProjectV2Schema } from '../../../../packages/core-schema/src/index.js';
import { writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { api, startServerOnTypical, stopServer } from './helpers.js';

function makeV2Project() {
  return ProjectV2Schema.parse({
    schemaVersion: 2,
    site: {
      name: 'E1 Studio Test',
      author: 'Lin Wan',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      styleFamily: null,
      favicon: null,
      footer: { 'zh-CN': '© 林晚' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': {}, en: {} },
  });
}

describe('E1 Studio server settings.localeSwitcher persistence & projection', () => {
  it('defaults localeSwitcher to header-dropdown in GET /api/state and round-trips all 4 modes', async () => {
    const { server, root } = await startServerOnTypical('e1-studio-locale-switcher');
    try {
      await writeProjectV2(root, makeV2Project());
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const stateBefore = (await api(server, 'GET', '/api/state')).json() as {
        value: {
          project: { settings: { params: { enabled: boolean }; localeSwitcher: string } };
        };
      };
      expect(stateBefore.value.project.settings.localeSwitcher).toBe('header-dropdown');

      for (const mode of ['header-inline', 'footer', 'hidden', 'header-dropdown'] as const) {
        const saveRes = await api(server, 'POST', '/api/save', {
          body: {
            kind: 'project',
            id: 'project.json',
            patch: { settings: { localeSwitcher: mode } },
          },
        });
        expect(saveRes.json()).toMatchObject({ ok: true });

        const onDisk = ProjectV2Schema.parse(
          JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as unknown,
        );
        expect(onDisk.settings.localeSwitcher).toBe(mode);
        expect(onDisk.settings.params.enabled).toBe(true);

        const stateAfter = (await api(server, 'GET', '/api/state')).json() as {
          value: { project: { settings: { localeSwitcher: string } } };
        };
        expect(stateAfter.value.project.settings.localeSwitcher).toBe(mode);
      }

      // Top-level convenience patch and null reset
      const topLevelRes = await api(server, 'POST', '/api/save', {
        body: { kind: 'project', id: 'project.json', patch: { localeSwitcher: 'footer' } },
      });
      expect(topLevelRes.json()).toMatchObject({ ok: true });
      const afterTop = (await api(server, 'GET', '/api/state')).json() as {
        value: { project: { settings: { localeSwitcher: string } } };
      };
      expect(afterTop.value.project.settings.localeSwitcher).toBe('footer');

      const resetRes = await api(server, 'POST', '/api/save', {
        body: { kind: 'project', id: 'project.json', patch: { localeSwitcher: null } },
      });
      expect(resetRes.json()).toMatchObject({ ok: true });
      const afterReset = (await api(server, 'GET', '/api/state')).json() as {
        value: { project: { settings: { localeSwitcher: string } } };
      };
      expect(afterReset.value.project.settings.localeSwitcher).toBe('header-dropdown');

      // Invalid value rejected via schemaFailure
      const invalidRes = await api(server, 'POST', '/api/save', {
        body: {
          kind: 'project',
          id: 'project.json',
          patch: { settings: { localeSwitcher: 'floating-pill' } },
        },
      });
      expect(invalidRes.json()).toMatchObject({ ok: false, errorKind: 'schema' });
    } finally {
      await stopServer(server, root);
    }
  });

  it('rejects localeSwitcher write on v1 projects with precondition/invalid-state', async () => {
    const { server, root } = await startServerOnTypical('e1-studio-v1-reject');
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const res = await api(server, 'POST', '/api/save', {
        body: {
          kind: 'project',
          id: 'project.json',
          patch: { settings: { localeSwitcher: 'footer' } },
        },
      });
      expect(res.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
    } finally {
      await stopServer(server, root);
    }
  });
});
