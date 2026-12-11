export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-horizon-mist') || root;
  const stack = host.querySelector('.se-hhm-stack');
  const cover = host.querySelector('.se-hhm-cover');
  const plates = [...host.querySelectorAll('.se-hhm-fig')];
  if (!stack || plates.length === 0) return;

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
    const tRise = smooth01(clamp01((p - 0.02) / 0.48));
    const tMelt = plates.length > 1 ? smooth01(clamp01((p - 0.54) / 0.38)) : 0;

    const l1 = plates[0]?.querySelector('.se-hhm-mistwrap');
    const img1 = l1?.querySelector('img');
    if (l1) {
      if (tRise >= 0.992 || params?.featherEdge === 'crisp') {
        l1.style.maskImage = 'none';
        l1.style.webkitMaskImage = 'none';
      } else {
        const s1 = ((isMob ? 42 : 26) + tRise * (isMob ? 74 : 90)).toFixed(1);
        const s2 = ((isMob ? 72 : 64) + tRise * (isMob ? 72 : 76)).toFixed(1);
        const m = `linear-gradient(to top, #000 ${s1}%, transparent ${s2}%)`;
        l1.style.maskImage = m;
        l1.style.webkitMaskImage = m;
      }
      if (img1) {
        img1.style.transform = `translate3d(0, ${((1 - tRise) * 26 - tMelt * 14).toFixed(1)}px, 0) scale(${(1.06 - tRise * 0.06 + tMelt * 0.04).toFixed(4)})`;
      }
    }

    if (plates[1]) {
      const f2 = plates[1];
      const l2 = f2.querySelector('.se-hhm-mistwrap');
      const img2 = l2?.querySelector('img');
      if (tMelt <= 0.002) {
        f2.style.opacity = '0';
        if (l2) {
          l2.style.maskImage = 'none';
          l2.style.webkitMaskImage = 'none';
        }
      } else if (tMelt >= 0.992) {
        f2.style.opacity = '1';
        if (l2) {
          l2.style.maskImage = 'none';
          l2.style.webkitMaskImage = 'none';
        }
        if (img2) img2.style.transform = 'none';
      } else {
        f2.style.opacity = '1';
        const m1 = (tMelt * 140 - 40).toFixed(1);
        const m2 = (tMelt * 140).toFixed(1);
        const m = `linear-gradient(128deg, #000 ${m1}%, transparent ${m2}%)`;
        if (l2) {
          l2.style.maskImage = m;
          l2.style.webkitMaskImage = m;
        }
        if (img2) img2.style.transform = `scale(${(1.05 - tMelt * 0.05).toFixed(4)})`;
      }
    }

    if (cover) {
      const cop = clamp01(1 - tRise * 1.45);
      cover.style.opacity = cop.toFixed(3);
      cover.style.transform = `translate3d(0, ${(-tRise * 32).toFixed(1)}px, 0)`;
      cover.style.pointerEvents = cop > 0.25 ? 'auto' : 'none';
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
