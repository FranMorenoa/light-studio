export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-lens-focus-cover') || root;
  const backdrop = host.querySelector('.se-hlfc-backdrop');
  const titlecard = host.querySelector('.se-hlfc-titlecard');
  const plates = [...host.querySelectorAll('.se-hlfc-plate')];
  if (!backdrop || !titlecard || plates.length === 0) return;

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
  sticky.className = 'se-hlfc-sticky';
  while (host.firstChild) sticky.append(host.firstChild);

  const badge = document.createElement('span');
  badge.className = 'se-counter se-hlfc-focusbadge';
  badge.textContent = 'f/1.4 · 1.2m → ∞';
  sticky.append(badge);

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
    const tPull1 = smooth01(clamp01((p - 0.03) / 0.44));
    const tPull2 = plates.length > 1 ? smooth01(clamp01((p - 0.56) / 0.36)) : 0;

    const cardOp = clamp01(1 - tPull1 * 1.4);
    const cardBlur = (tPull1 * 14).toFixed(1);
    titlecard.style.opacity = cardOp.toFixed(3);
    titlecard.style.filter = tPull1 > 0.01 ? `blur(${cardBlur}px)` : 'none';
    titlecard.style.transform = `translate3d(0, ${(-tPull1 * 26).toFixed(1)}px, 0) scale(${(1 + tPull1 * 0.05).toFixed(4)})`;
    titlecard.style.pointerEvents = cardOp > 0.35 ? 'auto' : 'none';

    const maxBlur = params?.focusDepth === 'sharp' ? 4 : 16;
    const p1 = plates[0];
    const img1 = p1?.querySelector('img');
    if (img1) {
      const blur1 = (1 - tPull1) * maxBlur + tPull2 * 14;
      const bright1 = 0.72 + tPull1 * 0.28 - tPull2 * 0.32;
      const sc1 = 1.07 - tPull1 * 0.07 + tPull2 * 0.08;
      if (p1) p1.style.opacity = tPull2 >= 0.994 ? '0' : '1';
      img1.style.filter =
        blur1 > 0.12 || bright1 < 0.996
          ? `blur(${blur1.toFixed(2)}px) brightness(${bright1.toFixed(3)})`
          : 'none';
      img1.style.transform = Math.abs(sc1 - 1) > 0.0006 ? `scale(${sc1.toFixed(4)})` : 'none';
    }

    if (plates[1]) {
      const p2 = plates[1];
      const img2 = p2.querySelector('img');
      if (tPull2 <= 0.002) {
        p2.style.opacity = '0';
        p2.style.maskImage = 'none';
        p2.style.webkitMaskImage = 'none';
      } else if (tPull2 >= 0.992) {
        p2.style.opacity = '1';
        p2.style.maskImage = 'none';
        p2.style.webkitMaskImage = 'none';
        if (img2) {
          img2.style.filter = 'none';
          img2.style.transform = 'none';
        }
      } else {
        p2.style.opacity = clamp01(tPull2 * 1.45).toFixed(3);
        const r1 = (tPull2 * 116 - 12).toFixed(1);
        const r2 = (tPull2 * 124 + 16).toFixed(1);
        const m = `radial-gradient(circle at 50% 50%, #000 ${r1}%, transparent ${r2}%)`;
        p2.style.maskImage = m;
        p2.style.webkitMaskImage = m;
        if (img2) {
          const blur2 = (1 - Math.pow(tPull2, 0.55)) * 12;
          img2.style.filter = blur2 > 0.12 ? `blur(${blur2.toFixed(2)}px)` : 'none';
          img2.style.transform = `scale(${(1.07 - tPull2 * 0.07).toFixed(4)})`;
        }
      }
    }

    badge.textContent =
      tPull1 > 0.82 ? '∞ LOCK · SHARP FOCUS' : `f/1.4 · PULL ${Math.round(tPull1 * 100)}%`;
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
