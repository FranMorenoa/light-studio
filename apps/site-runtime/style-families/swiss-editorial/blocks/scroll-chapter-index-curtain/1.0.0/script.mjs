export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-sci');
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

  const bar = section.querySelector('.se-sci-bar');
  const rule = section.querySelector('.se-sci-rule');
  const vols = Array.from(section.querySelectorAll('.se-sci-vol'));
  if (!bar || !rule || !vols.length) return;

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

  const fill = make('span', 'se-sci-rule-fill');
  rule.appendChild(fill);

  const countEl = make('span', 'se-counter', `VOL 01 / ${pad2(vols.length)}`);
  const nav = make('div', 'se-sci-vols-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('回顾卷册导航', '回顧卷冊導覽', 'Retrospective volumes', '回顧巻一覧'),
  );

  const buttons = vols.map((vol, i) => {
    const btn = make('button', 'se-sci-vol-btn', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        vol.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    nav.appendChild(btn);
    return btn;
  });

  bar.append(countEl, nav);

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const secRect = section.getBoundingClientRect();
    const span = Math.max(1, secRect.height - vh * 0.4);
    const prog = Math.max(0, Math.min(1, (-secRect.top + vh * 0.3) / span));
    fill.style.transform = `scaleX(${prog.toFixed(3)})`;

    const focusY = vh * 0.46;
    let bestIdx = 0;
    let bestDist = Infinity;
    vols.forEach((vol, i) => {
      const rect = vol.getBoundingClientRect();
      const dist = Math.abs(rect.top + rect.height * 0.5 - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    countEl.textContent = `VOL ${pad2(bestIdx + 1)} / ${pad2(vols.length)}`;
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === bestIdx ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === bestIdx ? 'true' : 'false');
    });
    vols.forEach((vol, i) => {
      vol.setAttribute('data-active', i === bestIdx ? 'true' : 'false');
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
      fill.remove();
      countEl.remove();
      nav.remove();
      vols.forEach((v) => v.removeAttribute('data-active'));
    },
    { once: true },
  );
}
