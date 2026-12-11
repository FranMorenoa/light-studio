export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-darkroom-reveal') || root;
  const stage = host.querySelector('.se-hdr-stage');
  const backdrop = host.querySelector('.se-hdr-backdrop');
  const plates = [...host.querySelectorAll('.se-hdr-plate')];
  if (!stage || !backdrop || plates.length === 0) return;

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

  const sharpImg = document.createElement('img');
  sharpImg.className = 'se-hdr-sharp';
  sharpImg.alt = '';
  sharpImg.setAttribute('aria-hidden', 'true');
  sharpImg.decoding = 'async';

  const ring = document.createElement('div');
  ring.className = 'se-hdr-ring';
  ring.setAttribute('aria-hidden', 'true');

  const tools = document.createElement('div');
  tools.className = 'se-hdr-tools';

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.className = 'se-hdr-toolbtn';

  tools.append(toggleBtn);

  let isLit = Boolean(reducedMotion);
  let curX = 56;
  let curY = 46;
  let tgtX = 56;
  let tgtY = 46;
  let rafId = 0;
  let disposed = false;

  const pickBtns = [];
  if (plates.length > 1) {
    const pills = document.createElement('div');
    pills.className = 'se-hdr-pills';
    pills.setAttribute('role', 'group');
    pills.setAttribute(
      'aria-label',
      tr('切换显影底片', '切換顯影底片', 'Switch negative plate', 'ネガ作品を切り替え'),
    );
    plates.forEach((plate, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'se-hdr-pill';
      btn.textContent =
        plate.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
      btn.addEventListener('click', () => selectPlate(idx), { signal });
      pills.append(btn);
      pickBtns.push(btn);
    });
    tools.append(pills);
  }

  stamp(sharpImg);
  stamp(ring);
  stamp(tools);
  stage.insertBefore(sharpImg, stage.querySelector('.se-hdr-center'));
  stage.insertBefore(ring, stage.querySelector('.se-hdr-center'));
  stage.append(tools);

  const applySpot = () => {
    if (isLit) {
      sharpImg.style.maskImage = 'none';
      sharpImg.style.webkitMaskImage = 'none';
      ring.style.opacity = '0';
      return;
    }
    const r = stage.clientWidth <= 767 ? 150 : 240;
    const mask = `radial-gradient(circle ${r}px at ${curX.toFixed(1)}% ${curY.toFixed(1)}%, #000 0%, rgba(0, 0, 0, 0.85) 54%, transparent 100%)`;
    sharpImg.style.maskImage = mask;
    sharpImg.style.webkitMaskImage = mask;
    ring.style.opacity = '1';
    ring.style.left = `${curX.toFixed(1)}%`;
    ring.style.top = `${curY.toFixed(1)}%`;
  };

  const syncLight = () => {
    host.classList.toggle('is-lit', isLit);
    toggleBtn.setAttribute('aria-pressed', isLit ? 'true' : 'false');
    toggleBtn.setAttribute('data-pressed', isLit ? 'true' : 'false');
    toggleBtn.textContent = isLit
      ? tr(
          '全幅点亮中 · 切回游走',
          '全幅點亮中 · 切回遊走',
          'Full light · Switch to beam',
          '全照光中 · ライト探査に戻す',
        )
      : tr(
          '游走显影 / 全幅点亮',
          '遊走顯影 / 全幅點亮',
          'Beam reveal / Illuminate all',
          '探査現像 / 全体を照らす',
        );
    applySpot();
  };

  const selectPlate = (next) => {
    const norm = ((next % plates.length) + plates.length) % plates.length;
    plates.forEach((plate, idx) => {
      plate.classList.toggle('is-active', idx === norm);
      plate.setAttribute('aria-hidden', idx === norm ? 'false' : 'true');
    });
    pickBtns.forEach((btn, idx) => {
      const pressed = idx === norm ? 'true' : 'false';
      btn.setAttribute('aria-pressed', pressed);
      btn.setAttribute('data-pressed', pressed);
    });
    const img = plates[norm]?.querySelector('img');
    if (img) {
      sharpImg.src = img.currentSrc || img.src;
    }
  };

  const tick = () => {
    rafId = 0;
    if (disposed || isLit) return;
    const dx = tgtX - curX;
    const dy = tgtY - curY;
    if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
      curX += dx * 0.24;
      curY += dy * 0.24;
      applySpot();
      rafId = requestAnimationFrame(tick);
    } else {
      curX = tgtX;
      curY = tgtY;
      applySpot();
    }
  };

  const updatePointer = (e, snap) => {
    if (isLit || reducedMotion) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    tgtX = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    tgtY = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    if (snap) {
      curX = tgtX;
      curY = tgtY;
      applySpot();
    } else if (!rafId) {
      rafId = requestAnimationFrame(tick);
    }
  };

  stage.addEventListener(
    'pointermove',
    (e) => {
      updatePointer(e, e.pointerType === 'touch');
    },
    { signal, passive: true },
  );
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.target.closest('a, button')) return;
      updatePointer(e, true);
    },
    { signal, passive: true },
  );
  toggleBtn.addEventListener(
    'click',
    () => {
      isLit = !isLit;
      syncLight();
    },
    { signal },
  );

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  selectPlate(0);
  syncLight();
}
