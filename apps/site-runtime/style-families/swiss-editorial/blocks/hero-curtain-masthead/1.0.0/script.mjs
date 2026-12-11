export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-curtain') || root;
  const grid = host.querySelector('.se-cm-grid');
  const copy = host.querySelector('.se-cm-copy');
  const stage = host.querySelector('.se-cm-stage');
  const plates = [...host.querySelectorAll('.se-cm-plate')];
  if (!grid || !copy || !stage || plates.length === 0) return;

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

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth01 = (t) => {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  };

  const underPlate = plates[plates.length - 1];
  const underImgSrc =
    underPlate.querySelector('img')?.currentSrc || underPlate.querySelector('img')?.src || '';
  const underAlt = underPlate.querySelector('img')?.alt || '';

  const under = document.createElement('div');
  under.className = 'se-cm-under';
  if (underImgSrc) {
    const img = document.createElement('img');
    img.src = underImgSrc;
    img.alt = underAlt;
    under.append(img);
  }
  const underScrim = document.createElement('div');
  underScrim.className = 'se-cm-uscrim';
  underScrim.setAttribute('aria-hidden', 'true');
  under.append(underScrim);

  const stageCopy = document.createElement('div');
  stageCopy.className = 'se-cm-stagecopy';
  const capText = underPlate.querySelector('.se-caption')?.textContent?.trim();
  const exifText = underPlate.querySelector('.se-exif')?.textContent?.trim();
  if (capText) {
    const h = document.createElement('p');
    h.className = 'se-cm-stitle';
    h.textContent = capText;
    stageCopy.append(h);
  }
  if (exifText) {
    const m = document.createElement('span');
    m.className = 'se-exif';
    m.textContent = exifText;
    stageCopy.append(m);
  }
  under.append(stageCopy);

  stamp(under);
  grid.insertBefore(under, copy);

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
    const tShear = clamp01((p - 0.04) / 0.66);
    const tA = smooth01(clamp01(tShear * 1.16));
    const tB = smooth01(clamp01((tShear - 0.06) / 0.94));
    const tCopy = smooth01(clamp01((p - 0.5) / 0.28));

    copy.style.transform = tA > 0.002 ? `translate3d(0, ${(-tA * 106).toFixed(2)}%, 0)` : 'none';
    stage.style.transform = tB > 0.002 ? `translate3d(0, ${(tB * 106).toFixed(2)}%, 0)` : 'none';
    copy.style.pointerEvents = tA < 0.3 ? 'auto' : 'none';
    stage.style.pointerEvents = tB < 0.3 ? 'auto' : 'none';

    const sc = 1.07 - smooth01(tShear) * 0.07;
    const br = 0.62 + smooth01(tShear) * 0.38;
    const img = under.querySelector('img');
    if (img) {
      img.style.transform = sc > 1.0005 ? `scale(${sc.toFixed(4)})` : 'none';
      img.style.filter = br < 0.998 ? `brightness(${br.toFixed(3)})` : 'none';
    }
    stageCopy.style.opacity = tCopy.toFixed(3);
    stageCopy.style.transform = `translate3d(0, ${((1 - tCopy) * 22).toFixed(1)}px, 0)`;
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
