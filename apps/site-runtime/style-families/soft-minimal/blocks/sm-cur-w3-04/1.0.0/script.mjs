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

export function init({ root, signal, reducedMotion }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const timeline = root.querySelector('.sm-cur34-timeline');
  const stops = [...root.querySelectorAll('.sm-cur34-stop')];
  if (!blockRoot || !timeline || stops.length <= 1) return () => {};

  const doc = root.ownerDocument;
  const nav = tag(doc.createElement('div'));
  nav.className = 'sm-cur34-nav';
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    pickLoc4(doc, '编目章节目录', '編目章節目錄', 'Ledger chapters', '目録チャプター'),
  );

  const pills = stops.map((stop, index) => {
    const num =
      stop.querySelector('.sm-cur34-num')?.textContent?.trim() ||
      String(index + 1).padStart(2, '0');
    const title = stop.querySelector('.sm-cur34-title')?.textContent?.trim() || '';
    const btn = tag(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-cur34-pill';
    btn.textContent = title ? `${num} · ${title}` : num;
    nav.append(btn);
    return btn;
  });

  timeline.parentNode.insertBefore(nav, timeline);

  const setActive = (idx) => {
    for (let i = 0; i < stops.length; i += 1) {
      const on = i === idx;
      stops[i].classList.toggle('is-active', on);
      pills[i]?.classList.toggle('is-active', on);
      pills[i]?.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };
  setActive(0);

  const cleanups = [];
  pills.forEach((btn, idx) => {
    const onClick = () => {
      setActive(idx);
      stops[idx]?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
    };
    btn.addEventListener('click', onClick);
    cleanups.push(() => btn.removeEventListener('click', onClick));
  });

  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = stops.indexOf(entry.target);
            if (idx >= 0) setActive(idx);
          }
        }
      },
      { threshold: 0.45 },
    );
    for (const s of stops) io.observe(s);
  }

  const cleanup = () => {
    io?.disconnect();
    for (const fn of cleanups) fn();
    for (const s of stops) s.classList.remove('is-active');
    nav.remove();
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
