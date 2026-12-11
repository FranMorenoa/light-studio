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

export function init({ root, params, signal, reducedMotion }) {
  const t = createTools(root, signal);
  const blk = root.querySelector('.sm-int-w4-05');
  const items = t.collectItems('.sm-iw45-slot');
  if (!blk || !items.length) return () => {};

  const POWERS = ['1.25', '1.55', '2.2'];
  let zVal = params?.loupePower === '1.55x' ? '1.55' : '1.25';
  let active = 0;

  const bar = t.mk('div', 'sm-int-bar');
  const readout = t.mk('span', 'sm-int-readout', 'LOUPE ' + zVal + '×');
  const grp = t.mk('div', 'sm-int-group');
  const pBtns = POWERS.map((p) => {
    const b = t.mk('button', 'sm-int-pill', p + '×');
    b.type = 'button';
    ((__e, __v) => {
      __e.setAttribute('aria-pressed', __v);
      __e.classList.toggle('is-on', __v === 'true');
    })(b, String(p === zVal));
    b.addEventListener(
      'click',
      () => {
        zVal = p;
        pBtns.forEach((x) =>
          ((__e, __v) => {
            __e.setAttribute('aria-pressed', __v);
            __e.classList.toggle('is-on', __v === 'true');
          })(x, String(x === b)),
        );
        items.forEach((it) => t.setVar(it.el.querySelector('.sm-iw45-optic'), 'iw45-z', zVal));
        readout.textContent = 'LOUPE ' + zVal + '×';
      },
      { signal },
    );
    return b;
  });
  const lbBtn = t.mk('button', 'sm-int-pill', t.t('灯箱看图', 'Lightbox', '燈箱看圖', '拡大'));
  lbBtn.type = 'button';
  lbBtn.addEventListener('click', () => t.openLightbox(items, active), { signal });
  grp.append(...pBtns, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  items.forEach((it, idx) => {
    const optic = it.el.querySelector('.sm-iw45-optic');
    if (!optic) return;
    t.setVar(optic, 'iw45-z', zVal);
    t.setVar(optic, 'iw45-x', '50%');
    t.setVar(optic, 'iw45-y', '50%');
    const move = (cx, cy) => {
      const r = optic.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = Math.max(0, Math.min(100, Math.round(((cx - r.left) / r.width) * 100)));
      const y = Math.max(0, Math.min(100, Math.round(((cy - r.top) / r.height) * 100)));
      t.setVar(optic, 'iw45-x', x + '%');
      t.setVar(optic, 'iw45-y', y + '%');
    };
    optic.addEventListener(
      'pointermove',
      (ev) => {
        if (reducedMotion || ev.pointerType === 'touch') return;
        active = idx;
        move(ev.clientX, ev.clientY);
      },
      { signal },
    );
    optic.addEventListener(
      'click',
      (ev) => {
        active = idx;
        move(ev.clientX, ev.clientY);
        optic.classList.toggle('is-zoomed');
      },
      { signal },
    );
  });

  return () => {
    bar.remove();
    t.closeDialog();
  };
}
