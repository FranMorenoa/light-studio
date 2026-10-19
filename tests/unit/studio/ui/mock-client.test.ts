/**
 * U-：内存 mock client 与 HTTP client 同形状（studio-http.md 的信封与载荷）。
 * 这里把 mock 当契约的「可执行样例」：字段名、信封形状、probe 状态机都验一遍。
 */
import { describe, expect, it } from 'vitest';

import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';

describe('createMockClient', () => {
  it('state() 返回信封成功值：项目双语、无锁、counts 与明细都在', async () => {
    const client = createMockClient();
    const result = await client.state();
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.lock).toBeNull();
    expect(result.value.project.site.locales).toEqual(['zh-CN', 'en']);
    expect(result.value.counts).toEqual({ pages: 3, works: 2, collections: 1, assets: 3 });
    expect(result.value.works).toHaveLength(2);
    expect(result.value.pages).toHaveLength(3);
    expect(result.value.assets).toHaveLength(3);
  });

  it('assetDetail() 给详情与 usage；未知素材给 precondition / not-found', async () => {
    const client = createMockClient();
    const state = await client.state();
    expect(state.ok).toBe(true);
    const first = state.ok ? state.value.assets?.[0] : undefined;
    if (!state.ok || first === undefined) {
      return;
    }
    const detail = await client.assetDetail(first.id);
    expect(detail.ok).toBe(true);
    if (detail.ok) {
      expect(detail.value.width).toBe(first.width);
      expect(typeof detail.value.usage.singleWorkId).toBe('string');
      expect(Array.isArray(detail.value.usage.seriesWorkIds)).toBe(true);
    }
    await expect(client.assetDetail('01JCQK5M7N9P2R4T6V8W0XZZZ')).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/assets.json' },
    });
  });

  it('save() 接受 { site: { basePath } } 分层 patch 并递增 revision', async () => {
    const client = createMockClient();
    const first = await client.save({
      kind: 'project',
      id: 'project.json',
      patch: { site: { basePath: '/photo' } },
    });
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.value.revision).toBe(1);
    }
    const state = await client.state();
    if (state.ok) {
      expect(state.value.project.site.basePath).toBe('/photo');
    }
  });

  it('runCheck() 给出真实 code 的样例诊断（含 error 与 warning 两级）', async () => {
    const client = createMockClient();
    const result = await client.runCheck('save');
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const diagnostics = result.value.report.diagnostics ?? [];
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(diagnostics.map((item) => item.severity)).toContain('error');
    expect(diagnostics.map((item) => item.severity)).toContain('warning');
    expect(diagnostics.map((item) => item.code)).toContain('work.cover_not_in_members');
  });

  it('probePreview() 未构建时 missing，buildPreview() 后 ready', async () => {
    const client = createMockClient();
    await expect(client.probePreview('zh-CN')).resolves.toEqual({ state: 'missing' });
    const build = await client.buildPreview();
    expect(build.ok).toBe(true);
    if (build.ok) {
      expect(typeof build.value.taskId).toBe('string');
    }
    await expect(client.probePreview('zh-CN')).resolves.toEqual({ state: 'ready' });
  });

  it('health() / open() 也是信封成功值', async () => {
    const client = createMockClient();
    const health = await client.health();
    expect(health.ok).toBe(true);
    const open = await client.open('C:/demo/site');
    expect(open.ok).toBe(true);
    if (open.ok) {
      expect(open.value.root).toBe('C:/demo/site');
    }
  });
});
