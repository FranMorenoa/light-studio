/**
 * 产物过期判定（build-output.md §5、ADR-0016 / D-067-9）。
 *
 * 三态：
 * - `fresh`：五个 scope 的指纹与当前输入逐一相等；
 * - `stale`：有 scope 不等（不自动重建，调用方决定）；
 * - `unknown`：**只**由版本对不上触发——`schemaVersion ≠ 1` → `schema-version`；
 *   `toolVersion` 任意不等 → `tool-version`。
 */
import { readFileSync } from 'node:fs';

import type { ArtifactFreshness, SiteManifest, SourceFingerprintScope } from '@psb/core-schema';

import { SOURCE_FINGERPRINT_SCOPES } from './fingerprints.js';

let cachedToolVersion: string | undefined;

/**
 * 当前工具版本：`PSB_TOOL_VERSION` 优先（测试 / CI 可注入），否则读本包 `package.json`
 * 的 `version`，再拿不到就退回 `0.0.0`。契约没规定来源，见手记 A-06。
 */
export function readToolVersion(): string {
  const fromEnv = process.env.PSB_TOOL_VERSION;
  if (fromEnv !== undefined && fromEnv !== '') {
    return fromEnv;
  }
  cachedToolVersion ??= readPackageVersion();
  return cachedToolVersion;
}

function readPackageVersion(): string {
  try {
    const raw = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const version = (parsed as { version?: unknown }).version;
      if (typeof version === 'string' && version !== '') {
        return version;
      }
    }
  } catch {
    // 打包后拿不到 package.json 时退回兜底值；过期判定会更保守地落到 unknown/tool-version。
  }
  return '0.0.0';
}

/** 比较顺序固定 content → project → templates → renderer → assets（§5）。 */
export function computeFreshness(
  manifest: SiteManifest,
  current: Record<SourceFingerprintScope, string>,
): ArtifactFreshness {
  if (manifest.schemaVersion !== 1) {
    return { state: 'unknown', reason: 'schema-version' };
  }
  if (manifest.toolVersion !== readToolVersion()) {
    return { state: 'unknown', reason: 'tool-version' };
  }
  const staleScopes = SOURCE_FINGERPRINT_SCOPES.filter(
    (scope) => manifest.sourceFingerprints[scope] !== current[scope],
  );
  if (staleScopes.length === 0) {
    return { state: 'fresh' };
  }
  return { state: 'stale', scopes: [...staleScopes] };
}
