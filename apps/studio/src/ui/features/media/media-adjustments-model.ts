/**
 * 照片无损 90° 旋转、归一化构图焦点几何变换与组照拖拽重排纯函数（ADR-0104 / D-305）。
 *
 * 组件文件仅导出 React 组件以符合 react-refresh 约束，一切坐标变换、键盘步进与
 * 拖拽排序算法统一在此集中维护并由单测覆盖。
 */
import { resolveAssetFocalPoint } from '../../data/mapping.js';
import type { AssetFocalPointView, AssetRotationView, SaveAssetPatch } from '../../data/types.js';

export type RotationAction = 'ccw' | 'cw' | 'reset';
export type DropInsertPosition = 'before' | 'after';

const CENTER_EPSILON = 0.0001;

/** 计算执行逆时针 90°、顺时针 90° 或复位 0° 后的规范旋转角度（0 | 90 | 180 | 270）。 */
export function nextRotationAngle(
  current: AssetRotationView | undefined,
  action: RotationAction,
): AssetRotationView {
  if (action === 'reset') {
    return 0;
  }
  const base = current === 90 || current === 180 || current === 270 ? current : 0;
  const delta = action === 'cw' ? 90 : 270;
  const next = (base + delta) % 360;
  return next === 90 || next === 180 || next === 270 ? next : 0;
}

/** 判断焦点是否处于默认中心（0.5, 0.5）。 */
export function isCenterFocalPoint(focalPoint?: AssetFocalPointView | null): boolean {
  if (focalPoint === undefined || focalPoint === null) {
    return true;
  }
  const resolved = resolveAssetFocalPoint(focalPoint);
  return Math.abs(resolved.x - 0.5) < CENTER_EPSILON && Math.abs(resolved.y - 0.5) < CENTER_EPSILON;
}

/**
 * 按顺时针角度差（0 | 90 | 180 | 270）对归一化构图焦点做几何共旋变换：
 * - +90° CW:  (x, y) -> (1 - y, x)
 * - -90° CCW (+270° CW): (x, y) -> (y, 1 - x)
 * - 180°:     (x, y) -> (1 - x, 1 - y)
 */
export function transformFocalPointByCwDelta(
  focalPoint: AssetFocalPointView,
  deltaCw: AssetRotationView,
): AssetFocalPointView {
  const { x, y } = resolveAssetFocalPoint(focalPoint);
  switch (deltaCw) {
    case 90:
      return resolveAssetFocalPoint({ x: 1 - y, y: x });
    case 180:
      return resolveAssetFocalPoint({ x: 1 - x, y: 1 - y });
    case 270:
      return resolveAssetFocalPoint({ x: y, y: 1 - x });
    case 0:
      return { x, y };
  }
}

/**
 * 构造旋转保存补丁：当存在自定义非居中 `focalPoint` 时在同一 `saveAsset` 补丁内
 * 同步做几何变换，确保旋转后主体焦点依然钉在同一物理特征上。
 */
export function buildRotationAssetPatch(
  currentRotation: AssetRotationView | undefined,
  targetRotation: AssetRotationView,
  currentFocalPoint?: AssetFocalPointView | null,
): SaveAssetPatch {
  const from =
    currentRotation === 90 || currentRotation === 180 || currentRotation === 270
      ? currentRotation
      : 0;
  const rawDelta = (((targetRotation - from) % 360) + 360) % 360;
  const deltaCw: AssetRotationView =
    rawDelta === 90 || rawDelta === 180 || rawDelta === 270 ? rawDelta : 0;

  if (
    deltaCw !== 0 &&
    currentFocalPoint !== undefined &&
    currentFocalPoint !== null &&
    !isCenterFocalPoint(currentFocalPoint)
  ) {
    return {
      rotation: targetRotation,
      focalPoint: transformFocalPointByCwDelta(currentFocalPoint, deltaCw),
    };
  }
  return { rotation: targetRotation };
}

/** 将鼠标/指针在完整比例画布内的屏幕坐标转换为归一化焦点坐标（0..1，最多 4 位小数）。 */
export function clientPointToFocalPoint(
  clientX: number,
  clientY: number,
  rect: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
): AssetFocalPointView | null {
  if (rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const rawX = (clientX - rect.left) / rect.width;
  const rawY = (clientY - rect.top) / rect.height;
  return resolveAssetFocalPoint({ x: rawX, y: rawY });
}

/**
 * 键盘方向键微调构图焦点：
 * - 普通方向键步进 `±5%`（`0.05`）
 * - `Shift + 方向键` 精细步进 `±1%`（`0.01`）
 * 非方向键返回 `null`。
 */
export function nudgeFocalPoint(
  current: AssetFocalPointView | null | undefined,
  key: string,
  shiftKey = false,
): AssetFocalPointView | null {
  const base = resolveAssetFocalPoint(current);
  const step = shiftKey ? 0.01 : 0.05;
  switch (key) {
    case 'ArrowLeft':
      return resolveAssetFocalPoint({ x: base.x - step, y: base.y });
    case 'ArrowRight':
      return resolveAssetFocalPoint({ x: base.x + step, y: base.y });
    case 'ArrowUp':
      return resolveAssetFocalPoint({ x: base.x, y: base.y - step });
    case 'ArrowDown':
      return resolveAssetFocalPoint({ x: base.x, y: base.y + step });
    default:
      return null;
  }
}

/** 格式化焦点百分比整数文案（如 `{ xPct: 50, yPct: 50, label: '50%, 50%' }`）。 */
export function formatFocalPercent(focalPoint?: AssetFocalPointView | null): {
  readonly xPct: number;
  readonly yPct: number;
  readonly cssX: string;
  readonly cssY: string;
  readonly label: string;
} {
  const resolved = resolveAssetFocalPoint(focalPoint);
  const xPct = Math.round(resolved.x * 100);
  const yPct = Math.round(resolved.y * 100);
  const cssXNum = Math.round(resolved.x * 10000) / 100;
  const cssYNum = Math.round(resolved.y * 10000) / 100;
  return {
    xPct,
    yPct,
    cssX: `${String(cssXNum)}%`,
    cssY: `${String(cssYNum)}%`,
    label: `${String(xPct)}%, ${String(yPct)}%`,
  };
}

/** 转为 CSS `object-position` 值（如 `'32.5% 28%'`）。 */
export function focalPointToObjectPosition(focalPoint?: AssetFocalPointView | null): string {
  const { cssX, cssY } = formatFocalPercent(focalPoint);
  return `${cssX} ${cssY}`;
}

/**
 * 组照成员拖拽放置重排：将 `draggedId` 移动到 `targetId` 的前侧（`before`）或后侧（`after`）。
 * 若 id 不合法或重排后顺序未发生任何变化，原样返回原数组引用，避免冗余保存请求。
 */
export function reorderMembersByDrop(
  members: readonly string[],
  draggedId: string,
  targetId: string,
  position: DropInsertPosition,
): readonly string[] {
  if (
    draggedId.length === 0 ||
    targetId.length === 0 ||
    draggedId === targetId ||
    !members.includes(draggedId) ||
    !members.includes(targetId)
  ) {
    return members;
  }
  const withoutDragged = members.filter((id) => id !== draggedId);
  const targetIndex = withoutDragged.indexOf(targetId);
  if (targetIndex < 0) {
    return members;
  }
  const insertAt = position === 'before' ? targetIndex : targetIndex + 1;
  const next = [...withoutDragged.slice(0, insertAt), draggedId, ...withoutDragged.slice(insertAt)];
  if (next.length === members.length && next.every((id, index) => id === members[index])) {
    return members;
  }
  return next;
}
