function pad2(n) {
  return String(n).padStart(2, '0');
}

export function init({ root, params, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-book-concertina');
  const scrollWrap = root.querySelector('.sm-bk03b-scroll');
  if (!blk || !scrollWrap) return () => {};

  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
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

  const leaves = [...blk.querySelectorAll('.sm-bk03b-leaf')].map((el, idx) => {
    const img = el.querySelector('img');
    return {
      idx,
      el,
      img,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      caption: el.querySelector('.sm-bk03b-cap-text')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-bk03b-exif')?.textContent?.trim() || '',
    };
  });

  if (leaves.length === 0) return () => {};

  let foldStyle = String(
    blk.getAttribute('data-psb-param-foldstyle') || params?.foldStyle || 'pleated',
  );
  if (foldStyle !== 'pleated' && foldStyle !== 'flat') foldStyle = 'pleated';
  if (reducedMotion) {
    foldStyle = 'flat';
    blk.setAttribute('data-psb-param-foldstyle', 'flat');
  }

  let activeIdx = 0;

  const bar = mk('div', 'sm-bk03b-bar');
  const left = mk('div', 'sm-bk03b-grp');
  const right = mk('div', 'sm-bk03b-grp');

  const readout = mk('span', 'sm-bk03b-readout');
  const prevBtn = mk('button', 'sm-bk03b-btn', `← ${t('上一页', '上一頁', 'Prev', '前へ')}`);
  prevBtn.type = 'button';
  const nextBtn = mk('button', 'sm-bk03b-btn', `${t('下一页', '下一頁', 'Next', '次へ')} →`);
  nextBtn.type = 'button';
  if (leaves.length <= 1) {
    prevBtn.hidden = true;
    nextBtn.hidden = true;
  }
  left.append(readout, prevBtn, nextBtn);

  const foldBtn = mk(
    doc.createElement ? 'button' : 'button',
    'sm-bk03b-btn',
    foldStyle === 'pleated'
      ? t('展平通览', '展平通覽', 'Flatten Fold', 'フラット展開')
      : t('立体折角', '立體折角', 'Pleat Fold', '蛇腹折り'),
  );
  foldBtn.className = 'sm-bk03b-btn';
  if (inst) foldBtn.setAttribute('data-psb-instance', inst);
  foldBtn.type = 'button';
  foldBtn.setAttribute('aria-pressed', String(foldStyle === 'flat'));
  foldBtn.classList.toggle('is-active', foldStyle === 'flat');

  const lbBtn = mk('button', 'sm-bk03b-btn', t('大图检视', '大圖檢視', 'Inspect Page', '拡大表示'));
  lbBtn.type = 'button';

  right.append(foldBtn, lbBtn);
  bar.append(left, right);
  scrollWrap.before(bar);

  const setActive = (next, scroll) => {
    activeIdx = ((next % leaves.length) + leaves.length) % leaves.length;
    leaves.forEach((l, idx) => l.el.classList.toggle('is-active', idx === activeIdx));
    readout.textContent = `${pad2(activeIdx + 1)} / ${pad2(leaves.length)}`;
    if (scroll) {
      leaves[activeIdx]?.el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  };

  prevBtn.addEventListener('click', () => setActive(activeIdx - 1, true), { signal });
  nextBtn.addEventListener('click', () => setActive(activeIdx + 1, true), { signal });
  foldBtn.addEventListener(
    'click',
    () => {
      foldStyle = foldStyle === 'pleated' ? 'flat' : 'pleated';
      blk.setAttribute('data-psb-param-foldstyle', foldStyle);
      foldBtn.setAttribute('aria-pressed', String(foldStyle === 'flat'));
      foldBtn.classList.toggle('is-active', foldStyle === 'flat');
      foldBtn.textContent =
        foldStyle === 'pleated'
          ? t('展平通览', '展平通覽', 'Flatten Fold', 'フラット展開')
          : t('立体折角', '立體折角', 'Pleat Fold', '蛇腹折り');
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
    let lbIdx = ((startIdx % leaves.length) + leaves.length) % leaves.length;
    const dlg = mk('dialog', 'sm-bk03b-dlg');
    const dlgBar = mk('div', 'sm-bk03b-dlg-bar');
    const cnt = mk('span', 'sm-bk03b-readout');
    const cls = mk('button', 'sm-bk03b-btn', t('关闭', '關閉', 'Close', '閉じる'));
    cls.type = 'button';
    dlgBar.append(cnt, cls);

    const dlgStage = mk('div', 'sm-bk03b-dlg-stage');
    const img = mk('img');
    dlgStage.append(img);

    const foot = mk('div', 'sm-bk03b-dlg-foot');
    const cap = mk('span', 'sm-bk03b-readout');
    const nav = mk('div', 'sm-bk03b-grp');
    const pBtn = mk('button', 'sm-bk03b-btn', t('上一页', '上一頁', 'Prev', '前へ'));
    pBtn.type = 'button';
    const nBtn = mk('button', 'sm-bk03b-btn', t('下一页', '下一頁', 'Next', '次へ'));
    nBtn.type = 'button';
    if (leaves.length > 1) nav.append(pBtn, nBtn);
    foot.append(cap, nav);

    dlg.append(dlgBar, dlgStage, foot);
    blk.append(dlg);
    activeDlg = dlg;

    const renderLb = () => {
      const it = leaves[lbIdx];
      img.src = it.img?.currentSrc || it.src;
      img.alt = it.alt || '';
      cnt.textContent = `${pad2(lbIdx + 1)} / ${pad2(leaves.length)}`;
      cap.textContent = [it.caption, it.exif].filter(Boolean).join(' · ');
    };
    pBtn.addEventListener(
      'click',
      () => {
        lbIdx = (lbIdx - 1 + leaves.length) % leaves.length;
        renderLb();
      },
      { signal },
    );
    nBtn.addEventListener(
      'click',
      () => {
        lbIdx = (lbIdx + 1) % leaves.length;
        renderLb();
      },
      { signal },
    );
    cls.addEventListener('click', closeDialog, { signal });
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

  lbBtn.addEventListener('click', () => openLightbox(activeIdx), { signal });
  leaves.forEach((l, idx) => {
    l.el.addEventListener(
      'click',
      () => {
        setActive(idx, false);
        openLightbox(idx);
      },
      { signal },
    );
    l.el.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          setActive(idx, false);
          openLightbox(idx);
        }
      },
      { signal },
    );
  });

  setActive(0, false);

  return () => {
    leaves.forEach((l) => l.el.classList.remove('is-active'));
    bar.remove();
    closeDialog();
  };
}
