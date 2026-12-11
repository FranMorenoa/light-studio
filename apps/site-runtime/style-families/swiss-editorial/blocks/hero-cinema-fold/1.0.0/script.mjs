export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-cinema-fold') || root;
  const stage = host.querySelector('.se-hcf-stage');
  const mast = host.querySelector('.se-hcf-mast');
  const wingsWrap = host.querySelector('.se-hcf-wings');
  const wings = [...host.querySelectorAll('.se-hcf-wing')];
  if (!stage || !wingsWrap || wings.length === 0) return;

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
  const firstImg = wings[0]?.querySelector('img');
  const gate = document.createElement('div');
  gate.className = 'se-hcf-gate';
  gate.setAttribute('aria-hidden', 'true');

  const topLeaf = document.createElement('div');
  topLeaf.className = 'se-hcf-leaf is-top';
  const botLeaf = document.createElement('div');
  botLeaf.className = 'se-hcf-leaf is-bot';

  if (firstImg) {
    const tImg = document.createElement('img');
    tImg.src = firstImg.currentSrc || firstImg.src;
    tImg.alt = '';
    tImg.className = 'se-hcf-leafimg';
    topLeaf.append(tImg);

    const bImg = document.createElement('img');
    bImg.src = firstImg.currentSrc || firstImg.src;
    bImg.alt = '';
    bImg.className = 'se-hcf-leafimg';
    botLeaf.append(bImg);
  }

  gate.append(topLeaf, botLeaf);
  stamp(gate);
  stage.append(gate);

  const pills = [];
  if (wings.length > 1) {
    const nav = document.createElement('div');
    nav.className = 'se-hcf-pills';
    nav.setAttribute('role', 'group');
    nav.setAttribute(
      'aria-label',
      tr('切换代表卷目', '切換代表卷目', 'Switch folio', '代表シリーズを切り替え'),
    );
    wings.forEach((wing, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'se-hcf-pill';
      btn.textContent =
        wing.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.setAttribute('data-pressed', idx === 0 ? 'true' : 'false');
      btn.addEventListener(
        'click',
        () => {
          activeIdx = idx;
          wings.forEach((w, i) => w.classList.toggle('is-active', i === idx));
          pills.forEach((p, i) => p.setAttribute('aria-pressed', i === idx ? 'true' : 'false'));
        },
        { signal },
      );
      nav.append(btn);
      pills.push(btn);
    });
    stamp(nav);
    stage.append(nav);
  }
  wings.forEach((w, i) => w.classList.toggle('is-active', i === 0));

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
    const tFold = smooth01(clamp01((p - 0.04) / 0.62));
    const isFlat = params?.foldStyle === 'flat';
    const deg = isFlat ? 0 : tFold * 84;

    gate.style.opacity = tFold >= 0.992 ? '0' : '1';
    gate.style.pointerEvents = tFold < 0.35 ? 'auto' : 'none';

    if (tFold <= 0.002) {
      topLeaf.style.transform = 'none';
      botLeaf.style.transform = 'none';
      topLeaf.style.filter = 'none';
      botLeaf.style.filter = 'none';
    } else {
      const fade = (1 - tFold * 0.5).toFixed(3);
      topLeaf.style.transform = `perspective(1600px) rotateX(${deg.toFixed(2)}deg) translate3d(0, ${(-tFold * 102).toFixed(1)}%, 0)`;
      botLeaf.style.transform = `perspective(1600px) rotateX(${(-deg).toFixed(2)}deg) translate3d(0, ${(tFold * 102).toFixed(1)}%, 0)`;
      topLeaf.style.filter = `brightness(${fade})`;
      botLeaf.style.filter = `brightness(${fade})`;
    }

    if (mast) {
      const mop = clamp01(1 - tFold * 1.6);
      mast.style.opacity = mop.toFixed(3);
      mast.style.transform = `translate3d(0, ${(-tFold * 26).toFixed(1)}px, 0)`;
      mast.style.pointerEvents = mop > 0.3 ? 'auto' : 'none';
    }

    const activeWing = wings[activeIdx];
    if (activeWing) {
      const sc = 0.92 + tFold * 0.08;
      const br = 0.6 + tFold * 0.4;
      activeWing.style.transform = sc < 0.999 ? `scale(${sc.toFixed(4)})` : 'none';
      activeWing.style.filter = br < 0.998 ? `brightness(${br.toFixed(3)})` : 'none';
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
