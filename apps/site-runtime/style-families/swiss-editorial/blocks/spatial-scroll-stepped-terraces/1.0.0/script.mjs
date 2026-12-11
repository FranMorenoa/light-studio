export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-sst');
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

  const acts = Array.from(section.querySelectorAll('.se-sst-act'));
  const actsWrap = section.querySelector('.se-sst-acts');
  if (!acts.length || !actsWrap) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const isArch = (params?.terraceProfile || section.dataset.psbParamTerraceprofile) === 'arch';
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

  const hud = make('div', 'se-sst-hud');
  const readout = make('span', 'se-counter', `TERRACE 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-sst-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('阶梯露台幕次', '階梯露台幕次', 'Stepped terrace acts', '段丘ステージ場面'),
  );

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-sst-pill', pad2(i + 1));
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

  function applyTerrace(act, idx, t) {
    const step = act.querySelector('.se-sst-step');
    if (!step) return;
    if (reducedMotion || window.innerWidth < 768) {
      step.style.inlineSize = '';
      step.style.marginInlineStart = '';
      return;
    }
    const open = act.getAttribute('data-opened') === 'true' ? 1 : t;
    if (isArch) {
      const base = idx % 2 === 0 ? 86 : 66;
      const w = base + (100 - base) * open;
      step.style.inlineSize = `${w.toFixed(1)}%`;
    } else {
      const startMargin = (idx % 3) * 13;
      const w = 74 + 26 * open;
      const margin = startMargin * (1 - open);
      step.style.inlineSize = `${w.toFixed(1)}%`;
      step.style.marginInlineStart = `${margin.toFixed(1)}%`;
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
      applyTerrace(act, i, t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `TERRACE ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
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
        const step = act.querySelector('.se-sst-step');
        if (step) {
          step.style.inlineSize = '';
          step.style.marginInlineStart = '';
        }
      });
    },
    { once: true },
  );
}
