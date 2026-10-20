/**
 * 设置页的「版式」卡片（Wave 5 S4 + Wave 9 S2）：列出有效模板、当前值、兼容性提示；
 * 另给一条「复制内置模板」入口（`POST /api/templates/duplicate`，ADR-0031 / D-163）。
 *
 * 两层结构与 PublishPanel 同款：容器持 client 副作用（挂载拉清单、选择后提交、复制后
 * 重载），`TemplateSwapCardView` 纯展示（props 全给），单测 renderToStaticMarkup 驱动。
 *
 * 兼容性提示只列诊断 code（+ 关键参数），不拼句子——文案归 i18n 的诊断目录，
 * 右栏诊断面板才是完整翻译点（红线 3）。换版/复制都**不自动构建、不自动换版**：
 * 复制只把模板放进项目，何时换版是用户的决定。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { interpolate, messages } from '../../app/messages.js';
import { buttonStyle, inputStyle, mutedStyle, stackStyle } from '../../app/styles.js';
import type { StudioClient } from '../../data/client.js';
import type { AppDiagnostic, TemplateSummaryView } from '../../data/types.js';

export interface TemplateSwapCardProps {
  readonly client: StudioClient;
  /** 当前站点语言（挑 `name` 里那条显示；缺键回退第一条）。 */
  readonly lang: string;
}

export function TemplateSwapCard(props: TemplateSwapCardProps): ReactElement {
  const client = props.client;
  const [presets, setPresets] = useState<readonly TemplateSummaryView[] | null>(null);
  const [current, setCurrent] = useState<string>('');
  const [selected, setSelected] = useState<string>('');
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [swap, setSwap] = useState<SwapState>({ status: 'idle' });
  const [copyFrom, setCopyFrom] = useState<string>('');
  const [copyTo, setCopyTo] = useState<string>('');
  const [copy, setCopy] = useState<CopyState>({ status: 'idle' });

  const reload = useCallback((): void => {
    void client.templates().then((result) => {
      if (!result.ok) {
        setLoadFailed(result.errorKind);
        return;
      }
      setPresets(result.value.presets);
      setCurrent(result.value.current);
      setSelected(result.value.current);
      const builtins = result.value.presets.filter((preset) => preset.source === 'builtin');
      setCopyFrom((previous) =>
        builtins.some((preset) => preset.templateId === previous)
          ? previous
          : (builtins[0]?.templateId ?? ''),
      );
    });
  }, [client]);

  useEffect(() => {
    reload();
  }, [reload]);

  const submit = useCallback((): void => {
    if (selected === '' || selected === current) {
      return;
    }
    setSwap({ status: 'swapping' });
    void client.swapTemplate(selected).then((result) => {
      if (!result.ok) {
        setSwap(failureState(result));
        return;
      }
      setSwap({ status: 'done' });
      setCurrent(result.value.preset);
      setSelected(result.value.preset);
    });
  }, [client, current, selected]);

  const submitCopy = useCallback((): void => {
    if (copyFrom === '' || copyTo === '') {
      return;
    }
    setCopy({ status: 'copying' });
    void client.duplicateTemplate({ from: copyFrom, to: copyTo }).then((result) => {
      if (!result.ok) {
        setCopy(failureState(result));
        return;
      }
      setCopy({ status: 'done', templateId: result.value.templateId });
      reload();
    });
  }, [client, copyFrom, copyTo, reload]);

  // 桌面壳才有的能力：浏览器 / Playwright 里没有桥，按钮不渲染。
  const canReveal = typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const reveal = useCallback((templateId: string): void => {
    void window.psbDesktop?.revealInFolder(`templates/${templateId}`).catch(() => undefined);
  }, []);

  return (
    <TemplateSwapCardView
      presets={presets}
      current={current}
      selected={selected}
      lang={props.lang}
      loadFailed={loadFailed}
      swap={swap}
      copyFrom={copyFrom}
      copyTo={copyTo}
      copy={copy}
      canReveal={canReveal}
      onSelect={setSelected}
      onSubmit={submit}
      onCopyFromChange={(templateId) => {
        setCopyFrom(templateId);
        setCopy({ status: 'idle' });
        setCopyTo((previous) => (previous.length === 0 ? `${templateId}-copy` : previous));
      }}
      onCopyToChange={(value) => {
        setCopyTo(value);
        setCopy({ status: 'idle' });
      }}
      onCopy={submitCopy}
      onReveal={reveal}
    />
  );
}

