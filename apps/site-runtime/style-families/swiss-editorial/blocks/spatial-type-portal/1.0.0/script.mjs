function getBestImgSrc(img) {
  if (!img) return '';
  const rawSet = img.getAttribute('srcset') || '';
  if (rawSet) {
    let bestUrl = '';
    let bestW = -1;
    for (const seg of rawSet.split(',')) {
      const parts = seg.trim().split(/\s+/);
      const url = parts[0];
      if (!url) continue;
      const desc = parts[1] || '';
      const w = desc.endsWith('w') ? parseInt(desc.slice(0, -1), 10) : 0;
      if (w > bestW) {
        bestW = w;
        bestUrl = url;
      }
    }
    if (bestUrl) return bestUrl;
  }
  return img.getAttribute('src') || img.currentSrc || '';
}

export function init({ root, params, signal, reducedMotion }) {
  const rootEl = root.querySelector('.se-stp');
  const ssrEl = root.querySelector('[data-stp-ssr]');
  const srcItemEls = Array.from(root.querySelectorAll('[data-stp-item]'));
  const stageEl = root.querySelector('[data-stp-stage]');
  const revealEl = root.querySelector('[data-stp-reveal]');
  const imgEl = root.querySelector('[data-stp-img]');
  const kickerEl = root.querySelector('[data-stp-kicker]');
  const w1El = root.querySelector('[data-stp-w1]');
  const w2El = root.querySelector('[data-stp-w2]');
  const subEl = root.querySelector('[data-stp-sub]');
  const bTitleEl = root.querySelector('[data-stp-btitle]');
  const bCapEl = root.querySelector('[data-stp-bcap]');
  const bExifEl = root.querySelector('[data-stp-bexif]');
  const footEl = root.querySelector('[data-stp-foot]');
  const ticksEl = root.querySelector('[data-stp-ticks]');
  const expBtn = root.querySelector('[data-stp-expand]');
  const stepBtns = Array.from(root.querySelectorAll('[data-stp-step]'));
  if (!rootEl || !stageEl || !revealEl || srcItemEls.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const loc = (() => {
    const docLang = (document?.documentElement?.lang || '').toLowerCase();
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
  const aperture =
    params?.portalAperture || rootEl.getAttribute('data-psb-param-portalaperture') || 'tight';
  const shape = params?.portalShape || rootEl.getAttribute('data-psb-param-portalshape') || 'frame';
  const showCaptions =
    params?.showCaptions !== undefined
      ? Boolean(params.showCaptions)
      : rootEl.getAttribute('data-psb-param-showcaptions') !== 'false';

  const pad2 = (v) => String(v).padStart(2, '0');
  const items = srcItemEls.map((el, idx) => {
    const img = el.querySelector('img');
    const title = el.querySelector('.se-stp-item-title')?.textContent?.trim() || '';
    const caption = el.querySelector('.se-stp-item-cap')?.textContent?.trim() || '';
    const exif = el.querySelector('.se-stp-item-exif')?.textContent?.trim() || '';
    const counter = el.querySelector('.se-stp-item-idx')?.textContent?.trim() || pad2(idx + 1);
    return {
      idx,
      src: getBestImgSrc(img),
      alt: img?.getAttribute('alt') || '',
      width: Number(img?.getAttribute('width') || 0),
      height: Number(img?.getAttribute('height') || 0),
      counter,
      title,
      caption,
      exif,
    };
  });

  const n = items.length;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));

  const ssrParent = ssrEl ? ssrEl.parentNode : null;
  const ssrNext = ssrEl ? ssrEl.nextSibling : null;
  if (ssrEl) ssrEl.remove();
  stageEl.hidden = false;
  if (footEl) footEl.hidden = false;
  if (imgEl) imgEl.loading = 'eager';

  stageEl.setAttribute(
    'aria-label',
    tr(
      '巨字镂空光影舞台，移动指针透视原片，点击展开或收拢全幅',
      '巨字鏤空光影舞台，移動指標透視原片，點擊展開或收攏全幅',
      'Typographic knockout stage; move pointer to peek, click to expand full frame',
      'タイポグラフィ透視ステージ・ポインタで覗き、クリックで展開/収納',
    ),
  );
  if (subEl) {
    subEl.textContent = tr(
      '移动指针窥见光影 · 点击展开全幅',
      '移動指標窺見光影 · 點擊展開全幅',
      'GLIDE POINTER TO REVEAL · CLICK TO EXPAND',
      'ポインタ移動で光景を覗く · クリックで全画面展開',
    );
  }
  if (ticksEl) {
    ticksEl.setAttribute(
      'aria-label',
      tr('切换镂空作品', '切換鏤空作品', 'Switch plate', '透視作品を切替'),
    );
  }
  if (stepBtns[0])
    stepBtns[0].setAttribute(
      'aria-label',
      tr('上一幅作品', '上一幅作品', 'Previous plate', '前の作品'),
    );
  if (stepBtns[1])
    stepBtns[1].setAttribute(
      'aria-label',
      tr('下一幅作品', '下一幅作品', 'Next plate', '次の作品'),
    );

  const pickBtns = items.map((_, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'psb-btn se-stp-tick';
    if (inst) btn.setAttribute('data-psb-instance', inst);
    btn.setAttribute('data-stp-pick', String(idx));
    btn.setAttribute('aria-pressed', String(idx === 0));
    btn.textContent = pad2(idx + 1);
    return btn;
  });
  if (ticksEl) {
    ticksEl.replaceChildren(...pickBtns);
    ticksEl.hidden = n <= 1;
  }
  stepBtns.forEach((b) => {
    b.hidden = n <= 1;
  });

  let activeIdx = 0;
  let isOpen = false;
  let isHover = false;
  let tx = 50;
  let ty = 50;
  let cx = 50;
  let cy = 50;
  let curR = 0;
  let tgtR = 0;
  let rafId = 0;
  let disposed = false;

  function applyClip(rPx, pxPct, pyPct) {
    if (isOpen) {
      revealEl.style.clipPath =
        shape === 'oval'
          ? `circle(145% at ${pxPct.toFixed(1)}% ${pyPct.toFixed(1)}%)`
          : 'inset(0% 0% 0% 0%)';
      return;
    }
    if (shape === 'oval') {
      revealEl.style.clipPath = `circle(${Math.max(0, rPx).toFixed(1)}px at ${pxPct.toFixed(2)}% ${pyPct.toFixed(2)}%)`;
      return;
    }
    const maxR = aperture === 'wide' ? 210 : 138;
    const ratio = Math.max(0, Math.min(1, rPx / maxR));
    if (ratio <= 0.005) {
      revealEl.style.clipPath = `inset(${pyPct.toFixed(1)}% ${(100 - pxPct).toFixed(1)}% ${(100 - pyPct).toFixed(1)}% ${pxPct.toFixed(1)}%)`;
      return;
    }
    const hw = (aperture === 'wide' ? 25 : 16) * ratio;
    const hh = (aperture === 'wide' ? 32 : 22) * ratio;
    const top = Math.max(0, pyPct - hh);
    const bottom = Math.max(0, 100 - (pyPct + hh));
    const left = Math.max(0, pxPct - hw);
    const right = Math.max(0, 100 - (pxPct + hw));
    revealEl.style.clipPath = `inset(${top.toFixed(1)}% ${right.toFixed(1)}% ${bottom.toFixed(1)}% ${left.toFixed(1)}%)`;
  }

  function syncOpenUi() {
    stageEl.setAttribute('data-open', String(isOpen));
    stageEl.setAttribute('aria-pressed', String(isOpen));
    if (expBtn) {
      expBtn.setAttribute('aria-pressed', String(isOpen));
      expBtn.textContent = isOpen
        ? tr('收拢回巨字镂空', '收攏回巨字鏤空', 'Return to Type', 'タイポグラフィへ戻す')
        : tr('展开整幅原片', '展開整幅原片', 'Expand Full Frame', '全画面へ展開');
    }
  }

  function syncPlate(idx) {
    const safe = ((idx % n) + n) % n;
    activeIdx = safe;
    const it = items[safe];
    const safeBgUrl = `url("${it.src.replace(/["\\]/g, '\\$&')}")`;
    const displayWord =
      it.title ||
      it.caption ||
      tr(
        `作品 ${pad2(safe + 1)}`,
        `作品 ${pad2(safe + 1)}`,
        `PLATE ${pad2(safe + 1)}`,
        `作品 ${pad2(safe + 1)}`,
      );
    if (kickerEl) kickerEl.textContent = `${pad2(safe + 1)} / ${pad2(n)}`;
    if (w1El) {
      w1El.textContent = displayWord;
      w1El.style.backgroundImage = safeBgUrl;
    }
    if (w2El) {
      w2El.textContent = `№ ${pad2(safe + 1)}`;
      w2El.style.backgroundImage = safeBgUrl;
    }
    if (imgEl) {
      imgEl.src = it.src;
      imgEl.alt = it.alt;
      if (it.width > 0) imgEl.width = it.width;
      if (it.height > 0) imgEl.height = it.height;
    }
    if (bTitleEl) {
      bTitleEl.textContent = it.title;
      bTitleEl.hidden = !showCaptions || it.title === '';
    }
    if (bCapEl) {
      const capText = it.caption && it.caption !== it.title ? it.caption : '';
      bCapEl.textContent = capText;
      bCapEl.hidden = !showCaptions || capText === '';
    }
    if (bExifEl) {
      bExifEl.textContent = it.exif;
      bExifEl.hidden = !showCaptions || it.exif === '';
    }
    pickBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === safe));
      b.classList.toggle('is-active', i === safe);
    });
  }

  function setOpen(next, pxPct = cx, pyPct = cy) {
    isOpen = next;
    stageEl.setAttribute('data-tracking', 'false');
    syncOpenUi();
    if (!isOpen) {
      curR = 0;
      tgtR = 0;
    }
    applyClip(curR, pxPct, pyPct);
  }

  function tick() {
    rafId = 0;
    if (disposed || isOpen || reducedMotion) return;
    const dx = tx - cx;
    const dy = ty - cy;
    const dr = tgtR - curR;
    cx += dx * 0.2;
    cy += dy * 0.2;
    curR += dr * 0.18;
    applyClip(curR, cx, cy);
    const bgPos = `${(50 + (cx - 50) * 0.14).toFixed(2)}% ${(50 + (cy - 50) * 0.14).toFixed(2)}%`;
    if (w1El) w1El.style.backgroundPosition = bgPos;
    if (w2El) w2El.style.backgroundPosition = bgPos;
    if (Math.abs(dx) > 0.08 || Math.abs(dy) > 0.08 || Math.abs(dr) > 0.4) {
      requestTick();
    }
  }

  function requestTick() {
    if (disposed || rafId || isOpen || reducedMotion) return;
    rafId = requestAnimationFrame(tick);
  }

  stageEl.addEventListener(
    'pointermove',
    (e) => {
      if (isOpen || reducedMotion || e.pointerType === 'touch') return;
      const rect = stageEl.getBoundingClientRect();
      tx = clamp01((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      ty = clamp01((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      if (!isHover) {
        cx = tx;
        cy = ty;
      }
      isHover = true;
      stageEl.setAttribute('data-tracking', 'true');
      tgtR = aperture === 'wide' ? 210 : 138;
      requestTick();
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointerleave',
    () => {
      isHover = false;
      if (isOpen || reducedMotion) return;
      tgtR = 0;
      requestTick();
    },
    { signal },
  );

  stageEl.addEventListener(
    'click',
    (e) => {
      const rect = stageEl.getBoundingClientRect();
      const pxPct = clamp01((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
      const pyPct = clamp01((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
      setOpen(!isOpen, pxPct, pyPct);
    },
    { signal },
  );

  stageEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(!isOpen, 50, 50);
      } else if (e.key === 'Escape' && isOpen) {
        setOpen(false, 50, 50);
      }
    },
    { signal },
  );

  expBtn?.addEventListener('click', () => setOpen(!isOpen, 50, 50), { signal });

  pickBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => syncPlate(idx), { signal });
  });

  stepBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        if (n <= 1) return;
        const dir = Number(btn.getAttribute('data-stp-step')) || 1;
        syncPlate(activeIdx + dir);
      },
      { signal },
    );
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && isOpen) {
        setOpen(false, 50, 50);
      }
    },
    { signal },
  );

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (ssrEl && ssrParent && !ssrEl.isConnected) {
        ssrParent.insertBefore(ssrEl, ssrNext);
      }
    },
    { once: true },
  );

  syncPlate(0);
  setOpen(false, 50, 50);
}
