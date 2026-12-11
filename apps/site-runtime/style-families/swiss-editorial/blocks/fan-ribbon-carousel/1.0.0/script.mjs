export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-fan-ribbon');
  const arcEl = root.querySelector('.se-frb-arc');
  if (!host || !arcEl) return;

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

  const figures = [...arcEl.querySelectorAll('.se-frb-item')];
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
  const gentle =
    params?.arcCurve === 'gentle' || host.getAttribute('data-psb-param-arccurve') === 'gentle';
  const total = items.length;
  let activeIdx = total >= 3 ? Math.floor((total - 1) / 2) : 0;

  const wrapper = mk('div', '');
  const viewport = mk('div', 'se-frb-viewport');
  const stage = mk('div', 'se-frb-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '丝带弧轨展台，支持拖拽、方向键或点选切换',
      '絲帶弧軌展台，支援拖曳、方向鍵或點選切換',
      'Ribbon parabolic fan stage',
      'リボン弧軌ステージ',
    ),
  });

  const cards = items.map((item, idx) => {
    const btn = mk('button', 'se-frb-card', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label':
        item.caption || item.title || `${tr('画幅', '畫幅', 'Plate', '作品')} ${pad2(idx + 1)}`,
    });
    setProp(btn, '--ar', item.ar.toFixed(3));
    const no = mk('span', 'se-frb-card-no');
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

  const existingHorizon = host.querySelector('.se-frb-horizon');
  const horizon = mk('div', 'se-frb-horizon', { 'aria-hidden': 'true' });
  viewport.append(stage, horizon);

  const telemetry = mk('div', 'se-frb-telemetry');
  const infoBox = mk('div', 'se-frb-info', { 'aria-live': 'polite', 'aria-atomic': 'true' });
  const titleRow = mk('div', 'se-frb-title-row');
  const titleEl = mk('h3', 'se-frb-title');
  const counterEl = mk('span', 'se-meta');
  titleRow.append(titleEl, counterEl);
  const descEl = mk('p', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  infoBox.append(titleRow, descEl, exifEl);

  const bar = mk('div', 'se-frb-bar');
  const dotsWrap = mk('div', 'se-frb-dots', {
    role: 'group',
    'aria-label': tr('丝带展台画幅索引', '絲帶展台畫幅索引', 'Plate index', 'リボン作品索引'),
  });
  const dotBtns = items.map((_, idx) => {
    const d = mk('button', 'se-frb-dot', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label': tr(
        `切换到第 ${idx + 1} 幅`,
        `切換到第 ${idx + 1} 幅`,
        `Focus plate ${idx + 1}`,
        `作品 ${idx + 1} に切り替え`,
      ),
    });
    d.textContent = pad2(idx + 1);
    dotsWrap.append(d);
    return d;
  });

  const navWrap = mk('div', 'se-frb-nav');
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
  telemetry.append(infoBox, bar);
  wrapper.append(viewport, telemetry);

  if (existingHorizon) existingHorizon.remove();
  arcEl.replaceWith(wrapper);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const applyVisual = (centerFloat) => {
    const mobile = (stage.clientWidth || 800) < 560;
    const spreadX = mobile ? 0.36 : 1;
    const spreadY = gentle ? 0.45 : mobile ? 0.55 : 1;
    const rotScale = gentle ? 0.55 : mobile ? 0.65 : 1;

    cards.forEach((c, idx) => {
      const d = signedOffset(idx, centerFloat, total);
      const absD = Math.abs(d);
      const sign = d === 0 ? 0 : d > 0 ? 1 : -1;
      const tx =
        sign *
        (absD <= 1 ? absD * 215 : absD <= 2 ? 215 + (absD - 1) * 165 : 380 + (absD - 2) * 145) *
        spreadX;
      const ty = (-12 + absD * absD * 7.8) * spreadY;
      const tz = absD <= 0.1 ? 170 : Math.max(14, 120 - absD * 34);
      const ry = -d * 10.5 * rotScale;
      const rz = d * 2.1 * rotScale;
      const sc = Math.max(0.56, 1 - absD * 0.145);
      const op = absD <= 3.35 ? Math.max(0.42, 1 - absD * 0.16) : 0;
      const z = 30 - Math.round(absD * 5) + (d > 0 ? 1 : 0);
      const dim = Math.min(0.3, absD * 0.1);

      c.style.transform = `translate3d(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px), ${tz.toFixed(1)}px) rotateY(${ry.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
      c.style.opacity = op.toFixed(2);
      c.style.zIndex = String(z);
      c.style.pointerEvents = op > 0 ? 'auto' : 'none';
      setProp(c, '--rib-dim', dim.toFixed(3));
      c.setAttribute('aria-pressed', String(absD < 0.45));
      c.setAttribute('data-pressed', String(absD < 0.45));
      c.setAttribute('aria-hidden', String(op === 0));
      c.tabIndex = op > 0 ? 0 : -1;
    });
  };

  const setFocus = (rawIdx) => {
    activeIdx = wrapIdx(rawIdx, total);
    applyVisual(activeIdx);

    const item = items[activeIdx];
    counterEl.textContent = `${pad2(activeIdx + 1)} / ${pad2(total)}`;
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
    dotBtns.forEach((d, idx) => {
      d.setAttribute('aria-pressed', String(idx === activeIdx));
      d.setAttribute('data-pressed', String(idx === activeIdx));
    });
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

  dotBtns.forEach((d, idx) => {
    d.addEventListener('click', () => setFocus(idx), { signal });
  });
  prevBtn.addEventListener('click', () => setFocus(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setFocus(activeIdx + 1), { signal });

  setFocus(activeIdx);
}
