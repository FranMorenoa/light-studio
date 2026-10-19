/**
 * 设置页的「版式」卡片（Wave 5 S4）：列出预设、当前值、兼容性提示；换版成功后
 * 提示「需要重新构建」，**不自动构建**（studio-http.md §3 /api/template 行）。
 *
 * 两层结构与 PublishPanel 同款：容器持 client 副作用（挂载拉清单、选择后提交），
 * `TemplateSwapCardView` 纯展示（props 全给），单测 renderToStaticMarkup 驱动
 * 「选择与提示」的三个局面：就绪可选、不兼容拒绝、换版成功的重建提示。
 *
 * 兼容性提示只列诊断 code（+ 关键参数），不拼句子——文案归 i18n 的诊断目录，
 * 右栏诊断面板才是完整翻译点（红线 3）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { interpolate, messages } from '../../app/messages.js';
import { buttonStyle, mutedStyle, stackStyle } from '../../app/styles.js';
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

  const reload = useCallback((): void => {
    void client.templates().then((result) => {
      if (!result.ok) {
        setLoadFailed(result.errorKind);
        return;
      }
      setPresets(result.value.presets);
      setCurrent(result.value.current);
      setSelected(result.value.current);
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
        setSwap({
          status: 'failed',
          errorKind: result.errorKind,
          ...(result.precondition === undefined ? {} : { reason: result.precondition.reason }),
          diagnostics: result.diagnostics ?? [],
        });
        return;
      }
      setSwap({ status: 'done' });
      setCurrent(result.value.preset);
      setSelected(result.value.preset);
    });
  }, [current, selected]);

  return (
    <TemplateSwapCardView
      presets={presets}
      current={current}
      selected={selected}
      lang={props.lang}
      loadFailed={loadFailed}
      swap={swap}
      onSelect={setSelected}
      onSubmit={submit}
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

export interface TemplateSwapCardViewProps {
  readonly presets: readonly TemplateSummaryView[] | null;
  readonly current: string;
  readonly selected: string;
  readonly lang: string;
  readonly loadFailed: string | null;
  readonly swap: SwapState;
  readonly onSelect: (templateId: string) => void;
  readonly onSubmit: () => void;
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
  return (
    <section aria-label={text.heading} style={stackStyle}>
      <h3 style={{ margin: 0 }}>{text.heading}</h3>
      <p style={mutedStyle}>{text.intro}</p>
      <div role="radiogroup" aria-label={text.heading}>
        {props.presets.map((preset) => (
          <label
            key={preset.templateId}
            style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: 'var(--space-2)' }}
          >
            <input
              type="radio"
              name="template-preset"
              value={preset.templateId}
              checked={props.selected === preset.templateId}
              onChange={() => {
                props.onSelect(preset.templateId);
              }}
            />
            <span>
              {templateName(preset, props.lang)}
              {preset.templateId === props.current ? `（${text.currentMark}）` : ''}
              <span style={mutedStyle}>
                {' '}
                · {preset.templateId} · v{String(preset.contractVersion)}
              </span>
            </span>
          </label>
        ))}
      </div>
      {props.swap.status === 'failed' ? (
        <div role="alert" data-testid="template-swap-failure">
          <p style={{ ...mutedStyle, marginBottom: 0 }}>
            {swapFailureText(props.swap.errorKind, props.swap.reason)}
          </p>
          {props.swap.diagnostics.length > 0 ? (
            <ul data-testid="template-swap-diagnostics">
              {props.swap.diagnostics.map((item, index) => (
                <li key={`${item.code}:${String(index)}`}>
                  <code>{item.code}</code>
                </li>
              ))}
            </ul>
          ) : null}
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
    </section>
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
