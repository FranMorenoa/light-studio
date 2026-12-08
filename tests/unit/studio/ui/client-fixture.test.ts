/**
 * 夹具：与 HTTP client 同形状的内存数据源（studio-http.md 的信封与载荷）。
 * 这里把它当契约的「可执行样例」：字段名、信封形状、probe 状态机都验一遍。
 */
import { describe, expect, it } from 'vitest';

import { createClientFixture } from './client-fixture.js';

describe('createClientFixture', () => {
  it('state() 返回信封成功值：项目双语、无锁、counts 与明细都在', async () => {
    const client = createClientFixture();
    const result = await client.state();
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.lock).toBeNull();
    expect(result.value.project.site.locales).toEqual(['zh-CN', 'en']);
    expect(result.value.counts).toEqual({ pages: 3, works: 2, collections: 2, assets: 3 });
    expect(result.value.works).toHaveLength(2);
    expect(result.value.pages).toHaveLength(3);
    expect(result.value.assets).toHaveLength(3);
    expect(result.value.collections).toHaveLength(2);
  });

  it('assetDetail() 给详情与 usage；未知素材给 precondition / not-found', async () => {
    const client = createClientFixture();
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

  it('library()（ADR-0026 拍板的聚合路由）：assets 带 usage、series 带组照 memberCount', async () => {
    const client = createClientFixture();
    const result = await client.library();
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.assets).toHaveLength(3);
    for (const asset of result.value.assets) {
      expect(asset.usage).toHaveProperty('singleWorkId');
      expect(Array.isArray(asset.usage.seriesWorkIds)).toBe(true);
    }
    // 夹具初盘只有一件组照（潮汐之间，members 一张）：series 精确给出 memberCount。
    expect(result.value.series).toHaveLength(1);
    expect(result.value.series[0]?.memberCount).toBe(1);
    // usage 与 assetDetail() 同口径：被单图引用的素材 singleWorkId 命中。
    const state = await client.state();
    const alley = state.ok ? state.value.assets?.find((a) => a.title === '巷口') : undefined;
    if (alley !== undefined) {
      const row = result.value.assets.find((asset) => asset.id === alley.id);
      expect(row?.usage.singleWorkId).not.toBeNull();
    }
  });

  it('createWork() 建组照（Wave 4 S3）：members 按传入顺序落进作品，usage 反向查跟着变', async () => {
    const client = createClientFixture();
    const state = await client.state();
    expect(state.ok).toBe(true);
    if (!state.ok) {
      return;
    }
    const assets = state.value.assets ?? [];
    const members = [assets[1]?.id ?? '', assets[0]?.id ?? ''];
    const created = await client.createWork({
      kind: 'series',
      members,
      coverAssetId: members[0] ?? null,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(created.value.id).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

    const after = await client.state();
    if (after.ok) {
      expect(after.value.counts.works).toBe(3);
      const createdSummary = (after.value.works ?? []).find((work) => work.id === created.value.id);
      expect(createdSummary?.kind).toBe('series');
      expect(createdSummary?.title).toBe('未命名组照');
    }

    // 成员顺序与封面经 getWorkContent 读回（members[0] 在前、coverAssetId 原样）。
    const content = await client.getWorkContent(created.value.id);
    expect(content.ok).toBe(true);
    if (content.ok) {
      expect(content.value.frontmatter['members']).toEqual(members);
      expect(content.value.frontmatter['coverAssetId']).toBe(members[0]);
    }
    // usage 反向查：被选中的素材多了这条组照引用（studio-http.md §3 的 usage 口径）。
    const detail = await client.assetDetail(members[0] ?? '');
    if (detail.ok) {
      expect(detail.value.usage.seriesWorkIds).toContain(created.value.id);
    }
  });

  it('createWork() 的 cover ∉ members 与未知素材给 precondition（信封形状同真实服务）', async () => {
    const client = createClientFixture();
    const state = await client.state();
    expect(state.ok).toBe(true);
    if (!state.ok) {
      return;
    }
    const assets = state.value.assets ?? [];
    await expect(
      client.createWork({
        kind: 'series',
        members: [assets[0]?.id ?? ''],
        coverAssetId: assets[2]?.id ?? '',
      }),
    ).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'cover-not-in-members' },
    });
    await expect(
      client.createWork({ kind: 'single', assetId: '01JCQK5M7N9P2R4T6V8W0XZZZ' }),
    ).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/assets.json' },
    });
  });

  it('saveWork() 按 body 键写正文、其余键顶层替换；deleteWork() 移除作品并更新计数', async () => {
    const client = createClientFixture();
    const state = await client.state();
    expect(state.ok).toBe(true);
    if (!state.ok) {
      return;
    }
    const cover = (state.value.works ?? []).find((work) => work.kind === 'series');
    const assets = state.value.assets ?? [];
    const tide = assets.find((asset) => asset.title === '潮汐之间 01');
    const alley = assets.find((asset) => asset.title === '巷口');
    if (cover === undefined || tide === undefined || alley === undefined) {
      return;
    }
    // 换封面 + 调序一起落：members 换成 潮汐01 → 巷口，封面钉在巷口上。
    const saved = await client.saveWork(cover.id, {
      title: '潮汐之间（改）',
      members: [tide.id, alley.id],
      coverAssetId: alley.id,
    });
    expect(saved.ok).toBe(true);
    const content = await client.getWorkContent(cover.id);
    if (content.ok) {
      expect(content.value.frontmatter['title']).toBe('潮汐之间（改）');
      expect(content.value.frontmatter['members']).toEqual([tide.id, alley.id]);
      expect(content.value.frontmatter['coverAssetId']).toBe(alley.id);
    }

    const deleted = await client.deleteWork(cover.id);
    expect(deleted.ok).toBe(true);
    const after = await client.state();
    if (after.ok) {
      expect(after.value.counts.works).toBe(1);
    }
    await expect(client.getWorkContent(cover.id)).resolves.toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: `content/works/${cover.id}.md` },
    });
    await expect(client.deleteWork(cover.id)).resolves.toMatchObject({
      ok: false,
      errorKind: 'precondition',
    });
  });

  it('save() 接受 { site: { basePath } } 分层 patch 并递增 revision', async () => {
    const client = createClientFixture();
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

  it('合集三方法（Wave 4 S4）：建（order 同级 +1）/ 换父改名 / 拒删有子合集，state 投影带 workIds', async () => {
    const client = createClientFixture();
    const state = await client.state();
    expect(state.ok).toBe(true);
    if (!state.ok) {
      return;
    }
    const root = (state.value.collections ?? []).find((collection) => collection.parentId === null);
    expect(root).toBeDefined();
    if (root === undefined) {
      return;
    }
    // state 投影：workIds 原样带出，memberCount 恒等长度（S4 契约的镜像）。
    expect(root.workIds.length).toBe(root.memberCount);

    // 建：挂在根合集下，order 取同级最大 +1（根合集下原本 order 0 的河岸子集）。
    const created = await client.createCollection({ name: '新子集', parentId: root.id });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    const afterCreate = await client.state();
    if (afterCreate.ok) {
      const createdRow = (afterCreate.value.collections ?? []).find(
        (collection) => collection.id === created.value.id,
      );
      expect(createdRow).toMatchObject({
        name: '新子集',
        parentId: root.id,
        order: 1,
        workIds: [],
      });
      expect(afterCreate.value.counts.collections).toBe(3);
    }
    await expect(
      client.createCollection({ name: '孤儿', parentId: '01JCQK5M7N9P2R4T6V8W0XZZZ' }),
    ).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path: 'content/collections.json' },
    });

    // 改名 + 换父（saveCollection 的补丁顶层替换）。
    expect((await client.saveCollection(created.value.id, { name: '改名子集' })).ok).toBe(true);
    expect((await client.saveCollection(created.value.id, { parentId: null })).ok).toBe(true);
    const afterSave = await client.state();
    if (afterSave.ok) {
      const row = (afterSave.value.collections ?? []).find(
        (collection) => collection.id === created.value.id,
      );
      expect(row).toMatchObject({ name: '改名子集', parentId: null });
    }

    // 换父的跨条目校验（ADR-0026 拍板，与真实服务同信封）：指向不存在的合集给
    // invalid-parent；指向自己或自己的后代给 parent-cycle（河岸子集挂在根合集下）。
    await expect(
      client.saveCollection(created.value.id, { parentId: '01JCQK5M7N9P2R4T6V8W0XZZZZ' }),
    ).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-parent', path: 'content/collections.json' },
    });
    await expect(client.saveCollection(root.id, { parentId: root.id })).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'parent-cycle', path: 'content/collections.json' },
    });
    const river = (afterSave.ok ? (afterSave.value.collections ?? []) : []).find(
      (collection) => collection.parentId === root.id,
    );
    if (river !== undefined) {
      await expect(client.saveCollection(root.id, { parentId: river.id })).resolves.toEqual({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'parent-cycle', path: 'content/collections.json' },
      });
    }

    // 拒删有子合集：precondition has-children + 信封顶层 children（子合集 id 列表）。
    await expect(client.deleteCollection(root.id)).resolves.toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'has-children', path: 'content/collections.json' },
    });
    // 删叶子：只删该条。
    const deleted = await client.deleteCollection(created.value.id);
    expect(deleted.ok).toBe(true);
    const afterDelete = await client.state();
    if (afterDelete.ok) {
      expect(afterDelete.value.counts.collections).toBe(2);
    }
  });

  it('deletePage() 对首页拒绝（ADR-0044 / D-183）：precondition home-protected，页面保留；非首页照常可删', async () => {
    const client = createClientFixture();
    const state = await client.state();
    if (!state.ok) {
      throw new Error('夹具 state 不应失败');
    }
    const home = (state.value.pages ?? []).find((page) => page.kind === 'home');
    if (home === undefined) {
      throw new Error('夹具里应有首页');
    }
    // 与真实服务同一信封（studio-http.md §3 的 page delete 行）
    await expect(client.deletePage(home.id)).resolves.toEqual({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'home-protected', path: `content/pages/${home.id}.md` },
    });
    const afterReject = await client.state();
    expect(
      afterReject.ok ? (afterReject.value.pages ?? []).some((page) => page.id === home.id) : false,
    ).toBe(true);
    // 非首页不受影响
    const other = (state.value.pages ?? []).find((page) => page.kind !== 'home');
    if (other === undefined) {
      throw new Error('夹具里应有非首页');
    }
    const deleted = await client.deletePage(other.id);
    expect(deleted.ok).toBe(true);
  });

  it('runCheck() 给出真实 code 的样例诊断（含 error 与 warning 两级）', async () => {
    const client = createClientFixture();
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
    const client = createClientFixture();
    await expect(client.probePreview('zh-CN')).resolves.toEqual({ state: 'missing' });
    const build = await client.buildPreview();
    expect(build.ok).toBe(true);
    if (build.ok) {
      expect(typeof build.value.taskId).toBe('string');
    }
    await expect(client.probePreview('zh-CN')).resolves.toEqual({ state: 'ready' });
  });

  it('previewBuild()：未构建给 null；构建后给 buildId 与 builtAt', async () => {
    const client = createClientFixture();
    await expect(client.previewBuild('zh-CN')).resolves.toBeNull();
    const build = await client.buildPreview();
    expect(build.ok).toBe(true);
    const info = await client.previewBuild('zh-CN');
    expect(info?.buildId).toBe('01JCQK5M7N9P2R4T6V8W0X2Z4F');
    expect(typeof info?.builtAt).toBe('string');
  });

  it('health() / open() 也是信封成功值', async () => {
    const client = createClientFixture();
    const health = await client.health();
    expect(health.ok).toBe(true);
    const open = await client.open('C:/demo/site');
    expect(open.ok).toBe(true);
    if (open.ok) {
      expect(open.value.root).toBe('C:/demo/site');
    }
  });

  it('assetImage() / importThumb() 给占位 Blob；未知 id 与非法 sha 给 null', async () => {
    const client = createClientFixture();
    const state = await client.state();
    expect(state.ok).toBe(true);
    const first = state.ok ? state.value.assets?.[0] : undefined;
    if (!state.ok || first === undefined) {
      throw new Error('夹具里应有素材');
    }
    const image = await client.assetImage(first.id, 960);
    expect(image).toBeInstanceOf(Blob);
    expect(image?.type).toBe('image/svg+xml');
    await expect(client.assetImage('01JCQK5M7N9P2R4T6V8W0XZZZ')).resolves.toBeNull();

    const thumb = await client.importThumb('a'.repeat(64));
    expect(thumb).toBeInstanceOf(Blob);
    await expect(client.importThumb('not-a-sha')).resolves.toBeNull();
  });

  it('自托管与 Stage 4 新增夹具方法：auth / upload / rescanExif / rollback / backup 均可往返', async () => {
    const client = createClientFixture({
      authStatus: {
        runtimeMode: 'server',
        authMode: 'server-session',
        initialized: false,
        authenticated: false,
        setupCodeRequired: true,
      },
      setupCode: 'CODE-99',
    });

    const initialAuth = await client.authStatus();
    expect(initialAuth).toEqual({
      ok: true,
      value: {
        runtimeMode: 'server',
        authMode: 'server-session',
        initialized: false,
        authenticated: false,
        setupCodeRequired: true,
      },
    });

    await expect(client.authSetup({ password: 'pw', setupCode: 'BAD' })).resolves.toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'invalid-setup-code' },
    });
    await expect(client.authSetup({ password: 'pw', setupCode: 'CODE-99' })).resolves.toEqual({
      ok: true,
      value: { authenticated: true },
    });
    await expect(client.authLogout()).resolves.toEqual({
      ok: true,
      value: { authenticated: false },
    });
    await expect(client.authLogin({ password: 'pw' })).resolves.toEqual({
      ok: true,
      value: { authenticated: true },
    });

    const exif = await client.rescanAssetsExif();
    expect(exif).toMatchObject({ ok: true, value: { scanned: 3 } });

    const init = await client.uploadInit({
      fileName: 'photo.jpg',
      bytes: 12,
      mime: 'image/jpeg',
      totalChunks: 1,
      chunkSize: 4_194_304,
    });
    expect(init.ok).toBe(true);
    if (init.ok && init.value.status === 'ready') {
      const chunk = await client.uploadChunk(init.value.uploadId, 0, new Uint8Array([1, 2, 3, 4]));
      expect(chunk).toEqual({ ok: true, value: { index: 0, bytes: 4 } });
      const committed = await client.uploadCommit(init.value.uploadId, {});
      expect(committed.ok).toBe(true);
      if (committed.ok) {
        expect(committed.value.workId).toBeNull();
      }
    }

    await expect(client.publishRollback()).resolves.toMatchObject({
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'no-previous-release' },
    });
    await client.publish();
    await expect(client.publishRollback()).resolves.toMatchObject({
      ok: true,
      value: { publishId: '01JCQK5M7N9P2R4T6V8W0X2Z4F' },
    });

    const backup = await client.downloadBackupArchive({ includeGit: false });
    expect(backup.ok).toBe(true);
    if (backup.ok) {
      expect(backup.value.fileName).toContain('.tar.gz');
      expect(backup.value.bytes).toBeGreaterThan(0);
      expect(backup.value.blob).toBeInstanceOf(Blob);
    }
  });
});
