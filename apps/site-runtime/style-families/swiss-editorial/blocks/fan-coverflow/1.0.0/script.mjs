export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-fan-cf');
  const hallEl = root.querySelector('.se-fcf-hall');
  if (!host || !hallEl) return;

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

  const figures = [...hallEl.querySelectorAll('.se-fcf-wing')];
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
  const isModerate =
    params?.wingDepth === 'moderate' ||
    host.getAttribute('data-psb-param-wingdepth') === 'moderate';
  const maxAngle = isModerate ? 24 : 42;
  const total = items.length;
  let activeIdx = total >= 3 ? Math.floor((total - 1) / 2) : 0;

  const wrapper = mk('div', '');
  const viewport = mk('div', 'se-fcf-viewport');
  const stage = mk('div', 'se-fcf-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '立体回廊舞台，拖拽、滑尺或点击侧翼切换',
      '立體迴廊舞台，拖曳、滑尺或點擊側翼切換',
      '3D wing carousel stage',
      '3D回廊カルーセルステージ',
    ),
  });

  const cards = items.map((item, idx) => {
    const btn = mk('button', 'se-fcf-card', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label':
        item.caption || item.title || `${tr('画幅', '畫幅', 'Plate', '作品')} ${pad2(idx + 1)}`,
    });
    setProp(btn, '--ar', item.ar.toFixed(3));
    const no = mk('span', 'se-fcf-card-no');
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

  const footer = mk('div', 'se-fcf-footer');
  const scrubRow = mk('div', 'se-fcf-scrub-row');
  const pStart = mk('span', 'se-fcf-pageno');
  pStart.textContent = '01';
  const range = mk('input', 'se-fcf-range', {
    type: 'range',
    min: '0',
    max: String(Math.max(0, total - 1)),
    step: '0.01',
    value: String(activeIdx),
    'aria-label': tr(
      '滑尺切换回廊画幅',
      '滑尺切換迴廊畫幅',
      'Corridor gallery scrubber',
      '回廊スライダー',
    ),
  });
  const pEnd = mk('span', 'se-fcf-pageno');
  pEnd.textContent = pad2(total);
  scrubRow.append(pStart, range, pEnd);
  if (total <= 1) scrubRow.hidden = true;

  const infoBox = mk('div', 'se-fcf-info', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  const titleRow = mk('div', 'se-fcf-title-row');
  const titleEl = mk('h3', 'se-fcf-title');
  const counterEl = mk('span', 'se-meta');
  titleRow.append(titleEl, counterEl);
  const descEl = mk('p', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  infoBox.append(titleRow, descEl, exifEl);

  const bar = mk('div', 'se-fcf-bar');
  const dotsWrap = mk('div', 'se-fcf-dots', {
    role: 'group',
    'aria-label': tr('回廊画幅索引', '迴廊畫幅索引', 'Plate selector', '作品インデックス'),
  });
  const dotBtns = items.map((_, idx) => {
    const d = mk('button', 'se-fcf-dot', {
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

  const navWrap = mk('div', 'se-fcf-nav');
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
  footer.append(scrubRow, infoBox, bar);
  wrapper.append(viewport, footer);

  hallEl.replaceWith(wrapper);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const applyVisual = (centerFloat) => {
    const mobile = (stage.clientWidth || 800) < 560;
    const xScale = mobile ? 0.44 : 1;
    cards.forEach((c, idx) => {
      const d = signedOffset(idx, centerFloat, total);
      const absD = Math.abs(d);
      const vis = absD <= 2.3;
      const sign = d === 0 ? 0 : d > 0 ? 1 : -1;
      const ry =
        absD < 0.05 ? 0 : -sign * (absD <= 1 ? absD * maxAngle : maxAngle + (absD - 1) * 12);
      const tx = sign * (absD <= 1 ? absD * 245 : 245 + (absD - 1) * 175) * xScale;
      const tz = absD <= 0.1 ? 190 : Math.max(16, 155 - absD * 68);
      const sc = clamp(0.92 - absD * 0.13, 0.58, 0.94);
      const op = vis ? clamp(1 - absD * 0.25, 0.3, 1) : 0;
      const dim = clamp(absD * 0.18, 0, 0.42);

      c.style.transform = `translate3d(calc(-50% + ${tx.toFixed(1)}px), -50%, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
      c.style.opacity = op.toFixed(2);
      c.style.zIndex = String(20 - Math.round(absD * 4));
      c.style.pointerEvents = vis ? 'auto' : 'none';
      setProp(c, '--fcf-dim', dim.toFixed(3));
      c.setAttribute('aria-pressed', String(absD < 0.5));
      c.setAttribute('data-pressed', String(absD < 0.5));
      c.setAttribute('aria-hidden', String(!vis));
      c.tabIndex = vis ? 0 : -1;
    });
  };

  const updateMeta = (idx) => {
    const item = items[idx];
    counterEl.textContent = `${pad2(idx + 1)} / ${pad2(total)}`;
    titleEl.textContent = item.title;
    titleEl.hidden = !item.title;
    descEl.textContent = item.caption;
    descEl.hidden = !item.caption;
    exifEl.textContent = item.exif;
    exifEl.hidden = !item.exif;
    infoBox.hidden = !showCaptions;

    if (item.href) {
      detailLink.setAttribute('href', item.href);
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }
    dotBtns.forEach((d, i) => {
      d.setAttribute('aria-pressed', String(i === idx));
      d.setAttribute('data-pressed', String(i === idx));
    });
  };

  const setFocus = (rawIdx) => {
    activeIdx = wrapIdx(rawIdx, total);
    applyVisual(activeIdx);
    range.value = String(activeIdx);
    updateMeta(activeIdx);
  };

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => applyVisual(activeIdx));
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

  cards.forEach((c, idx) => {
    c.addEventListener(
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
        curFloat = startFloat - dx / 155;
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

  range.addEventListener(
    'input',
    () => {
      const val = Number(range.value);
      applyVisual(val);
      activeIdx = wrapIdx(Math.round(val), total);
      updateMeta(activeIdx);
    },
    { signal },
  );
  range.addEventListener('change', () => setFocus(Math.round(Number(range.value))), { signal });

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

  dotBtns.forEach((d, idx) => {
    d.addEventListener('click', () => setFocus(idx), { signal });
  });
  prevBtn.addEventListener('click', () => setFocus(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setFocus(activeIdx + 1), { signal });

  setFocus(activeIdx);
}
