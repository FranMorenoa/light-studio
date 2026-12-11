export function init({ root, signal }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const grid = root.querySelector('.sm-cur41-grid');
  const cards = [...root.querySelectorAll('.sm-cur41-card')];
  if (!blockRoot || !grid || cards.length === 0) return () => {};

  const doc = root.ownerDocument;
  const status = tag(doc.createElement('div'));
  status.className = 'sm-cur41-status';
  grid.parentNode.insertBefore(status, grid);

  let activeIdx = 0;
  let hoverTimer = 0;
  const clearHover = () => {
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
    }
  };

  const setActive = (idx) => {
    activeIdx = Math.max(0, Math.min(cards.length - 1, idx));
    cards.forEach((c, i) => c.classList.toggle('is-active', i === activeIdx));
    const cur = cards[activeIdx];
    const num =
      cur.querySelector('.sm-cur41-idx')?.textContent?.trim() ||
      String(activeIdx + 1).padStart(2, '0');
    const title = cur.querySelector('.sm-cur41-title')?.textContent?.trim() || '';
    const loc = cur.querySelector('.sm-cur41-loc')?.textContent?.trim() || '';
    status.textContent = [num, title, loc].filter(Boolean).join(' · ');
  };
  setActive(0);

  const cleanups = [];
  const on = (el, type, fn) => {
    if (!el) return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener(type, fn));
  };

  cards.forEach((card, i) => {
    on(card, 'pointerenter', (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      clearHover();
      hoverTimer = setTimeout(() => {
        hoverTimer = 0;
        setActive(i);
      }, 70);
    });
    on(card, 'pointerleave', clearHover);
    on(card, 'focusin', () => {
      clearHover();
      setActive(i);
    });
  });

  const cleanup = () => {
    clearHover();
    for (const fn of cleanups) fn();
    for (const c of cards) c.classList.remove('is-active');
    status.remove();
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
