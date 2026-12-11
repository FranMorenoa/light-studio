export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-ssk');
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

  const cards = Array.from(section.querySelectorAll('.se-ssk-card'));
  const stack = section.querySelector('.se-ssk-stack');
  if (!cards.length || !stack) return;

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

  const hud = make('div', 'se-ssk-hud');
  const readout = make('span', 'se-counter', `SHUTTER 01 / ${pad2(cards.length)}`);
  const nav = make('div', 'se-ssk-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('快门叠卡切换', '快門疊卡切換', 'Shutter stack cards', 'シャッタースタックカード'),
  );

  const buttons = cards.map((card, i) => {
    const btn = make('button', 'se-ssk-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        card.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
      },
      { signal },
    );
    nav.appendChild(btn);
    return btn;
  });

  if (cards.length > 1) {
    hud.append(readout, nav);
    section.insertBefore(hud, stack);
  }

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const isDesktop = window.innerWidth >= 768 && !reducedMotion;
    let bestIdx = 0;

    cards.forEach((card, i) => {
      const rect = card.getBoundingClientRect();
      if (rect.top <= vh * 0.45) {
        bestIdx = i;
      }
      if (!isDesktop) {
        card.style.transform = '';
        card.style.filter = '';
        return;
      }
      const nextCard = cards[i + 1];
      if (!nextCard) {
        card.style.transform = '';
        card.style.filter = '';
        return;
      }
      const nextRect = nextCard.getBoundingClientRect();
      const overlap = Math.max(0, Math.min(1, (vh - nextRect.top) / Math.max(240, vh * 0.85)));
      const sc = 1 - overlap * 0.045;
      const br = 1 - overlap * 0.16;
      card.style.transform = `scale(${sc.toFixed(3)})`;
      card.style.filter = `brightness(${br.toFixed(2)})`;
    });

    readout.textContent = `SHUTTER ${pad2(bestIdx + 1)} / ${pad2(cards.length)}`;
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
      cards.forEach((card) => {
        card.style.transform = '';
        card.style.filter = '';
      });
    },
    { once: true },
  );
}
