/**
 * 导入页：扫描目录 → 勾选候选 → 应用到项目（Wave 2 A 树）。
 *
 * 数据只走 StudioClient 的 `importScan` / `importApply`（studio-http.md §3），
 * 本页不碰 fs；候选行里的 `duplicateOf` 非空就是「项目里已有同指纹素材」，只提示
 * 不拦截（真正跳过在服务端锁内判定，结果看 `skipped`）。应用成功后重新扫描一遍，
 * 让已导入的行立刻带上重复标记；并通知容器刷新 `/api/state`（计数与新作品）。
 *
 * 候选表用原生 table（ui-kit 的 WorkbenchTable 是纯展示表格，不带行勾选；
 * 勾选与按钮同第一波页面一样用原生元素 + 令牌样式）。展示逻辑全部收在
 * `ImportView`（纯 props），容器只管状态与请求——renderToStaticMarkup 测视图。
 */
import { useCallback, useState } from 'react';
import type { ReactElement } from 'react';
import { EmptyState } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import { buttonStyle, headingStyle, inputStyle, mutedStyle, pageStyle } from '../../app/styles.js';
import type { StudioClient } from '../../data/client.js';
import type {
  ErrorKind,
  ImportApplyPayload,
  ImportCandidateView,
  ImportScanPayload,
} from '../../data/types.js';
import { DropZone } from './dropzone.js';

type ScanState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'scanning' }>
  | Readonly<{ phase: 'ready'; payload: ImportScanPayload }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind }>;

type ApplyState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'applying' }>
  | Readonly<{ phase: 'done'; payload: ImportApplyPayload }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind }>;

export interface ImportPageProps {
  readonly client: StudioClient;
  /** 应用成功后通知容器拉一遍 `/api/state`（计数与新作品列表）。 */
  readonly onImported: () => void;
}

export function ImportPage(props: ImportPageProps): ReactElement {
  const client = props.client;
  const [directory, setDirectory] = useState('');
  const [scan, setScan] = useState<ScanState>({ phase: 'idle' });
  const [apply, setApply] = useState<ApplyState>({ phase: 'idle' });
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [createWorks, setCreateWorks] = useState(true);

  // 扫描按显式目录执行：拖拽进来的目录要立刻扫（state 还没来得及更新，不能读
  // 闭包里的旧值）；工具栏按钮仍走 runScan（读当前输入框）。
  const runScanDirectory = useCallback(
    (directory: string) => {
      const target = directory.trim();
      if (target.length === 0) {
        return;
      }
      setScan({ phase: 'scanning' });
      setApply({ phase: 'idle' });
      setSelected([]);
      void client.importScan({ directory: target }).then((result) => {
        setScan(
          result.ok
            ? { phase: 'ready', payload: result.value }
            : { phase: 'failed', errorKind: result.errorKind },
        );
      });
    },
    [client],
  );

  const runScan = useCallback(() => {
    runScanDirectory(directory);
  }, [directory, runScanDirectory]);

  // 拖拽校验通过（仅壳路径）：填输入框并直接触发既有扫描（D-148）。
  const handleDropDirectory = useCallback(
    (directory: string) => {
      setDirectory(directory);
      runScanDirectory(directory);
    },
    [runScanDirectory],
  );

  const toggle = useCallback((path: string) => {
    setSelected((current) =>
      current.includes(path) ? current.filter((entry) => entry !== path) : [...current, path],
    );
  }, []);

  const runApply = useCallback(() => {
    if (scan.phase !== 'ready' || selected.length === 0) {
      return;
    }
    setApply({ phase: 'applying' });
    const scannedDirectory = scan.payload.directory;
    void client
      .importApply({ directory: scannedDirectory, files: selected, createWorks })
      .then((result) => {
        if (!result.ok) {
          setApply({ phase: 'failed', errorKind: result.errorKind });
          return;
        }
        setApply({ phase: 'done', payload: result.value });
        props.onImported();
        // 重扫一遍：已导入的行立刻带上重复标记，界面与盘上现状一致。
        void client.importScan({ directory: scannedDirectory }).then((next) => {
          if (next.ok) {
            setScan({ phase: 'ready', payload: next.value });
            setSelected([]);
          }
        });
      });
  }, [client, scan, selected, createWorks, props]);

  return (
    <ImportView
      directory={directory}
      onDirectoryChange={setDirectory}
      scanning={scan.phase === 'scanning'}
      onScan={runScan}
      payload={scan.phase === 'ready' ? scan.payload : null}
      scanError={scan.phase === 'failed' ? scan.errorKind : null}
      selected={selected}
      onToggle={toggle}
      createWorks={createWorks}
      onCreateWorksChange={setCreateWorks}
      applying={apply.phase === 'applying'}
      onApply={runApply}
      applyResult={apply.phase === 'done' ? apply.payload : null}
      applyError={apply.phase === 'failed' ? apply.errorKind : null}
      onDropDirectory={handleDropDirectory}
    />
  );
}

