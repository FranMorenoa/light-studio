export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-film-reel-premiere') || root;
  const gate = host.querySelector('.se-hfrp-gate');
  const frameEls = [...host.querySelectorAll('.se-hfrp-frame')];
  if (!gate || frameEls.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };

  host.classList.add('se-js-active');

  const sticky = document.createElement('div');
  sticky.className = 'se-hfrp-sticky';
  sticky.append(gate);

  const heroFrame = frameEls[frameEls.length - 1];
  const heroImg = heroFrame?.querySelector('img');
  const heroStage = document.createElement('div');
  heroStage.className = 'se-hfrp-hero';
  if (heroImg) {
    const img = document.createElement('img');
    img.src = heroImg.currentSrc || heroImg.src;
    img.alt = heroImg.alt || '';
    heroStage.append(img);
  }
  const scrim = document.createElement('div');
  scrim.className = 'se-hfrp-scrim';
  scrim.setAttribute('aria-hidden', 'true');
  heroStage.append(scrim);

  const ticks = document.createElement('div');
  ticks.className = 'se-hfrp-ticks';
  ticks.setAttribute('aria-hidden', 'true');

  sticky.append(heroStage, ticks);
  stamp(sticky);
  host.append(sticky);

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth01 = (t) => {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  };

  let curP = 0;
  let tgtP = 0;
  let rafId = 0;
  let lastTs = 0;
  let disposed = false;

  const computeP = () => {
    const rect = host.getBoundingClientRect();
    const vh = Math.max(320, window.innerHeight || 900);
    const span = Math.max(1, rect.height - vh);
    return clamp01(-rect.top / span);
  };

  const apply = (p) => {
    const tAdv = smooth01(clamp01((p - 0.04) / 0.62));
    const tLock = smooth01(clamp01((p - 0.56) / 0.28));

    const sc = 0.92 + tLock * 0.08;
    const stride = 104 - tLock * 4;
    const tx0 = -tAdv * stride;
    const tx1 = (1 - tAdv) * stride;

    gate.style.opacity = tAdv >= 0.99 ? '0' : '1';
    gate.style.transform = `translate3d(${tx0.toFixed(2)}%, 0, 0) scale(${sc.toFixed(4)})`;
    gate.style.pointerEvents = tAdv < 0.35 ? 'auto' : 'none';

    heroStage.style.opacity = tAdv <= 0.004 ? '0' : '1';
    heroStage.style.transform =
      tLock >= 0.994 && tAdv >= 0.994
        ? 'none'
        : `translate3d(${tx1.toFixed(2)}%, 0, 0) scale(${sc.toFixed(4)})`;
    const hImg = heroStage.querySelector('img');
    if (hImg) {
      hImg.style.transform =
        tAdv >= 0.994
          ? 'none'
          : `translate3d(${(-(1 - tAdv) * 14).toFixed(1)}%, 0, 0) scale(${(1.08 - tAdv * 0.08).toFixed(4)})`;
    }
    ticks.style.opacity = ((1 - tLock) * 0.72).toFixed(3);
  };

  const tick = (now) => {
    rafId = 0;
    if (disposed) return;
    const dt = lastTs ? Math.min(0.08, Math.max(0.004, (now - lastTs) / 1000)) : 0.0167;
    lastTs = now;
    tgtP = computeP();
    const dp = tgtP - curP;
    if (Math.abs(dp) > 0.0006) {
      curP += dp * Math.min(1, 1 - Math.exp(-dt * 14));
      apply(curP);
      rafId = requestAnimationFrame(tick);
    } else {
      lastTs = 0;
      curP = tgtP;
      apply(curP);
    }
  };

  const handleScroll = () => {
    if (!disposed && !rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  window.addEventListener('scroll', handleScroll, { signal, passive: true });
  window.addEventListener('resize', handleScroll, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  curP = computeP();
  apply(curP);
}
