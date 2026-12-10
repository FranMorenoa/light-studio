/**
 * U3 轻量矢量图标（单色 currentColor 线条，零外部图标包依赖）。
 */
import type { ReactElement } from 'react';

interface IconProps {
  readonly size?: number;
  readonly className?: string;
}

function SvgIcon(props: {
  readonly size?: number;
  readonly className?: string;
  readonly children: ReactElement | readonly ReactElement[];
}): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      aria-hidden="true"
      className={props.className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.65}
      viewBox="0 0 24 24"
      width={size}
    >
      {props.children}
    </svg>
  );
}

export function IconSearch(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </SvgIcon>
  );
}

export function IconGrid(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <rect height="7" rx="1.5" width="7" x="3" y="3" />
      <rect height="7" rx="1.5" width="7" x="14" y="3" />
      <rect height="7" rx="1.5" width="7" x="3" y="14" />
      <rect height="7" rx="1.5" width="7" x="14" y="14" />
    </SvgIcon>
  );
}

export function IconList(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </SvgIcon>
  );
}

export function IconPanelRight(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <rect height="18" rx="2" width="18" x="3" y="3" />
      <path d="M15 3v18" />
    </SvgIcon>
  );
}

export function IconZoomIn(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5M11 8v6M8 11h6" />
    </SvgIcon>
  );
}

export function IconFolder(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    </SvgIcon>
  );
}

export function IconUpload(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M12 16V4m0 0-4 4m4-4 4 4" />
      <path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </SvgIcon>
  );
}

export function IconPlus(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M12 5v14M5 12h14" />
    </SvgIcon>
  );
}

export function IconCheck(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="m5 12 4.5 4.5L19 7" />
    </SvgIcon>
  );
}

export function IconChevronRight(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="m9 6 6 6-6 6" />
    </SvgIcon>
  );
}

export function IconChevronDown(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="m6 9 6 6 6-6" />
    </SvgIcon>
  );
}

export function IconArrowLeft(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M19 12H5m0 0 6-6m-6 6 6 6" />
    </SvgIcon>
  );
}

export function IconTrash(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" />
    </SvgIcon>
  );
}

export function IconCamera(props: IconProps): ReactElement {
  return (
    <SvgIcon {...props}>
      <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z" />
      <circle cx="12" cy="12.5" r="3.5" />
    </SvgIcon>
  );
}

export function IconSeriesStack(props: IconProps): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      aria-hidden="true"
      className={props.className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeWidth={1.4}
      viewBox="0 0 16 16"
      width={size}
    >
      <rect height="8.5" rx="1" width="9.5" x="4" y="4.5" />
      <path d="M2.5 10.5V3a1 1 0 0 1 1-1h7.5" />
    </svg>
  );
}

export function IconSwapPhoto(props: IconProps): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      aria-hidden="true"
      className={props.className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeWidth={1.4}
      viewBox="0 0 16 16"
      width={size}
    >
      <rect height="10" rx="1.5" width="12" x="2" y="3" />
      <circle cx="5.5" cy="6.5" r="1" />
      <path d="m3 12 3.5-3.5 2.5 2.5 2-2 2 3" />
    </svg>
  );
}

export function IconFullscreen(props: IconProps): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      aria-hidden="true"
      className={props.className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeWidth={1.5}
      viewBox="0 0 16 16"
      width={size}
    >
      <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" />
    </svg>
  );
}

export function IconUndoArrow(props: IconProps): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      aria-hidden="true"
      className={props.className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeWidth={1.5}
      viewBox="0 0 16 16"
      width={size}
    >
      <path d="M3.5 6.5H10a3.5 3.5 0 1 1 0 7H7" />
      <path d="M6 4 3.5 6.5 6 9" />
    </svg>
  );
}

export function IconPencil(props: IconProps): ReactElement {
  const size = props.size ?? 16;
  return (
    <svg
      aria-hidden="true"
      className={props.className}
      fill="none"
      height={size}
      stroke="currentColor"
      strokeWidth={1.4}
      viewBox="0 0 16 16"
      width={size}
    >
      <path d="M11.5 2.5 13.5 4.5 5.5 12.5H3.5v-2l8-8Z" />
    </svg>
  );
}
