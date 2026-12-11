export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-stc');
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

  const acts = Array.from(section.querySelectorAll('.se-stc-act'));
  const actsWrap = section.querySelector('.se-stc-acts');
  if (!acts.length || !actsWrap) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const isUniform = (params?.tiltMode || section.dataset.psbParamTiltmode) === 'uniform';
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

  const hud = make('div', 'se-stc-hud');
  const readout = make('span', 'se-counter', `TILT 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-stc-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('倾角画卡幕次', '傾角畫卡幕次', 'Tilted cards acts', '傾きカード場面'),
  );

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-stc-pill', pad2(i + 1));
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

  function applyTilt(act, idx, t) {
    const frame = act.querySelector('.se-stc-frame');
    if (!frame) return;
    if (reducedMotion || window.innerWidth < 768) {
      frame.style.transform = '';
      frame.style.borderRadius = '';
      return;
    }
    const open = act.getAttribute('data-opened') === 'true' ? 1 : t;
    const sign = !isUniform && idx % 2 === 1 ? 1 : -1;
    const deg = ((1 - open) * 3.2 * sign).toFixed(2);
    const sc = (0.91 + 0.09 * open).toFixed(3);
    const rad = Math.round((1 - open) * 14);
    frame.style.transform = `rotate(${deg}deg) scale(${sc})`;
    frame.style.borderRadius = `${rad}px`;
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
      applyTilt(act, i, t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `TILT ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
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
      hud.remove();
      acts.forEach((act) => {
        act.removeAttribute('data-opened');
        const frame = act.querySelector('.se-stc-frame');
        if (frame) {
          frame.style.transform = '';
          frame.style.borderRadius = '';
        }
      });
    },
    { once: true },
  );
}
