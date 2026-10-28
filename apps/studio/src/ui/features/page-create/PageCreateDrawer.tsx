/**
 * 新建页面向导的抽屉（Wave 12 S2，ADR-0056 / D-195）：三步（类型 → 标题与地址
 * → 位置与导航）的**受控展示层**——step / draft / errors / busy 全由容器传入，
 * 本组件不发请求、不持业务状态；回调只回传用户动作。
 *
 * 类型卡面只写用途与「建议包含哪些板块」：创建契约落 `modules: []`，板块由用户
 * 在搭建器里手动添加（任务书 §2.3 勘误口径），卡面不承诺自动生成。首页恒置灰
 * （项目初始化时生成）；已有详情预设时该卡置灰（I-09）。地址只写源语言，其余
 * 语言默认「未发布此页」。加入导航默认不勾（M05-R02）。
 *
 * 浮层不复用 ui-kit 的 `Drawer`：那个类的样式绑在 AppShell 诊断抽屉的网格列上
 * （`.psb-app-shell[data-drawer='open']` 才可见），壳外渲染永远不可见；本组件
 * 自带 dialog + 遮罩标记（ui-kit 本切片只允许动 nav-icon）。
 */
import type { ChangeEvent, ReactElement } from 'react';
import { AddressInput, FieldGroup, Steps } from '@psb/ui-kit';

import { interpolate, messages } from '../../app/messages.js';
import type { CreateFailureTarget, CreatePageKind, PageCreateDraft } from './page-create-model.js';
import type { AddressIssue } from './page-create-model.js';

/** 本地校验的即时结果（容器算好传入；null = 无错，'empty' = 还没填）。 */
export type AddressErrorView = AddressIssue | 'empty' | null;

export interface PageCreateDrawerProps {
  readonly open: boolean;
  readonly step: number;
  readonly draft: PageCreateDraft;
  readonly errors: Readonly<{
    readonly title: boolean;
    readonly address: AddressErrorView;
    readonly order: boolean;
    readonly prefix: boolean;
  }>;
  readonly busy: boolean;
  /** 服务端失败的提示位（detailPreset 时容器已把 step 拨回类型步）。 */
  readonly failureField: CreateFailureTarget | null;
  readonly detailPresetExists: boolean;
  /** 父页候选（含根，按层级缩进的深度由容器算好）。 */
  readonly parentOptions: readonly Readonly<{ id: string; label: string }>[];
  /** 所选父页在源语言的地址（I-07 提示用；undefined = 根或父页无地址）。 */
  readonly parentAddress: string | undefined;
  readonly sourceLocale: string;
  readonly callbacks: Readonly<{
    onKind: (kind: CreatePageKind) => void;
    onTitleChange: (title: string) => void;
    onAddressChange: (address: string) => void;
    onParentChange: (parentId: string | null) => void;
    onOrderChange: (text: string) => void;
    onNavigationChange: (inNavigation: boolean) => void;
    onNext: () => void;
    onBack: () => void;
    onCancel: () => void;
    onSubmit: () => void;
  }>;
}

const KIND_ORDER: readonly CreatePageKind[] = ['about', 'gallery', 'detail-preset', 'custom'];

/** 地址问题 → 文案（空 / 格式共用一条，保留字与占用各一条）。 */
function addressErrorTextOf(
  issue: AddressErrorView,
  text: typeof messages.pageCreate,
): string | undefined {
  if (issue === null) {
    return undefined;
  }
  if (issue === 'reserved') {
    return text.addressReserved;
  }
  if (issue === 'taken') {
    return text.addressTaken;
  }
  return text.addressInvalid;
}

