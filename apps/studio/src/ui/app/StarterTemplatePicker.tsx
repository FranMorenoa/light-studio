/**
 * 七套官方起步搭配选择器（与桌面端 launcher.html 保持完全一致的结构与编号）。
 * 纯 CSS 微缩示意图渲染，零外链、零内联脚本，严守严格 CSP。
 */
import type { ReactElement } from 'react';

import { messages } from './messages.js';
import { STARTER_TEMPLATE_IDS, type StarterTemplateId } from './onboarding-helpers.js';

export interface StarterTemplatePickerProps {
  readonly value: StarterTemplateId;
  readonly onChange: (next: StarterTemplateId) => void;
  readonly disabled?: boolean;
  readonly groupId?: string;
}

function renderTemplateArt(id: StarterTemplateId): ReactElement {
  switch (id) {
    case 'photography-portfolio':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--portfolio">
          <div className="psb-art-bar" />
          <div className="psb-art-hero" />
          <div className="psb-art-cols">
            <span className="psb-art-tile" />
            <span className="psb-art-tile" />
          </div>
        </div>
      );
    case 'swiss-editorial-portfolio':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--swiss">
          <div className="psb-art-sw-rule" />
          <div className="psb-art-sw-cols">
            <span className="psb-art-sw-frame" />
            <span className="psb-art-sw-col">
              <i />
              <i />
            </span>
          </div>
        </div>
      );
    case 'soft-minimal-gallery':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--minimal">
          <div className="psb-art-sm-hero" />
          <div className="psb-art-sm-pair">
            <span />
            <span />
          </div>
        </div>
      );
    case 'darkroom-narrative':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--darkroom">
          <div className="psb-art-dr-screen" />
          <div className="psb-art-dr-strip">
            <span />
            <span />
            <span />
          </div>
        </div>
      );
    case 'swiss-exhibition-chronicle':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--chronicle">
          <div className="psb-art-ch-fold">
            <span />
            <span />
          </div>
          <div className="psb-art-ch-spine" />
        </div>
      );
    case 'soft-minimal-monograph':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--monograph">
          <div className="psb-art-mo-stage" />
          <div className="psb-art-mo-spread">
            <span />
            <span />
          </div>
        </div>
      );
    case 'blank':
      return (
        <div aria-hidden="true" className="psb-starter-art psb-starter-art--blank">
          <div className="psb-art-blank-box">+</div>
        </div>
      );
  }
}

export function StarterTemplatePicker(props: StarterTemplatePickerProps): ReactElement {
  const text = messages.auth;

  return (
    <div
      aria-label={text.starterTemplateLabel}
      className="psb-starter-grid"
      data-psb={props.groupId ?? 'starter-template-picker'}
      role="group"
    >
      {STARTER_TEMPLATE_IDS.map((id) => {
        const option = text.starterOptions[id];
        const selected = props.value === id;
        return (
          <button
            aria-pressed={selected}
            className="psb-starter-card"
            data-psb={`starter-card-${id}`}
            data-template={id}
            disabled={props.disabled}
            key={id}
            onClick={() => {
              props.onChange(id);
            }}
            type="button"
          >
            {renderTemplateArt(id)}
            <div className="psb-starter-meta">
              <div className="psb-starter-meta__row">
                <strong className="psb-starter-meta__name">{option.name}</strong>
                {id === 'photography-portfolio' ? (
                  <span className="psb-starter-badge">{text.starterDefaultBadge}</span>
                ) : null}
              </div>
              <p className="psb-starter-meta__desc">{option.desc}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
