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
