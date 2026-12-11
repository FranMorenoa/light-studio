export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-slv');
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

  const acts = Array.from(section.querySelectorAll('.se-slv-act'));
  const actsWrap = section.querySelector('.se-slv-acts');
  if (!acts.length || !actsWrap) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const isHoriz = (params?.louverDir || section.dataset.psbParamLouverdir) === 'horizontal';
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

  const hud = make('div', 'se-slv-hud');
  const readout = make('span', 'se-counter', `LOUVER 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-slv-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('百叶画廊幕次', '百葉畫廊幕次', 'Louver gallery acts', 'ルーバーギャラリー場面'),
  );

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-slv-pill', pad2(i + 1));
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

  const bladeGroups = acts.map((act) => {
    const grille = act.querySelector('.se-slv-grille');
    if (!grille) return [];
    const wrap = make('div', 'se-slv-blades');
    wrap.setAttribute('aria-hidden', 'true');
    const blades = [];
    for (let i = 0; i < 8; i++) {
      const b = make('span', 'se-slv-blade');
      wrap.appendChild(b);
      blades.push(b);
    }
    grille.appendChild(wrap);
    return blades;
  });

  function applyLouvers(act, blades, t) {
    if (!blades.length) return;
    if (reducedMotion || window.innerWidth < 768) {
      blades.forEach((b) => {
        b.style.transform = '';
        b.style.opacity = '';
      });
      return;
    }
    const open = act.getAttribute('data-opened') === 'true' ? 1 : t;
    const shut = Math.max(0, Math.min(1, 1 - open));
    blades.forEach((b, idx) => {
      const localShut = Math.max(0, Math.min(1, shut * 1.18 - idx * 0.04));
      b.style.transform = isHoriz
        ? `scaleY(${localShut.toFixed(3)})`
        : `scaleX(${localShut.toFixed(3)})`;
      b.style.opacity = Math.min(0.9, localShut * 1.1).toFixed(2);
    });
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
      const t = Math.max(0, Math.min(1, 1 - dist / Math.max(220, vh * 0.62)));
      applyLouvers(act, bladeGroups[i], t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `LOUVER ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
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
      section.querySelectorAll('.se-slv-blades').forEach((el) => el.remove());
      acts.forEach((act) => act.removeAttribute('data-opened'));
    },
    { once: true },
  );
}
