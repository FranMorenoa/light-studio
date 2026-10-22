/**
 * 导入页：选择目录 → 扫描 → 导入项目（S2 视觉重做）。
 *
 * 数据只走 StudioClient 的 `importScan` / `importApply`（studio-http.md §3），
 * 本页不碰 fs。扫描后**新图默认全选、重复项默认不选**，创建作品默认开；
 * 应用成功留在本页显示摘要，不自动跳页。缩略图经图片 store 取导入会话内的
 * sha（重新扫描后旧 sha 失效，取不到就留空位）。
 *
 * 展示逻辑收在 `ImportView`（纯 props），容器只管状态与请求；队列行的取图
 * 在叶子组件里，SSR 不跑 effect，测试注入空 store 即可。
 */
import { useCallback, useState } from 'react';
import type { ReactElement } from 'react';
import {
  EmptyState,
  ImportQueueRow,
  InlineAlert,
  PageHeader,
  Steps,
  SurfaceCard,
} from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import { useImportThumbUrl } from '../../data/image-context.js';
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
  | Readonly<{ phase: 'applying'; requested: number; paths: readonly string[] }>
  | Readonly<{
      phase: 'done';
      payload: ImportApplyPayload;
      requested: number;
      paths: readonly string[];
    }>
  | Readonly<{
      phase: 'failed';
      errorKind: ErrorKind;
      requested: number;
      paths: readonly string[];
    }>;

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
        if (!result.ok) {
          setScan({ phase: 'failed', errorKind: result.errorKind });
          return;
        }
        setScan({ phase: 'ready', payload: result.value });
        setSelected(defaultSelection(result.value.candidates));
      });
    },
    [client],
  );

  const runScan = useCallback(() => {
    runScanDirectory(directory);
  }, [directory, runScanDirectory]);

  // 原生目录选择器（仅桌面壳里渲染按钮）：选完填输入框并直接扫描，与拖入同款。
  const [picking, setPicking] = useState(false);
  const canPickDirectory = typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const pickDirectory = useCallback(() => {
    if (typeof window === 'undefined' || window.psbDesktop === undefined) {
      return;
    }
    setPicking(true);
    void window.psbDesktop
      .pickDirectory()
      .then((picked) => {
        setPicking(false);
        if (picked === null) {
          return;
        }
        setDirectory(picked);
        runScanDirectory(picked);
      })
      .catch(() => {
        setPicking(false);
      });
  }, [runScanDirectory]);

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
    const requested = selected.length;
    const paths = [...selected];
    setApply({ phase: 'applying', requested, paths });
    const scannedDirectory = scan.payload.directory;
    void client
      .importApply({ directory: scannedDirectory, files: paths, createWorks })
      .then((result) => {
        if (!result.ok) {
          setApply({ phase: 'failed', errorKind: result.errorKind, requested, paths });
          return;
        }
        setApply({ phase: 'done', payload: result.value, requested, paths });
        props.onImported();
        // 重扫一遍让队列回到盘上现状；已导入行按 appliedPaths 标「已导入」，
        // 摘要保持不动（不自动跳页）。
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
      applyRequested={apply.phase === 'idle' ? null : apply.requested}
      appliedPaths={apply.phase === 'idle' ? [] : apply.paths}
      applyError={apply.phase === 'failed' ? apply.errorKind : null}
      onDropDirectory={handleDropDirectory}
      {...(canPickDirectory ? { onPickDirectory: pickDirectory, picking } : {})}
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
  /** 点击导入时的张数（摘要的「本次处理 / 异常」按它算，不读重扫后的队列）。 */
  readonly applyRequested: number | null;
  /** 本次请求实际提交的来源路径（判断哪些行已导入）。 */
  readonly appliedPaths: readonly string[];
  readonly applyError: ErrorKind | null;
  /** 拖拽导入（仅壳路径；可选——renderToStaticMarkup 测试不用传）。 */
  readonly onDropDirectory?: (directory: string) => void;
  /** 原生目录选择器（仅桌面壳；浏览器渲染不出这个按钮）。 */
  readonly onPickDirectory?: () => void;
  /** 选择器打开中（按钮禁用并换文案）。 */
  readonly picking?: boolean;
}

export function ImportView(props: ImportViewProps): ReactElement {
  const candidates = props.payload?.candidates ?? [];
  const hasCandidates = props.payload !== null && candidates.length > 0;
  const newCount = candidates.filter((candidate) => candidate.duplicateOf === null).length;
  const duplicateCount = candidates.length - newCount;
  const selectedBytes = candidates
    .filter((candidate) => props.selected.includes(candidate.path))
    .reduce((sum, candidate) => sum + candidate.bytes, 0);
  const currentStep =
    props.applyResult !== null || props.payload !== null
      ? 2
      : props.scanning || props.scanError !== null
        ? 1
        : 0;

  return (
    <div>
      <PageHeader title={messages.import.heading} />

      <div className="psb-import-steps">
        <Steps
          current={currentStep}
          label={messages.import.stepLabel}
          items={[
            { label: messages.import.steps.choose, description: messages.import.stepHints.choose },
            { label: messages.import.steps.scan, description: messages.import.stepHints.scan },
            { label: messages.import.steps.apply, description: messages.import.stepHints.apply },
          ]}
        />
      </div>

      <div className="psb-import-layout">
        <div className="psb-import-main">
          <SurfaceCard
            title={messages.import.sourceHeading}
            description={messages.import.sourceDescription}
          >
            <DropZone onDirectory={props.onDropDirectory ?? (() => undefined)} />
            <div className="psb-import-source">
              <label className="psb-field-group">
                <span className="psb-field-group-label">{messages.import.directoryLabel}</span>
                <input
                  className="psb-input"
                  value={props.directory}
                  placeholder={messages.import.directoryPlaceholder}
                  aria-label={messages.import.directoryLabel}
                  onChange={(event) => {
                    props.onDirectoryChange(event.target.value);
                  }}
                />
              </label>
              {props.onPickDirectory === undefined ? null : (
                <button
                  className="psb-button psb-button--ghost"
                  data-psb="import-pick-directory"
                  disabled={props.scanning || props.picking === true}
                  onClick={props.onPickDirectory}
                  type="button"
                >
                  {props.picking === true ? messages.import.picking : messages.import.pickDirectory}
                </button>
              )}
              <button
                className="psb-button psb-button--primary"
                type="button"
                disabled={props.scanning || props.directory.trim().length === 0}
                onClick={props.onScan}
              >
                {props.scanning ? messages.import.scanning : messages.import.scan}
              </button>
            </div>
            {props.scanError === null ? null : (
              <InlineAlert tone="danger" title={messages.import.scanFailed}>
                {errorKindLabels[props.scanError]}
              </InlineAlert>
            )}
          </SurfaceCard>

          <SurfaceCard
            title={messages.import.queueHeading}
            description={messages.import.queueDescription}
          >
            {props.payload === null ? (
              <p className="psb-overview-empty">{messages.import.queueEmpty}</p>
            ) : candidates.length === 0 ? (
              <EmptyState
                compact
                title={messages.import.emptyTitle}
                description={messages.import.emptyDescription}
              />
            ) : (
              <ul className="psb-import-queue">
                {candidates.map((candidate) => (
                  <li key={candidate.path}>
                    <label className="psb-import-queue-item">
                      <input
                        type="checkbox"
                        className="psb-import-queue-select"
                        aria-label={candidate.fileName}
                        checked={props.selected.includes(candidate.path)}
                        disabled={props.applying}
                        onChange={() => {
                          props.onToggle(candidate.path);
                        }}
                      />
                      <ImportQueueItem
                        candidate={candidate}
                        selected={props.selected.includes(candidate.path)}
                        applying={props.applying}
                        applyResult={props.applyResult}
                        appliedPaths={props.appliedPaths}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>
        </div>

        <aside className="psb-import-aside">
          <SurfaceCard
            title={messages.import.resultHeading}
            description={messages.import.resultDescription}
          >
            {props.payload === null ? (
              <p className="psb-overview-empty">{messages.import.queueEmpty}</p>
            ) : (
              <>
                <p className="psb-import-summary-row">
                  {interpolate(messages.import.scanSummary, {
                    total: props.payload.total,
                    count: candidates.length,
                  })}
                </p>
                <div className="psb-import-stats">
                  <ImportStat
                    label={messages.import.statsTotal}
                    value={String(props.payload.total)}
                  />
                  <ImportStat label={messages.import.statsNew} value={String(newCount)} />
                  <ImportStat
                    label={messages.import.statsDuplicate}
                    value={String(duplicateCount)}
                  />
                  <ImportStat
                    label={messages.import.statsSelected}
                    value={String(props.selected.length)}
                  />
                  <ImportStat
                    label={messages.import.statsBytes}
                    value={formatBytes(selectedBytes)}
                  />
                </div>
                <label className="psb-import-option">
                  <input
                    type="checkbox"
                    checked={props.createWorks}
                    onChange={(event) => {
                      props.onCreateWorksChange(event.target.checked);
                    }}
                  />{' '}
                  {messages.import.createWorksLabel}
                </label>
              </>
            )}
          </SurfaceCard>

          {props.applyResult === null ? null : (
            <SurfaceCard title={messages.import.summaryHeading}>
              <ApplySummary result={props.applyResult} requested={props.applyRequested ?? 0} />
            </SurfaceCard>
          )}

          {props.applyError === null ? null : (
            <InlineAlert tone="danger" title={messages.import.applyFailed}>
              {errorKindLabels[props.applyError]}
            </InlineAlert>
          )}
        </aside>
      </div>

      {hasCandidates ? (
        <div className="psb-import-dock">
          <span className="psb-import-dock-count">
            {interpolate(messages.import.selectedCount, { count: props.selected.length })}
          </span>
          <button
            className="psb-button psb-button--primary"
            type="button"
            disabled={props.applying || props.selected.length === 0}
            onClick={props.onApply}
          >
            {props.applying ? messages.import.applying : messages.import.apply}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ImportStat(props: { label: string; value: string }): ReactElement {
  return (
    <span className="psb-import-stat">
      <span className="psb-import-stat-label">{props.label}</span>
      <span className="psb-import-stat-value">{props.value}</span>
    </span>
  );
}

function ImportQueueItem(props: {
  candidate: ImportCandidateView;
  selected: boolean;
  applying: boolean;
  applyResult: ImportApplyPayload | null;
  appliedPaths: readonly string[];
}): ReactElement {
  const thumbnailUrl = useImportThumbUrl(props.candidate.sha256);
  const state = queueStateOf(props);
  return (
    <ImportQueueRow
      name={props.candidate.fileName}
      status={state.status}
      progress={state.progress}
      thumbnailUrl={thumbnailUrl}
      detail={`${props.candidate.width}×${props.candidate.height} · ${formatBytes(props.candidate.bytes)}`}
      statusLabel={state.label}
      {...(state.error === undefined ? {} : { error: state.error })}
    />
  );
}

function queueStateOf(props: {
  candidate: ImportCandidateView;
  selected: boolean;
  applying: boolean;
  applyResult: ImportApplyPayload | null;
  appliedPaths: readonly string[];
}): {
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  label: string;
  progress?: number;
  error?: string;
} {
  const labels = messages.import.statusLabels;
  const skipped = props.applyResult?.skipped.find((entry) => entry.path === props.candidate.path);
  if (skipped !== undefined) {
    return {
      status: 'skipped',
      label: labels.skipped,
      error: messages.import.skipReasons[skipped.reason],
    };
  }
  if (props.applyResult !== null) {
    return props.appliedPaths.includes(props.candidate.path)
      ? { status: 'done', label: labels.done, progress: 1 }
      : { status: 'pending', label: labels.unselected, progress: 0 };
  }
  if (!props.selected) {
    return props.candidate.duplicateOf === null
      ? { status: 'pending', label: labels.unselected, progress: 0 }
      : { status: 'skipped', label: labels.unselected, error: messages.import.duplicateMark };
  }
  return props.applying
    ? { status: 'running', label: labels.running }
    : { status: 'pending', label: labels.pending, progress: 0 };
}

function ApplySummary(props: { result: ImportApplyPayload; requested: number }): ReactElement {
  const { result, requested } = props;
  const added = result.imported.length;
  const skipped = result.skipped.length;
  const failed = Math.max(0, requested - added - skipped);
  return (
    <>
      <p role="status">{interpolate(messages.import.done, { added, skipped })}</p>
      <div className="psb-import-summary">
        <span className="psb-import-summary-row">
          <span>{messages.import.summaryTotal}</span>
          <strong>{requested}</strong>
        </span>
        <span className="psb-import-summary-row">
          <span>{messages.import.summaryAdded}</span>
          <strong>{added}</strong>
        </span>
        <span className="psb-import-summary-row">
          <span>{messages.import.summarySkipped}</span>
          <strong>{skipped}</strong>
        </span>
        <span className="psb-import-summary-row">
          <span>{messages.import.summaryFailed}</span>
          <strong>{failed}</strong>
        </span>
      </div>
      {result.skipped.length === 0 ? null : (
        <>
          <p className="psb-import-summary-row">{messages.import.skippedHeading}</p>
          <ul className="psb-import-skips">
            {result.skipped.map((entry) => (
              <li key={entry.path}>
                {fileNameOf(entry.path)} — {messages.import.skipReasons[entry.reason]}
              </li>
            ))}
          </ul>
        </>
      )}
      <a className="psb-button psb-button--ghost" href="#/preview">
        {messages.import.goPreview}
      </a>
    </>
  );
}

/** 新图默认全选，重复项默认不选（按来源路径返回勾选集合）。 */
export function defaultSelection(candidates: readonly ImportCandidateView[]): readonly string[] {
  return candidates
    .filter((candidate) => candidate.duplicateOf === null)
    .map((candidate) => candidate.path);
}

/** 字节数 → `512 B` / `2.0 KB` / `2.3 MB`（一档一位小数）。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  const units = ['KB', 'MB', 'GB'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit] ?? 'GB'}`;
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
