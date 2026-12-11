export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-wf-horizontal-double-scroll');
  const rail = root.querySelector('.se-whds-rail');
  if (!host || !rail) return;

  const items = Array.from(rail.querySelectorAll('.se-whds-item'));
  if (!items.length) return;

  const doc = root.ownerDocument;
  const win = doc?.defaultView;
  if (!win) return;

  const loc = (() => {
    const docLang = (doc?.documentElement?.lang || '').toLowerCase();
    if (docLang.startsWith('ja')) return 'ja';
    if (docLang.startsWith('zh')) {
      return docLang.includes('tw') ||
        docLang.includes('hant') ||
        docLang.includes('hk') ||
        docLang.includes('mo')
        ? 'zh-TW'
        : 'zh-CN';
    }
    if (docLang.startsWith('en')) return 'en';
    return 'zh-CN';
  })();
  const tr = (cn, tw, en, ja) =>
    loc === 'zh-TW' ? tw : loc === 'ja' ? ja : loc === 'en' ? en : cn;
  const inst =
    host.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    (root.id.startsWith('block-') ? root.id.slice(6) : '');

  const mk = (tag, cls, text) => {
    const el =
      tag === 'button'
        ? doc.createElement('button')
        : tag === 'span'
          ? doc.createElement('span')
          : tag === 'input'
            ? doc.createElement('input')
            : tag === 'strong'
              ? doc.createElement('strong')
              : tag === 'code'
                ? doc.createElement('code')
                : doc.createElement('div');
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    if (inst) el.dataset.psbInstance = inst;
    return el;
  };

  const pad2 = (n) => String(n).padStart(2, '0');
  const total = items.length;

  const bar = mk('div', 'se-whds-bar');
  const actions = mk('div', 'se-whds-actions');
  const prevBtn = mk('button', 'se-whds-btn', tr('← 左移', '← 左移', '← Prev', '← 左へ'));
  prevBtn.type = 'button';
  prevBtn.setAttribute(
    'aria-label',
    tr('向左移动画廊', '向左移動畫廊', 'Scroll gallery left', 'ギャラリーを左へスクロール'),
  );
  const nextBtn = mk('button', 'se-whds-btn', tr('右移 →', '右移 →', 'Next →', '右へ →'));
  nextBtn.type = 'button';
  nextBtn.setAttribute(
    'aria-label',
    tr('向右移动画廊', '向右移動畫廊', 'Scroll gallery right', 'ギャラリーを右へスクロール'),
  );
  const hint = mk(
    'span',
    'se-whds-hint',
    tr(
      '横向长卷 · 拖拽或滑动漫游',
      '橫向長捲 · 拖曳或滑動漫遊',
      'Horizontal Gallery · Drag or Swipe',
      '横長ギャラリー · ドラッグ・スワイプ移動',
    ),
  );
  actions.append(prevBtn, nextBtn, hint);

  const meter = mk('div', 'se-whds-meter');
  const track = mk('div', 'se-whds-progress-track');
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', '100');
  track.setAttribute('aria-valuenow', '0');
  track.setAttribute('aria-label', tr('浏览进度', '瀏覽進度', 'Scroll progress', 'スクロール進捗'));
  const fill = mk('div', 'se-whds-progress-fill');
  track.append(fill);

  const status = mk('span', 'se-whds-status', `01–${pad2(Math.min(8, total))} / ${pad2(total)}`);
  meter.append(track, status);

  bar.append(actions, meter);
  host.insertBefore(bar, rail);
  rail.setAttribute('tabindex', '0');
  host.dataset.whdsEnhanced = 'true';

  let rafId = 0;
  let disposed = false;

  const updateProgress = () => {
    rafId = 0;
    if (disposed || signal?.aborted) return;
    const maxSl = Math.max(0, rail.scrollWidth - rail.clientWidth);
    const sl = rail.scrollLeft;
    const ratio = maxSl > 0 ? Math.max(0, Math.min(1, sl / maxSl)) : 0;
    const pct = Math.round(ratio * 100);
    fill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    track.setAttribute('aria-valuenow', String(pct));
    prevBtn.disabled = sl <= 2;
    nextBtn.disabled = maxSl <= 2 || sl >= maxSl - 2;

    const vpRect = rail.getBoundingClientRect();
    let minIdx = total - 1;
    let maxIdx = 0;
    let found = false;
    for (let i = 0; i < items.length; i += 1) {
      const r = items[i].getBoundingClientRect();
      if (r.right > vpRect.left + 8 && r.left < vpRect.right - 8) {
        if (i < minIdx) minIdx = i;
        if (i > maxIdx) maxIdx = i;
        found = true;
      }
    }
    if (found) {
      status.textContent = `${pad2(minIdx + 1)}–${pad2(maxIdx + 1)} / ${pad2(total)}`;
    } else {
      status.textContent = `01–${pad2(Math.min(8, total))} / ${pad2(total)}`;
    }
  };

  const scheduleUpdate = () => {
    if (rafId || disposed || signal?.aborted) return;
    rafId = win.requestAnimationFrame(updateProgress);
  };

  const stepBy = (dir) => {
    const step = Math.max(240, Math.round(rail.clientWidth * 0.68));
    rail.scrollBy({
      left: dir * step,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  prevBtn.addEventListener('click', () => stepBy(-1), { signal });
  nextBtn.addEventListener('click', () => stepBy(1), { signal });
  track.addEventListener(
    'click',
    (e) => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const maxSl = Math.max(0, rail.scrollWidth - rail.clientWidth);
      rail.scrollTo({
        left: ratio * maxSl,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    },
    { signal },
  );
  rail.addEventListener('scroll', scheduleUpdate, { passive: true, signal });

  let active = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startScroll = 0;
  let suppressClick = false;
  let clearTimer = 0;

  rail.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (e.target?.closest?.('button, input, a, label, select, textarea')) return;
      active = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startScroll = rail.scrollLeft;
    },
    { signal },
  );

  win.addEventListener(
    'pointermove',
    (e) => {
      if (!active) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) <= 6) return;
        moved = true;
        rail.classList.add('is-dragging');
      }
      e.preventDefault();
      rail.scrollLeft = startScroll - dx;
    },
    { passive: false, signal },
  );

  const endDrag = () => {
    if (!active) return;
    active = false;
    rail.classList.remove('is-dragging');
    if (moved) {
      suppressClick = true;
      if (clearTimer) win.clearTimeout(clearTimer);
      clearTimer = win.setTimeout(() => {
        suppressClick = false;
        clearTimer = 0;
      }, 120);
    }
    moved = false;
  };

  win.addEventListener('pointerup', endDrag, { signal });
  win.addEventListener('pointercancel', endDrag, { signal });
  rail.addEventListener(
    'click',
    (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (clearTimer) {
        win.clearTimeout(clearTimer);
        clearTimer = 0;
      }
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true, signal },
  );
  rail.addEventListener('dragstart', (e) => e.preventDefault(), { signal });

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(scheduleUpdate);
    ro.observe(rail);
  }

  updateProgress();

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      win.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (clearTimer) {
      win.clearTimeout(clearTimer);
      clearTimer = 0;
    }
    ro?.disconnect();
    rail.classList.remove('is-dragging');
    rail.removeAttribute('tabindex');
    delete host.dataset.whdsEnhanced;
    bar.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