export interface ImportViewProps {
  readonly directory: string;
  readonly onDirectoryChange: (value: string) => void;
  readonly scanning: boolean;
  readonly onScan: () => void;
  readonly payload: ImportScanPayload | null;
  readonly scanError: ErrorKind | null;
  readonly selected: readonly string[];
  readonly onToggle: (path: string) => void;
  readonly createWorks: boolean;
  readonly onCreateWorksChange: (value: boolean) => void;
  readonly applying: boolean;
  readonly onApply: () => void;
  readonly applyResult: ImportApplyPayload | null;
  readonly applyError: ErrorKind | null;
  /** 拖拽导入（仅壳路径；可选——renderToStaticMarkup 测试不用传）。 */
  readonly onDropDirectory?: (directory: string) => void;
}

export function ImportView(props: ImportViewProps): ReactElement {
  const candidates = props.payload?.candidates ?? [];
  const hasCandidates = props.payload !== null && candidates.length > 0;
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.import.heading}</h2>
      <DropZone onDirectory={props.onDropDirectory ?? (() => undefined)} />
      <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>
        <span style={mutedStyle}>{messages.import.directoryLabel}</span>
        <input
          style={inputStyle}
          value={props.directory}
          placeholder={messages.import.directoryPlaceholder}
          aria-label={messages.import.directoryLabel}
          onChange={(event) => {
            props.onDirectoryChange(event.target.value);
          }}
        />
      </label>
      <button
        type="button"
        style={buttonStyle}
        disabled={props.scanning || props.directory.trim().length === 0}
        onClick={props.onScan}
      >
        {props.scanning ? messages.import.scanning : messages.import.scan}
      </button>

      {props.scanError === null ? null : (
        <p role="alert">
          {messages.import.scanFailed}：{errorKindLabels[props.scanError]}
        </p>
      )}

      {props.payload !== null && !hasCandidates ? (
        <EmptyState
          title={messages.import.emptyTitle}
          description={messages.import.emptyDescription}
        />
      ) : null}

      {hasCandidates ? (
        <>
          <p style={mutedStyle}>
            {interpolate(messages.import.scanSummary, {
              total: props.payload?.total ?? 0,
              count: candidates.length,
            })}
          </p>
          <CandidateTable
            candidates={candidates}
            selected={props.selected}
            onToggle={props.onToggle}
          />
          <p style={mutedStyle}>
            {interpolate(messages.import.selectedCount, { count: props.selected.length })}
          </p>
          <label style={{ display: 'block', margin: 'var(--space-3) 0' }}>
            <input
              type="checkbox"
              checked={props.createWorks}
              onChange={(event) => {
                props.onCreateWorksChange(event.target.checked);
              }}
            />{' '}
            {messages.import.createWorksLabel}
          </label>
          <button
            type="button"
            style={buttonStyle}
            disabled={props.applying || props.selected.length === 0}
            onClick={props.onApply}
          >
            {props.applying ? messages.import.applying : messages.import.apply}
          </button>
        </>
      ) : null}

      {props.applyResult === null ? null : (
        <div>
          <p role="status">
            {interpolate(messages.import.done, {
              added: props.applyResult.imported.length,
              skipped: props.applyResult.skipped.length,
            })}
          </p>
          {props.applyResult.skipped.length === 0 ? null : (
            <>
              <p style={mutedStyle}>{messages.import.skippedHeading}</p>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {props.applyResult.skipped.map((entry) => (
                  <li key={entry.path}>
                    {fileNameOf(entry.path)} — {messages.import.skipReasons[entry.reason]}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {props.applyError === null ? null : (
        <p role="alert">
          {messages.import.applyFailed}：{errorKindLabels[props.applyError]}
        </p>
      )}
    </div>
  );
}

function CandidateTable(props: {
  readonly candidates: readonly ImportCandidateView[];
  readonly selected: readonly string[];
  readonly onToggle: (path: string) => void;
}): ReactElement {
  const cellStyle = { padding: 'var(--space-1) var(--space-2)', textAlign: 'left' } as const;
  return (
    <table style={{ borderCollapse: 'collapse', marginBottom: 'var(--space-3)' }}>
      <thead>
        <tr>
          <th scope="col" style={cellStyle}>
            {messages.import.columns.select}
          </th>
          <th scope="col" style={cellStyle}>
            {messages.import.columns.fileName}
          </th>
          <th scope="col" style={cellStyle}>
            {messages.import.columns.size}
          </th>
          <th scope="col" style={cellStyle}>
            {messages.import.columns.bytes}
          </th>
          <th scope="col" style={cellStyle}>
            {messages.import.columns.duplicate}
          </th>
        </tr>
      </thead>
      <tbody>
        {props.candidates.map((candidate) => (
          <tr key={candidate.path}>
            <td style={cellStyle}>
              <input
                type="checkbox"
                checked={props.selected.includes(candidate.path)}
                aria-label={candidate.fileName}
                onChange={() => {
                  props.onToggle(candidate.path);
                }}
              />
            </td>
            <td style={cellStyle}>{candidate.fileName}</td>
            <td style={cellStyle}>
              {candidate.width}×{candidate.height}
            </td>
            <td style={cellStyle}>{candidate.bytes}</td>
            <td style={cellStyle}>
              {candidate.duplicateOf === null ? '' : messages.import.duplicateMark}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
