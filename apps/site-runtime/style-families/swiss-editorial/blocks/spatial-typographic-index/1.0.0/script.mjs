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
  const rootEl = root.querySelector('.se-sti');
  const stageEl = root.querySelector('[data-sti-stage]');
  const backdropEl = root.querySelector('[data-sti-backdrop]');
  const floatEl = root.querySelector('[data-sti-float]');
  const fImgEl = root.querySelector('[data-sti-fimg]');
  const listEl = root.querySelector('[data-sti-list]');
  const rowEls = Array.from(root.querySelectorAll('[data-sti-row]'));
  const focusLayer = root.querySelector('[data-sti-focuslayer]');
  const backBtn = root.querySelector('[data-sti-back]');
  const stepBtns = Array.from(root.querySelectorAll('[data-sti-step]'));
  const fMetaEl = root.querySelector('[data-sti-fmeta]');
  const fTitleEl = root.querySelector('[data-sti-ftitle]');
  const fExifEl = root.querySelector('[data-sti-fexif]');
  if (!rootEl || !stageEl || !backdropEl || !listEl || rowEls.length === 0) return;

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
  const revealStyle =
    params?.revealStyle || rootEl.getAttribute('data-psb-param-revealstyle') || 'float';
  const showExif =
    params?.showExif !== undefined
      ? Boolean(params.showExif)
      : rootEl.getAttribute('data-psb-param-showexif') !== 'false';

  stageEl.setAttribute('data-view', revealStyle === 'backdrop' ? 'backdrop' : 'float');
  if (backBtn)
    backBtn.textContent = tr('← 返回目录', '← 返回目錄', '← Back to Directory', '← 目次へ戻る');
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

  const n = rowEls.length;
  const pad2 = (v) => String(v).padStart(2, '0');
  const detachedPeeks = [];

  const items = rowEls.map((row, idx) => {
    const peekEl = row.querySelector('[data-sti-peek]');
    const srcImg = peekEl?.querySelector('img') || row.querySelector('img');
    const bestSrc = getBestImgSrc(srcImg);
    const width = Number(srcImg?.getAttribute('width') || 0);
    const height = Number(srcImg?.getAttribute('height') || 0);
    if (peekEl) {
      detachedPeeks.push({ el: peekEl, parent: peekEl.parentNode, next: peekEl.nextSibling });
      peekEl.remove();
    }

    const bgImg = document.createElement('img');
    bgImg.className = 'se-sti-bgimg';
    if (inst) bgImg.setAttribute('data-psb-instance', inst);
    bgImg.setAttribute('data-sti-bg', String(idx));
    bgImg.alt = '';
    bgImg.loading = 'eager';
    bgImg.src = bestSrc;
    if (width > 0) bgImg.width = width;
    if (height > 0) bgImg.height = height;

    const counter = row.querySelector('.se-sti-num')?.textContent?.trim() || pad2(idx + 1);
    const caption = row.querySelector('.se-sti-name')?.textContent?.trim() || '';
    const exif = row.querySelector('.se-sti-meta')?.textContent?.trim() || '';
    return {
      idx,
      row,
      bgImg,
      bestSrc,
      width,
      height,
      counter,
      caption,
      exif,
    };
  });

  backdropEl.replaceChildren(...items.map((it) => it.bgImg));
  if (items[0]?.bgImg) items[0].bgImg.classList.add('is-active');

  let activeIdx = 0;
  let isFocused = false;
  let fx = 0;
  let fy = 0;
  let tfx = 0;
  let tfy = 0;
  let rafId = 0;
  let disposed = false;

  function setActiveRow(idx, hovered) {
    const safe = ((idx % n) + n) % n;
    activeIdx = safe;
    stageEl.setAttribute('data-hover', String(Boolean(hovered)));
    items.forEach((it, i) => {
      it.row.classList.toggle('is-active', Boolean(hovered) && i === safe);
      it.bgImg.classList.toggle('is-active', i === safe);
    });
    const curItem = items[safe];
    if (fImgEl && curItem.bestSrc) {
      fImgEl.loading = 'eager';
      fImgEl.src = curItem.bestSrc;
      if (curItem.width > 0) fImgEl.width = curItem.width;
      if (curItem.height > 0) fImgEl.height = curItem.height;
    }
  }

  function setFocused(next, idx = activeIdx) {
    isFocused = next;
    stageEl.setAttribute('data-focused', String(isFocused));
    if (focusLayer) focusLayer.hidden = !isFocused;
    if (!isFocused) {
      stageEl.setAttribute('data-hover', 'false');
      items.forEach((it) => it.row.classList.remove('is-active'));
      return;
    }
    const safe = ((idx % n) + n) % n;
    setActiveRow(safe, true);
    const it = items[safe];
    if (fMetaEl) {
      fMetaEl.textContent = `${pad2(safe + 1)} / ${pad2(n)}`;
      fMetaEl.hidden = false;
    }
    if (fTitleEl) {
      fTitleEl.textContent = it.caption;
      fTitleEl.hidden = it.caption === '';
    }
    if (fExifEl) {
      fExifEl.textContent = it.exif;
      fExifEl.hidden = !showExif || it.exif === '';
    }
    stepBtns.forEach((b) => {
      b.hidden = n <= 1;
    });
  }

  function tickFloat() {
    rafId = 0;
    if (disposed || !floatEl || reducedMotion) return;
    const dx = tfx - fx;
    const dy = tfy - fy;
    fx += dx * 0.16;
    fy += dy * 0.16;
    const tilt = Math.max(-4.5, Math.min(4.5, dx * 0.08));
    floatEl.style.transform = `translate3d(${fx.toFixed(1)}px, ${fy.toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
    if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
      rafId = requestAnimationFrame(tickFloat);
    }
  }

  listEl.addEventListener(
    'pointerover',
    (e) => {
      if (isFocused || e.pointerType === 'touch') return;
      const row = e.target.closest('[data-sti-row]');
      if (!row) return;
      const idx = rowEls.indexOf(row);
      if (idx >= 0) setActiveRow(idx, true);
    },
    { signal },
  );

  listEl.addEventListener(
    'focusin',
    (e) => {
      if (isFocused) return;
      const row = e.target.closest('[data-sti-row]');
      if (!row) return;
      const idx = rowEls.indexOf(row);
      if (idx >= 0) {
        setActiveRow(idx, true);
        if (revealStyle !== 'backdrop' && floatEl) {
          const rect = stageEl.getBoundingClientRect();
          const fw = floatEl.offsetWidth || 260;
          const fh = floatEl.offsetHeight || 180;
          const x = Math.max(24, rect.width - fw - 36);
          const y = Math.max(20, (rect.height - fh) * 0.5);
          floatEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
        }
      }
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointermove',
    (e) => {
      if (
        isFocused ||
        reducedMotion ||
        e.pointerType === 'touch' ||
        revealStyle === 'backdrop' ||
        !floatEl
      ) {
        return;
      }
      const rect = stageEl.getBoundingClientRect();
      const fw = floatEl.offsetWidth || 280;
      const fh = floatEl.offsetHeight || 200;
      tfx = Math.max(24, Math.min(rect.width - fw - 24, e.clientX - rect.left + 44));
      tfy = Math.max(20, Math.min(rect.height - fh - 20, e.clientY - rect.top - fh * 0.5));
      if (!rafId) rafId = requestAnimationFrame(tickFloat);
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointerleave',
    () => {
      if (isFocused) return;
      stageEl.setAttribute('data-hover', 'false');
      items.forEach((it) => it.row.classList.remove('is-active'));
    },
    { signal },
  );

  listEl.addEventListener(
    'click',
    (e) => {
      const row = e.target.closest('[data-sti-row]');
      if (!row) return;
      const idx = rowEls.indexOf(row);
      if (idx >= 0) setFocused(true, idx);
    },
    { signal },
  );

  backBtn?.addEventListener('click', () => setFocused(false), { signal });

  stepBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        if (n <= 1) return;
        const dir = Number(btn.getAttribute('data-sti-step')) || 1;
        setFocused(true, activeIdx + dir);
      },
      { signal },
    );
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && isFocused) {
        setFocused(false);
      }
    },
    { signal },
  );

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      for (const p of detachedPeeks) {
        if (p.parent && !p.el.isConnected) {
          p.parent.insertBefore(p.el, p.next);
        }
      }
    },
    { once: true },
  );

  setActiveRow(0, false);
}
