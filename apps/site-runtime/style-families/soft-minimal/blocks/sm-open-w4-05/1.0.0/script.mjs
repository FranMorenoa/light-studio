export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w4-05');
  if (!blk) return () => {};
  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const stamp = (el) => {
    if (inst) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    ''
  ).toLowerCase();
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const isZh = lang.startsWith('zh');
  const isJa = lang.startsWith('ja');
  const pick4 = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);
  const L = {
    inspect: pick4('查看原图', '檢視原圖', 'Lightbox', '拡大表示'),
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    openPreview: pick4(
      '在灯箱中查看当前印样',
      '於燈箱中檢視目前印樣',
      'Open selected contact frame in lightbox',
      '選択中のコマをライトボックスで開く',
    ),
  };

  const sheet = blk.querySelector('.sm-op16-sheet');
  const actions = blk.querySelector('.sm-op16-actions');
  const cellEls = Array.from(blk.querySelectorAll('.sm-op16-cell'));
  if (cellEls.length === 0) return () => {};

  const cells = cellEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op16-num')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      cap: el.querySelector('.sm-op16-cap')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const preview = stamp(doc.createElement('div'));
  preview.className = 'sm-op16-preview';
  const previewBtn = stamp(doc.createElement('button'));
  previewBtn.type = 'button';
  previewBtn.className = 'sm-op16-preview-btn';
  previewBtn.setAttribute('aria-label', L.openPreview);
  const previewImg = stamp(doc.createElement('img'));
  previewBtn.append(previewImg);

  const previewFoot = stamp(doc.createElement('div'));
  previewFoot.className = 'sm-op16-preview-foot';
  const previewIdx = stamp(doc.createElement('span'));
  previewIdx.className = 'sm-op16-preview-idx';
  const previewCap = stamp(doc.createElement('p'));
  previewCap.className = 'sm-op16-preview-cap';
  previewFoot.append(previewCap, previewIdx);
  preview.append(previewBtn, previewFoot);

  if (sheet) {
    blk.insertBefore(preview, sheet);
  } else {
    blk.append(preview);
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op16-inspect-btn';
  inspectBtn.textContent = L.inspect;
  if (actions) actions.prepend(inspectBtn);
  else previewFoot.append(inspectBtn);

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op16-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op16-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op16-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op16-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op16-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op16-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op16-dlg-btn';
  closeBtn.textContent = L.close;
  if (cells.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op16-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op16-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op16-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const c = cells[activeIdx];
    const total = String(cells.length).padStart(2, '0');
    dlgMeta.textContent = `${c.counter} / ${total}`;
    dlgImg.src = c.src;
    dlgImg.alt = c.alt || c.cap;
    dlgCap.textContent = c.cap;
    dlgCap.hidden = c.cap === '';
  };

  const setActive = (next) => {
    const total = cells.length;
    activeIdx = ((next % total) + total) % total;
    cells.forEach((c, i) => c.el.classList.toggle('is-active', i === activeIdx));
    const cur = cells[activeIdx];
    previewImg.src = cur.src;
    previewImg.alt = cur.alt || cur.cap;
    previewIdx.textContent = `${cur.counter} / ${String(total).padStart(2, '0')}`;
    previewCap.textContent = cur.cap;
    previewCap.hidden = cur.cap === '';
    if (dlg.open) syncDialog();
  };

  setActive(0);

  cells.forEach((c, idx) => {
    c.el.setAttribute('tabindex', '0');
    c.el.addEventListener(
      'pointerenter',
      (ev) => {
        if (ev.pointerType && ev.pointerType !== 'mouse') return;
        const view = doc.defaultView;
        if (
          view &&
          typeof view.matchMedia === 'function' &&
          view.matchMedia('(hover: hover) and (pointer: fine)').matches
        ) {
          setActive(idx);
        }
      },
      { signal },
    );
    c.el.addEventListener('click', () => setActive(idx), { signal });
    c.el.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          setActive(idx);
        }
      },
      { signal },
    );
  });

  const openModal = () => {
    syncDialog();
    if (typeof dlg.showModal === 'function') dlg.showModal();
  };
  previewBtn.addEventListener('click', openModal, { signal });
  inspectBtn.addEventListener('click', openModal, { signal });
  prevBtn.addEventListener('click', () => setActive(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setActive(activeIdx + 1), { signal });
  closeBtn.addEventListener('click', () => dlg.close(), { signal });
  dlg.addEventListener(
    'click',
    (ev) => {
      if (ev.target === dlg) dlg.close();
    },
    { signal },
  );
  blk.addEventListener(
    'keydown',
    (ev) => {
      if (cells.length <= 1) return;
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        setActive(activeIdx + 1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setActive(activeIdx - 1);
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    cells.forEach((c) => {
      c.el.classList.remove('is-active');
      c.el.removeAttribute('tabindex');
    });
    preview.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
