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
  const items = t.collectItems('.sm-i26-plate');
  const container = root.querySelector('.sm-blk');
  if (!items.length || !container) return () => {};

  const bar = t.mk('div', 'sm-int-bar');
  const grp = t.mk('div', 'sm-int-group');
  const readout = t.mk('span', 'sm-int-readout', 'X 50% · Y 50% · 1.6×');
  const powers = ['1.35', '1.6', '2.4'];
  let zoomVal = params?.zoomLevel === '1.6x' ? '1.6' : '1.35';

  const powerBtns = powers.map((p) => {
    const b = t.mk('button', 'sm-int-pill', p + '×');
    b.type = 'button';
    ((__e, __v) => {
      __e.setAttribute('aria-pressed', __v);
      __e.classList.toggle('is-on', __v === 'true');
    })(b, String(p === zoomVal));
    b.addEventListener(
      'click',
      () => {
        zoomVal = p;
        powerBtns.forEach((x) =>
          ((__e, __v) => {
            __e.setAttribute('aria-pressed', __v);
            __e.classList.toggle('is-on', __v === 'true');
          })(x, String(x === b)),
        );
        items.forEach((it) => {
          const lens = it.el.querySelector('.sm-i26-lens');
          t.setVar(lens, 'i26-zoom', zoomVal);
        });
        readout.textContent = 'X ' + px + '% · Y ' + py + '% · ' + zoomVal + '×';
      },
      { signal },
    );
    return b;
  });
  const lbBtn = t.mk('button', 'sm-int-pill', t.t('灯箱原图', 'Lightbox', '燈箱原圖', '拡大'));
  lbBtn.type = 'button';
  lbBtn.addEventListener('click', () => t.openLightbox(items, activeIdx), { signal });
  grp.append(...powerBtns, lbBtn);
  bar.append(readout, grp);
  container.prepend(bar);

  let activeIdx = 0;
  let px = 50;
  let py = 50;

  items.forEach((it, idx) => {
    const lens = it.el.querySelector('.sm-i26-lens');
    if (!lens) return;
    t.setVar(lens, 'i26-zoom', zoomVal);
    t.setVar(lens, 'i26-x', '50%');
    t.setVar(lens, 'i26-y', '50%');

    const updatePos = (clientX, clientY) => {
      const rect = lens.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      px = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)));
      py = Math.max(0, Math.min(100, Math.round(((clientY - rect.top) / rect.height) * 100)));
      t.setVar(lens, 'i26-x', px + '%');
      t.setVar(lens, 'i26-y', py + '%');
      readout.textContent = 'X ' + px + '% · Y ' + py + '% · ' + zoomVal + '×';
    };

    lens.addEventListener(
      'pointermove',
      (ev) => {
        if (reducedMotion || ev.pointerType === 'touch') return;
        activeIdx = idx;
        updatePos(ev.clientX, ev.clientY);
      },
      { signal },
    );
    lens.addEventListener(
      'click',
      (ev) => {
        activeIdx = idx;
        updatePos(ev.clientX, ev.clientY);
        lens.classList.toggle('is-locked');
      },
      { signal },
    );
    it.el.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          t.openLightbox(items, idx);
        }
      },
      { signal },
    );
  });

  return () => {
    bar.remove();
    t.closeDialog();
  };
}
