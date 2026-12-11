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

export function init({ root, signal }) {
  const t = createCmpTools(root, signal);
  const blk = root.querySelector('.sm-blk');
  const stage = root.querySelector('.sm-cmp2-stack');
  if (!blk || !stage) return () => {};
  const layers = t.collectLayers(stage);
  if (layers.length < 2) return () => {};

  stage.classList.add('is-live', 'sm-cmp-stage-active');
  let pos = 50;

  const bar = t.mk('div', 'sm-cmp-bar');
  const readout = t.mk('span', 'sm-cmp-readout');
  const grp = t.mk('div', 'sm-cmp-grp');
  const steps = [0, 25, 50, 75, 100];
  const stepBtns = steps.map((v) => {
    const b = t.mk('button', 'sm-cmp-pill', v + '%');
    b.type = 'button';
    b.addEventListener('click', () => setPos(v), { signal });
    return b;
  });
  const lbBtn = t.mk('button', 'sm-cmp-pill', t.t('灯箱对比', 'Lightbox', '燈箱對比', '拡大'));
  lbBtn.type = 'button';
  lbBtn.addEventListener('click', () => t.openLightbox(layers, 0), { signal });
  grp.append(...stepBtns, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  const handle = t.mk('button', 'sm-cmp-handle sm-cmp-handle--y');
  handle.type = 'button';
  handle.setAttribute('role', 'slider');
  handle.setAttribute(
    'aria-label',
    t.t('对比分割线', 'Compare divider slider', '對比分割線', '比較スライダー'),
  );
  handle.setAttribute('aria-valuemin', '0');
  handle.setAttribute('aria-valuemax', '100');
  const knob = t.mk('span', 'sm-cmp-knob', '↕');
  handle.append(knob);
  stage.append(handle);

  function setPos(next) {
    pos = Math.max(0, Math.min(100, Math.round(next)));
    t.setVar(stage, 'cmp-pos', String(pos));
    handle.setAttribute('aria-valuenow', String(pos));
    handle.setAttribute('aria-valuetext', pos + '%');
    readout.textContent = t.t('分割比例 ', 'Split ', '分割比例 ', '分割 ') + pos + '%';
    stepBtns.forEach((b, i) =>
      ((__e, __v) => {
        __e.setAttribute('aria-pressed', __v);
        __e.classList.toggle('is-on', __v === 'true');
      })(b, String(steps[i] === pos)),
    );
  }

  let dragging = false;
  const updateFromPointer = (ev) => {
    const r = stage.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const raw = ((ev.clientY - r.top) / r.height) * 100;
    setPos(raw);
  };

  handle.addEventListener(
    'pointerdown',
    (ev) => {
      dragging = true;
      try {
        handle.setPointerCapture?.(ev.pointerId);
      } catch {
        /* ignore */
      }
      updateFromPointer(ev);
    },
    { signal },
  );
  handle.addEventListener(
    'pointermove',
    (ev) => {
      if (dragging) updateFromPointer(ev);
    },
    { signal },
  );
  handle.addEventListener(
    'pointerup',
    () => {
      dragging = false;
    },
    { signal },
  );
  handle.addEventListener(
    'pointercancel',
    () => {
      dragging = false;
    },
    { signal },
  );
  handle.addEventListener(
    'keydown',
    (ev) => {
      const step = ev.shiftKey ? 1 : 5;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setPos(pos + step);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setPos(pos - step);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        setPos(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        setPos(100);
      }
    },
    { signal },
  );

  setPos(50);
  return () => {
    bar.remove();
    handle.remove();
    stage.classList.remove('is-live', 'sm-cmp-stage-active');
    t.closeDialog();
  };
}
