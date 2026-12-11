export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-letterbox') || root;
  const topBar = host.querySelector('.se-lb-top');
  const screen = host.querySelector('.se-lb-screen');
  const botBar = host.querySelector('.se-lb-bottom');
  const plates = [...host.querySelectorAll('.se-lb-plate')];
  if (!topBar || !screen || plates.length === 0) return;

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
  sticky.className = 'se-lb-sticky';
  while (host.firstChild) sticky.append(host.firstChild);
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
    const tOpen = smooth01(clamp01((p - 0.04) / 0.56));
    const tSwap = plates.length > 1 ? smooth01(clamp01((p - 0.34) / 0.44)) : 0;

    topBar.style.transform =
      tOpen > 0.002 ? `translate3d(0, ${(-tOpen * 110).toFixed(2)}%, 0)` : 'none';
    topBar.style.opacity = clamp01(1 - tOpen * 1.35).toFixed(3);
    topBar.style.pointerEvents = tOpen < 0.35 ? 'auto' : 'none';

    if (botBar) {
      botBar.style.transform =
        tOpen > 0.002 ? `translate3d(0, ${(tOpen * 110).toFixed(2)}%, 0)` : 'none';
      botBar.style.opacity = clamp01(1 - tOpen * 1.35).toFixed(3);
      botBar.style.pointerEvents = tOpen < 0.35 ? 'auto' : 'none';
    }

    const p1 = plates[0];
    const img1 = p1?.querySelector('img');
    if (img1) {
      img1.style.transform = `scale(${(1.06 - tOpen * 0.06).toFixed(4)}) translate3d(${(-tSwap * 8).toFixed(2)}%, 0, 0)`;
    }

    if (plates[1]) {
      const p2 = plates[1];
      const img2 = p2.querySelector('img');
      if (tSwap <= 0.002) {
        p2.style.opacity = '0';
        p2.style.clipPath = 'inset(0 0 0 100%)';
      } else if (tSwap >= 0.992) {
        p2.style.opacity = '1';
        p2.style.clipPath = 'none';
        if (img2) img2.style.transform = 'none';
      } else {
        p2.style.opacity = '1';
        p2.style.clipPath = `inset(0 0 0 ${((1 - tSwap) * 100).toFixed(2)}%)`;
        if (img2) img2.style.transform = `scale(${(1.06 - tSwap * 0.06).toFixed(4)})`;
      }
    }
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
