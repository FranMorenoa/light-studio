export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-szm');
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

  const acts = Array.from(section.querySelectorAll('.se-szm-act'));
  const track = section.querySelector('.se-szm-track');
  if (!acts.length || !track) return;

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

  const bar = make('div', 'se-szm-bar');
  const readout = make('span', 'se-counter', `DIVE 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-szm-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('缩放视窗幕次', '縮放視窗幕次', 'Zoom portal acts', 'ズームポータル場面'),
  );

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-szm-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        act.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    nav.appendChild(btn);
    return btn;
  });

  if (acts.length > 1) {
    bar.append(readout, nav);
    section.insertBefore(bar, track);
  }

  function applyZoom(act, t) {
    const portal = act.querySelector('.se-szm-portal');
    const img = act.querySelector('.se-szm-portal img');
    if (!portal) return;
    if (reducedMotion || window.innerWidth < 768) {
      portal.style.transform = '';
      if (img) img.style.transform = '';
      return;
    }
    const open = act.getAttribute('data-opened') === 'true' ? 1 : t;
    const sc = (0.84 + 0.16 * open).toFixed(3);
    portal.style.transform = `scale(${sc})`;
    if (img) {
      const inner = (1.06 - 0.06 * open).toFixed(3);
      img.style.transform = `scale(${inner})`;
    }
  }

  acts.forEach((act) => {
    act.addEventListener(
      'click',
      (e) => {
        if (e.target.closest('a, button')) return;
        const next = act.getAttribute('data-opened') === 'true' ? 'false' : 'true';
        act.setAttribute('data-opened', next);
        sync();
      },
      { signal },
    );
  });

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const focusY = vh * 0.5;
    let bestIdx = 0;
    let bestDist = Infinity;

    acts.forEach((act, i) => {
      const rect = act.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      const t = Math.max(0, Math.min(1, 1 - dist / Math.max(220, vh * 0.65)));
      applyZoom(act, t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `DIVE ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
    buttons.forEach((btn, i) => {
      const on = i === bestIdx ? 'true' : 'false';
      btn.setAttribute('aria-pressed', on);
      btn.setAttribute('data-pressed', on);
    });
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  if (!reducedMotion) {
    section.classList.add('se-js-active');
    window.addEventListener('scroll', scheduleSync, { passive: true, signal });
    window.addEventListener('resize', scheduleSync, { passive: true, signal });
    sync();
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      bar.remove();
      acts.forEach((act) => {
        act.removeAttribute('data-opened');
        const portal = act.querySelector('.se-szm-portal');
        const img = act.querySelector('.se-szm-portal img');
        if (portal) portal.style.transform = '';
        if (img) img.style.transform = '';
      });
    },
    { once: true },
  );
}
