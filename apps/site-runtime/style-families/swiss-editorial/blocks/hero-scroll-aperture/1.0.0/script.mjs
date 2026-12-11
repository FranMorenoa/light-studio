export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-aperture') || root;
  const inner = host.querySelector('.se-ap-inner');
  const head = host.querySelector('.se-ap-head');
  const stage = host.querySelector('.se-ap-stage');
  const actions = host.querySelector('.se-ap-actions');
  const plates = [...host.querySelectorAll('.se-ap-plate')];
  if (!inner || !stage || plates.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };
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

  host.classList.add('se-js-active');

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth01 = (t) => {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  };

  let rail = null;
  const stepBtns = [];
  if (plates.length > 1) {
    rail = document.createElement('div');
    rail.className = 'se-ap-rail';
    rail.setAttribute('role', 'group');
    rail.setAttribute(
      'aria-label',
      tr(
        '切换开场银幕幕次',
        '切換開場銀幕幕次',
        'Switch aperture act',
        'オープニング場面を切り替え',
      ),
    );
    plates.forEach((_, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'se-ap-step';
      btn.textContent = String(idx + 1).padStart(2, '0');
      btn.setAttribute('aria-current', idx === 0 ? 'step' : 'false');
      btn.setAttribute('data-current', idx === 0 ? 'step' : 'false');
      btn.addEventListener(
        'click',
        () => {
          const rect = host.getBoundingClientRect();
          const vh = Math.max(320, window.innerHeight || 900);
          const span = Math.max(1, rect.height - vh);
          const stop = 0.32 + (idx / Math.max(1, plates.length - 1)) * 0.64;
          window.scrollTo({
            top: Math.round(window.scrollY + rect.top + span * stop),
            behavior: 'smooth',
          });
        },
        { signal },
      );
      rail.append(btn);
      stepBtns.push(btn);
    });
    stamp(rail);
    inner.append(rail);
  }

  let curP = 0;
  let tgtP = 0;
  let rafId = 0;
  let lastTs = 0;
  let disposed = false;

  const computeP = () => {
    const rect = host.getBoundingClientRect();
    const vh = Math.max(320, window.innerHeight || 900);
    const span = Math.max(1, rect.height - vh);
    return clamp01(-rect.top / span);
  };

  const apply = (p) => {
    const isMob = (window.innerWidth || 1200) <= 767;
    const tOpen = smooth01(p / 0.36);
    const widthParam = params?.apertureWidth;
    const baseX = widthParam === 'narrow' ? 34 : widthParam === 'wide' ? 20 : 28;
    const initX = isMob ? 10 : baseX;
    const initY = isMob ? 24 : 16;

    const topBottom = (initY * (1 - tOpen)).toFixed(2);
    const leftRight = (initX * (1 - tOpen)).toFixed(2);
    stage.style.clipPath =
      tOpen >= 0.994 ? 'none' : `inset(${topBottom}% ${leftRight}% ${topBottom}% ${leftRight}%)`;

    const fade = clamp01(1 - tOpen * 1.45);
    const lift = (-tOpen * 32).toFixed(1);
    if (head) {
      head.style.opacity = fade.toFixed(3);
      head.style.transform = `translate3d(0, ${lift}px, 0)`;
      head.style.pointerEvents = fade > 0.25 ? 'auto' : 'none';
    }
    if (actions) {
      actions.style.opacity = fade.toFixed(3);
      actions.style.transform = `translate3d(0, ${(tOpen * 28).toFixed(1)}px, 0)`;
      actions.style.pointerEvents = fade > 0.25 ? 'auto' : 'none';
    }

    let activeIdx = 0;
    const count = plates.length;
    plates.forEach((plate, idx) => {
      const img = plate.querySelector('img');
      if (idx === 0) {
        plate.style.clipPath = 'none';
        if (img) img.style.transform = `scale(${(1.12 - tOpen * 0.12).toFixed(4)})`;
        return;
      }
      const start = 0.38 + ((idx - 1) / Math.max(1, count - 1)) * 0.56;
      const tAct = smooth01((p - start) / 0.28);
      plate.style.clipPath =
        tAct >= 0.994 ? 'none' : `inset(${((1 - tAct) * 100).toFixed(2)}% 0% 0% 0%)`;
      if (img) img.style.transform = `scale(${(1.08 - tAct * 0.08).toFixed(4)})`;
      if (tAct > 0.45) activeIdx = idx;
    });

    stepBtns.forEach((btn, idx) => {
      btn.setAttribute('aria-current', idx === activeIdx ? 'step' : 'false');
      btn.setAttribute('data-current', idx === activeIdx ? 'step' : 'false');
    });
  };

  const tick = (now) => {
    rafId = 0;
    if (disposed) return;
    const dt = lastTs ? Math.min(0.08, Math.max(0.004, (now - lastTs) / 1000)) : 0.0167;
    lastTs = now;
    tgtP = computeP();
    const dp = tgtP - curP;
    if (Math.abs(dp) > 0.0006) {
      curP += dp * Math.min(1, 1 - Math.exp(-dt * 14));
      apply(curP);
      rafId = requestAnimationFrame(tick);
    } else {
      lastTs = 0;
      curP = tgtP;
      apply(curP);
    }
  };

  const handleScroll = () => {
    if (!disposed && !rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  window.addEventListener('scroll', handleScroll, { signal, passive: true });
  window.addEventListener('resize', handleScroll, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  curP = computeP();
  apply(curP);
}
