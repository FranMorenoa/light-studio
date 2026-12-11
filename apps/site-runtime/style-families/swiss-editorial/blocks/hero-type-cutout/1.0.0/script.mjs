const SVG_NS = ['http', '://www.w3.org/2000/svg'].join('');

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-type-cutout') || root;
  const shell = host.querySelector('.se-htc-shell');
  const band = host.querySelector('.se-htc-band');
  const titleEl = host.querySelector('.se-htc-title');
  const portal = host.querySelector('.se-htc-portal');
  const plates = [...host.querySelectorAll('.se-htc-plate')];
  if (!shell || !portal || plates.length === 0) return;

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

  const labelText = (titleEl?.textContent || 'LIGHT & FRAME').trim().slice(0, 14) || 'LIGHT';
  const maskWrap = document.createElement('div');
  maskWrap.className = 'se-htc-maskwrap';
  maskWrap.setAttribute('aria-hidden', 'true');

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'se-htc-svg');
  const defs = document.createElementNS(SVG_NS, 'defs');
  const mask = document.createElementNS(SVG_NS, 'mask');
  const maskUid = `psb-tc-${inst || 'm'}`;
  mask.setAttribute('id', maskUid);
  mask.setAttribute('x', '0');
  mask.setAttribute('y', '0');

  const whiteRect = document.createElementNS(SVG_NS, 'rect');
  whiteRect.setAttribute('x', '0');
  whiteRect.setAttribute('y', '0');
  whiteRect.setAttribute('fill', '#ffffff');

  const cutText = document.createElementNS(SVG_NS, 'text');
  cutText.setAttribute('text-anchor', 'middle');
  cutText.setAttribute('dominant-baseline', 'central');
  cutText.setAttribute('fill', '#000000');
  cutText.setAttribute('font-weight', '700');
  cutText.textContent = labelText;

  mask.append(whiteRect, cutText);
  defs.append(mask);

  const coverRect = document.createElementNS(SVG_NS, 'rect');
  coverRect.setAttribute('x', '0');
  coverRect.setAttribute('y', '0');
  coverRect.setAttribute('fill', 'currentColor');
  coverRect.setAttribute('mask', `url(#${maskUid})`);

  svg.append(defs, coverRect);
  maskWrap.append(svg);
  stamp(maskWrap);
  shell.append(maskWrap);

  const renderSvg = () => {
    const sw = Math.max(320, shell.clientWidth || 1440);
    const sh = Math.max(320, shell.clientHeight || 900);
    const isMob = sw <= 767;
    const ty = Math.round(sh * (isMob ? 0.34 : 0.42));
    const isBalanced = params?.typeScale === 'balanced';
    const maxW = sw * (isBalanced ? 0.65 : 0.84);
    const charEst = Math.max(2, labelText.length);
    const fSize = Math.round(Math.min(maxW / (charEst * 0.85), sh * (isMob ? 0.14 : 0.24)));

    svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
    mask.setAttribute('width', String(sw));
    mask.setAttribute('height', String(sh));
    whiteRect.setAttribute('width', String(sw));
    whiteRect.setAttribute('height', String(sh));
    coverRect.setAttribute('width', String(sw));
    coverRect.setAttribute('height', String(sh));

    cutText.setAttribute('x', (sw * 0.5).toFixed(1));
    cutText.setAttribute('y', String(ty));
    cutText.setAttribute('font-size', String(Math.max(28, fSize)));
    cutText.setAttribute('letter-spacing', isMob ? '3' : '8');
    maskWrap.style.transformOrigin = `50% ${((ty / sh) * 100).toFixed(1)}%`;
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

  const primaryImg = plates[0]?.querySelector('img');

  const apply = (p) => {
    const tZoom = smooth01(clamp01((p - 0.03) / 0.64));
    const sc = 1 + Math.pow(tZoom, 1.8) * 10.5;
    const mOp = clamp01(1 - clamp01((tZoom - 0.56) / 0.34));
    maskWrap.style.opacity = mOp.toFixed(3);
    maskWrap.style.transform = tZoom > 0.002 ? `scale(${sc.toFixed(3)})` : 'none';
    if (primaryImg) {
      primaryImg.style.transform =
        tZoom < 0.992 ? `scale(${(1.08 - tZoom * 0.08).toFixed(4)})` : 'none';
    }
    if (band) {
      const bop = clamp01(1 - tZoom * 2.2);
      band.style.opacity = bop.toFixed(3);
      band.style.transform = `translate3d(0, ${(-tZoom * 34).toFixed(1)}px, 0)`;
      band.style.pointerEvents = bop > 0.25 ? 'auto' : 'none';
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

  const ro = new ResizeObserver(renderSvg);
  ro.observe(shell);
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

  renderSvg();
  curP = computeP();
  apply(curP);
}
