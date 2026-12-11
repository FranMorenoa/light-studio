function createCmpTools(root, signal) {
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
    const dlg = mk('dialog', 'sm-cmp-dlg');
    const shell = mk('div', 'sm-cmp-dlg-shell');
    const bar = mk('div', 'sm-cmp-dlg-bar');
    const countEl = mk('span', 'sm-cmp-readout');
    const closeBtn = mk('button', 'sm-cmp-dlg-btn', t('关闭', 'Close', '關閉', '閉じる'));
    closeBtn.type = 'button';
    bar.append(countEl, closeBtn);
    const stage = mk('div', 'sm-cmp-dlg-stage');
    const img = mk('img', 'sm-cmp-dlg-img');
    img.alt = '';
    stage.append(img);
    const foot = mk('div', 'sm-cmp-dlg-foot');
    const capEl = mk('span', 'sm-cmp-readout');
    const nav = mk('div', 'sm-cmp-grp');
    const prevBtn = mk('button', 'sm-cmp-dlg-btn', t('上一张', 'Prev', '上一張', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = mk('button', 'sm-cmp-dlg-btn', t('下一张', 'Next', '下一張', '次へ'));
    nextBtn.type = 'button';
    if (items.length > 1) nav.append(prevBtn, nextBtn);
    foot.append(capEl, nav);
    shell.append(bar, stage, foot);
    dlg.append(shell);
    root.append(dlg);
    activeDlg = dlg;
    const render = () => {
      const it = items[idx];
      img.src = it.src;
      img.alt = it.alt || '';
      countEl.textContent = pad2(idx + 1) + ' / ' + pad2(items.length);
      capEl.textContent = [it.caption, it.exif].filter(Boolean).join(' · ');
    };
    prevBtn.addEventListener(
      'click',
      () => {
        idx = (idx - 1 + items.length) % items.length;
        render();
      },
      { signal },
    );
    nextBtn.addEventListener(
      'click',
      () => {
        idx = (idx + 1) % items.length;
        render();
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
    render();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  const collectLayers = (stage) =>
    [...stage.querySelectorAll('figure')].map((el) => {
      const im = el.querySelector('img');
      const cap =
        el
          .querySelector('[class*="-cap-text"], [class*="-cap"], [class*="-text"]')
          ?.textContent?.trim() || '';
      const exif = el.querySelector('[class*="-exif"]')?.textContent?.trim() || '';
      return {
        el,
        img: im,
        src: im?.currentSrc || im?.getAttribute('src') || '',
        alt: im?.getAttribute('alt') || '',
        caption: cap,
        exif,
      };
    });

  return { inst, doc, t, mk, stamp, setVar, pad2, openLightbox, closeDialog, collectLayers };
}

export function init({ root, signal, reducedMotion }) {
  const t = createCmpTools(root, signal);
  const blk = root.querySelector('.sm-blk');
  const stage = root.querySelector('.kcw45-stage');
  if (!blk || !stage) return () => {};
  const layers = t.collectLayers(stage);
  if (layers.length < 2) return () => {};

  let zoom = 1;
  let px = 50;
  let py = 50;
  const ZOOMS = [1, 1.6, 2.4];

  const bar = t.mk('div', 'sm-cmp-bar');
  const readout = t.mk('span', 'sm-cmp-readout');
  const grp = t.mk('div', 'sm-cmp-grp');
  const zBtns = ZOOMS.map((zv) => {
    const b = t.mk('button', 'sm-cmp-pill', zv === 1 ? '1.0×' : zv + '×');
    b.type = 'button';
    b.addEventListener('click', () => setZoom(zv), { signal });
    return b;
  });
  const panSlider = t.mk(
    'button',
    'sm-cmp-pill',
    t.t('同步视场', 'Sync Pan', '同步視場', 'パン同期'),
  );
  panSlider.type = 'button';
  panSlider.setAttribute('role', 'slider');
  panSlider.setAttribute(
    'aria-label',
    t.t('双幅同步微距平移', 'Twin magnifier pan', '雙幅同步微距平移', '同期パン'),
  );
  panSlider.setAttribute('aria-valuemin', '0');
  panSlider.setAttribute('aria-valuemax', '100');
  const lbBtn = t.mk('button', 'sm-cmp-pill', t.t('灯箱对比', 'Lightbox', '燈箱對比', '拡大'));
  lbBtn.type = 'button';
  lbBtn.addEventListener('click', () => t.openLightbox(layers, 0), { signal });
  grp.append(...zBtns, panSlider, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  function setZoom(zv) {
    zoom = zv;
    t.setVar(stage, 'cmp-z', String(zoom));
    stage.classList.toggle('is-zoomed', zoom > 1);
    zBtns.forEach((b, i) =>
      ((__e, __v) => {
        __e.setAttribute('aria-pressed', __v);
        __e.classList.toggle('is-on', __v === 'true');
      })(b, String(ZOOMS[i] === zoom)),
    );
    readout.textContent = zoom.toFixed(1) + '× · X ' + px + '% Y ' + py + '%';
  }
  function setXY(x, y) {
    px = Math.max(0, Math.min(100, Math.round(x)));
    py = Math.max(0, Math.min(100, Math.round(y)));
    t.setVar(stage, 'cmp-x', px + '%');
    t.setVar(stage, 'cmp-y', py + '%');
    panSlider.setAttribute('aria-valuenow', String(px));
    readout.textContent = zoom.toFixed(1) + '× · X ' + px + '% Y ' + py + '%';
  }

  layers.forEach((l) => {
    const media = l.el.querySelector('[class*="-media"]');
    media?.addEventListener(
      'pointermove',
      (ev) => {
        if (reducedMotion || ev.pointerType === 'touch') return;
        const r = media.getBoundingClientRect();
        if (!r.width || !r.height) return;
        setXY(((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100);
      },
      { signal },
    );
    media?.addEventListener(
      'click',
      (ev) => {
        const r = media.getBoundingClientRect();
        if (r.width && r.height) {
          setXY(((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100);
        }
        setZoom(zoom === 1 ? 1.6 : zoom === 1.6 ? 2.4 : 1);
      },
      { signal },
    );
  });
  panSlider.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        setZoom(zoom === 1 ? 1.6 : zoom);
        setXY(px + 10, py);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setZoom(zoom === 1 ? 1.6 : zoom);
        setXY(px - 10, py);
      }
    },
    { signal },
  );

  setXY(50, 50);
  setZoom(1);
  return () => {
    bar.remove();
    stage.classList.remove('is-zoomed');
    t.closeDialog();
  };
}