/** 一次换版的提交状态；失败带信封的分流信息（reason + 诊断原样）。 */
export type SwapState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'swapping' }>
  | Readonly<{ status: 'done' }>
  | Readonly<{
      status: 'failed';
      readonly errorKind: string;
      readonly reason?: string;
      readonly diagnostics: readonly AppDiagnostic[];
    }>;

/** 一次复制的提交状态；失败形状与换版同款。 */
export type CopyState =
  | Readonly<{ status: 'idle' }>
  | Readonly<{ status: 'copying' }>
  | Readonly<{ status: 'done'; readonly templateId: string }>
  | Readonly<{
      status: 'failed';
      readonly errorKind: string;
      readonly reason?: string;
      readonly diagnostics: readonly AppDiagnostic[];
    }>;

type FailureState = Extract<SwapState, { status: 'failed' }>;

function failureState(result: {
  readonly errorKind: string;
  readonly precondition?: Readonly<{ reason: string }>;
  readonly diagnostics?: readonly AppDiagnostic[];
}): FailureState {
  return {
    status: 'failed',
    errorKind: result.errorKind,
    ...(result.precondition === undefined ? {} : { reason: result.precondition.reason }),
    diagnostics: result.diagnostics ?? [],
  };
}

export interface TemplateSwapCardViewProps {
  readonly presets: readonly TemplateSummaryView[] | null;
  readonly current: string;
  readonly selected: string;
  readonly lang: string;
  readonly loadFailed: string | null;
  readonly swap: SwapState;
  readonly copyFrom: string;
  readonly copyTo: string;
  readonly copy: CopyState;
  readonly canReveal: boolean;
  readonly onSelect: (templateId: string) => void;
  readonly onSubmit: () => void;
  readonly onCopyFromChange: (templateId: string) => void;
  readonly onCopyToChange: (value: string) => void;
  readonly onCopy: () => void;
  readonly onReveal: (templateId: string) => void;
}

