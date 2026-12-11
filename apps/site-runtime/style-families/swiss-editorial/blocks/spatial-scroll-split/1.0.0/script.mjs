export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-ssp');
  if (!section) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (inst && el) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const make = (tag, cls, text) => {
    let el;
    if (tag === 'button') el = document.createElement('button');
    else if (tag === 'span') el = document.createElement('span');
    else el = document.createElement('div');
    stamp(el);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  const cols = section.querySelector('.se-ssp-cols');
  const panes = Array.from(section.querySelectorAll('.se-ssp-pane'));
  if (!cols || panes.length < 2 || reducedMotion) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const loc = (() => {
    const docLang = ((root.ownerDocument || document)?.documentElement?.lang || '').toLowerCase();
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

  let rafId = 0;

  const hud = make('div', 'se-ssp-hud');
  const countEl = make('span', '', `SPLIT 01 / ${pad2(panes.length)}`);
  const pillsWrap = make('div', 'se-ssp-hud-pills');
  pillsWrap.setAttribute('role', 'group');
  pillsWrap.setAttribute('aria-label', tr('分栏展窗', '分欄展窗', 'Split panes', '分割ペイン'));

  const pills = panes.map((pane, i) => {
    const btn = make('button', 'se-ssp-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        pane.scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
      { signal },
    );
    pillsWrap.appendChild(btn);
    return btn;
  });

  hud.append(countEl, pillsWrap);
  section.insertBefore(hud, cols);

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const isDesktop = window.innerWidth >= 768;
    const focusY = vh * 0.48;
    let bestIdx = 0;
    let bestDist = Infinity;

    panes.forEach((pane, i) => {
      const rect = pane.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
      if (!isDesktop) {
        pane.style.transform = '';
        return;
      }
      const rel = Math.max(-1, Math.min(1, (center - vh * 0.5) / vh));
      const dir = i % 2 === 0 ? -1 : 1;
      const dy = rel * 24 * dir;
      pane.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
    });

    countEl.textContent = `SPLIT ${pad2(bestIdx + 1)} / ${pad2(panes.length)}`;
    pills.forEach((p, i) => {
      p.setAttribute('aria-pressed', i === bestIdx ? 'true' : 'false');
      p.setAttribute('data-pressed', i === bestIdx ? 'true' : 'false');
    });
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.classList.add('se-js-active');
  window.addEventListener('scroll', scheduleSync, { passive: true, signal });
  window.addEventListener('resize', scheduleSync, { passive: true, signal });
  sync();

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      hud.remove();
      panes.forEach((pane) => {
        pane.style.transform = '';
      });
    },
    { once: true },
  );
}
