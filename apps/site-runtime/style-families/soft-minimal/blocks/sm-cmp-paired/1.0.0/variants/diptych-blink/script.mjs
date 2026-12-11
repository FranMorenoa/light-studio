export function init({ root, params, signal }) {
  const blk = root.querySelector('.sm-cmp-diptych-blink');
  const stage = root.querySelector('.sm-cmp1b-stage');
  if (!blk || !stage) return () => {};

  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const doc = root.ownerDocument;
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const isZh = lang.startsWith('zh');
  const isJa = lang.startsWith('ja');
  const t = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);

  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const figs = [...stage.querySelectorAll('.sm-cmp1b-fig')];
  if (figs.length < 2) return () => {};

  const items = figs.map((el, idx) => {
    const im = el.querySelector('img');
    return {
      el,
      img: im,
      idx,
      src: im?.currentSrc || im?.getAttribute('src') || '',
      alt: im?.getAttribute('alt') || '',
      counter: el.querySelector('.sm-cmp1b-idx')?.textContent?.trim() || (idx === 0 ? '01' : '02'),
      loc: el.querySelector('.sm-cmp1b-loc')?.textContent?.trim() || '',
      caption: el.querySelector('.sm-cmp1b-text')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-cmp1b-exif')?.textContent?.trim() || '',
    };
  });

  let mode = String(
    blk.getAttribute('data-psb-param-defaultmode') || params?.defaultMode || 'diptych',
  );
  if (mode !== 'blink' && mode !== 'diptych') mode = 'diptych';
  let activeFrame = 0;

  const bar = mk('div', 'sm-cmp1b-bar');
  const readout = mk('span', 'sm-cmp1b-readout');
  const grp = mk('div', 'sm-cmp1b-grp');

  const diptychBtn = mk(
    'button',
    'sm-cmp1b-pill',
    t('并排双联', '並排雙聯', 'Side-by-Side', '並列二連'),
  );
  diptychBtn.type = 'button';
  const blinkBtn = mk(
    'button',
    'sm-cmp1b-pill',
    t('A/B 瞬切', 'A/B 瞬切', 'A/B Blink', 'A/B 切替'),
  );
  blinkBtn.type = 'button';
  const frameABtn = mk('button', 'sm-cmp1b-pill', 'A');
  frameABtn.type = 'button';
  const frameBBtn = mk('button', 'sm-cmp1b-pill', 'B');
  frameBBtn.type = 'button';
  const lbBtn = mk('button', 'sm-cmp1b-pill', t('灯箱对比', '燈箱對比', 'Lightbox', '拡大'));
  lbBtn.type = 'button';

  grp.append(diptychBtn, blinkBtn, frameABtn, frameBBtn, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  const ledger = mk('div', 'sm-cmp1b-ledger');
  const ledgerCols = items.slice(0, 2).map((it, idx) => {
    const col = mk('div', 'sm-cmp1b-ledger-col');
    const head = mk('div', 'sm-cmp1b-ledger-head');
    head.append(mk('span', '', `${idx === 0 ? 'A' : 'B'} · ${it.counter}`), mk('span', '', it.loc));
    col.append(head);
    if (it.caption) col.append(mk('p', 'sm-cmp1b-ledger-cap', it.caption));
    if (it.exif) col.append(mk('span', 'sm-cmp1b-ledger-exif', it.exif));
    ledger.append(col);
    return col;
  });
  stage.after(ledger);

  const setPress = (btn, on) => {
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.classList.toggle('is-on', on);
  };

  const sync = () => {
    const isBlink = mode === 'blink';
    blk.classList.toggle('is-blink-mode', isBlink);
    setPress(diptychBtn, !isBlink);
    setPress(blinkBtn, isBlink);
    setPress(frameABtn, isBlink && activeFrame === 0);
    setPress(frameBBtn, isBlink && activeFrame === 1);
    items.forEach((it, idx) =>
      it.el.classList.toggle('is-active', !isBlink || idx === activeFrame),
    );
    ledgerCols.forEach((c, idx) => c.classList.toggle('is-active', idx === activeFrame));
    readout.textContent = isBlink
      ? `${t('原地对比', '原地對比', 'Blink', '瞬時比較')} · ${activeFrame === 0 ? 'A' : 'B'}`
      : t('双联并置', '雙聯並置', 'Paired Diptych', '二連並列');
  };

  diptychBtn.addEventListener(
    'click',
    () => {
      mode = 'diptych';
      sync();
    },
    { signal },
  );
  blinkBtn.addEventListener(
    'click',
    () => {
      if (mode === 'blink') activeFrame = activeFrame === 0 ? 1 : 0;
      else mode = 'blink';
      sync();
    },
    { signal },
  );
  frameABtn.addEventListener(
    'click',
    () => {
      mode = 'blink';
      activeFrame = 0;
      sync();
    },
    { signal },
  );
  frameBBtn.addEventListener(
    'click',
    () => {
      mode = 'blink';
      activeFrame = 1;
      sync();
    },
    { signal },
  );

  blk.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === ' ' && ev.target?.tagName !== 'BUTTON') {
        ev.preventDefault();
        mode = 'blink';
        activeFrame = activeFrame === 0 ? 1 : 0;
        sync();
      }
    },
    { signal },
  );

  let activeDlg = null;
  const closeDialog = () => {
    if (activeDlg) {
      if (activeDlg.open) activeDlg.close();
      activeDlg.remove();
      activeDlg = null;
    }
  };
  const openLightbox = (startIdx) => {
    closeDialog();
    let idx = ((startIdx % items.length) + items.length) % items.length;
    const dlg = mk('dialog', 'sm-cmp1b-dlg');
    const dlgBar = mk('div', 'sm-cmp1b-dlg-bar');
    const countEl = mk('span', 'sm-cmp1b-readout');
    const closeBtn = mk('button', 'sm-cmp1b-dlg-btn', t('关闭', '關閉', 'Close', '閉じる'));
    closeBtn.type = 'button';
    dlgBar.append(countEl, closeBtn);

    const dlgStage = mk('div', 'sm-cmp1b-dlg-stage');
    const img = mk('img', 'sm-cmp1b-dlg-img');
    img.alt = '';
    dlgStage.append(img);

    const foot = mk('div', 'sm-cmp1b-dlg-foot');
    const capEl = mk('span', 'sm-cmp1b-readout');
    const nav = mk('div', 'sm-cmp1b-grp');
    const prevBtn = mk('button', 'sm-cmp1b-dlg-btn', t('上一张', '上一張', 'Prev', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = mk('button', 'sm-cmp1b-dlg-btn', t('下一张', '下一張', 'Next', '次へ'));
    nextBtn.type = 'button';
    nav.append(prevBtn, nextBtn);
    foot.append(capEl, nav);

    dlg.append(dlgBar, dlgStage, foot);
    root.append(dlg);
    activeDlg = dlg;

    const renderLb = () => {
      const it = items[idx];
      img.src = it.img?.currentSrc || it.src;
      img.alt = it.alt || '';
      countEl.textContent = `${idx === 0 ? 'A' : 'B'} · 0${idx + 1} / 0${items.length}`;
      capEl.textContent = [it.caption, it.exif].filter(Boolean).join(' · ');
    };
    prevBtn.addEventListener(
      'click',
      () => {
        idx = (idx - 1 + items.length) % items.length;
        renderLb();
      },
      { signal },
    );
    nextBtn.addEventListener(
      'click',
      () => {
        idx = (idx + 1) % items.length;
        renderLb();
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
    renderLb();
    if (typeof dlg.showModal === 'function') dlg.showModal();
  };

  lbBtn.addEventListener('click', () => openLightbox(activeFrame), { signal });
  items.forEach((it, idx) => {
    it.img?.addEventListener('click', () => openLightbox(idx), { signal });
  });

  sync();

  return () => {
    blk.classList.remove('is-blink-mode');
    items.forEach((it) => it.el.classList.remove('is-active'));
    bar.remove();
    ledger.remove();
    closeDialog();
  };
}
