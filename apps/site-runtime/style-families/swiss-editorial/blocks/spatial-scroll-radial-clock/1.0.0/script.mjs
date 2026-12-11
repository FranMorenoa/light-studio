export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-src');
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

  const acts = Array.from(section.querySelectorAll('.se-src-act'));
  const actsWrap = section.querySelector('.se-src-acts');
  if (!acts.length || !actsWrap) return;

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

  const hud = make('div', 'se-src-hud');
  const readout = make('span', 'se-counter', `AZIMUTH 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-src-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', tr('表盘幕次', '錶盤幕次', 'Radial clock acts', '放射時計場面'));

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-src-pill', pad2(i + 1));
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

  const sweeps = acts.map((act) => {
    const bezel = act.querySelector('.se-src-bezel');
    if (!bezel) return null;
    const sweep = make('div', 'se-src-sweep');
    sweep.setAttribute('aria-hidden', 'true');
    bezel.appendChild(sweep);
    return sweep;
  });

  function applyClock(act, sweep, t) {
    const bezel = act.querySelector('.se-src-bezel');
    if (!bezel) return;
    if (reducedMotion || window.innerWidth < 768) {
      bezel.style.borderRadius = '';
      bezel.style.inlineSize = '';
      bezel.style.aspectRatio = '';
      if (sweep) {
        sweep.style.transform = '';
        sweep.style.opacity = '';
      }
      return;
    }
    const open = act.getAttribute('data-opened') === 'true' ? 1 : t;
    const rad = Math.round((1 - open) * 50);
    const widthPx = Math.round(660 + open * 580);
    const ar = (1 + open * 0.6).toFixed(2);
    bezel.style.borderRadius = `${rad}%`;
    bezel.style.inlineSize = `min(100%, ${widthPx}px)`;
    bezel.style.aspectRatio = `${ar} / 1`;
    if (sweep) {
      const deg = (open * 180).toFixed(1);
      sweep.style.transform = `rotate(${deg}deg)`;
      sweep.style.opacity = Math.max(0, 1 - open * 1.15).toFixed(2);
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
      applyClock(act, sweeps[i], t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `AZIMUTH ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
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
      sweeps.forEach((s) => s && s.remove());
      acts.forEach((act) => {
        act.removeAttribute('data-opened');
        const bezel = act.querySelector('.se-src-bezel');
        if (bezel) {
          bezel.style.borderRadius = '';
          bezel.style.inlineSize = '';
          bezel.style.aspectRatio = '';
        }
      });
    },
    { once: true },
  );
}
