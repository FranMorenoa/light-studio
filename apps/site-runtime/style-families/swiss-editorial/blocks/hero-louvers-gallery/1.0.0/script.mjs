export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-louvers-gallery') || root;
  const facade = host.querySelector('.se-hlg-facade');
  const head = host.querySelector('.se-hlg-head');
  const bays = [...host.querySelectorAll('.se-hlg-bay')];
  if (!facade || bays.length === 0) return;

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

  const coverImg = bays[0]?.querySelector('img');
  const heroPlate = bays[bays.length - 1];
  const heroImg = heroPlate?.querySelector('img');
  const coverSrc = coverImg?.currentSrc || coverImg?.src || '';
  const heroSrc = heroImg?.currentSrc || heroImg?.src || coverSrc;
  const heroAlt = heroImg?.alt || coverImg?.alt || '';

  const under = document.createElement('div');
  under.className = 'se-hlg-under';
  if (heroSrc) {
    const uImg = document.createElement('img');
    uImg.src = heroSrc;
    uImg.alt = heroAlt;
    under.append(uImg);
  }
  const underScrim = document.createElement('div');
  underScrim.className = 'se-hlg-uscrim';
  underScrim.setAttribute('aria-hidden', 'true');
  under.append(underScrim);

  const louverWrap = document.createElement('div');
  louverWrap.className = 'se-hlg-louvers';
  louverWrap.setAttribute('aria-hidden', 'true');

  const louverCount = params?.louverDensity === 'wide' ? 5 : 7;
  const bladeWraps = [];
  const bladeEls = [];
  for (let i = 0; i < louverCount; i++) {
    const bay = document.createElement('div');
    bay.className = 'se-hlg-lbay';
    const blade = document.createElement('div');
    blade.className = 'se-hlg-lblade';
    if (coverSrc) {
      const bImg = document.createElement('img');
      bImg.src = coverSrc;
      bImg.alt = '';
      blade.append(bImg);
    }
    bay.append(blade);
    louverWrap.append(bay);
    bladeWraps.push(bay);
    bladeEls.push(blade);
  }

  stamp(under);
  stamp(louverWrap);
  facade.append(under, louverWrap);

  const alignBlades = () => {
    const sr = facade.getBoundingClientRect();
    const sw = Math.max(320, sr.width || facade.clientWidth || 1440);
    const sh = Math.max(320, sr.height || facade.clientHeight || 900);
    bladeWraps.forEach((bay, idx) => {
      const img = bladeEls[idx]?.querySelector('img');
      if (!img) return;
      const br = bay.getBoundingClientRect();
      const ox = br.width > 4 ? br.left - sr.left : (sw / louverCount) * idx;
      img.style.inlineSize = `${sw.toFixed(2)}px`;
      img.style.blockSize = `${sh.toFixed(2)}px`;
      img.style.left = `${(-ox).toFixed(2)}px`;
      img.style.top = '0px';
    });
  };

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
    const tWave = clamp01((p - 0.03) / 0.66);
    louverWrap.style.opacity = tWave >= 0.99 ? '0' : '1';
    bladeEls.forEach((el, idx) => {
      const lt = smooth01(clamp01(tWave * 1.9 - idx * 0.14));
      if (lt <= 0.002) {
        el.style.transform = 'none';
        el.style.opacity = '1';
      } else if (lt >= 0.995) {
        el.style.opacity = '0';
      } else {
        el.style.opacity = (1 - lt * 0.45).toFixed(3);
        el.style.transform = `perspective(900px) rotateY(${(lt * 92).toFixed(1)}deg)`;
      }
    });

    const uImg = under.querySelector('img');
    if (uImg) {
      const sc = 1.08 - smooth01(tWave) * 0.08;
      uImg.style.transform = sc > 1.0005 ? `scale(${sc.toFixed(4)})` : 'none';
    }
    if (head) {
      const hop = clamp01(1 - smooth01(tWave) * 1.75);
      head.style.opacity = hop.toFixed(3);
      head.style.transform = `translate3d(0, ${(-smooth01(tWave) * 32).toFixed(1)}px, 0)`;
      head.style.pointerEvents = hop > 0.25 ? 'auto' : 'none';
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

  const ro = new ResizeObserver(alignBlades);
  ro.observe(facade);
  window.addEventListener('scroll', handleScroll, { signal, passive: true });
  window.addEventListener('resize', handleScroll, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
    { once: true },
  );

  alignBlades();
  curP = computeP();
  apply(curP);
}
