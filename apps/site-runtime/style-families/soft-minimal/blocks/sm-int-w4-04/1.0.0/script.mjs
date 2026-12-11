function createTools(root, signal) {
  const inst = root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isEn = lang.startsWith('en');
  const isJa = lang.startsWith('ja');
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const t = (zh, en, tw, ja) => (isEn ? en : isJa ? ja || en : isTw ? tw || zh : zh);

  const stamp = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    stamp(el);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const setVar = (el, name, val) => {
    if (!el) return;
    el.style.setProperty('--' + name, val);
    if (inst) el.style.setProperty('--' + inst + '-' + name, val);
  };
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));

  let activeDlg = null;
  const closeDialog = () => {
    if (activeDlg) {
      if (activeDlg.open) activeDlg.close();
      activeDlg.remove();
      activeDlg = null;
    }
  };
  const openLightbox = (items, startIdx) => {
    if (!items.length) return;
    closeDialog();
    let idx = ((startIdx % items.length) + items.length) % items.length;
    const dlg = mk('dialog', 'sm-int-dlg');
    dlg.setAttribute('aria-label', t('灯箱看图', 'Lightbox', '燈箱看圖', '拡大表示'));
    const shell = mk('div', 'sm-int-dlg-shell');
    const bar = mk('div', 'sm-int-dlg-bar');
    const countEl = mk('span', 'sm-int-dlg-count');
    const closeBtn = mk('button', 'sm-int-dlg-btn', t('关闭', 'Close', '關閉', '閉じる'));
    closeBtn.type = 'button';
    bar.append(countEl, closeBtn);

    const stage = mk('div', 'sm-int-dlg-stage');
    const img = mk('img', 'sm-int-dlg-img');
    img.alt = '';
    stage.append(img);

    const foot = mk('div', 'sm-int-dlg-foot');
    const capEl = mk('p', 'sm-int-dlg-cap');
    const exifEl = mk('span', 'sm-int-dlg-exif');
    const nav = mk('div', 'sm-int-dlg-nav');
    const prevBtn = mk('button', 'sm-int-dlg-btn', t('上一张', 'Prev', '上一張', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = mk('button', 'sm-int-dlg-btn', t('下一张', 'Next', '下一張', '次へ'));
    nextBtn.type = 'button';
    if (items.length > 1) nav.append(prevBtn, nextBtn);
    foot.append(capEl, exifEl, nav);
    shell.append(bar, stage, foot);
    dlg.append(shell);
    root.append(dlg);
    activeDlg = dlg;

    const renderFrame = () => {
      const it = items[idx];
      img.src = it.src;
      img.alt = it.alt || '';
      countEl.textContent = pad2(idx + 1) + ' / ' + pad2(items.length);
      capEl.textContent = it.caption || it.title || '';
      exifEl.textContent = it.exif || '';
    };
    prevBtn.addEventListener(
      'click',
      () => {
        idx = (idx - 1 + items.length) % items.length;
        renderFrame();
      },
      { signal },
    );
    nextBtn.addEventListener(
      'click',
      () => {
        idx = (idx + 1) % items.length;
        renderFrame();
      },
      { signal },
    );
    closeBtn.addEventListener('click', closeDialog, { signal });
    dlg.addEventListener(
      'click',
      (ev) => {
        if (ev.target === dlg) closeDialog();
      },
      { signal },
    );
    dlg.addEventListener(
      'close',
      () => {
        if (activeDlg === dlg) {
          dlg.remove();
          activeDlg = null;
        }
      },
      { signal },
    );
    renderFrame();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  const collectItems = (selector) =>
    [...root.querySelectorAll(selector)].map((el) => {
      const im = el.querySelector('img');
      const title = el.querySelector('[class*="-title"]')?.textContent?.trim() || '';
      const cap = el.querySelector('[class*="-cap"], [class*="-text"]')?.textContent?.trim() || '';
      const exif = el.querySelector('[class*="-exif"]')?.textContent?.trim() || '';
      return {
        el,
        img: im,
        src: im?.currentSrc || im?.getAttribute('src') || '',
        alt: im?.getAttribute('alt') || '',
        width: Number(im?.getAttribute('width') || 0),
        height: Number(im?.getAttribute('height') || 0),
        title,
        caption: cap || title,
        exif,
      };
    });

  return { inst, doc, t, mk, stamp, setVar, pad2, openLightbox, closeDialog, collectItems };
}

export function init({ root, signal }) {
  const t = createTools(root, signal);
  const blk = root.querySelector('.sm-int-w4-04');
  const items = t.collectItems('.sm-iw44-card');
  if (!blk || !items.length) return () => {};

  const bar = t.mk('div', 'sm-int-bar');
  const readout = t.mk(
    'span',
    'sm-int-readout',
    t.t(
      '拖拽排布看片台 · 轻点看大图',
      'Drag prints to arrange · tap for lightbox',
      '拖曳排布看片台 · 輕點看大圖',
      'ドラッグで並べ替え・タップで拡大',
    ),
  );
  const grp = t.mk('div', 'sm-int-group');
  const resetBtn = t.mk(
    'button',
    'sm-int-pill',
    t.t('复位排布', 'Reset Layout', '復位排布', 'リセット'),
  );
  resetBtn.type = 'button';
  const lbBtn = t.mk('button', 'sm-int-pill', t.t('灯箱看图', 'Lightbox', '燈箱看圖', '拡大'));
  lbBtn.type = 'button';
  grp.append(resetBtn, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  const offsets = items.map(() => ({ x: 0, y: 0 }));
  let active = 0;

  const resetAll = () => {
    items.forEach((it, i) => {
      offsets[i] = { x: 0, y: 0 };
      it.el.classList.remove('is-dragged');
      t.setVar(it.el, 'iw44-dx', '0px');
      t.setVar(it.el, 'iw44-dy', '0px');
    });
  };
  resetBtn.addEventListener('click', resetAll, { signal });
  lbBtn.addEventListener('click', () => t.openLightbox(items, active), { signal });

  items.forEach((it, idx) => {
    let pId = null;
    let sx = 0;
    let sy = 0;
    let ox = 0;
    let oy = 0;
    let moved = false;

    it.el.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        pId = ev.pointerId;
        sx = ev.clientX;
        sy = ev.clientY;
        ox = offsets[idx].x;
        oy = offsets[idx].y;
        moved = false;
        active = idx;
        try {
          it.el.setPointerCapture?.(ev.pointerId);
        } catch {
          /* ignore */
        }
      },
      { signal },
    );
    it.el.addEventListener(
      'pointermove',
      (ev) => {
        if (pId !== ev.pointerId) return;
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        if (Math.abs(dx) > 5 || Math.abs(dy) > 5) moved = true;
        if (!moved) return;
        offsets[idx] = {
          x: Math.max(-180, Math.min(180, ox + dx)),
          y: Math.max(-120, Math.min(120, oy + dy)),
        };
        it.el.classList.add('is-dragged');
        t.setVar(it.el, 'iw44-dx', offsets[idx].x + 'px');
        t.setVar(it.el, 'iw44-dy', offsets[idx].y + 'px');
      },
      { signal },
    );
    const end = (ev) => {
      if (pId !== ev.pointerId) return;
      pId = null;
      if (!moved) t.openLightbox(items, idx);
    };
    it.el.addEventListener('pointerup', end, { signal });
    it.el.addEventListener(
      'pointercancel',
      () => {
        pId = null;
      },
      { signal },
    );
  });

  return () => {
    bar.remove();
    t.closeDialog();
  };
}
