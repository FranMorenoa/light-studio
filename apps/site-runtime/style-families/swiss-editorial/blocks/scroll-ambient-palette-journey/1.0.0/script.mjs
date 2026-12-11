const PALETTE_STOPS = [
  [218, 152, 74],
  [194, 114, 72],
  [78, 134, 146],
  [74, 118, 174],
];

function lerpColor(t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (PALETTE_STOPS.length - 1);
  const idx = Math.min(PALETTE_STOPS.length - 2, Math.floor(scaled));
  const f = scaled - idx;
  const a = PALETTE_STOPS[idx];
  const b = PALETTE_STOPS[idx + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-sap');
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

  const rail = section.querySelector('.se-sap-rail');
  const spectrum = section.querySelector('.se-sap-spectrum');
  const chapters = Array.from(section.querySelectorAll('.se-sap-chapter'));
  if (!rail || !spectrum || !chapters.length) return;

  const isCoolToWarm =
    (params?.temperatureArc || section.dataset.psbParamTemperaturearc) === 'cool-to-warm';
  const railCounters = Array.from(rail.querySelectorAll('.se-counter'));
  if (isCoolToWarm && railCounters.length >= 2) {
    railCounters[0].textContent = '7400K';
    railCounters[1].textContent = '2900K';
  }

  const cursor = make('span', 'se-sap-cursor');
  spectrum.appendChild(cursor);
  const liveEl = make('span', 'se-sap-live', isCoolToWarm ? '7400K' : '2900K');
  rail.appendChild(liveEl);

  let rafId = 0;

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const secRect = section.getBoundingClientRect();
    const span = Math.max(1, secRect.height - vh * 0.4);
    const prog = Math.max(0, Math.min(1, (-secRect.top + vh * 0.3) / span));

    const colorT = isCoolToWarm ? 1 - prog : prog;
    const kelvin = Math.round(2900 + colorT * (7400 - 2900));
    liveEl.textContent = `${kelvin}K`;
    cursor.style.insetInlineStart = `${(prog * 100).toFixed(1)}%`;

    const [r, g, b] = lerpColor(colorT);
    const deep = (params?.washDepth || section.dataset.psbParamWashdepth) === 'deep';
    const isLight = document.body?.dataset?.psbLight === 'true';
    const alpha = deep ? (isLight ? 0.14 : 0.2) : isLight ? 0.08 : 0.11;
    section.style.background = `radial-gradient(ellipse 90% 55% at 50% 35%, rgba(${r}, ${g}, ${b}, ${alpha}), transparent 85%)`;

    const focusY = vh * 0.48;
    let bestIdx = 0;
    let bestDist = Infinity;
    chapters.forEach((ch, i) => {
      const rect = ch.getBoundingClientRect();
      const dist = Math.abs(rect.top + rect.height * 0.5 - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });
    chapters.forEach((ch, i) => {
      ch.setAttribute('data-active', i === bestIdx ? 'true' : 'false');
    });
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.classList.add('se-js-active');
  if (!reducedMotion) {
    window.addEventListener('scroll', scheduleSync, { passive: true, signal });
    window.addEventListener('resize', scheduleSync, { passive: true, signal });
    sync();
  } else {
    chapters.forEach((ch) => ch.setAttribute('data-active', 'true'));
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      section.style.background = '';
      cursor.remove();
      liveEl.remove();
      chapters.forEach((ch) => ch.removeAttribute('data-active'));
    },
    { once: true },
  );
}
