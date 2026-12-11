const LABELS = {
  'zh-CN': {
    strip: '胶片选片条',
    prev: '上一幅',
    next: '下一幅',
    viewer: '详情大图灯箱',
    close: '关闭',
  },
  'zh-TW': {
    strip: '膠片選片條',
    prev: '上一幅',
    next: '下一幅',
    viewer: '詳情大圖燈箱',
    close: '關閉',
  },
  en: {
    strip: 'Series filmstrip selector',
    prev: 'Previous',
    next: 'Next',
    viewer: 'Plate detail viewer',
    close: 'Close',
  },
  ja: {
    strip: 'フィルムストリップ選片帯',
    prev: '前へ',
    next: '次へ',
    viewer: '詳細拡大ビュー',
    close: '閉じる',
  },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

function bestImageUrl(img) {
  const srcset = img?.getAttribute('srcset') || '';
  let best = img?.currentSrc || img?.getAttribute('src') || '';
  let bestW = 0;
  for (const part of srcset.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    const width = parseInt(tokens[1] || '0', 10);
    if (url && width > bestW) {
      bestW = width;
      best = url;
    }
  }
  return best;
}

export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-det-filmstrip');
  const plates = [...root.querySelectorAll('.se-dfm-plate')];
  if (!host || plates.length === 0) return;

  const t = LABELS[pickLocale()];
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };

  host.setAttribute('data-enhanced', 'true');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const activeCounterEl = host.querySelector('.se-dfm-active-counter');
  const activeCapEl = host.querySelector('.se-dfm-active-cap');
  const activeExifEl = host.querySelector('.se-dfm-active-exif');
  const stripWrap = host.querySelector('.se-dfm-stripwrap');

  const items = plates.map((plate, idx) => {
    const img = plate.querySelector('img');
    return {
      plate,
      img,
      src: img?.getAttribute('src') || '',
      hiSrc: () => bestImageUrl(img),
      alt: img?.getAttribute('alt') || '',
      counter:
        plate.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
      caption: plate.querySelector('.se-caption')?.textContent?.trim() || '',
      exif: plate.querySelector('.se-exif')?.textContent?.trim() || '',
      zoomBtn: plate.querySelector('.se-dfm-zoombtn'),
    };
  });

  let activeIdx = 0;
  let counterEl = null;
  const thumbBtns = [];

  const selectPlate = (rawIdx) => {
    const len = items.length;
    activeIdx = ((rawIdx % len) + len) % len;
    const item = items[activeIdx];
    items.forEach((it, idx) => {
      it.plate.hidden = idx !== activeIdx;
      it.plate.setAttribute('aria-hidden', idx === activeIdx ? 'false' : 'true');
    });
    thumbBtns.forEach((btn, idx) => {
      const selected = idx === activeIdx;
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      btn.setAttribute('data-selected', selected ? 'true' : 'false');
    });
    if (counterEl) {
      counterEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
    }
    if (activeCounterEl) activeCounterEl.textContent = item.counter;
    if (activeCapEl) activeCapEl.textContent = item.caption;
    if (activeExifEl) activeExifEl.textContent = item.exif;
  };

  if (stripWrap && items.length > 1) {
    const head = document.createElement('div');
    head.className = 'se-dfm-striphead';
    counterEl = document.createElement('span');
    counterEl.className = 'se-meta';

    const ctrls = document.createElement('div');
    ctrls.className = 'se-dfm-ctrls';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'se-dfm-btn';
    prevBtn.textContent = '←';
    prevBtn.setAttribute('aria-label', t.prev);

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'se-dfm-btn';
    nextBtn.textContent = '→';
    nextBtn.setAttribute('aria-label', t.next);

    ctrls.append(prevBtn, nextBtn);
    head.append(counterEl, ctrls);

    const strip = document.createElement('div');
    strip.className = 'se-dfm-strip';
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('aria-label', t.strip);

    items.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'se-dfm-thumb';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
      btn.setAttribute('aria-label', `${item.counter} · ${item.alt || item.caption}`);

      const ti = document.createElement('img');
      ti.loading = 'eager';
      ti.src = item.src;
      ti.alt = item.alt;
      btn.append(ti);
      btn.addEventListener('click', () => selectPlate(idx), { signal });
      btn.addEventListener(
        'keydown',
        (e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const next = activeIdx + (e.key === 'ArrowRight' ? 1 : -1);
          selectPlate(next);
          thumbBtns[((next % items.length) + items.length) % items.length]?.focus({
            preventScroll: true,
          });
        },
        { signal },
      );

      strip.append(btn);
      thumbBtns.push(btn);
    });

    prevBtn.addEventListener('click', () => selectPlate(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectPlate(activeIdx + 1), { signal });

    stamp(head);
    stamp(strip);
    stripWrap.append(head, strip);
  }

  let dlg = null;
  let lbImg = null;
  let lbCount = null;
  let lbCap = null;
  let lbExif = null;
  let lbIdx = 0;

  const updateDialog = (rawIdx) => {
    lbIdx = ((rawIdx % items.length) + items.length) % items.length;
    const item = items[lbIdx];
    if (lbImg) {
      lbImg.setAttribute('src', item.hiSrc() || item.src);
      lbImg.setAttribute('alt', item.alt);
    }
    if (lbCount) {
      lbCount.textContent = `${String(lbIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    }
    if (lbCap) {
      lbCap.textContent = item.caption;
      lbCap.hidden = !item.caption;
    }
    if (lbExif) {
      lbExif.textContent = item.exif;
      lbExif.hidden = !item.exif;
    }
  };
  const closeDialog = () => {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  };
  const openDialog = (startIdx) => {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'se-lb-dialog';
      dlg.setAttribute('aria-label', t.viewer);

      const head = document.createElement('div');
      head.className = 'se-lb-head';
      lbCount = document.createElement('span');
      lbCount.className = 'se-meta';
      const actions = document.createElement('div');
      actions.className = 'se-lb-actions';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'se-dfm-btn';
      prevBtn.textContent = '←';
      prevBtn.setAttribute('aria-label', t.prev);
      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'se-dfm-btn';
      nextBtn.textContent = '→';
      nextBtn.setAttribute('aria-label', t.next);
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'se-dfm-btn';
      closeBtn.textContent = '×';
      closeBtn.setAttribute('aria-label', t.close);

      actions.append(prevBtn, nextBtn, closeBtn);
      head.append(lbCount, actions);

      const stage = document.createElement('div');
      stage.className = 'se-lb-stage';
      lbImg = document.createElement('img');
      lbImg.className = 'se-lb-img';
      lbImg.decoding = 'async';
      stage.append(lbImg);

      const foot = document.createElement('div');
      foot.className = 'se-lb-foot';
      lbCap = document.createElement('span');
      lbCap.className = 'se-caption';
      lbExif = document.createElement('span');
      lbExif.className = 'se-exif';
      foot.append(lbCap, lbExif);

      dlg.append(head, stage, foot);
      stamp(dlg);
      host.append(dlg);

      prevBtn.addEventListener('click', () => updateDialog(lbIdx - 1), { signal });
      nextBtn.addEventListener('click', () => updateDialog(lbIdx + 1), { signal });
      closeBtn.addEventListener('click', closeDialog, { signal });
      dlg.addEventListener(
        'click',
        (e) => {
          if (e.target === dlg) closeDialog();
        },
        { signal },
      );
      dlg.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            updateDialog(lbIdx - 1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            updateDialog(lbIdx + 1);
          }
        },
        { signal },
      );
    }
    updateDialog(startIdx);
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  };

  items.forEach((item, idx) => {
    item.zoomBtn?.addEventListener('click', () => openDialog(idx), { signal });
  });

  signal.addEventListener(
    'abort',
    () => {
      closeDialog();
      if (dlg && dlg.parentNode) dlg.parentNode.removeChild(dlg);
      dlg = null;
    },
    { once: true },
  );

  selectPlate(0);
}
