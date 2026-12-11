function pickLoc4(doc, zh, tw, en, ja) {
  const lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  if (
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo')
  ) {
    return tw;
  }
  if (lang.startsWith('ja')) return ja;
  if (lang.startsWith('en')) return en;
  return zh;
}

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
  const halls = root.querySelector('.sm-cur31-halls');
  const rooms = [...root.querySelectorAll('.sm-cur31-room')];
  if (!blockRoot || !halls || rooms.length <= 1) return () => {};

  const doc = root.ownerDocument;
  const tabBar = tag(doc.createElement('div'));
  tabBar.className = 'sm-cur31-tabs';
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute(
    'aria-label',
    pickLoc4(doc, '展厅切换', '展廳切換', 'Hall rooms', '展示室切替'),
  );

  const tabs = rooms.map((room, index) => {
    const idxText =
      room.querySelector('.sm-cur31-idx')?.textContent?.trim() ||
      String(index + 1).padStart(2, '0');
    const titleText = room.querySelector('.sm-cur31-title')?.textContent?.trim() || '';
    const btn = tag(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-cur31-tab';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-pressed', index === 0 ? 'true' : 'false');
    btn.textContent = titleText ? `${idxText} · ${titleText}` : idxText;
    tabBar.append(btn);
    return btn;
  });

  halls.parentNode.insertBefore(tabBar, halls);
  halls.classList.add('has-focus-room');

  let activeIdx = 0;
  let hoverTimer = 0;
  const clearHover = () => {
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
    }
  };

  const setActive = (idx) => {
    activeIdx = Math.max(0, Math.min(rooms.length - 1, idx));
    for (let i = 0; i < rooms.length; i += 1) {
      rooms[i].classList.toggle('is-active', i === activeIdx);
      tabs[i]?.classList.toggle('is-active', i === activeIdx);
      tabs[i]?.setAttribute('aria-pressed', i === activeIdx ? 'true' : 'false');
    }
  };
  setActive(0);

  const cleanups = [];
  const on = (el, type, fn) => {
    if (!el) return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener(type, fn));
  };

  tabs.forEach((btn, i) => {
    on(btn, 'click', () => {
      clearHover();
      setActive(i);
    });
    on(btn, 'pointerenter', (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      clearHover();
      hoverTimer = setTimeout(() => {
        hoverTimer = 0;
        setActive(i);
      }, 90);
    });
    on(btn, 'pointerleave', clearHover);
    on(btn, 'keydown', (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        const next = (i + 1) % tabs.length;
        setActive(next);
        tabs[next]?.focus();
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const prev = (i - 1 + tabs.length) % tabs.length;
        setActive(prev);
        tabs[prev]?.focus();
      }
    });
  });

  const cleanup = () => {
    clearHover();
    for (const fn of cleanups) fn();
    halls.classList.remove('has-focus-room');
    for (const r of rooms) r.classList.remove('is-active');
    tabBar.remove();
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
