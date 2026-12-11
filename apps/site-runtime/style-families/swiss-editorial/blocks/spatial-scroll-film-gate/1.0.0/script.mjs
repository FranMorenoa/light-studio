export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-sfg');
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

  const reel = section.querySelector('.se-sfg-reel');
  const frameEls = Array.from(section.querySelectorAll('.se-sfg-frame'));
  if (!reel || !frameEls.length) return;

  const pad2 = (n) => String(n).padStart(2, '0');
  const isVertical = (params?.gateAxis || section.dataset.psbParamGateaxis) === 'vertical';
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

  let activeIdx = 0;
  let rafId = 0;

  const hud = make('div', 'se-sfg-hud');
  const readout = make('span', 'se-counter', `GATE 01 / ${pad2(frameEls.length)}`);
  const nav = make('div', 'se-sfg-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('片门画幅切换', '片門畫幅切換', 'Film gate frames', 'フィルムゲート切替'),
  );

  function goTo(idx) {
    activeIdx = Math.max(0, Math.min(frameEls.length - 1, idx));
    frameEls[activeIdx].scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: isVertical ? 'center' : 'nearest',
      inline: isVertical ? 'nearest' : 'center',
    });
    updateHud();
  }

  function updateHud() {
    readout.textContent = `GATE ${pad2(activeIdx + 1)} / ${pad2(frameEls.length)}`;
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === activeIdx ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === activeIdx ? 'true' : 'false');
    });
  }

  const buttons = frameEls.map((_, i) => {
    const btn = make('button', 'se-sfg-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener('click', () => goTo(i), { signal });
    nav.appendChild(btn);
    return btn;
  });

  if (frameEls.length > 1) {
    hud.append(readout, nav);
    section.insertBefore(hud, reel);
  }

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const vw = Math.max(1, window.innerWidth || 1440);
    let bestIdx = 0;
    let bestDist = Infinity;

    frameEls.forEach((frame, i) => {
      const rect = frame.getBoundingClientRect();
      const dist = isVertical
        ? Math.abs(rect.top + rect.height * 0.5 - vh * 0.5)
        : Math.abs(rect.left + rect.width * 0.5 - vw * 0.5);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
      if (!reducedMotion && isVertical && window.innerWidth >= 768) {
        const t = Math.max(0, Math.min(1, 1 - dist / Math.max(220, vh * 0.65)));
        const sc = 0.94 + 0.06 * t;
        frame.style.transform = `scale(${sc.toFixed(3)})`;
      } else {
        frame.style.transform = '';
      }
    });

    activeIdx = bestIdx;
    updateHud();
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(activeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(activeIdx - 1);
      }
    },
    { signal },
  );

  if (!reducedMotion) {
    section.classList.add('se-js-active');
    window.addEventListener('scroll', scheduleSync, { passive: true, signal });
    reel.addEventListener('scroll', scheduleSync, { passive: true, signal });
    window.addEventListener('resize', scheduleSync, { passive: true, signal });
    sync();
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      hud.remove();
      frameEls.forEach((f) => {
        f.style.transform = '';
      });
    },
    { once: true },
  );
}
