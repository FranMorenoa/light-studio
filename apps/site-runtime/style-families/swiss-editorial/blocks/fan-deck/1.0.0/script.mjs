export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-fan-deck');
  const tableEl = root.querySelector('.se-fd-table');
  if (!host || !tableEl) return;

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

  const figures = [...tableEl.querySelectorAll('.se-fd-print')];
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
  const tight =
    params?.deckSpread === 'tight' || host.getAttribute('data-psb-param-deckspread') === 'tight';
  const tilts = tight ? [0, -1.6, 1.4, -2.2] : [0, -3.2, 2.6, -4.4];
  const total = items.length;
  let activeIdx = 0;
  let tossTimer = 0;

  const layout = mk('div', 'se-fd-layout');
  const pile = mk('div', 'se-fd-pile', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '暗房片叠舞台，拖拽顶片或点击切图',
      '暗房片疊舞台，拖曳頂片或點擊切圖',
      'Tactile print stack',
      'プリントスタックステージ',
    ),
  });

  const cards = items.map((item, idx) => {
    const btn = mk('button', 'se-fd-card', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label':
        item.caption || item.title || `${tr('样片', '樣片', 'Print', 'プリント')} ${pad2(idx + 1)}`,
    });
    setProp(btn, '--ar', item.ar.toFixed(3));
    const no = mk('span', 'se-fd-card-no');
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
    pile.append(btn);
    return btn;
  });

  const aside = mk('aside', 'se-fd-aside', { 'aria-live': 'polite' });
  const counterRow = mk('div', 'se-fd-counter-row');
  const numStrong = mk('strong', '');
  const totalSpan = mk('span', '');
  totalSpan.textContent = `/ ${pad2(total)}`;
  counterRow.append(numStrong, totalSpan);

  const infoBox = mk('div', 'se-fd-info');
  const titleEl = mk('h3', 'se-fd-title');
  const descEl = mk('p', 'se-caption');
  const exifEl = mk('small', 'se-exif');
  infoBox.append(titleEl, descEl, exifEl);

  const dotsWrap = mk('div', 'se-fd-dots', {
    role: 'group',
    'aria-label': tr('片叠序号', '片疊序號', 'Print index', 'プリント索引'),
  });
  const dotBtns = items.map((_, idx) => {
    const d = mk('button', 'se-fd-dot', {
      type: 'button',
      'aria-pressed': 'false',
      'data-pressed': 'false',
      'aria-label': tr(
        `第 ${idx + 1} 张`,
        `第 ${idx + 1} 張`,
        `Print ${idx + 1}`,
        `プリント ${idx + 1}`,
      ),
    });
    d.textContent = pad2(idx + 1);
    dotsWrap.append(d);
    return d;
  });

  const ctrlRow = mk('div', 'se-fd-ctrl');
  const detailLink = mk('a', 'psb-mini-btn', {});
  detailLink.textContent = tr('详情 ↗', '詳情 ↗', 'Detail ↗', '詳細 ↗');
  const prevBtn = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('抽回上一张', '抽回上一張', 'Previous print', '前のプリント'),
  });
  prevBtn.textContent = tr('← 抽回', '← 抽回', '← Back', '← 戻る');
  const nextBtn = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('抽下一张', '抽下一張', 'Next print', '次のプリント'),
  });
  nextBtn.textContent = tr('下一张 →', '下一張 →', 'Next →', '次へ →');
  ctrlRow.append(detailLink, prevBtn, nextBtn);

  aside.append(counterRow, infoBox, dotsWrap, ctrlRow);
  layout.append(pile, aside);

  tableEl.replaceWith(layout);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const applyStack = (targetIdx) => {
    activeIdx = wrapIdx(targetIdx, total);
    cards.forEach((c, idx) => {
      c.classList.remove('is-dragging');
      const depth = (idx - activeIdx + total) % total;
      const vis = depth <= 3;
      const tilt = tilts[Math.min(depth, tilts.length - 1)];
      const tx =
        depth === 0 ? 0 : depth % 2 === 1 ? -depth * (tight ? 7 : 11) : depth * (tight ? 7 : 10);
      const ty = depth * (tight ? 5 : 7);
      const sc = clamp(1 - depth * 0.045, 0.82, 1);
      const op = vis ? clamp(1 - depth * 0.16, 0.45, 1) : 0;

      c.setAttribute('data-depth', String(depth));
      c.setAttribute('aria-pressed', String(depth === 0));
      c.setAttribute('data-pressed', String(depth === 0));
      c.setAttribute('aria-hidden', String(!vis));
      c.tabIndex = depth === 0 ? 0 : -1;
      c.style.transform = `translate3d(calc(-50% + ${tx}px), calc(-50% + ${ty}px), 0) rotate(${tilt}deg) scale(${sc.toFixed(3)})`;
      c.style.opacity = op.toFixed(2);
      c.style.zIndex = String(20 - depth);
      c.style.pointerEvents = vis ? 'auto' : 'none';
    });

    const item = items[activeIdx];
    numStrong.textContent = pad2(activeIdx + 1);
    titleEl.textContent = item.title;
    titleEl.hidden = !item.title;
    descEl.textContent = item.caption;
    descEl.hidden = !item.caption;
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

  const stepStack = (delta, dir = -1) => {
    if (tossTimer) {
      clearTimeout(tossTimer);
      tossTimer = 0;
    }
    if (total <= 1) return;
    const nextIdx = wrapIdx(activeIdx + delta, total);
    const topCard = cards[activeIdx];
    if (reducedMotion || !topCard || Math.abs(delta) > 1) {
      applyStack(nextIdx);
      return;
    }
    const tossX = dir < 0 ? -190 : 190;
    const tossRot = dir < 0 ? -12 : 12;
    topCard.style.transform = `translate3d(calc(-50% + ${tossX}px), calc(-50% + 22px), 0) rotate(${tossRot}deg) scale(0.9)`;
    topCard.style.opacity = '0';
    tossTimer = setTimeout(() => {
      tossTimer = 0;
      applyStack(nextIdx);
    }, 150);
  };

  let startX = null;
  let startY = null;
  let activePid = null;
  let moved = false;
  let captured = false;
  let suppressClick = false;

  pile.addEventListener('dragstart', (e) => e.preventDefault(), { signal });
  pile.addEventListener(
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
          stepStack(1, -1);
        } else {
          applyStack(idx);
        }
      },
      { signal },
    );
  });

  pile.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startX = e.clientX;
      startY = e.clientY;
      activePid = e.pointerId;
      moved = false;
      captured = false;
      suppressClick = false;
    },
    { signal },
  );
  pile.addEventListener(
    'pointermove',
    (e) => {
      if (startX === null || (activePid !== null && e.pointerId !== activePid)) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        moved = true;
        captured = true;
        cards[activeIdx]?.classList.add('is-dragging');
        try {
          pile.setPointerCapture(activePid);
        } catch {
          /* pointer capture unsupported */
        }
      }
      if (moved && cards[activeIdx]) {
        const ty = Math.abs(dx) * 0.12;
        const rot = dx * 0.045;
        cards[activeIdx].style.transform =
          `translate3d(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px), 0) rotate(${rot.toFixed(2)}deg)`;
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
    cards[activeIdx]?.classList.remove('is-dragging');
    if (captured && pid !== null) {
      captured = false;
      try {
        if (pile.hasPointerCapture?.(pid)) pile.releasePointerCapture(pid);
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
    if (!cancelled && wasDrag && Math.abs(dx) >= 56) {
      stepStack(dx < 0 ? 1 : -1, dx < 0 ? -1 : 1);
    } else if (wasDrag) {
      applyStack(activeIdx);
    }
  };
  pile.addEventListener('pointerup', (e) => finishPointer(e, false), { signal });
  pile.addEventListener('pointercancel', (e) => finishPointer(e, true), { signal });

  host.addEventListener(
    'keydown',
    (e) => {
      if (!root.contains(document.activeElement)) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepStack(1, -1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepStack(-1, 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        applyStack(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        applyStack(total - 1);
      }
    },
    { signal },
  );

  dotBtns.forEach((d, idx) => {
    d.addEventListener('click', () => applyStack(idx), { signal });
  });
  prevBtn.addEventListener('click', () => stepStack(-1, 1), { signal });
  nextBtn.addEventListener('click', () => stepStack(1, -1), { signal });

  signal?.addEventListener(
    'abort',
    () => {
      if (tossTimer) {
        clearTimeout(tossTimer);
        tossTimer = 0;
      }
    },
    { once: true },
  );

  applyStack(activeIdx);
}
