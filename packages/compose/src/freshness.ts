/**
 * 产物过期判定（build-output.md §5、ADR-0016 / D-067-9）。
 *
 * 三态：
 * - `fresh`：五个 scope 的指纹与当前输入逐一相等；
 * - `stale`：有 scope 不等（不自动重建，调用方决定）；
 * - `unknown`：**只**由版本对不上触发——`schemaVersion ≠ 1` → `schema-version`；
 *   `toolVersion` 任意不等 → `tool-version`。
 *
 * 本包不读盘：当前工具版本由调用方传入（ADR-0017 / D-081）。这样 `compose` 在打包后
 * 不依赖 `package.json` 是否还在，测试里也不用改环境变量。
 */
import type {
  ArtifactFreshness,
  BlockDependencySet,
  SiteManifest,
  SourceFingerprintScope,
} from '@psb/core-schema';

import { SOURCE_FINGERPRINT_SCOPES } from './fingerprints.js';

/** 过期判定的外部输入：当前工具版本由装配层给出。 */
export interface FreshnessInput {
  readonly toolVersion: string;
}

/** 比较顺序固定 content → project → templates → renderer → assets（§5）。 */
export function computeFreshness(
  manifest: SiteManifest,
  current: Record<SourceFingerprintScope, string>,
  input: FreshnessInput,
): ArtifactFreshness {
  if (manifest.schemaVersion !== 1) {
    return { state: 'unknown', reason: 'schema-version' };
  }
  if (manifest.toolVersion !== input.toolVersion) {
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

export function computeBlockPageFreshness(
  previous: Pick<BlockDependencySet, 'fingerprints'>,
  current: Pick<BlockDependencySet, 'fingerprints'>,
): ArtifactFreshness {
  const scopes = SOURCE_FINGERPRINT_SCOPES.filter(
    (scope) => previous.fingerprints[scope] !== current.fingerprints[scope],
  );
  return scopes.length === 0 ? { state: 'fresh' } : { state: 'stale', scopes };
}
