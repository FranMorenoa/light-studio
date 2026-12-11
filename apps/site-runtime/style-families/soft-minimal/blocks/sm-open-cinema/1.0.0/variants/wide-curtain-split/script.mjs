export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-cinema-split');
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
  const t = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);

  const L = {
    inspect: t('查看原图', '檢視原圖', 'Open Full', '拡大表示'),
    prev: t('上一帧', '上一幀', 'Prev', '前へ'),
    next: t('下一帧', '下一幀', 'Next', '次へ'),
    close: t('关闭', '關閉', 'Close', '閉じる'),
    group: t('章节索引目录', '章節目錄索引', 'Chapter index', 'チャプター目次'),
  };

  const rail = blk.querySelector('.sm-op3b-rail');
  const slot = blk.querySelector('.sm-op3b-index-slot');
  const actions = blk.querySelector('.sm-op3b-actions');
  const stageCol = blk.querySelector('.sm-op3b-stage-col');
  const frameEls = Array.from(blk.querySelectorAll('.sm-op3b-frame'));
  if (frameEls.length === 0) return () => {};

  const frameItems = frameEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op3b-code')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op3b-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op3b-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op3b-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const indexList = stamp(doc.createElement('div'));
  indexList.className = 'sm-op3b-index-slot';
  indexList.setAttribute('role', 'tablist');
  indexList.setAttribute('aria-label', L.group);

  const chapterBtns = frameItems.map((f, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-op3b-chapter';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
    btn.classList.toggle('is-active', idx === 0);

    const head = stamp(doc.createElement('span'));
    head.className = 'sm-op3b-chapter-head';
    const numSpan = stamp(doc.createElement('span'));
    numSpan.className = 'sm-op3b-code';
    numSpan.textContent = f.counter;
    const titleSpan = stamp(doc.createElement('span'));
    titleSpan.textContent = f.work || f.alt || f.cap || f.counter;
    head.append(numSpan, titleSpan);
    btn.append(head);

    if (f.exif) {
      const exifSpan = stamp(doc.createElement('span'));
      exifSpan.className = 'sm-op3b-chapter-exif';
      exifSpan.textContent = f.exif;
      btn.append(exifSpan);
    }

    btn.addEventListener('click', () => setActive(idx), { signal });
    btn.addEventListener('mouseenter', () => setActive(idx), { signal });
    btn.addEventListener('focus', () => setActive(idx), { signal });
    indexList.append(btn);
    return btn;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op3b-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (slot) {
    slot.replaceWith(indexList);
  } else if (rail) {
    rail.append(indexList);
  }

  if (actions) {
    actions.prepend(inspectBtn);
  } else if (rail) {
    rail.append(inspectBtn);
  } else {
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op3b-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op3b-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op3b-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op3b-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op3b-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op3b-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op3b-dlg-btn';
  closeBtn.textContent = L.close;
  if (frameItems.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op3b-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op3b-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op3b-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op3b-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const f = frameItems.at(activeIdx);
    if (!f) return;
    const total = String(frameItems.length).padStart(2, '0');
    dlgMeta.textContent = `${f.counter} / ${total}${f.work ? ' · ' + f.work : ''}`;
    dlgImg.src = f.src;
    dlgImg.alt = f.alt || f.cap || f.work;
    dlgCap.textContent = f.cap;
    dlgCap.hidden = f.cap === '';
    dlgExif.textContent = f.exif;
    dlgExif.hidden = f.exif === '';
  };

  const setActive = (next) => {
    const total = frameItems.length;
    activeIdx = ((next % total) + total) % total;
    frameItems.forEach((f, i) => f.el.classList.toggle('is-active', i === activeIdx));
    chapterBtns.forEach((b, i) => {
      const on = i === activeIdx;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setActive(0);

  inspectBtn.addEventListener(
    'click',
    () => {
      syncDialog();
      if (typeof dlg.showModal === 'function') dlg.showModal();
    },
    { signal },
  );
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
      if (frameItems.length <= 1) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setActive(activeIdx + 1);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setActive(activeIdx - 1);
      }
    },
    { signal },
  );

  if (stageCol && frameItems.length > 1) {
    let downX = 0;
    let downY = 0;
    let tracking = false;
    stageCol.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    stageCol.addEventListener(
      'pointerup',
      (ev) => {
        if (!tracking) return;
        tracking = false;
        const dx = ev.clientX - downX;
        const dy = ev.clientY - downY;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 40) {
          setActive(activeIdx + (dx < 0 ? 1 : -1));
        }
      },
      { signal },
    );
    stageCol.addEventListener(
      'pointercancel',
      () => {
        tracking = false;
      },
      { signal },
    );
  }

  return () => {
    blk.classList.remove('is-enhanced');
    frameItems.forEach((f) => f.el.classList.remove('is-active'));
    indexList.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
