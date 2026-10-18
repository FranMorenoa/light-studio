/**
 * 展示型诊断视图（`docs/architecture/packages.md` §5.11）。
 *
 * 这是 `@psb/ui-kit` 的自有形状（P-Q07）：内核 `Diagnostic` → 本形状的映射写在
 * `apps/studio`；本包因此不 import 任何业务包，`message` 等文案由调用方给字符串。
 */
export interface DiagnosisView {
  readonly code: string;
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
  readonly targetLabel: string;
  readonly evidencePath?: string;
}
