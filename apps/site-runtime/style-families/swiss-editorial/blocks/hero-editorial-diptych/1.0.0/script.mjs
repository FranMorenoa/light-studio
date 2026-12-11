export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-editorial-diptych') || root;
  const stage = host.querySelector('.se-hed-stage');
  const grid = host.querySelector('.se-hed-grid');
  const panes = [...host.querySelectorAll('.se-hed-pane')];
  const center = host.querySelector('.se-hed-center');
  if (!stage || !grid || panes.length === 0) return;

  host.classList.add('se-js-active');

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
    const isMob = (window.innerWidth || 1200) <= 767;
    const tSlide = smooth01(clamp01((p - 0.04) / 0.72));
    const tOut = smooth01(clamp01((p - 0.05) / 0.36));

    panes.forEach((pane, idx) => {
      const img = pane.querySelector('img');
      if (!img) return;
      const dir = idx % 2 === 0 ? -1 : 1;
      if (isMob) {
        const shiftX = dir * tSlide * 5;
        img.style.transform = `translate3d(${shiftX.toFixed(2)}%, 0, 0) scale(${(1.08 - tSlide * 0.05).toFixed(4)})`;
      } else {
        const shiftY = dir * tSlide * 8;
        img.style.transform = `translate3d(0, ${shiftY.toFixed(2)}%, 0) scale(${(1.1 - tSlide * 0.06).toFixed(4)})`;
      }
    });

    if (center) {
      const op = clamp01(1 - tOut * 1.15);
      center.style.opacity = Math.max(0.18, op).toFixed(3);
      center.style.transform = `translate3d(0, ${(-tOut * 28).toFixed(1)}px, 0) scale(${(1 - tOut * 0.04).toFixed(4)})`;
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
