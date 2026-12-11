export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-tew');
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

  const essayEls = Array.from(section.querySelectorAll('.se-tew-essay > *'));
  const plates = Array.from(section.querySelectorAll('.se-tew-plate'));
  const targets = [...essayEls, ...plates];
  if (!targets.length || reducedMotion) return;

  const barWrap = make('div', 'se-tew-progress');
  const barTrack = make('div', 'se-tew-progress-bar');
  barTrack.setAttribute('aria-hidden', 'true');
  const barFill = make('div', 'se-tew-progress-fill');
  barTrack.appendChild(barFill);
  const pctEl = make('span', '', '0%');
  barWrap.append(barTrack, pctEl);

  const wrap = section.querySelector('.se-tew-wrap');
  if (wrap) {
    wrap.insertBefore(barWrap, wrap.firstChild);
  }

  let rafId = 0;

  function sync() {
    rafId = 0;
    const vh = Math.max(1, window.innerHeight || 900);
    const focusY = vh * 0.52;
    const band = Math.max(180, vh * 0.42);
    let litCount = 0;

    targets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const passed = center <= focusY;
      const dist = passed ? Math.max(0, (focusY - center) * 0.25) : Math.abs(center - focusY);
      const raw = 1 - Math.min(1, dist / band);
      const lit = Math.max(0, Math.min(1, raw));
      const opacity = 0.28 + 0.72 * lit;
      el.style.opacity = opacity.toFixed(3);
      if (el.classList.contains('se-tew-plate')) {
        const lift = (1 - lit) * 10;
        el.style.transform = `translate3d(0, ${lift.toFixed(1)}px, 0)`;
      }
      const isLit = lit >= 0.58;
      el.setAttribute('data-lit', isLit ? 'true' : 'false');
      if (isLit || passed) litCount += 1;
    });

    const secRect = section.getBoundingClientRect();
    const totalScroll = Math.max(1, secRect.height - vh * 0.45);
    const ratio = Math.max(0, Math.min(1, (-secRect.top + vh * 0.35) / totalScroll));
    const displayRatio = Math.max(ratio, litCount / Math.max(1, targets.length));
    barFill.style.transform = `scaleX(${Math.min(1, displayRatio).toFixed(3)})`;
    pctEl.textContent = `${Math.round(Math.min(1, displayRatio) * 100)}%`;
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.classList.add('se-js-active');
  window.addEventListener('scroll', scheduleSync, { passive: true, signal });
  window.addEventListener('resize', scheduleSync, { passive: true, signal });
  sync();

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      barWrap.remove();
      targets.forEach((el) => {
        el.style.opacity = '';
        el.style.transform = '';
        el.removeAttribute('data-lit');
      });
    },
    { once: true },
  );
}
