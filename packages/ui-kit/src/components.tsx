/**
 * @psb/ui-kit —— 工作台外观层（`docs/architecture/packages.md` §5.11）的**契约桩**。
 *
 * 为什么先有桩：阶段 2 第一波里，A 树（本包实现）与 C 树（界面壳）并行。
 * C 树要按公开面写代码，但 A 还没交付；先钉住下面这些签名，C 就能在
 * 「组件存在但只是占位」的前提下通过 `tsc`。A 树替换实现时**不改签名**，
 * 只在 HEAD 就绪后由主会话在汇演片里把占位样式换成真实外观。
 *
 * 约定：
 * - 本包只依赖 `ui-tokens`（令牌）与 `@base-ui/react`（行为基元），不 import 任何业务包。
 * - 不读项目文件、不发请求、不格式化诊断文案；`DiagnosisView` 是本包自有形状。
 */
import type { ReactElement, ReactNode } from 'react';

/** 展示型诊断（由 `apps/studio` 从内核 `Diagnostic` 映射而来，P-Q07）。 */
export interface DiagnosisView {
  readonly code: string;
  readonly severity: 'error' | 'warning' | 'info';
  readonly message: string;
  readonly targetLabel: string;
  readonly evidencePath?: string;
}

export interface ThemeProviderProps {
  readonly children: ReactNode;
}

export function ThemeProvider(props: ThemeProviderProps): ReactElement {
  return <>{props.children}</>;
}

export interface AppShellProps {
  readonly nav: ReactNode;
  readonly main: ReactNode;
  readonly aside?: ReactNode;
}

/** 三栏外壳：左侧导航、中间主区、可选右栏。 */
export function AppShell(props: AppShellProps): ReactElement {
  return (
    <div data-psb="app-shell" style={{ display: 'grid', gridTemplateColumns: '240px 1fr' }}>
      <nav>{props.nav}</nav>
      <main>{props.main}</main>
      {props.aside === undefined ? null : <aside>{props.aside}</aside>}
    </div>
  );
}

export interface SplitPaneProps {
  readonly left: ReactNode;
  readonly right: ReactNode;
  readonly ratio?: number;
}

export function SplitPane(props: SplitPaneProps): ReactElement {
  return (
    <div
      data-psb="split-pane"
      style={{ display: 'grid', gridTemplateColumns: `${String(props.ratio ?? 0.5)}fr 1fr` }}
    >
      <div>{props.left}</div>
      <div>{props.right}</div>
    </div>
  );
}

export interface ToolbarProps {
  readonly children: ReactNode;
}

export function Toolbar(props: ToolbarProps): ReactElement {
  return (
    <div data-psb="toolbar" role="toolbar" style={{ display: 'flex', gap: 8 }}>
      {props.children}
    </div>
  );
}

export type StatusState = 'idle' | 'dirty' | 'saved' | 'checked' | 'fresh' | 'stale' | 'failed';

export interface StatusBadgeProps {
  readonly state: StatusState;
  readonly label: string;
}

export function StatusBadge(props: StatusBadgeProps): ReactElement {
  return (
    <span data-psb="status-badge" data-state={props.state}>
      {props.label}
    </span>
  );
}

export interface DiagnosisListProps {
  readonly items: readonly DiagnosisView[];
  readonly onJump?: (path: string) => void;
}

export function DiagnosisList(props: DiagnosisListProps): ReactElement {
  return (
    <ul data-psb="diagnosis-list">
      {props.items.map((item) => (
        <li key={`${item.code}:${item.targetLabel}`} data-severity={item.severity}>
          <span>{item.message}</span>
          <small>{item.targetLabel}</small>
        </li>
      ))}
    </ul>
  );
}

export type DeviceKind = 'desktop' | 'tablet';

export interface DeviceFrameProps {
  readonly children: ReactNode;
  readonly device?: DeviceKind;
}

export function DeviceFrame(props: DeviceFrameProps): ReactElement {
  return (
    <div data-psb="device-frame" data-device={props.device ?? 'desktop'}>
      {props.children}
    </div>
  );
}

export interface PreviewFrameProps {
  readonly src: string;
  readonly kind: 'preview' | 'published';
  readonly device?: DeviceKind;
}

export function PreviewFrame(props: PreviewFrameProps): ReactElement {
  return (
    <DeviceFrame device={props.device ?? 'desktop'}>
      <iframe data-psb="preview-frame" data-kind={props.kind} src={props.src} title="站点预览" />
    </DeviceFrame>
  );
}

export interface AddressInputProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
}

export function AddressInput(props: AddressInputProps): ReactElement {
  return (
    <input
      data-psb="address-input"
      aria-invalid={props.invalid === true}
      disabled={props.disabled === true}
      value={props.value}
      onChange={(event) => {
        props.onChange(event.target.value);
      }}
    />
  );
}

export interface EmptyStateProps {
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}

export function EmptyState(props: EmptyStateProps): ReactElement {
  return (
    <div data-psb="empty-state">
      <h2>{props.title}</h2>
      <p>{props.description}</p>
      {props.action}
    </div>
  );
}

export interface ReadOnlyBannerProps {
  readonly reason: string;
}

export function ReadOnlyBanner(props: ReadOnlyBannerProps): ReactElement {
  return (
    <div data-psb="read-only-banner" role="status">
      {props.reason}
    </div>
  );
}

export interface ImportQueueRowProps {
  readonly name: string;
  readonly status: 'pending' | 'running' | 'done' | 'failed';
  readonly progress?: number;
}

export function ImportQueueRow(props: ImportQueueRowProps): ReactElement {
  return (
    <div data-psb="import-queue-row" data-status={props.status}>
      <span>{props.name}</span>
      <progress max={1} value={props.progress ?? 0} />
    </div>
  );
}

export interface FieldGroupProps {
  readonly label: string;
  readonly error?: string;
  readonly children: ReactNode;
}

export function FieldGroup(props: FieldGroupProps): ReactElement {
  return (
    <label data-psb="field-group">
      <span>{props.label}</span>
      {props.children}
      {props.error === undefined ? null : <small role="alert">{props.error}</small>}
    </label>
  );
}

export interface WorkbenchTableColumn {
  readonly key: string;
  readonly label: string;
}

export interface WorkbenchTableProps {
  readonly columns: readonly WorkbenchTableColumn[];
  readonly rows: readonly Readonly<Record<string, string>>[];
}

export function WorkbenchTable(props: WorkbenchTableProps): ReactElement {
  return (
    <table data-psb="workbench-table">
      <thead>
        <tr>
          {props.columns.map((column) => (
            <th key={column.key}>{column.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row, index) => (
          <tr key={row['id'] ?? String(index)}>
            {props.columns.map((column) => (
              <td key={column.key}>{row[column.key] ?? ''}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly message: string;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
}

export function ConfirmDialog(props: ConfirmDialogProps): ReactElement | null {
  if (!props.open) {
    return null;
  }
  return (
    <div data-psb="confirm-dialog" role="dialog" aria-modal="true">
      <h2>{props.title}</h2>
      <p>{props.message}</p>
      <button type="button" onClick={props.onConfirm}>
        确认
      </button>
      <button type="button" onClick={props.onCancel}>
        取消
      </button>
    </div>
  );
}
