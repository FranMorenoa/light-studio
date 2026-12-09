import { useState, type ReactElement } from 'react';
import {
  HEADING_GROUP_IDS,
  HEADING_PRESET_IDS,
  type HeadingGroupId,
  type HeadingPresetId,
} from '@psb/core-schema';
import { SideDialog } from '@psb/ui-kit';

export interface HeadingGroupMeta {
  readonly id: HeadingGroupId;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly count: number;
}

export interface HeadingPresetMeta {
  readonly id: HeadingPresetId;
  readonly nameZh: string;
  readonly nameEn: string;
  readonly group: HeadingGroupId;
  readonly thumb: string;
}

export const HEADING_GROUPS: readonly HeadingGroupMeta[] = [
  { id: 'minimal', nameZh: '极简轻量', nameEn: 'Minimal', count: 6 },
  { id: 'editorial', nameZh: '标准编辑', nameEn: 'Editorial', count: 11 },
  { id: 'poster', nameZh: '强张力海报', nameEn: 'Poster', count: 12 },
  { id: 'catalog', nameZh: '编目展签', nameEn: 'Catalog', count: 3 },
];

export const HEADING_PRESETS: readonly HeadingPresetMeta[] = [
  // Group 1: 极简轻量 (6)
  {
    id: 'light-subtitle-clean',
    nameZh: '轻量小标题',
    nameEn: 'Clean Subtitle',
    group: 'minimal',
    thumb: 'sub-clean',
  },
  {
    id: 'light-section-tag',
    nameZh: '短线隔断签',
    nameEn: 'Section Tag',
    group: 'minimal',
    thumb: 'sec-tag',
  },
  {
    id: 'light-micro-footnote',
    nameZh: '等宽微注脚',
    nameEn: 'Micro Footnote',
    group: 'minimal',
    thumb: 'micro-foot',
  },
  {
    id: 'lockup-minimal-stair',
    nameZh: '极简阶梯',
    nameEn: 'Minimal Stair',
    group: 'minimal',
    thumb: 'stair',
  },
  {
    id: 'lockup-capsule-horizon',
    nameZh: '胶囊地平线',
    nameEn: 'Capsule Horizon',
    group: 'minimal',
    thumb: 'capsule',
  },
  {
    id: 'lockup-baseline',
    nameZh: '基线横齐',
    nameEn: 'Baseline',
    group: 'minimal',
    thumb: 'baseline',
  },

  // Group 2: 标准编辑 (11)
  {
    id: 'lockup-editorial',
    nameZh: '编辑部标准头',
    nameEn: 'Editorial Standard',
    group: 'editorial',
    thumb: 'editorial',
  },
  {
    id: 'lockup-stagger',
    nameZh: '错落双行',
    nameEn: 'Staggered',
    group: 'editorial',
    thumb: 'stagger',
  },
  {
    id: 'lockup-split',
    nameZh: '左右双栏对望',
    nameEn: 'Split Columns',
    group: 'editorial',
    thumb: 'split',
  },
  {
    id: 'lockup-watermark',
    nameZh: '水印衬底',
    nameEn: 'Watermark',
    group: 'editorial',
    thumb: 'watermark',
  },
  {
    id: 'lockup-index-rail',
    nameZh: '左侧索引轨',
    nameEn: 'Index Rail',
    group: 'editorial',
    thumb: 'index-rail',
  },
  {
    id: 'lockup-monograph-folio',
    nameZh: '专著扉页',
    nameEn: 'Monograph Folio',
    group: 'editorial',
    thumb: 'monograph',
  },
  {
    id: 'lockup-catalog-band',
    nameZh: '编目横带',
    nameEn: 'Catalog Band',
    group: 'editorial',
    thumb: 'band',
  },
  {
    id: 'lockup-gallery-plinth',
    nameZh: '展台基座',
    nameEn: 'Gallery Plinth',
    group: 'editorial',
    thumb: 'plinth',
  },
  {
    id: 'lockup-cinema-credit',
    nameZh: '影展片头铭',
    nameEn: 'Cinema Credit',
    group: 'editorial',
    thumb: 'cinema',
  },
  {
    id: 'lockup-asymmetric-folio',
    nameZh: '非对称对开',
    nameEn: 'Asymmetric Folio',
    group: 'editorial',
    thumb: 'asym',
  },
  {
    id: 'lockup-editorial-mast',
    nameZh: '刊头中轴',
    nameEn: 'Editorial Mast',
    group: 'editorial',
    thumb: 'mast',
  },

  // Group 3: 强张力海报 (12)
  {
    id: 'lockup-duotone-stroke',
    nameZh: '双色描边字',
    nameEn: 'Duotone Stroke',
    group: 'poster',
    thumb: 'stroke',
  },
  {
    id: 'lockup-superscript-index',
    nameZh: '上标序号海报',
    nameEn: 'Superscript Index',
    group: 'poster',
    thumb: 'super',
  },
  {
    id: 'lockup-diagonal-balance',
    nameZh: '对角张力',
    nameEn: 'Diagonal Balance',
    group: 'poster',
    thumb: 'diag',
  },
  {
    id: 'lockup-band-backdrop',
    nameZh: '色带衬背',
    nameEn: 'Band Backdrop',
    group: 'poster',
    thumb: 'backdrop',
  },
  {
    id: 'lockup-giant-scale-clash',
    nameZh: '6:1 巨字反差',
    nameEn: 'Giant Scale Clash',
    group: 'poster',
    thumb: 'giant',
  },
  {
    id: 'lockup-kinetic-cascade',
    nameZh: '阶梯瀑布字',
    nameEn: 'Kinetic Cascade',
    group: 'poster',
    thumb: 'cascade',
  },
  {
    id: 'lockup-right-flush-monograph',
    nameZh: '右齐专著',
    nameEn: 'Right-Flush Monograph',
    group: 'poster',
    thumb: 'right-flush',
  },
  {
    id: 'lockup-crosshair-folio',
    nameZh: '十字四象限',
    nameEn: 'Crosshair Folio',
    group: 'poster',
    thumb: 'crosshair',
  },
  {
    id: 'lockup-inverted-slab',
    nameZh: '反色展牌',
    nameEn: 'Inverted Slab',
    group: 'poster',
    thumb: 'inverted',
  },
  {
    id: 'lockup-split-folio-serif',
    nameZh: '衬线分栏大字',
    nameEn: 'Split Folio Serif',
    group: 'poster',
    thumb: 'split-serif',
  },
  {
    id: 'lockup-floating-index-tag',
    nameZh: '悬浮索引标牌',
    nameEn: 'Floating Index Tag',
    group: 'poster',
    thumb: 'float-tag',
  },
  {
    id: 'lockup-kunsthalle-poster',
    nameZh: '美术馆海报',
    nameEn: 'Kunsthalle Poster',
    group: 'poster',
    thumb: 'kunsthalle',
  },

  // Group 4: 编目展签 (3)
  {
    id: 'lockup-ledger-sheet',
    nameZh: '账本横线表',
    nameEn: 'Ledger Sheet',
    group: 'catalog',
    thumb: 'ledger',
  },
  {
    id: 'lockup-bookplate-hanging',
    nameZh: '藏书票垂签',
    nameEn: 'Bookplate Hanging',
    group: 'catalog',
    thumb: 'bookplate',
  },
  {
    id: 'lockup-widescreen-split',
    nameZh: '宽银幕双栏签',
    nameEn: 'Widescreen Split',
    group: 'catalog',
    thumb: 'widescreen',
  },
];

