export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-scroll-beats');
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

  const beats = Array.from(section.querySelectorAll('.se-sb-beat'));
  if (!beats.length) return;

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

  const spine = make('div', 'se-sb-spine');
  const head = make('div', 'se-sb-spine-head');
  const countEl = make('span', '', `01 / ${pad2(beats.length)}`);
  head.appendChild(countEl);

  const track = make('div', 'se-sb-spine-track');
  track.setAttribute('aria-hidden', 'true');
  const fill = make('div', 'se-sb-spine-fill');
  track.appendChild(fill);

  const dotsWrap = make('div', 'se-sb-dots');
  dotsWrap.setAttribute('role', 'group');
  dotsWrap.setAttribute(
    'aria-label',
    tr('章节画幅', '章節畫幅', 'Chapter plates', 'チャプター作品'),
  );

  const dotButtons = beats.map((beat, i) => {
    const btn = make('button', 'se-sb-dot', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        applyActive(i);
        beat.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    dotsWrap.appendChild(btn);
    return btn;
  });

  spine.append(head, track, dotsWrap);

  const proseCol = section.querySelector('.se-sb-prose');
  const grid = section.querySelector('.se-sb-grid');
  if (proseCol) {
    proseCol.appendChild(spine);
  } else if (grid) {
    grid.insertBefore(spine, grid.firstChild);
  }

  function applyActive(idx) {
    const clamped = Math.max(0, Math.min(beats.length - 1, idx));
    countEl.textContent = `${pad2(clamped + 1)} / ${pad2(beats.length)}`;
    const ratio = beats.length <= 1 ? 1 : (clamped + 1) / beats.length;
    fill.style.transform = `scaleX(${ratio.toFixed(3)})`;
    dotButtons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === clamped ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === clamped ? 'true' : 'false');
    });
    beats.forEach((beat, i) => {
      beat.setAttribute('data-active', i === clamped ? 'true' : 'false');
    });
  }

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const focusY = vh * 0.45;
    let bestIdx = 0;
    let bestDist = Infinity;
    beats.forEach((beat, i) => {
      const rect = beat.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });
    applyActive(bestIdx);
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
    applyActive(0);
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      spine.remove();
      beats.forEach((beat) => beat.removeAttribute('data-active'));
    },
    { once: true },
  );
}
