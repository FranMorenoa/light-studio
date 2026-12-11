export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-srr');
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

  const acts = Array.from(section.querySelectorAll('.se-srr-act'));
  const actsWrap = section.querySelector('.se-srr-acts');
  if (!acts.length || !actsWrap) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const isInward =
    (params?.rippleDirection || section.dataset.psbParamRippledirection) === 'inward';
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

  const hud = make('div', 'se-srr-hud');
  const readout = make('span', 'se-counter', `WAVE 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-srr-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('光环涟漪幕次', '光環漣漪幕次', 'Ripple rings acts', '波紋リング場面'),
  );

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-srr-pill', pad2(i + 1));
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
    hud.append(readout, nav);
    section.insertBefore(hud, actsWrap);
  }

  const rings = acts.map((act) => {
    const pool = act.querySelector('.se-srr-pool');
    if (!pool) return null;
    const r = make('div', 'se-srr-rings');
    r.setAttribute('aria-hidden', 'true');
    pool.appendChild(r);
    return r;
  });

  function applyRings(act, r, t) {
    if (!r) return;
    if (reducedMotion || window.innerWidth < 768) {
      r.style.transform = '';
      r.style.opacity = '';
      return;
    }
    const open = act.getAttribute('data-opened') === 'true' ? 1 : t;
    const sc = isInward ? 1.24 - open * 0.42 : 0.88 + open * 0.46;
    const opacity = Math.max(0, 0.72 * (1 - open * 1.1));
    r.style.transform = `scale(${sc.toFixed(3)})`;
    r.style.opacity = opacity.toFixed(2);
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
      applyRings(act, rings[i], t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `WAVE ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === bestIdx ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === bestIdx ? 'true' : 'false');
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
      hud.remove();
      rings.forEach((r) => r && r.remove());
      acts.forEach((act) => act.removeAttribute('data-opened'));
    },
    { once: true },
  );
}
