function formatSmpte(progress, totalScenes) {
  const totalFrames = Math.max(24, totalScenes * 72);
  const frameIdx = Math.round(Math.max(0, Math.min(1, progress)) * totalFrames);
  const fps = 24;
  const f = frameIdx % fps;
  const totalSec = Math.floor(frameIdx / fps);
  const s = totalSec % 60;
  const m = Math.floor(totalSec / 60) % 60;
  const p = (n) => String(n).padStart(2, '0');
  return `TC 01:${p(m)}:${p(s)}:${p(f)}`;
}

export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-sfs');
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

  const slate = section.querySelector('.se-sfs-slate');
  const scenes = Array.from(section.querySelectorAll('.se-sfs-scene'));
  if (!slate || !scenes.length) return;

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

  const readout = make('div', 'se-sfs-slate-readout');
  const tcEl = make('span', 'se-sfs-tc', 'TC 01:00:00:00');
  const sceneEl = make('span', '', `SCENE 01 / ${pad2(scenes.length)}`);
  readout.append(tcEl, sceneEl);

  const ticks = make('div', 'se-sfs-ticks');
  ticks.setAttribute('role', 'group');
  ticks.setAttribute(
    'aria-label',
    tr('故事板场次', '故事板場次', 'Storyboard scenes', 'ストーリーボード場面'),
  );

  const buttons = scenes.map((sc, i) => {
    const btn = make('button', 'se-sfs-tick', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        sc.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    ticks.appendChild(btn);
    return btn;
  });

  slate.append(readout, ticks);

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const secRect = section.getBoundingClientRect();
    const span = Math.max(1, secRect.height - vh * 0.35);
    const prog = Math.max(0, Math.min(1, (-secRect.top + vh * 0.3) / span));

    const focusY = vh * 0.48;
    let bestIdx = 0;
    let bestDist = Infinity;
    scenes.forEach((sc, i) => {
      const rect = sc.getBoundingClientRect();
      const dist = Math.abs(rect.top + rect.height * 0.5 - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });

    tcEl.textContent = formatSmpte(prog, scenes.length);
    sceneEl.textContent = `SCENE ${pad2(bestIdx + 1)} / ${pad2(scenes.length)}`;
    buttons.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', i === bestIdx ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === bestIdx ? 'true' : 'false');
    });
    scenes.forEach((sc, i) => {
      sc.setAttribute('data-active', i === bestIdx ? 'true' : 'false');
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
      readout.remove();
      ticks.remove();
      scenes.forEach((sc) => sc.removeAttribute('data-active'));
    },
    { once: true },
  );
}
