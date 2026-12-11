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
  const stage = root.querySelector('.kcw42-stage');
  if (!blk || !stage) return () => {};
  const layers = t.collectLayers(stage);
  if (layers.length < 2) return () => {};

  stage.classList.add('is-live', 'sm-cmp-stage-active');
  let op = 0;

  const bar = t.mk('div', 'sm-cmp-bar');
  const readout = t.mk('span', 'sm-cmp-readout');
  const grp = t.mk('div', 'sm-cmp-grp');
  const holdBtn = t.mk(
    'button',
    'sm-cmp-pill',
    t.t('按住瞬切对比', 'Hold to Blink', '按住瞬切對比', '長押しで比較'),
  );
  holdBtn.type = 'button';
  const toggleBtn = t.mk(
    'button',
    'sm-cmp-pill',
    t.t('切换 A / B', 'Swap A / B', '切換 A / B', 'A / B 切替'),
  );
  toggleBtn.type = 'button';
  toggleBtn.setAttribute('role', 'slider');
  toggleBtn.setAttribute(
    'aria-label',
    t.t('双帧显影混合', 'Blink opacity mix', '雙幀顯影混合', '比較ブレンド'),
  );
  toggleBtn.setAttribute('aria-valuemin', '0');
  toggleBtn.setAttribute('aria-valuemax', '100');
  const lbBtn = t.mk('button', 'sm-cmp-pill', t.t('灯箱对比', 'Lightbox', '燈箱對比', '拡大'));
  lbBtn.type = 'button';
  lbBtn.addEventListener('click', () => t.openLightbox(layers, op >= 50 ? 1 : 0), { signal });
  grp.append(holdBtn, toggleBtn, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  function setMix(next) {
    op = Math.max(0, Math.min(100, Math.round(next)));
    t.setVar(stage, 'cmp-op', (op / 100).toFixed(2));
    toggleBtn.setAttribute('aria-valuenow', String(op));
    toggleBtn.setAttribute('aria-valuetext', op + '%');
    ((__e, __v) => {
      __e.setAttribute('aria-pressed', __v);
      __e.classList.toggle('is-on', __v === 'true');
    })(toggleBtn, String(op >= 50));
    readout.textContent =
      op >= 50
        ? t.t(
            '当前帧 02 · 按住/点击切回',
            'Frame 02 · Swap',
            '目前影格 02 · 按住/點選切回',
            'コマ 02 · タップで切替',
          )
        : t.t(
            '当前帧 01 · 按住瞬切 02',
            'Frame 01 · Hold to Blink',
            '目前影格 01 · 按住瞬切 02',
            'コマ 01 · 長押しで 02',
          );
  }

  const down = () => {
    ((__e, __v) => {
      __e.setAttribute('aria-pressed', __v);
      __e.classList.toggle('is-on', __v === 'true');
    })(holdBtn, 'true');
    setMix(100);
  };
  const up = () => {
    ((__e, __v) => {
      __e.setAttribute('aria-pressed', __v);
      __e.classList.toggle('is-on', __v === 'true');
    })(holdBtn, 'false');
    setMix(0);
  };

  holdBtn.addEventListener('pointerdown', down, { signal });
  holdBtn.addEventListener('pointerup', up, { signal });
  holdBtn.addEventListener('pointercancel', up, { signal });
  holdBtn.addEventListener('pointerleave', up, { signal });
  toggleBtn.addEventListener('click', () => setMix(op >= 50 ? 0 : 100), { signal });
  toggleBtn.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setMix(op + 25);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setMix(op - 25);
      }
    },
    { signal },
  );
  stage.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'mouse' && ev.button === 0) setMix(100);
    },
    { signal },
  );
  stage.addEventListener(
    'pointerup',
    (ev) => {
      if (ev.pointerType === 'mouse') setMix(0);
    },
    { signal },
  );

  setMix(0);
  return () => {
    bar.remove();
    stage.classList.remove('is-live', 'sm-cmp-stage-active');
    t.closeDialog();
  };
}
