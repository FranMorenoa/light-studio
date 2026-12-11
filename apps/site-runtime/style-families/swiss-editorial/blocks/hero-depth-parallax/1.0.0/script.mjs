export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-depth-parallax') || root;
  const canvas = host.querySelector('.se-hdp-canvas');
  const copy = host.querySelector('.se-hdp-copy');
  const cards = [...host.querySelectorAll('.se-hdp-card')];
  if (!canvas || cards.length === 0) return;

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
  if (reducedMotion) host.dataset.reducedMotion = 'true';

  const depths = [14, -18, 11, -12];
  let mainIdx = 0;
  let curPx = 0;
  let curPy = 0;
  let tgtPx = 0;
  let tgtPy = 0;
  let rafId = 0;
  let disposed = false;

  const paintParallax = () => {
    const isFlat = params?.depthSpread === 'flat';
    const disabled = reducedMotion || isFlat || window.innerWidth <= 767;
    cards.forEach((card, idx) => {
      if (disabled) {
        card.style.transform = '';
        return;
      }
      const d = depths[idx % depths.length] ?? 10;
      card.style.transform = `translate3d(${(curPx * d).toFixed(2)}px, ${(curPy * d * 0.72).toFixed(2)}px, 0)`;
    });
  };

  const setMain = (next) => {
    const norm = ((next % cards.length) + cards.length) % cards.length;
    mainIdx = norm;
    cards.forEach((card, idx) => {
      const on = idx === norm;
      card.classList.toggle('is-main', on);
      card.setAttribute('aria-pressed', on ? 'true' : 'false');
      card.setAttribute('data-pressed', on ? 'true' : 'false');
    });
  };

  if (cards.length > 1) {
    cards.forEach((card, idx) => {
      card.setAttribute('role', 'button');
      card.setAttribute('tabindex', '0');
      card.addEventListener('click', () => setMain(idx), { signal });
      card.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setMain(idx);
          }
        },
        { signal },
      );
    });

    if (copy) {
      const swapBtn = document.createElement('button');
      swapBtn.type = 'button';
      swapBtn.className = 'se-hdp-swap';
      swapBtn.textContent = tr(
        '轮换主展画幅 ↻',
        '輪換主展畫幅 ↻',
        'Rotate featured plate ↻',
        'メイン作品を切り替え ↻',
      );
      swapBtn.addEventListener('click', () => setMain(mainIdx + 1), { signal });
      stamp(swapBtn);
      copy.append(swapBtn);
    }
  }

  const tick = () => {
    rafId = 0;
    if (disposed) return;
    const dx = tgtPx - curPx;
    const dy = tgtPy - curPy;
    if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
      curPx += dx * 0.14;
      curPy += dy * 0.14;
      paintParallax();
      rafId = requestAnimationFrame(tick);
    } else {
      curPx = tgtPx;
      curPy = tgtPy;
      paintParallax();
    }
  };

  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (reducedMotion || e.pointerType === 'touch' || window.innerWidth <= 767) return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      tgtPx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      tgtPy = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (!rafId) rafId = requestAnimationFrame(tick);
    },
    { signal, passive: true },
  );

  canvas.addEventListener(
    'pointerleave',
    () => {
      tgtPx = 0;
      tgtPy = 0;
      if (!rafId && !reducedMotion) rafId = requestAnimationFrame(tick);
    },
    { signal },
  );

  window.addEventListener('resize', paintParallax, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  setMain(0);
  paintParallax();
}