const PRESET_BY_ID: ReadonlyMap<string, HeadingPresetMeta> = new Map(
  HEADING_PRESETS.map((preset) => [preset.id, preset] as const),
);

const INK = 'var(--psb-text)';
const MUTED = 'var(--psb-text-subtle)';
const GOLD = 'var(--psb-accent)';
const LINE = 'var(--psb-line-strong)';

function renderThumbGeometry(thumb: string): ReactElement {
  switch (thumb) {
    case 'sub-clean':
      return (
        <>
          <rect x="8" y="18" width="44" height="5" rx="1" fill={INK} />
          <rect x="8" y="27" width="68" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'sec-tag':
      return (
        <>
          <line x1="8" y1="22" x2="24" y2="22" stroke={GOLD} strokeWidth="1.5" />
          <rect x="29" y="19" width="42" height="5" rx="1" fill={INK} />
        </>
      );
    case 'micro-foot':
      return (
        <>
          <rect x="8" y="20" width="20" height="4" rx="1" fill={GOLD} />
          <rect x="34" y="20" width="54" height="4" rx="1" fill={MUTED} />
        </>
      );
    case 'stair':
      return (
        <>
          <rect x="8" y="11" width="22" height="3" rx="1" fill={GOLD} />
          <rect x="16" y="18" width="44" height="6" rx="1" fill={INK} />
          <rect x="28" y="28" width="50" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'capsule':
      return (
        <>
          <rect
            x="8"
            y="13"
            width="28"
            height="9"
            rx="4.5"
            fill="none"
            stroke={GOLD}
            strokeWidth="1"
          />
          <line x1="40" y1="17.5" x2="96" y2="17.5" stroke={LINE} strokeWidth="1" />
          <rect x="8" y="27" width="54" height="6" rx="1" fill={INK} />
        </>
      );
    case 'baseline':
      return (
        <>
          <rect x="8" y="16" width="42" height="9" rx="1" fill={INK} />
          <rect x="56" y="20" width="40" height="4" rx="1" fill={MUTED} />
          <line x1="8" y1="30" x2="96" y2="30" stroke={LINE} strokeWidth="1" />
        </>
      );
    case 'stagger':
      return (
        <>
          <rect x="8" y="10" width="40" height="6" rx="1" fill={INK} />
          <rect x="30" y="20" width="54" height="6" rx="1" fill={GOLD} />
          <rect x="30" y="30" width="42" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'split':
      return (
        <>
          <rect x="8" y="14" width="38" height="9" rx="1" fill={INK} />
          <line x1="52" y1="12" x2="52" y2="34" stroke={LINE} strokeWidth="1" />
          <rect x="58" y="14" width="38" height="3" rx="1" fill={GOLD} />
          <rect x="58" y="21" width="34" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'watermark':
      return (
        <>
          <rect x="16" y="8" width="72" height="24" rx="2" fill="rgba(221,194,142,0.12)" />
          <rect x="10" y="17" width="54" height="8" rx="1" fill={INK} />
          <rect x="10" y="28" width="36" height="3" rx="1" fill={GOLD} />
        </>
      );
    case 'index-rail':
      return (
        <>
          <line x1="18" y1="8" x2="18" y2="36" stroke={GOLD} strokeWidth="1.5" />
          <rect x="8" y="12" width="6" height="6" rx="1" fill={GOLD} />
          <rect x="24" y="13" width="52" height="7" rx="1" fill={INK} />
          <rect x="24" y="24" width="64" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'monograph':
      return (
        <>
          <rect x="28" y="10" width="48" height="3" rx="1" fill={GOLD} />
          <rect x="18" y="17" width="68" height="8" rx="1" fill={INK} />
          <line x1="34" y1="29" x2="70" y2="29" stroke={LINE} strokeWidth="1" />
        </>
      );
    case 'band':
      return (
        <>
          <rect
            x="6"
            y="12"
            width="92"
            height="20"
            rx="1"
            fill="rgba(255,255,255,0.06)"
            stroke={LINE}
          />
          <rect x="12" y="17" width="46" height="6" rx="1" fill={INK} />
          <rect x="68" y="19" width="24" height="4" rx="1" fill={GOLD} />
        </>
      );
    case 'plinth':
      return (
        <>
          <rect x="10" y="11" width="48" height="7" rx="1" fill={INK} />
          <line x1="8" y1="24" x2="96" y2="24" stroke={GOLD} strokeWidth="1.5" />
          <rect x="10" y="28" width="36" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'cinema':
      return (
        <>
          <rect x="24" y="11" width="56" height="3" rx="1" fill={MUTED} />
          <rect x="14" y="18" width="76" height="7" rx="1" fill={INK} />
          <rect x="34" y="29" width="36" height="3" rx="1" fill={GOLD} />
        </>
      );
    case 'asym':
      return (
        <>
          <rect x="8" y="11" width="46" height="8" rx="1" fill={INK} />
          <rect x="54" y="24" width="42" height="6" rx="1" fill={GOLD} />
        </>
      );
    case 'mast':
      return (
        <>
          <line x1="8" y1="10" x2="96" y2="10" stroke={LINE} />
          <rect x="22" y="15" width="60" height="8" rx="1" fill={INK} />
          <line x1="8" y1="28" x2="96" y2="28" stroke={LINE} />
          <rect x="38" y="31" width="28" height="3" rx="1" fill={GOLD} />
        </>
      );
    case 'stroke':
      return (
        <>
          <rect x="8" y="11" width="50" height="10" rx="1" fill={INK} />
          <rect
            x="22"
            y="24"
            width="60"
            height="10"
            rx="1"
            fill="none"
            stroke={GOLD}
            strokeWidth="1.4"
          />
        </>
      );
    case 'super':
      return (
        <>
          <rect x="8" y="10" width="12" height="7" rx="1" fill={GOLD} />
          <rect x="23" y="14" width="66" height="13" rx="1" fill={INK} />
          <rect x="23" y="30" width="42" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'diag':
      return (
        <>
          <rect x="8" y="9" width="44" height="9" rx="1" fill={INK} />
          <rect x="52" y="24" width="44" height="9" rx="1" fill={GOLD} />
        </>
      );
    case 'backdrop':
      return (
        <>
          <rect x="6" y="16" width="92" height="14" rx="1" fill="rgba(221,194,142,0.22)" />
          <rect x="14" y="12" width="62" height="12" rx="1" fill={INK} />
        </>
      );
    case 'giant':
      return (
        <>
          <rect x="8" y="7" width="84" height="18" rx="1" fill={INK} />
          <rect x="8" y="29" width="28" height="4" rx="1" fill={GOLD} />
        </>
      );
    case 'cascade':
      return (
        <>
          <rect x="8" y="8" width="36" height="6" rx="1" fill={INK} />
          <rect x="22" y="17" width="44" height="6" rx="1" fill={INK} />
          <rect x="38" y="26" width="50" height="6" rx="1" fill={GOLD} />
        </>
      );
    case 'right-flush':
      return (
        <>
          <rect x="44" y="10" width="52" height="4" rx="1" fill={GOLD} />
          <rect x="24" y="17" width="72" height="9" rx="1" fill={INK} />
          <rect x="52" y="30" width="44" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'crosshair':
      return (
        <>
          <line x1="52" y1="6" x2="52" y2="38" stroke={LINE} />
          <line x1="6" y1="22" x2="98" y2="22" stroke={LINE} />
          <rect x="12" y="11" width="32" height="6" rx="1" fill={INK} />
          <rect x="58" y="26" width="32" height="6" rx="1" fill={GOLD} />
        </>
      );
    case 'inverted':
      return (
        <>
          <rect x="6" y="8" width="92" height="28" rx="2" fill={GOLD} />
          <rect x="14" y="15" width="54" height="8" rx="1" fill="#14120e" />
          <rect x="14" y="26" width="32" height="3" rx="1" fill="rgba(20,18,14,0.65)" />
        </>
      );
    case 'split-serif':
      return (
        <>
          <rect x="8" y="10" width="42" height="14" rx="1" fill={INK} />
          <rect x="56" y="12" width="40" height="4" rx="1" fill={GOLD} />
          <rect x="56" y="20" width="34" height="4" rx="1" fill={MUTED} />
        </>
      );
    case 'float-tag':
      return (
        <>
          <rect x="68" y="8" width="28" height="9" rx="1" fill={GOLD} />
          <rect x="8" y="18" width="66" height="10" rx="1" fill={INK} />
          <rect x="8" y="31" width="40" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'kunsthalle':
      return (
        <>
          <rect x="8" y="7" width="24" height="3" rx="1" fill={GOLD} />
          <rect x="8" y="13" width="88" height="14" rx="1" fill={INK} />
          <line x1="8" y1="32" x2="96" y2="32" stroke={LINE} />
        </>
      );
    case 'ledger':
      return (
        <>
          <line x1="8" y1="10" x2="96" y2="10" stroke={LINE} />
          <rect x="8" y="13" width="46" height="6" rx="1" fill={INK} />
          <line x1="8" y1="23" x2="96" y2="23" stroke={LINE} />
          <rect x="8" y="26" width="26" height="4" rx="1" fill={GOLD} />
          <rect x="62" y="26" width="34" height="4" rx="1" fill={MUTED} />
          <line x1="8" y1="34" x2="96" y2="34" stroke={LINE} />
        </>
      );
    case 'bookplate':
      return (
        <>
          <rect
            x="26"
            y="6"
            width="52"
            height="30"
            rx="1"
            fill="none"
            stroke={GOLD}
            strokeWidth="1.2"
          />
          <rect x="34" y="14" width="36" height="6" rx="1" fill={INK} />
          <rect x="38" y="24" width="28" height="3" rx="1" fill={MUTED} />
        </>
      );
    case 'widescreen':
      return (
        <>
          <rect x="8" y="14" width="24" height="4" rx="1" fill={GOLD} />
          <rect x="36" y="13" width="42" height="8" rx="1" fill={INK} />
          <rect x="82" y="15" width="14" height="4" rx="1" fill={MUTED} />
          <line x1="8" y1="28" x2="96" y2="28" stroke={LINE} />
        </>
      );
    case 'editorial':
    default:
      return (
        <>
          <rect x="8" y="10" width="16" height="3" rx="1" fill={GOLD} />
          <rect x="8" y="17" width="52" height="7" rx="1" fill={INK} />
          <rect x="8" y="28" width="70" height="3" rx="1" fill={MUTED} />
        </>
      );
  }
}

export function renderHeadingThumbnailSvg(presetIdOrThumb: string): ReactElement {
  const preset = PRESET_BY_ID.get(presetIdOrThumb);
  const thumb = preset?.thumb ?? presetIdOrThumb;
  return (
    <svg viewBox="0 0 104 44" width="104" height="44" fill="none" aria-hidden="true">
      {renderThumbGeometry(thumb)}
    </svg>
  );
}

export function headingPresetName(id: string, locale: string): string {
  const preset = PRESET_BY_ID.get(id);
  if (preset === undefined) return id;
  return locale.startsWith('en') ? preset.nameEn : preset.nameZh;
}

export function HeaderPresetPicker(props: {
  readonly id?: string;
  readonly value: string | undefined;
  readonly allowedValues?: readonly string[];
  readonly locale: string;
  readonly label?: string;
  readonly onChange: (presetId: string) => void;
}): ReactElement {
  const isEn = props.locale.startsWith('en');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<HeadingGroupId | 'all'>('all');

  const allowedSet =
    props.allowedValues && props.allowedValues.length > 0 ? new Set(props.allowedValues) : null;
  const availablePresets = HEADING_PRESETS.filter(
    (preset) => allowedSet === null || allowedSet.has(preset.id),
  );
  const currentId =
    props.value && PRESET_BY_ID.has(props.value) ? props.value : HEADING_PRESET_IDS[6];
  const currentMeta = PRESET_BY_ID.get(currentId);
  const currentGroupMeta = HEADING_GROUPS.find((g) => g.id === currentMeta?.group);

  const visiblePresets =
    activeGroup === 'all'
      ? availablePresets
      : availablePresets.filter((preset) => preset.group === activeGroup);

  return (
    <div className="psb-bi-heading-picker" data-psb="header-preset-picker">
      <div className="psb-bi-heading-preview-card">
        <div className="psb-bi-heading-thumb-box">{renderHeadingThumbnailSvg(currentId)}</div>
        <div className="psb-bi-heading-preview-meta">
          <strong className="psb-bi-heading-preview-name">
            {headingPresetName(currentId, props.locale)}
          </strong>
          {currentGroupMeta ? (
            <span className="psb-bi-heading-preview-group">
              {isEn ? currentGroupMeta.nameEn : currentGroupMeta.nameZh}
            </span>
          ) : null}
        </div>
        <button
          id={props.id}
          type="button"
          className="psb-button psb-button--sm"
          data-psb="header-preset-open"
          onClick={() => setDialogOpen(true)}
        >
          {isEn ? 'Choose preset' : '选择样式'}
        </button>
      </div>

      <SideDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={props.label ?? (isEn ? 'Choose header preset (32)' : '选择章头排版样式（32 套）')}
        closeLabel={isEn ? 'Close' : '关闭'}
        className="psb-bi-heading-dialog"
        dataPsb="header-preset-dialog"
        footer={
          <button
            type="button"
            className="psb-button psb-button--primary psb-button--sm"
            onClick={() => setDialogOpen(false)}
          >
            {isEn ? 'Done' : '完成'}
          </button>
        }
      >
        <div
          className="psb-bi-heading-group-tabs"
          role="tablist"
          aria-label={isEn ? 'Preset groups' : '章头分组'}
        >
          <button
            type="button"
            role="tab"
            className="psb-button psb-button--sm"
            aria-selected={activeGroup === 'all'}
            data-psb="header-group-all"
            onClick={() => setActiveGroup('all')}
          >
            {isEn ? `All (${availablePresets.length})` : `全部 (${availablePresets.length})`}
          </button>
          {HEADING_GROUP_IDS.map((groupId) => {
            const meta = HEADING_GROUPS.find((g) => g.id === groupId)!;
            const count = availablePresets.filter((p) => p.group === groupId).length;
            return (
              <button
                key={groupId}
                type="button"
                role="tab"
                className="psb-button psb-button--sm"
                aria-selected={activeGroup === groupId}
                data-psb={`header-group-${groupId}`}
                onClick={() => setActiveGroup(groupId)}
              >
                {isEn ? `${meta.nameEn} (${count})` : `${meta.nameZh} (${count})`}
              </button>
            );
          })}
        </div>
        <div className="psb-bi-heading-grid" data-psb="header-preset-grid">
          {visiblePresets.map((preset) => {
            const selected = preset.id === currentId;
            return (
              <button
                key={preset.id}
                type="button"
                className="psb-bi-heading-card"
                aria-pressed={selected}
                data-psb={`header-preset-option-${preset.id}`}
                onClick={() => {
                  props.onChange(preset.id);
                  setDialogOpen(false);
                }}
              >
                <div className="psb-bi-heading-thumb-box">
                  {renderHeadingThumbnailSvg(preset.id)}
                </div>
                <span className="psb-bi-heading-card-name">
                  {isEn ? preset.nameEn : preset.nameZh}
                </span>
              </button>
            );
          })}
        </div>
      </SideDialog>
    </div>
  );
}
