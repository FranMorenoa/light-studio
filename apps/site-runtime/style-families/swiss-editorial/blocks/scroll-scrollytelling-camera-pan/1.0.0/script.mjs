const PAN_TARGETS = [
  { scale: 1.0, ox: 50, oy: 50 },
  { scale: 1.26, ox: 36, oy: 42 },
  { scale: 1.32, ox: 64, oy: 46 },
  { scale: 1.24, ox: 48, oy: 62 },
  { scale: 1.04, ox: 50, oy: 50 },
];

export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-scp');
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

  const beats = Array.from(section.querySelectorAll('.se-scp-beat'));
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

  let activeIdx = 0;
  let rafId = 0;

  const hud = make('div', 'se-scp-hud');
  const meta = make('div', 'se-scp-hud-meta');
  const readout = make('span', 'se-scp-hud-readout', `01 / ${pad2(beats.length)}`);
  const zoomLabel = make('span', '', '1.00×');
  meta.append(readout, zoomLabel);

  const nav = make('div', 'se-scp-hud-nav');
  nav.setAttribute('role', 'group');
  nav.setAttribute(
    'aria-label',
    tr('微距导览步骤', '微距導覽步驟', 'Macro tour steps', 'マクロ巡回ステップ'),
  );

  const buttons = beats.map((beat, i) => {
    const btn = make('button', 'se-scp-hud-btn', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        activeIdx = i;
        updateBeatState(i, 0.55);
        beat.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    nav.appendChild(btn);
    return btn;
  });

  hud.append(meta, nav);

  const essayCol = section.querySelector('.se-scp-essay-col');
  const grid = section.querySelector('.se-scp-grid');
  if (essayCol) {
    essayCol.appendChild(hud);
  } else if (grid) {
    grid.insertBefore(hud, grid.firstChild);
  }

  function updateBeatState(idx, localProgress) {
    activeIdx = Math.max(0, Math.min(beats.length - 1, idx));
    readout.textContent = `${pad2(activeIdx + 1)} / ${pad2(beats.length)}`;
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === activeIdx ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === activeIdx ? 'true' : 'false');
    });
    beats.forEach((beat, i) => {
      const isAct = i === activeIdx;
      beat.setAttribute('data-active', isAct ? 'true' : 'false');
      const img = beat.querySelector('.se-scp-viewport img');
      if (!img) return;
      if (reducedMotion || !isAct) {
        img.style.transform = '';
        img.style.transformOrigin = '';
        return;
      }
      const tgt = PAN_TARGETS[i % PAN_TARGETS.length];
      const eased = Math.sin(Math.max(0, Math.min(1, localProgress)) * Math.PI);
      const scale = 1 + (tgt.scale - 1) * (0.35 + 0.65 * eased);
      img.style.transformOrigin = `${tgt.ox}% ${tgt.oy}%`;
      img.style.transform = `scale(${scale.toFixed(3)})`;
      if (isAct) {
        zoomLabel.textContent = `${scale.toFixed(2)}×`;
      }
    });
    if (reducedMotion) {
      zoomLabel.textContent = '1.00×';
    }
  }

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const focusY = vh * 0.46;
    let bestIdx = 0;
    let bestDist = Infinity;
    let bestProg = 0.5;

    beats.forEach((beat, i) => {
      const rect = beat.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
        bestProg = Math.max(0, Math.min(1, (vh * 0.85 - center) / Math.max(120, vh * 0.7)));
      }
    });

    updateBeatState(bestIdx, bestProg);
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
    updateBeatState(0, 0);
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      hud.remove();
      beats.forEach((beat) => {
        beat.removeAttribute('data-active');
        const img = beat.querySelector('.se-scp-viewport img');
        if (img) {
          img.style.transform = '';
          img.style.transformOrigin = '';
        }
      });
    },
    { once: true },
  );
}
