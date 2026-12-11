export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-scroll-crescendo');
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

  const steps = Array.from(section.querySelectorAll('.se-sc-step'));
  if (!steps.length) return;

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

  const hud = make('div', 'se-sc-hud');
  const meta = make('div', 'se-sc-hud-meta');
  const countEl = make('span', '', `01 / ${pad2(steps.length)}`);
  const scaleEl = make('span', 'se-sc-hud-scale', '1.00×');
  meta.append(countEl, scaleEl);

  const nav = make('div', 'se-sc-hud-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('渐进尺度画幅', '漸進尺度畫幅', 'Scale crescendo plates', 'スケール段階作品'),
  );

  const buttons = steps.map((step, i) => {
    const btn = make('button', 'se-sc-hud-btn', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        step.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    nav.appendChild(btn);
    return btn;
  });

  hud.append(meta, nav);
  const stream = section.querySelector('.se-sc-stream');
  if (stream) {
    section.insertBefore(hud, stream);
  }

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const focusY = vh * 0.5;
    const band = Math.max(240, vh * 0.65);

    let bestIdx = 0;
    let bestDist = Infinity;
    let bestScale = 1;

    steps.forEach((step, i) => {
      const rect = step.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      const proximity = Math.max(0, 1 - Math.min(1, dist / band));
      const scale = reducedMotion ? 1 : 0.88 + 0.12 * proximity;
      const opacity = reducedMotion ? 1 : 0.62 + 0.38 * proximity;

      if (!reducedMotion) {
        step.style.transform = `scale(${scale.toFixed(3)})`;
        step.style.opacity = opacity.toFixed(3);
      }

      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        bestScale = scale;
      }
    });

    countEl.textContent = `${pad2(bestIdx + 1)} / ${pad2(steps.length)}`;
    scaleEl.textContent = `${bestScale.toFixed(2)}×`;
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === bestIdx ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === bestIdx ? 'true' : 'false');
    });
    steps.forEach((step, i) => {
      step.setAttribute('data-active', i === bestIdx ? 'true' : 'false');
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
  } else {
    scaleEl.textContent = '1.00×';
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      hud.remove();
      steps.forEach((step) => {
        step.style.transform = '';
        step.style.opacity = '';
        step.removeAttribute('data-active');
      });
    },
    { once: true },
  );
}
