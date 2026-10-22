/**
 * 预览产物的会话级「可能过期」标记。
 *
 * 保存内容或换模板都不会自动重建（B1 口径）；标记一个时间点，之后任何
 * `builtAt` 早于它的产物都算过期。重建出更新产物后比较自然为 false，
 * 不需要把构建事件接到每个页面。
 */
const STALE_KEY = 'psb.preview.staleSince';

function storage(): Storage | undefined {
  return typeof window === 'undefined' ? undefined : window.sessionStorage;
}

export function markPreviewStale(at: number = Date.now()): void {
  try {
    storage()?.setItem(STALE_KEY, String(at));
  } catch {
    // 隐私模式禁用存储：退回页面本地状态，不让标记失败影响保存/换版。
  }
}

export function clearPreviewStale(): void {
  try {
    storage()?.removeItem(STALE_KEY);
  } catch {
    // 同上。
  }
}

export function previewStaleSince(builtAt: string | null): boolean {
  let raw: string | null;
  try {
    raw = storage()?.getItem(STALE_KEY) ?? null;
  } catch {
    return false;
  }
  if (raw === null) {
    return false;
  }
  const markedAt = Number(raw);
  if (!Number.isFinite(markedAt)) {
    return false;
  }
  if (builtAt === null) {
    return true;
  }
  const built = Date.parse(builtAt);
  return Number.isFinite(built) ? built < markedAt : true;
}
