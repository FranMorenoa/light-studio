export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-scroll-aperture');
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

  const acts = Array.from(section.querySelectorAll('.se-ssa-act'));
  const actsWrap = section.querySelector('.se-ssa-acts');
  if (!acts.length || !actsWrap) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const isCoarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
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

  const hud = make('div', 'se-ssa-hud');
  hud.style.display = 'flex';
  hud.style.flexWrap = 'wrap';
  hud.style.alignItems = 'center';
  hud.style.justifyContent = 'space-between';
  hud.style.gap = '0.5rem 1rem';
  hud.style.maxInlineSize = '1360px';
  hud.style.marginInline = 'auto';
  hud.style.padding = '0.6rem clamp(1.25rem, 5vw, 5.5rem)';
  hud.style.fontFamily = 'var(--psb-font-mono, ui-monospace, monospace)';
  hud.style.fontSize = '0.72rem';
  hud.style.letterSpacing = '0.06em';

  const readout = make('span', 'se-counter', `ACT 01 / ${pad2(acts.length)}`);
  const nav = make('div', 'se-ssa-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', tr('光圈幕次', '光圈幕次', 'Aperture acts', 'アパーチャー場面'));
  nav.style.display = 'flex';
  nav.style.flexWrap = 'wrap';
  nav.style.gap = '0.35rem';

  const buttons = acts.map((act, i) => {
    const btn = make('button', 'se-ssa-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.style.appearance = 'none';
    btn.style.border = '1px solid var(--psb-line, currentColor)';
    btn.style.background = i === 0 ? 'var(--psb-ink, currentColor)' : 'transparent';
    btn.style.color = i === 0 ? 'var(--psb-bg, #0d0d0d)' : 'var(--psb-ink, currentColor)';
    btn.style.font = 'inherit';
    btn.style.padding = '0.35rem 0.56rem';
    btn.style.cursor = 'pointer';
    if (isCoarse) {
      btn.style.minBlockSize = '44px';
      btn.style.minInlineSize = '44px';
    }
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

  function applyAperture(act, t) {
    const frame = act.querySelector('.se-ssa-frame');
    const img = act.querySelector('.se-ssa-frame img');
    if (!frame) return;
    if (reducedMotion || window.innerWidth < 768) {
      frame.style.clipPath = '';
      if (img) img.style.transform = '';
      return;
    }
    const forcedOpen = act.getAttribute('data-opened') === 'true';
    const open = forcedOpen ? 1 : t;
    const inset = ((1 - open) * 14).toFixed(2);
    const radius = Math.round((1 - open) * 18);
    frame.style.clipPath = `inset(${inset}% ${inset}% round ${radius}px)`;
    if (img) {
      const sc = 1 + (1 - open) * 0.08;
      img.style.transform = `scale(${sc.toFixed(3)})`;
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
      const t = Math.max(0, Math.min(1, 1 - dist / Math.max(220, vh * 0.68)));
      applyAperture(act, t);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `ACT ${pad2(bestIdx + 1)} / ${pad2(acts.length)}`;
    buttons.forEach((btn, i) => {
      const on = i === bestIdx;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('data-pressed', on ? 'true' : 'false');
      btn.style.background = on ? 'var(--psb-ink, currentColor)' : 'transparent';
      btn.style.color = on ? 'var(--psb-bg, #0d0d0d)' : 'var(--psb-ink, currentColor)';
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
        const frame = act.querySelector('.se-ssa-frame');
        const img = act.querySelector('.se-ssa-frame img');
        if (frame) frame.style.clipPath = '';
        if (img) img.style.transform = '';
      });
    },
    { once: true },
  );
}
