/**
 * 五类输入指纹（docs/specs/build-output.md §4.3、ADR-0016 / D-067）。
 *
 * 唯一实现归 `project-io`（`canonicalJson` / `scopeDigest`，§14 冻结条件），
 * 这里只负责分桶与 `renderer` 这个「没有文件列表」的特例。
 */
import type { ScopedSourceFile, Sha256Hex, SourceFingerprintScope } from '@psb/core-schema';
import { scopeDigest } from '@psb/project-io';

/** 五个作用域，顺序与 `build-output.md` §4.3 的表格一致。 */
export const SOURCE_FINGERPRINT_SCOPES: readonly SourceFingerprintScope[] = [
  'content',
  'project',
  'templates',
  'renderer',
  'assets',
];

/**
 * `renderer` scope 没有文件列表（D-067-6）：
 * `sha256Hex('v1\n' + renderContractVersion + '\n' + toolVersion + '\n')`。
 */
export function rendererFingerprint(
  renderContractVersion: number,
  toolVersion: string,
  sha256Hex: Sha256Hex,
): string {
  return sha256Hex(
    new TextEncoder().encode(`v1\n${String(renderContractVersion)}\n${toolVersion}\n`),
  );
}

export interface SourceFingerprintInput {
  sourceFiles: readonly ScopedSourceFile[];
  renderContractVersion: number;
  toolVersion: string;
  sha256Hex: Sha256Hex;
}

/** 只取某个作用域的条目；`renderer` 永远为空（它不读文件）。 */
function filesOfScope(
  sourceFiles: readonly ScopedSourceFile[],
  scope: SourceFingerprintScope,
): { path: string; sha256: string }[] {
  if (scope === 'renderer') {
    return [];
  }
  return sourceFiles
    .filter((file) => file.scope === scope)
    .map((file) => ({ path: file.path, sha256: file.sha256 }));
}

export function computeSourceFingerprints(
  input: SourceFingerprintInput,
): Record<SourceFingerprintScope, string> {
  const { sourceFiles, renderContractVersion, toolVersion, sha256Hex } = input;
  const digestOf = (scope: SourceFingerprintScope): string =>
    scopeDigest(filesOfScope(sourceFiles, scope), sha256Hex);
  return {
    content: digestOf('content'),
    project: digestOf('project'),
    templates: digestOf('templates'),
    renderer: rendererFingerprint(renderContractVersion, toolVersion, sha256Hex),
    assets: digestOf('assets'),
  };
}
