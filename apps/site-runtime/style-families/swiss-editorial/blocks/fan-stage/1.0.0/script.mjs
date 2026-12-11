export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-fan-stage');
  const trackEl = root.querySelector('.se-fs-track');
  if (!host || !trackEl) return;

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

  const mk = (tag, className, attrs) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
      }
    }
    if (inst) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const setProp = (el, name, val) => {
    if (!el) return;
    el.style.setProperty(name, val);
    if (inst && name.startsWith('--') && !name.startsWith('--psb-')) {
      el.style.setProperty(`--${inst}-${name.slice(2)}`, val);
    }
  };
  const clamp = (n, min, max) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
  const wrapIdx = (i, total) => ((i % total) + total) % total;
  const pad2 = (n) => String(n).padStart(2, '0');
  const signedOffset = (idx, center, total) => {
    if (total <= 1) return 0;
    let d = idx - center;
    while (d > total / 2) d -= total;
    while (d < -total / 2) d += total;
    return d;
  };

  const figures = [...trackEl.querySelectorAll('.se-fs-card')];
  if (figures.length === 0) return;

  const items = figures.map((fig) => {
    const img = fig.querySelector('img');
    const w = Number(img?.getAttribute('width')) || img?.naturalWidth || 3;
    const h = Number(img?.getAttribute('height')) || img?.naturalHeight || 2;
    return {
      src: img?.getAttribute('src') || '',
      srcset: img?.getAttribute('srcset') || '',
      sizes: img?.getAttribute('sizes') || '',
      alt: img?.getAttribute('alt') || '',
      width: img?.getAttribute('width') || '',
      height: img?.getAttribute('height') || '',
      ar: clamp(w / h, 0.55, 2.4),
      counter: fig.querySelector('.se-counter')?.textContent?.trim() || '',
      caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
      exif: fig.querySelector('.se-exif')?.textContent?.trim() || '',
      title: fig.getAttribute('data-title')?.trim() || '',
      href: fig.getAttribute('data-href')?.trim() || '',
    };
  });

  const showCaptions =
    params?.showCaptions !== false && host.getAttribute('data-psb-param-showcaptions') !== 'false';
  const tiltDeg =
    params?.fanTilt === 'subtle' || host.getAttribute('data-psb-param-fantilt') === 'subtle'
      ? 2.2
      : 4.5;
  const total = items.length;
  let activeIdx = total >= 3 ? Math.floor((total - 1) / 2) : 0;

  const layout = mk('div', 'se-fs-layout');
  const rail = mk('aside', 'se-fs-rail', {
    'aria-label': tr('专题进度', '專題進度', 'Series progress', 'シリーズ進捗'),
  });
  const railNum = mk('strong', 'se-fs-rail-num');
  const railTotal = mk('span', 'se-fs-rail-total');
  railTotal.textContent = `/ ${pad2(total)}`;
  const progTrack = mk('div', 'se-fs-prog', { 'aria-hidden': 'true' });
  const progFill = mk('span', 'se-fs-prog-fill');
  progTrack.append(progFill);
  rail.append(railNum, railTotal, progTrack);

  const mainCol = mk('div', '');
  const viewport = mk('div', 'se-fs-viewport');
  const stage = mk('div', 'se-fs-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '扇形选片舞台，支持拖拽、点击或方向键切牌',
      '扇形選片舞台，支援拖曳、點擊或方向鍵切牌',
      'Fanned photo stage',
      '扇型セレクトステージ',
    ),
  });

  const cardBtns = items.map((item, idx) => {
    const btn = mk('button', 'se-fs-card-btn', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label':
        item.caption || item.title || `${tr('作品', '作品', 'Frame', '作品')} ${pad2(idx + 1)}`,
    });
    setProp(btn, '--ar', item.ar.toFixed(3));
    const no = mk('span', 'se-fs-card-no');
    no.textContent = pad2(idx + 1);
    const img = mk('img', '', {
      src: item.src,
      alt: item.alt,
      draggable: 'false',
      loading: 'eager',
      decoding: 'async',
    });
    if (item.srcset) img.setAttribute('srcset', item.srcset);
    if (item.sizes) img.setAttribute('sizes', item.sizes);
    if (item.width) img.setAttribute('width', item.width);
    if (item.height) img.setAttribute('height', item.height);
    btn.append(no, img);
    stage.append(btn);
    return btn;
  });

  viewport.append(stage);

  const footer = mk('div', 'se-fs-footer');
  const infoBox = mk('div', 'se-fs-info', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  const titleEl = mk('h3', 'se-fs-title');
  const capEl = mk('p', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  infoBox.append(titleEl, capEl, exifEl);

  const bar = mk('div', 'se-fs-bar');
  const dotsWrap = mk('div', 'se-fs-dots', {
    role: 'group',
    'aria-label': tr('画幅索引', '畫幅索引', 'Plate index', '作品索引'),
  });
  const dotBtns = items.map((_, idx) => {
    const d = mk('button', 'se-fs-dot', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label': tr(
        `第 ${idx + 1} 幅`,
        `第 ${idx + 1} 幅`,
        `Plate ${idx + 1}`,
        `作品 ${idx + 1}`,
      ),
    });
    d.textContent = pad2(idx + 1);
    dotsWrap.append(d);
    return d;
  });

  const navWrap = mk('div', 'se-fs-nav');
  const detailLink = mk('a', 'psb-mini-btn', {});
  detailLink.textContent = tr('详情 ↗', '詳情 ↗', 'Detail ↗', '詳細 ↗');
  const prevBtn = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('上一张', '上一張', 'Previous', '前へ'),
  });
  prevBtn.textContent = tr('← 上一张', '← 上一張', '← Prev', '← 前へ');
  const nextBtn = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('下一张', '下一張', 'Next', '次へ'),
  });
  nextBtn.textContent = tr('下一张 →', '下一張 →', 'Next →', '次へ →');
  navWrap.append(detailLink, prevBtn, nextBtn);

  bar.append(dotsWrap, navWrap);
  footer.append(infoBox, bar);
  mainCol.append(viewport, footer);
  layout.append(rail, mainCol);

  trackEl.replaceWith(layout);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const applyVisual = (centerFloat) => {
    const mobile = (stage.clientWidth || 800) < 560;
    const stepX = mobile ? 95 : 195;
    cardBtns.forEach((btn, idx) => {
      const d = signedOffset(idx, centerFloat, total);
      const absD = Math.abs(d);
      const vis = absD <= 2.3;
      const isCur = absD < 0.45;
      const tx = d * stepX;
      const ty = absD * absD * 10;
      const rot = d * tiltDeg;
      const sc = clamp(1 - absD * 0.16, 0.58, 1);
      const op = vis ? clamp(1 - absD * 0.28, 0.35, 1) : 0;
      const z = 20 - Math.round(absD * 4);
      const dim = clamp(absD * 0.14, 0, 0.32);

      btn.style.transform = `translate3d(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px), 0) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
      btn.style.opacity = op.toFixed(2);
      btn.style.zIndex = String(z);
      btn.style.pointerEvents = vis ? 'auto' : 'none';
      setProp(btn, '--fan-dim', dim.toFixed(3));
      btn.setAttribute('aria-pressed', String(isCur));
      btn.setAttribute('data-pressed', String(isCur));
      btn.setAttribute('aria-hidden', String(!vis));
      btn.tabIndex = vis ? 0 : -1;
    });
  };

  const setFocus = (rawIdx) => {
    activeIdx = wrapIdx(rawIdx, total);
    applyVisual(activeIdx);

    const item = items[activeIdx];
    railNum.textContent = pad2(activeIdx + 1);
    const prog = (activeIdx + 1) / total;
    progFill.style.transform =
      (stage.clientWidth || 800) < 560
        ? `scaleX(${prog.toFixed(3)})`
        : `scaleY(${prog.toFixed(3)})`;

    titleEl.textContent = item.title;
    titleEl.hidden = !item.title;
    capEl.textContent = item.caption;
    capEl.hidden = !item.caption;
    exifEl.textContent = item.exif;
    exifEl.hidden = !item.exif;
    infoBox.hidden = !showCaptions || (!item.title && !item.caption && !item.exif);

    if (item.href) {
      detailLink.setAttribute('href', item.href);
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }

    dotBtns.forEach((d, idx) => {
      d.setAttribute('aria-pressed', String(idx === activeIdx));
      d.setAttribute('data-pressed', String(idx === activeIdx));
    });
  };

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => setFocus(activeIdx));
    ro.observe(stage);
    signal?.addEventListener('abort', () => ro.disconnect(), { once: true });
  }

  let startX = null;
  let startY = null;
  let activePid = null;
  let moved = false;
  let captured = false;
  let suppressClick = false;
  let startFloat = activeIdx;
  let curFloat = activeIdx;

  stage.addEventListener('dragstart', (e) => e.preventDefault(), { signal });
  stage.addEventListener(
    'click',
    (e) => {
      if (suppressClick) {
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    { capture: true, signal },
  );

  cardBtns.forEach((btn, idx) => {
    btn.addEventListener(
      'click',
      () => {
        if (idx === activeIdx) {
          setFocus(activeIdx + 1);
        } else {
          setFocus(idx);
        }
      },
      { signal },
    );
  });

  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      activePid = e.pointerId;
      moved = false;
      captured = false;
      suppressClick = false;
      startFloat = activeIdx;
      curFloat = activeIdx;
    },
    { signal },
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (startX === null || (activePid !== null && e.pointerId !== activePid)) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        moved = true;
        captured = true;
        stage.classList.add('is-dragging');
        try {
          stage.setPointerCapture(activePid);
        } catch {
          /* pointer capture unsupported */
        }
      }
      if (moved) {
        curFloat = startFloat - dx / 145;
        applyVisual(curFloat);
      }
    },
    { signal },
  );
  const finishPointer = (e, cancelled) => {
    if (startX === null) return;
    if (activePid !== null && e.pointerId !== undefined && e.pointerId !== activePid) return;
    const dx = e.clientX - startX;
    const pid = activePid;
    const wasDrag = moved;
    startX = null;
    startY = null;
    activePid = null;
    moved = false;
    stage.classList.remove('is-dragging');
    if (captured && pid !== null) {
      captured = false;
      try {
        if (stage.hasPointerCapture?.(pid)) stage.releasePointerCapture(pid);
      } catch {
        /* pointer capture unsupported */
      }
    }
    if (wasDrag) {
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
    if (cancelled) {
      setFocus(activeIdx);
    } else if (wasDrag) {
      setFocus(Math.abs(dx) >= 36 ? Math.round(curFloat) : activeIdx);
    }
  };
  stage.addEventListener('pointerup', (e) => finishPointer(e, false), { signal });
  stage.addEventListener('pointercancel', (e) => finishPointer(e, true), { signal });

  host.addEventListener(
    'keydown',
    (e) => {
      if (!root.contains(document.activeElement)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setFocus(activeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setFocus(activeIdx - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setFocus(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setFocus(total - 1);
      }
    },
    { signal },
  );

  dotBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => setFocus(idx), { signal });
  });
  prevBtn.addEventListener('click', () => setFocus(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setFocus(activeIdx + 1), { signal });

  setFocus(activeIdx);
}