export function TemplateSwapCardView(props: TemplateSwapCardViewProps): ReactElement {
  const text = messages.templates;
  if (props.presets === null) {
    return (
      <section aria-label={text.heading} style={stackStyle}>
        <h3 style={{ margin: 0 }}>{text.heading}</h3>
        <p style={mutedStyle}>
          {props.loadFailed === null
            ? text.loading
            : interpolate(text.loadFailed, { kind: props.loadFailed })}
        </p>
      </section>
    );
  }
  const swapping = props.swap.status === 'swapping';
  const builtins = props.presets.filter((preset) => preset.source === 'builtin');
  const shadowsBuiltin = props.presets.some(
    (preset) => preset.templateId === props.copyTo && preset.source === 'builtin',
  );
  return (
    <section aria-label={text.heading} style={stackStyle}>
      <h3 style={{ margin: 0 }}>{text.heading}</h3>
      <p style={mutedStyle}>{text.intro}</p>
      <div role="radiogroup" aria-label={text.heading}>
        {props.presets.map((preset) => {
          const inputId = `template-preset-${preset.templateId}`;
          return (
            <div
              key={preset.templateId}
              style={{
                display: 'grid',
                gridTemplateColumns: 'auto 1fr auto',
                gap: 'var(--space-2)',
              }}
            >
              <input
                id={inputId}
                type="radio"
                name="template-preset"
                value={preset.templateId}
                checked={props.selected === preset.templateId}
                onChange={() => {
                  props.onSelect(preset.templateId);
                }}
              />
              <label htmlFor={inputId}>
                {templateName(preset, props.lang)}
                {preset.templateId === props.current ? `（${text.currentMark}）` : ''}
                <span style={mutedStyle}>
                  {' '}
                  · {preset.templateId} · v{String(preset.contractVersion)} ·{' '}
                  {preset.source === 'builtin' ? text.sourceBuiltin : text.sourceProject}
                </span>
              </label>
              {props.canReveal && preset.source === 'project' ? (
                <button
                  type="button"
                  style={buttonStyle}
                  onClick={() => {
                    props.onReveal(preset.templateId);
                  }}
                  data-testid={`template-reveal-${preset.templateId}`}
                >
                  {text.revealFolder}
                </button>
              ) : (
                <span />
              )}
            </div>
          );
        })}
      </div>
      {props.swap.status === 'failed' ? (
        <div role="alert" data-testid="template-swap-failure">
          <p style={{ ...mutedStyle, marginBottom: 0 }}>
            {swapFailureText(props.swap.errorKind, props.swap.reason)}
          </p>
          <DiagnosticList testId="template-swap-diagnostics" diagnostics={props.swap.diagnostics} />
        </div>
      ) : null}
      {props.swap.status === 'done' ? (
        <p role="status" data-testid="template-swap-done">
          {text.swapDone}
          {text.rebuildHint}
        </p>
      ) : null}
      <div>
        <button
          type="button"
          style={buttonStyle}
          disabled={swapping || props.selected === props.current}
          onClick={props.onSubmit}
          data-testid="template-swap-button"
        >
          {swapping ? text.swapping : text.swap}
        </button>
      </div>
      {builtins.length === 0 ? null : (
        <div data-testid="template-copy" style={stackStyle}>
          <h4 style={{ margin: 0 }}>{text.copyHeading}</h4>
          <p style={mutedStyle}>{text.copyIntro}</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 'var(--space-2)' }}>
            <label htmlFor="template-copy-from">{text.copyFrom}</label>
            <select
              id="template-copy-from"
              style={inputStyle}
              value={props.copyFrom}
              onChange={(event) => {
                props.onCopyFromChange(event.target.value);
              }}
            >
              {builtins.map((preset) => (
                <option key={preset.templateId} value={preset.templateId}>
                  {templateName(preset, props.lang)} · {preset.templateId}
                </option>
              ))}
            </select>
            <label htmlFor="template-copy-to">{text.copyTo}</label>
            <input
              id="template-copy-to"
              style={inputStyle}
              value={props.copyTo}
              placeholder={props.copyFrom === '' ? '' : `${props.copyFrom}-copy`}
              onChange={(event) => {
                props.onCopyToChange(event.target.value);
              }}
            />
          </div>
          <p style={mutedStyle}>{text.copyToHint}</p>
          {shadowsBuiltin ? (
            <p style={mutedStyle} data-testid="template-copy-shadow">
              {text.copyShadowHint}
            </p>
          ) : null}
          {props.copy.status === 'failed' ? (
            <div role="alert" data-testid="template-copy-failure">
              <p style={{ ...mutedStyle, marginBottom: 0 }}>
                {copyFailureText(props.copy.errorKind, props.copy.reason)}
              </p>
              <DiagnosticList
                testId="template-copy-diagnostics"
                diagnostics={props.copy.diagnostics}
              />
            </div>
          ) : null}
          {props.copy.status === 'done' ? (
            <p role="status" data-testid="template-copy-done">
              {interpolate(text.copyDone, { id: props.copy.templateId })}
            </p>
          ) : null}
          <div>
            <button
              type="button"
              style={buttonStyle}
              disabled={
                props.copy.status === 'copying' || props.copyFrom === '' || props.copyTo === ''
              }
              onClick={props.onCopy}
              data-testid="template-copy-button"
            >
              {props.copy.status === 'copying' ? text.copying : text.copy}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function DiagnosticList(props: {
  readonly testId: string;
  readonly diagnostics: readonly AppDiagnostic[];
}): ReactElement | null {
  if (props.diagnostics.length === 0) {
    return null;
  }
  return (
    <ul data-testid={props.testId}>
      {props.diagnostics.map((item, index) => (
        <li key={`${item.code}:${String(index)}`}>
          <code>{item.code}</code>
        </li>
      ))}
    </ul>
  );
}

/** 按 lang 挑 `name` 里的那条（精确匹配 → 前缀匹配 → 第一条）。 */
function templateName(preset: TemplateSummaryView, lang: string): string {
  const entries = Object.entries(preset.name);
  const exact = entries.find(([locale]) => locale === lang);
  if (exact !== undefined) {
    return exact[1] ?? preset.templateId;
  }
  const prefix = entries.find(([locale]) => locale.startsWith(`${lang}-`));
  return (prefix !== undefined ? prefix[1] : undefined) ?? entries[0]?.[1] ?? preset.templateId;
}

/** 换版失败的查表键：与发布面板同款 `kind` / `kind:reason` 两级。 */
function swapFailureText(errorKind: string, reason?: string): string {
  const failures = messages.templates.failures as Readonly<Record<string, string>>;
  if (errorKind === 'precondition' && reason !== undefined) {
    const keyed = failures[`precondition:${reason}`];
    if (keyed !== undefined) {
      return keyed;
    }
  }
  return (
    failures[errorKind] ?? interpolate(messages.templates.failuresFallback, { kind: errorKind })
  );
}

/** 复制失败同款查表；键集合独立，避免两种动作的 reason 文案串用。 */
function copyFailureText(errorKind: string, reason?: string): string {
  const failures = messages.templates.copyFailures as Readonly<Record<string, string>>;
  if (errorKind === 'precondition' && reason !== undefined) {
    const keyed = failures[`precondition:${reason}`];
    if (keyed !== undefined) {
      return keyed;
    }
  }
  return (
    failures[errorKind] ?? interpolate(messages.templates.copyFailuresFallback, { kind: errorKind })
  );
}
