import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  VAULT_FILE_NAME,
  deleteVaultSecret,
  listVaultStatus,
  runStudioDeployWithVault,
  saveVaultSecret,
  type SafeStorageAdapter,
} from '../../../apps/desktop/src/deploy-vault.js';

const tempDirs: string[] = [];

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

function createFakeSafeStorage(available = true): SafeStorageAdapter {
  const prefix = 'ENC_V1:';
  return {
    isEncryptionAvailable: () => available,
    encryptString: (plain) => Buffer.from(`${prefix}${plain}`, 'utf8'),
    decryptString: (buf) => {
      const text = buf.toString('utf8');
      if (!text.startsWith(prefix)) {
        throw new Error('corrupted ciphertext');
      }
      return text.slice(prefix.length);
    },
  };
}

describe('apps/desktop deploy-vault（safeStorage 凭证保险箱与安全中继）', () => {
  it('saveVaultSecret 加密落盘，listVaultStatus 仅返回脱敏尾号而不泄露明文或密文', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'psb-vault-'));
    tempDirs.push(dir);
    const adapter = createFakeSafeStorage(true);
    const secret = 'cf_token_super_secret_9876';

    const saved = await saveVaultSecret(
      dir,
      adapter,
      {
        profileKey: 'site1:cloudflare-pages',
        platform: 'cloudflare-pages',
        credentials: { apiToken: secret },
      },
      () => new Date('2026-12-16T12:00:00.000Z'),
    );

    expect(saved).toEqual({
      ok: true,
      summary: {
        profileKey: 'site1:cloudflare-pages',
        platform: 'cloudflare-pages',
        maskedHint: '••••9876',
        updatedAt: '2026-12-16T12:00:00.000Z',
      },
    });

    const status = await listVaultStatus(dir, adapter);
    expect(status.encryptionAvailable).toBe(true);
    expect(status.profiles['site1:cloudflare-pages']?.maskedHint).toBe('••••9876');
    expect(JSON.stringify(status)).not.toContain(secret);
    expect(JSON.stringify(status)).not.toContain('encryptedBase64');

    const rawFile = await readFile(join(dir, VAULT_FILE_NAME), 'utf8');
    expect(rawFile).not.toContain(secret);

    const removed = await deleteVaultSecret(dir, 'site1:cloudflare-pages');
    expect(removed.ok).toBe(true);
    expect((await listVaultStatus(dir, adapter)).profiles).toEqual({});
  });

  it('系统加密不可用时明确拒绝写入（绝不降级保存明文）', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'psb-vault-noenc-'));
    tempDirs.push(dir);
    const unavailable = createFakeSafeStorage(false);

    const res = await saveVaultSecret(dir, unavailable, {
      profileKey: 'site1:github-pages',
      platform: 'github-pages',
      credentials: { token: 'ghp_1234567890abcd' },
    });
    expect(res).toEqual({ ok: false, reason: 'encryption-unavailable' });
  });

  it('runStudioDeployWithVault 在主进程内存中解密并发给同机 Studio API，失败时不泄露明文密钥', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'psb-vault-relay-'));
    tempDirs.push(dir);
    const adapter = createFakeSafeStorage(true);
    const secret = 'oss_secret_key_never_expose_4321';

    await saveVaultSecret(dir, adapter, {
      profileKey: 'site1:alibaba-oss',
      platform: 'alibaba-oss',
      credentials: { accessKeyId: 'LTAI_TEST_1234', accessKeySecret: secret },
    });

    let forwardedUrl = '';
    let forwardedTokenHeader: string | null = null;
    let forwardedBody: Record<string, unknown> = {};

    const mockSyncFetch: typeof fetch = (url, init) => {
      forwardedUrl = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      forwardedTokenHeader = new Headers(init?.headers).get('x-psb-token');
      const rawBody = typeof init?.body === 'string' ? init.body : '{}';
      forwardedBody = JSON.parse(rawBody) as Record<string, unknown>;
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true, value: { taskId: 'task-9' } }), {
          status: 202,
        }),
      );
    };

    const result = await runStudioDeployWithVault({
      userDataDir: dir,
      adapter,
      session: { apiPort: 45123, token: 'studio-token-xyz' },
      rawRequest: {
        action: 'sync',
        profileKey: 'site1:alibaba-oss',
        payload: {
          target: { platform: 'alibaba-oss', region: 'cn-hongkong', bucket: 'my-bucket' },
        },
      },
      fetchImpl: mockSyncFetch,
    });

    expect(forwardedUrl).toBe('http://127.0.0.1:45123/api/deploy/sync');
    expect(forwardedTokenHeader).toBe('studio-token-xyz');
    expect(forwardedBody['credentials']).toEqual({
      accessKeyId: 'LTAI_TEST_1234',
      accessKeySecret: secret,
    });
    expect(result).toEqual({ ok: true, value: { taskId: 'task-9' } });

    const mockFailFetch: typeof fetch = () =>
      Promise.reject(new Error(`network fail carrying ${secret}`));

    const errorRes = await runStudioDeployWithVault({
      userDataDir: dir,
      adapter,
      session: { apiPort: 45123, token: 'studio-token-xyz' },
      rawRequest: {
        action: 'plan',
        profileKey: 'site1:alibaba-oss',
        payload: {},
      },
      fetchImpl: mockFailFetch,
    });
    expect(JSON.stringify(errorRes)).not.toContain(secret);
    expect(JSON.stringify(errorRes)).toContain('[REDACTED]');
  });
});
