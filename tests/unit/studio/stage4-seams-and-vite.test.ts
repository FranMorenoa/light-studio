import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import type {
  AuthLoginRequest,
  AuthSessionView,
  AuthSetupRequest,
  AuthStatusPayload,
  BackupArchivePayload,
  BackupArchiveRequest,
  PublishRollbackPayload,
  PublishRollbackRequest,
  StudioServerOptions,
  UploadCommitPayload,
  UploadCommitRequest,
  UploadInitPayload,
  UploadInitRequest,
} from '../../../apps/studio/src/server/types.js';
import type {
  AssetSummaryView,
  BindingView,
  BlockInstanceView,
  LibraryAssetView,
  PageLayoutView,
  SiteThemeView,
  SiteView,
} from '../../../apps/studio/src/ui/data/types.js';

const repoRoot = join(import.meta.dirname, '..', '..', '..');

describe('Stage 4 共享接缝类型与 Vite 配置基线（M4）', () => {
  it('StudioServerOptions 与自托管载荷类型满足契约形状', () => {
    const opts: StudioServerOptions = {
      root: 'E:/tmp/site',
      runtimeMode: 'server',
      authMode: 'server-session',
      adminOrigin: 'https://photos.example.com',
      uiBasePrefix: '/admin/',
      webRoot: '/var/www/photos',
      keepReleases: 3,
      maxUploadFileBytes: 104_857_600,
      maxStorageBytes: 10_737_418_240,
      setupCode: '123456',
    };
    const authStatus: AuthStatusPayload = {
      runtimeMode: 'server',
      authMode: 'server-session',
      initialized: false,
      authenticated: false,
      setupCodeRequired: true,
    };
    const setupReq: AuthSetupRequest = { password: 'secret', setupCode: '123456' };
    const loginReq: AuthLoginRequest = { password: 'secret' };
    const session: AuthSessionView = { sid: 's1', iat: 1, exp: 2 };
    const initReq: UploadInitRequest = {
      fileName: 'a.jpg',
      bytes: 100,
      mime: 'image/jpeg',
      totalChunks: 1,
      chunkSize: 100,
    };
    const initRes: UploadInitPayload = { status: 'duplicate', existingAssetId: 'a1' };
    const commitReq: UploadCommitRequest = { createWorks: false };
    const commitRes: UploadCommitPayload = {
      assetId: 'a1',
      sha256: 'a'.repeat(64),
      originalPath: 'assets/originals/a.jpg',
      workId: null,
    };
    const rollbackReq: PublishRollbackRequest = { targetPublishId: 'pub-1' };
    const rollbackRes: PublishRollbackPayload = {
      publishId: 'pub-1',
      previousPublishId: 'pub-2',
      rolledBackAt: '2026-12-08T00:00:00.000Z',
      retainedReleases: ['pub-1', 'pub-2'],
    };
    const archiveReq: BackupArchiveRequest = { includeGit: true };
    const archiveRes: BackupArchivePayload = {
      fileName: 'backup.tar.gz',
      bytes: 512,
      createdAt: '2026-12-08T00:00:00.000Z',
    };

    expect(opts.keepReleases).toBe(3);
    expect(authStatus.authMode).toBe('server-session');
    expect(setupReq.password).toBe('secret');
    expect(loginReq.password).toBe('secret');
    expect(session.sid).toBe('s1');
    expect(initReq.bytes).toBe(100);
    expect(initRes.status).toBe('duplicate');
    expect(commitReq.createWorks).toBe(false);
    expect(commitRes.workId).toBeNull();
    expect(rollbackReq.targetPublishId).toBe('pub-1');
    expect(rollbackRes.retainedReleases).toHaveLength(2);
    expect(archiveReq.includeGit).toBe(true);
    expect(archiveRes.bytes).toBe(512);
  });

  it('UI 投影类型完整镜像 Stage 1 资产字段与 Stage 4 theme/surface/binding 扩展', () => {
    const theme: SiteThemeView = {
      palette: 'paper',
      fontPair: 'serif-editorial',
      radiusTier: 'soft',
      buttonKit: 'editorial-pill',
      scalePreset: 'standard',
    };
    const site: SiteView = {
      name: 'Studio',
      author: 'Lin',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      favicon: null,
      footer: { 'zh-CN': 'Footer' },
      basePath: '',
      theme,
    };
    const binding: BindingView = {
      type: 'collection',
      collectionId: 'c1',
      includeDescendants: true,
      selection: 'all',
      sortBy: 'captured-desc',
      limit: 8,
      expand: 'members',
      itemOverrides: { a1: { title: { 'zh-CN': '题' }, locationName: { 'zh-CN': '东京' } } },
    };
    const block: BlockInstanceView = {
      source: 'design',
      instanceId: 'i1',
      blockId: 'gallery-wall',
      blockVersion: '1.0.0',
      variantId: 'default',
      params: {},
      bindings: { main: binding },
      surface: {
        tone: 'paper',
        spacing: 'standard',
        width: 'wide',
        seam: 'soft-arc',
        scrollTransition: 'curtain-reveal',
      },
      clickAction: 'link',
      blockLink: { type: 'page', pageId: 'p2' },
    };
    const layout: PageLayoutView = {
      mode: 'blocks',
      blocks: [block],
      chrome: { navigation: 'auto', footer: 'auto' },
      pageHeading: 'auto',
    };
    const asset: AssetSummaryView = {
      id: 'a1',
      path: 'assets/originals/a.jpg',
      mime: 'image/jpeg',
      width: 1600,
      height: 1000,
      sha256: 'a'.repeat(64),
      title: 'A',
      importedAt: '2026-10-01T00:00:00.000Z',
      text: { 'zh-CN': '注' },
      locationName: { 'zh-CN': '东京' },
      exif: null,
      params: [],
    };
    const libAsset: LibraryAssetView = {
      ...asset,
      usage: { singleWorkId: null, seriesWorkIds: [] },
    };

    expect(site.theme?.palette).toBe('paper');
    expect(layout.pageHeading).toBe('auto');
    expect(libAsset.locationName?.['zh-CN']).toBe('东京');
  });

  it('apps/studio/vite.config.mjs 支持 PSB_UI_BASE 双基路径与 CSS sideEffects 保留', async () => {
    const text = await readFile(join(repoRoot, 'apps', 'studio', 'vite.config.mjs'), 'utf8');
    expect(text).toContain("process.env.PSB_UI_BASE || '/'");

    const uiKitPkg = JSON.parse(
      await readFile(join(repoRoot, 'packages', 'ui-kit', 'package.json'), 'utf8'),
    ) as { sideEffects?: string[] };
    const uiTokensPkg = JSON.parse(
      await readFile(join(repoRoot, 'packages', 'ui-tokens', 'package.json'), 'utf8'),
    ) as { sideEffects?: string[] };
    expect(uiKitPkg.sideEffects).toEqual(['**/*.css']);
    expect(uiTokensPkg.sideEffects).toEqual(['**/*.css']);
  });
});
