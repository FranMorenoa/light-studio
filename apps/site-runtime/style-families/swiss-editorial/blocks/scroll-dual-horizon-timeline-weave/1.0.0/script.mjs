export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-sdw');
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

  const wrap = section.querySelector('.se-sdw-wrap');
  const stage = section.querySelector('.se-sdw-stage');
  const cards = Array.from(section.querySelectorAll('.se-sdw-card'));
  if (!wrap || !stage || !cards.length) return;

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

  const nav = make('div', 'se-sdw-nav');
  const readout = make('span', '', `01 / ${pad2(cards.length)}`);
  const pillsWrap = make('div', 'se-sdw-pills');
  pillsWrap.setAttribute('role', 'group');
  pillsWrap.setAttribute(
    'aria-label',
    tr('时间轴条目', '時間軸條目', 'Timeline entries', 'タイムライン項目'),
  );

  const pills = cards.map((card, i) => {
    const btn = make('button', 'se-sdw-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        card.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    pillsWrap.appendChild(btn);
    return btn;
  });

  nav.append(readout, pillsWrap);
  wrap.insertBefore(nav, stage);

  const spineFill = make('div', 'se-sdw-spine-fill');
  spineFill.setAttribute('aria-hidden', 'true');
  if (cards.length > 1) {
    stage.appendChild(spineFill);
  }

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const stageRect = stage.getBoundingClientRect();
    const span = Math.max(1, stageRect.height - vh * 0.25);
    const prog = Math.max(0, Math.min(1, (-stageRect.top + vh * 0.55) / span));
    spineFill.style.transform = `scaleY(${prog.toFixed(3)})`;

    const focusY = vh * 0.48;
    const revealLine = vh * 0.84;
    let bestIdx = 0;
    let bestDist = Infinity;

    cards.forEach((card, i) => {
      const rect = card.getBoundingClientRect();
      const lit = rect.top <= revealLine;
      card.setAttribute('data-lit', lit ? 'true' : 'false');
      const dist = Math.abs(rect.top + rect.height * 0.5 - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    readout.textContent = `${pad2(bestIdx + 1)} / ${pad2(cards.length)}`;
    pills.forEach((p, i) => {
      p.setAttribute('aria-pressed', i === bestIdx ? 'true' : 'false');
      p.setAttribute('data-pressed', i === bestIdx ? 'true' : 'false');
    });
    cards.forEach((card, i) => {
      card.setAttribute('data-active', i === bestIdx ? 'true' : 'false');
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
    cards.forEach((c) => c.setAttribute('data-lit', 'true'));
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      nav.remove();
      spineFill.remove();
      cards.forEach((card) => {
        card.removeAttribute('data-lit');
        card.removeAttribute('data-active');
      });
    },
    { once: true },
  );
}