export function PageCreateDrawer(props: PageCreateDrawerProps): ReactElement {
  const text = messages.pageCreate;
  const addressErrorText = addressErrorTextOf(props.errors.address, text);
  const nextDisabled =
    props.step === 0
      ? props.draft.kind === null
      : props.errors.title || props.errors.address !== null;
  const submitDisabled =
    props.busy ||
    props.errors.title ||
    props.errors.address !== null ||
    props.errors.order ||
    props.errors.prefix;

  if (!props.open) {
    return <></>;
  }

  return (
    <div className="psb-wizard-overlay" data-psb="page-create-overlay">
      <div
        aria-hidden="true"
        className="psb-wizard-backdrop"
        data-psb="page-create-backdrop"
        onClick={props.callbacks.onCancel}
      />
      <aside
        aria-label={text.heading}
        aria-modal="true"
        className="psb-wizard-drawer"
        data-psb="page-create-drawer"
        role="dialog"
      >
        <header className="psb-wizard-header">
          <h2 className="psb-wizard-title">{text.heading}</h2>
          <button
            aria-label={text.cancel}
            className="psb-button psb-button--ghost psb-button--sm"
            data-psb="page-create-close"
            onClick={props.callbacks.onCancel}
            type="button"
          >
            ×
          </button>
        </header>
        <div className="psb-wizard-body">
          <div className="psb-page-create" data-psb="page-create">
            <Steps
              current={props.step}
              items={[
                { label: text.stepKinds },
                { label: text.stepAddress },
                { label: text.stepPlace },
              ]}
            />
            {props.step === 0 ? (
              <fieldset className="psb-page-create-kinds">
                <legend>{text.kindsHeading}</legend>
                {/* 首页不可新建（ADR-0056 §2.2-1）：恒置灰并说明原因。 */}
                <div
                  aria-disabled="true"
                  className="psb-page-create-card is-disabled"
                  data-kind="home"
                  data-psb="page-create-kind"
                >
                  <strong>{messages.pages.kindLabels.home}</strong>
                  <span>{text.homeDisabled}</span>
                </div>
                {KIND_ORDER.map((kind) => {
                  const card = text.cards[kind];
                  const disabled = kind === 'detail-preset' && props.detailPresetExists;
                  return (
                    <button
                      aria-pressed={props.draft.kind === kind}
                      className={
                        props.draft.kind === kind
                          ? 'psb-page-create-card is-selected'
                          : 'psb-page-create-card'
                      }
                      data-kind={kind}
                      data-psb="page-create-kind"
                      disabled={disabled}
                      key={kind}
                      onClick={() => {
                        props.callbacks.onKind(kind);
                      }}
                      type="button"
                    >
                      <strong>{card.title}</strong>
                      <span>{card.description}</span>
                      <span className="psb-editor-muted">{card.modules}</span>
                      {disabled ? (
                        <span className="psb-form-error">{text.detailPresetExists}</span>
                      ) : null}
                    </button>
                  );
                })}
                <p className="psb-editor-muted">{text.modulesHint}</p>
                {props.failureField === 'detailPreset' ? (
                  <p className="psb-form-error" role="alert">
                    {text.detailPresetExists}
                  </p>
                ) : null}
              </fieldset>
            ) : null}
            {props.step === 1 ? (
              <div className="psb-page-create-address">
                <FieldGroup
                  {...(props.errors.title ? { error: text.titleInvalid } : {})}
                  hint={text.titleHint}
                  htmlFor="page-create-title"
                  label={text.titleLabel}
                >
                  <input
                    className="psb-input"
                    id="page-create-title"
                    value={props.draft.title}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      props.callbacks.onTitleChange(event.currentTarget.value);
                    }}
                  />
                </FieldGroup>
                {/* AddressInput 不收 id（Base UI 自己生成），label 用包裹式关联。 */}
                <div className="psb-builder-field">
                  <label className="psb-page-create-address-label">
                    {`${text.addressLabel}（${props.sourceLocale}）`}
                    <AddressInput
                      invalid={props.errors.address !== null}
                      onChange={props.callbacks.onAddressChange}
                      value={props.draft.address}
                    />
                  </label>
                  <p className="psb-editor-muted">{text.addressHint}</p>
                  {addressErrorText === undefined ? null : (
                    <p className="psb-form-error" role="alert">
                      {addressErrorText}
                    </p>
                  )}
                </div>
                {props.failureField === 'address' ? (
                  <p className="psb-form-error" role="alert">
                    {text.addressTaken}
                  </p>
                ) : null}
              </div>
            ) : null}
            {props.step === 2 ? (
              <div className="psb-page-create-place">
                <FieldGroup htmlFor="page-create-parent" label={text.parentLabel}>
                  <select
                    className="psb-input"
                    id="page-create-parent"
                    value={props.draft.parentId ?? ''}
                    onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                      props.callbacks.onParentChange(
                        event.currentTarget.value === '' ? null : event.currentTarget.value,
                      );
                    }}
                  >
                    {props.parentOptions.map((option) => (
                      <option key={option.id} value={option.id === 'root' ? '' : option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {props.failureField === 'parentId' ? (
                    <p className="psb-form-error" role="alert">
                      {text.parentInvalid}
                    </p>
                  ) : null}
                </FieldGroup>
                <FieldGroup
                  {...(props.errors.order ? { error: text.orderInvalid } : {})}
                  hint={text.orderHint}
                  htmlFor="page-create-order"
                  label={text.orderLabel}
                >
                  <input
                    className="psb-input"
                    id="page-create-order"
                    inputMode="numeric"
                    value={props.draft.orderText}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      props.callbacks.onOrderChange(event.currentTarget.value);
                    }}
                  />
                </FieldGroup>
                {props.errors.prefix ? (
                  <p className="psb-form-error" role="alert">
                    {interpolate(text.addressPrefixInvalid, { prefix: props.parentAddress ?? '' })}
                  </p>
                ) : null}
                <label className="psb-builder-check">
                  <input
                    checked={props.draft.inNavigation}
                    onChange={(event: ChangeEvent<HTMLInputElement>) => {
                      props.callbacks.onNavigationChange(event.currentTarget.checked);
                    }}
                    type="checkbox"
                  />
                  {text.navigationLabel}
                </label>
                <p className="psb-editor-muted">{text.navigationHint}</p>
              </div>
            ) : null}
            {props.failureField === 'banner' ? (
              <p className="psb-form-error" role="alert">
                {text.createFailed}
              </p>
            ) : null}
            {props.failureField === 'title' ? (
              <p className="psb-form-error" role="alert">
                {text.titleInvalid}
              </p>
            ) : null}
            {props.failureField === 'order' ? (
              <p className="psb-form-error" role="alert">
                {text.orderInvalid}
              </p>
            ) : null}
            <div className="psb-page-create-actions">
              {props.step > 0 ? (
                <button
                  className="psb-button psb-button--ghost"
                  onClick={props.callbacks.onBack}
                  type="button"
                >
                  {text.back}
                </button>
              ) : null}
              <button
                className="psb-button psb-button--ghost"
                onClick={props.callbacks.onCancel}
                type="button"
              >
                {text.cancel}
              </button>
              {props.step < 2 ? (
                <button
                  className="psb-button psb-button--secondary"
                  data-psb="page-create-next"
                  disabled={nextDisabled}
                  onClick={props.callbacks.onNext}
                  type="button"
                >
                  {text.next}
                </button>
              ) : (
                <button
                  className="psb-button psb-button--primary"
                  data-psb="page-create-submit"
                  disabled={submitDisabled}
                  onClick={props.callbacks.onSubmit}
                  type="button"
                >
                  {props.busy ? text.submitting : text.submit}
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
