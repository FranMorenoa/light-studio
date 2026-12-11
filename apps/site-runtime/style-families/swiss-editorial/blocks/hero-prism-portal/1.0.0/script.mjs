const SVG_NS = ['http', '://www.w3.org/2000/svg'].join('');

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-prism-portal') || root;
  const poster = host.querySelector('.se-hpp-poster');
  const topEl = host.querySelector('.se-hpp-top');
  const footEl = host.querySelector('.se-hpp-foot');
  const stage = host.querySelector('.se-hpp-stage');
  const plates = [...host.querySelectorAll('.se-hpp-plate')];
  if (!poster || !stage || plates.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };
  const loc = (() => {
    const docLang = ((root.ownerDocument || document)?.documentElement?.lang || '').toLowerCase();
    if (docLang.startsWith('ja')) return 'ja';
    if (docLang.startsWith('zh')) {
      return docLang.includes('tw') ||
        docLang.includes('hant') ||
        docLang.includes('hk') ||
        docLang.includes('mo')
        ? 'zh-TW'
        : 'zh-CN';
    }
    if (docLang.startsWith('en')) return 'en';
    return 'zh-CN';
  })();
  const tr = (cn, tw, en, ja) =>
    loc === 'zh-TW' ? tw : loc === 'ja' ? ja : loc === 'en' ? en : cn;

  host.classList.add('se-js-active');

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth01 = (t) => {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  };

  let activeIdx = 0;
  plates.forEach((pl, i) => pl.classList.toggle('is-active', i === 0));

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'se-hpp-svg');
  svg.setAttribute('aria-hidden', 'true');
  const poly1 = document.createElementNS(SVG_NS, 'polygon');
  poly1.setAttribute('fill', 'none');
  poly1.setAttribute('stroke', 'currentColor');
  poly1.setAttribute('stroke-width', '1.25');
  const poly2 = document.createElementNS(SVG_NS, 'polygon');
  poly2.setAttribute('fill', 'none');
  poly2.setAttribute('stroke', 'currentColor');
  poly2.setAttribute('stroke-width', '0.75');
  svg.append(poly1, poly2);
  stamp(svg);
  poster.append(svg);

  const pills = [];
  if (plates.length > 1) {
    const nav = document.createElement('div');
    nav.className = 'se-hpp-pills';
    nav.setAttribute('role', 'group');
    nav.setAttribute(
      'aria-label',
      tr('切换菱窗作品', '切換菱窗作品', 'Switch prism plate', 'プリズム作品を切り替え'),
    );
    plates.forEach((_, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'se-hpp-pill';
      btn.textContent = String(i + 1).padStart(2, '0');
      btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
      btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
      btn.addEventListener(
        'click',
        () => {
          activeIdx = i;
          plates.forEach((pl, idx) => pl.classList.toggle('is-active', idx === i));
          pills.forEach((b, idx) => b.setAttribute('aria-pressed', idx === i ? 'true' : 'false'));
          apply(curP);
        },
        { signal },
      );
      nav.append(btn);
      pills.push(btn);
    });
    stamp(nav);
    poster.append(nav);
  }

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
    const sw = Math.max(320, poster.clientWidth || 1440);
    const sh = Math.max(320, poster.clientHeight || 900);
    const isMob = sw <= 767;
    const tExp = smooth01(clamp01((p - 0.03) / 0.62));
    const cx = sw * 0.5;
    const cy = sh * 0.5;
    const dInit = Math.min(sw * (isMob ? 0.28 : 0.17), sh * (isMob ? 0.16 : 0.22));
    const dMax = (sw + sh) * 0.56;
    const d = dInit + (dMax - dInit) * tExp;

    const portal = plates[activeIdx]?.querySelector('.se-hpp-portal');
    const img = portal?.querySelector('img');
    const shape = params?.portalShape;

    if (tExp >= 0.992 || shape === 'expanded') {
      if (portal) portal.style.clipPath = 'none';
      if (img) img.style.transform = 'none';
      svg.style.opacity = '0';
    } else {
      let pts;
      let pts2;
      if (shape === 'octagon') {
        const oct = (rad) => {
          const out = [];
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4 + Math.PI / 8;
            out.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
          }
          return out;
        };
        pts = oct(d);
        pts2 = oct(d + 12);
      } else {
        pts = [
          [cx, cy - d],
          [cx + d, cy],
          [cx, cy + d],
          [cx - d, cy],
        ];
        const d2 = d + 12;
        pts2 = [
          [cx, cy - d2],
          [cx + d2, cy],
          [cx, cy + d2],
          [cx - d2, cy],
        ];
      }
      if (portal) {
        portal.style.clipPath = `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
      }
      if (img) img.style.transform = `scale(${(1.12 - tExp * 0.12).toFixed(4)})`;
      svg.style.opacity = '1';
      svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
      const op = ((1 - tExp) * 0.55 + 0.12).toFixed(3);
      poly1.setAttribute(
        'points',
        pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
      );
      poly1.setAttribute('stroke-opacity', op);
      poly2.setAttribute(
        'points',
        pts2.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
      );
      poly2.setAttribute('stroke-opacity', (Number(op) * 0.4).toFixed(3));
    }

    const posterOp = clamp01(1 - tExp * 1.75);
    if (topEl) {
      topEl.style.opacity = posterOp.toFixed(3);
      topEl.style.transform = `translate3d(0, ${(-tExp * 48).toFixed(1)}px, 0)`;
      topEl.style.pointerEvents = posterOp > 0.25 ? 'auto' : 'none';
    }
    if (footEl) {
      footEl.style.opacity = posterOp.toFixed(3);
      footEl.style.transform = `translate3d(0, ${(tExp * 48).toFixed(1)}px, 0)`;
      footEl.style.pointerEvents = posterOp > 0.25 ? 'auto' : 'none';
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

  const ro = new ResizeObserver(() => apply(curP));
  ro.observe(poster);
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

  curP = computeP();
  apply(curP);
}
