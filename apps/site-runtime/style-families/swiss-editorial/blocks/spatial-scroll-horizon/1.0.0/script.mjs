export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-ssh');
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

  const track = section.querySelector('.se-ssh-track');
  const cards = Array.from(section.querySelectorAll('.se-ssh-card'));
  if (!track || cards.length < 2 || reducedMotion) return;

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

  const sticky = make('div', 'se-ssh-sticky');
  section.appendChild(sticky);
  sticky.appendChild(track);

  const hud = make('div', 'se-ssh-hud');
  const countEl = make('span', '', `01 / ${pad2(cards.length)}`);
  const bar = make('div', 'se-ssh-bar');
  bar.setAttribute('aria-hidden', 'true');
  const barFill = make('span', 'se-ssh-bar-fill');
  bar.appendChild(barFill);

  const pillsWrap = make('div', 'se-ssh-pills');
  pillsWrap.setAttribute('role', 'group');
  pillsWrap.setAttribute(
    'aria-label',
    tr('横向画幅切换', '橫向畫幅切換', 'Horizontal plates', '横スクロール作品'),
  );

  const pills = cards.map((_, i) => {
    const btn = make('button', 'se-ssh-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        if (window.innerWidth < 768) {
          cards[i].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
          return;
        }
        const vh = Math.max(1, window.innerHeight || 900);
        const secTop = window.scrollY + section.getBoundingClientRect().top;
        const travel = Math.max(1, section.offsetHeight - vh);
        const ratio = cards.length <= 1 ? 0 : i / (cards.length - 1);
        window.scrollTo({ top: secTop + ratio * travel, behavior: 'smooth' });
      },
      { signal },
    );
    pillsWrap.appendChild(btn);
    return btn;
  });

  hud.append(countEl, bar, pillsWrap);
  sticky.appendChild(hud);

  function updateSizing() {
    if (window.innerWidth < 768) {
      section.style.minBlockSize = '';
      track.style.transform = '';
      return;
    }
    const vh = Math.max(600, window.innerHeight || 900);
    const maxShift = Math.max(0, track.scrollWidth - sticky.clientWidth);
    const needed = Math.max(vh * 2.1, vh + maxShift * 0.9);
    section.style.minBlockSize = `${Math.round(needed)}px`;
  }

  function sync() {
    rafId = 0;
    if (window.innerWidth < 768) {
      track.style.transform = '';
      return;
    }
    const vh = Math.max(1, window.innerHeight || 900);
    const secRect = section.getBoundingClientRect();
    const travel = Math.max(1, secRect.height - vh);
    const prog = Math.max(0, Math.min(1, -secRect.top / travel));

    const maxShift = Math.max(0, track.scrollWidth - sticky.clientWidth);
    track.style.transform = `translate3d(${-(prog * maxShift).toFixed(1)}px, 0, 0)`;
    barFill.style.transform = `scaleX(${prog.toFixed(3)})`;

    const activeIdx = Math.min(cards.length - 1, Math.round(prog * (cards.length - 1)));
    countEl.textContent = `${pad2(activeIdx + 1)} / ${pad2(cards.length)}`;
    pills.forEach((p, i) => {
      p.setAttribute('aria-pressed', i === activeIdx ? 'true' : 'false');
      p.setAttribute('data-pressed', i === activeIdx ? 'true' : 'false');
    });
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.classList.add('se-js-active');
  updateSizing();
  sync();

  window.addEventListener('scroll', scheduleSync, { passive: true, signal });
  window.addEventListener(
    'resize',
    () => {
      updateSizing();
      scheduleSync();
    },
    { passive: true, signal },
  );

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      section.style.minBlockSize = '';
      track.style.transform = '';
      section.appendChild(track);
      sticky.remove();
    },
    { once: true },
  );
}
