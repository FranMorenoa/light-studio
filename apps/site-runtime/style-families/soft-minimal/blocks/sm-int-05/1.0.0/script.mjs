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
  const blk = root.querySelector('.sm-int-05');
  const plane = root.querySelector('.sm-i05-plane');
  const items = t.collectItems('.sm-i05-node');
  if (!blk || !plane || !items.length) return () => {};

  const bar = t.mk('div', 'sm-int-bar');
  const readout = t.mk('span', 'sm-int-readout');
  const grp = t.mk('div', 'sm-int-group');
  const prevBtn = t.mk('button', 'sm-int-pill', '←');
  prevBtn.type = 'button';
  const nextBtn = t.mk('button', 'sm-int-pill', '→');
  nextBtn.type = 'button';
  const lbBtn = t.mk('button', 'sm-int-pill', t.t('灯箱看图', 'Lightbox', '燈箱看圖', '拡大'));
  lbBtn.type = 'button';
  grp.append(prevBtn, nextBtn, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  let active = 0;
  const sync = () => {
    plane.classList.add('has-active');
    items.forEach((it, i) => {
      it.el.classList.toggle('is-active', i === active);
      ((__e, __v) => {
        __e.setAttribute('aria-pressed', __v);
        __e.classList.toggle('is-on', __v === 'true');
      })(it.el, String(i === active));
    });
    const cur = items[active];
    readout.textContent =
      t.pad2(active + 1) +
      ' / ' +
      t.pad2(items.length) +
      (cur.exif ? ' · ' + cur.exif : cur.caption ? ' · ' + cur.caption : '');
  };

  items.forEach((it, i) => {
    it.el.addEventListener(
      'pointerenter',
      () => {
        active = i;
        sync();
      },
      { signal },
    );
    it.el.addEventListener(
      'focusin',
      () => {
        active = i;
        sync();
      },
      { signal },
    );
    it.el.addEventListener(
      'click',
      () => {
        if (active === i) t.openLightbox(items, i);
        else {
          active = i;
          sync();
        }
      },
      { signal },
    );
    it.el.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          t.openLightbox(items, i);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          active = (i + 1) % items.length;
          items[active].el.focus();
          sync();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          active = (i - 1 + items.length) % items.length;
          items[active].el.focus();
          sync();
        }
      },
      { signal },
    );
  });
  prevBtn.addEventListener(
    'click',
    () => {
      active = (active - 1 + items.length) % items.length;
      sync();
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      active = (active + 1) % items.length;
      sync();
    },
    { signal },
  );
  lbBtn.addEventListener('click', () => t.openLightbox(items, active), { signal });
  sync();
  return () => {
    bar.remove();
    t.closeDialog();
  };
}
