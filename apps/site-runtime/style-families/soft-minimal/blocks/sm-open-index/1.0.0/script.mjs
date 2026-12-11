export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-index');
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
    inspect: pick4('查看原图', '檢視原圖', 'Open Full', '全画面表示'),
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    dir: pick4('编目索引目录', '編目索引目錄', 'Index directory', 'インデックス一覧'),
    frameWord: pick4('帧', '幀', 'frame', '枚'),
  };

  const dir = blk.querySelector('.sm-op2-dir');
  const actions = blk.querySelector('.sm-op2-actions');
  const plateEls = Array.from(blk.querySelectorAll('.sm-op2-plate'));
  if (plateEls.length === 0) return () => {};

  const plates = plateEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op2-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op2-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op2-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op2-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const dirList = stamp(doc.createElement('div'));
  dirList.className = 'sm-op2-dir-list';
  dirList.setAttribute('role', 'group');
  dirList.setAttribute('aria-label', L.dir);

  const rowBtns = plates.map((p, idx) => {
    const row = stamp(doc.createElement('button'));
    row.type = 'button';
    row.className = 'sm-op2-dir-row';
    row.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    row.classList.toggle('is-active', Boolean(idx === 0));
    const left = stamp(doc.createElement('span'));
    left.className = 'sm-op2-dir-left';
    const num = stamp(doc.createElement('span'));
    num.className = 'sm-op2-dir-num';
    num.textContent = p.counter;
    const name = stamp(doc.createElement('span'));
    name.className = 'sm-op2-dir-name';
    name.textContent = p.work || p.cap || `${L.frameWord} ${p.counter}`;
    left.append(num, name);
    const sub = stamp(doc.createElement('span'));
    sub.className = 'sm-op2-dir-sub';
    sub.textContent = p.exif ? p.exif.split('·')[0].trim() : p.counter;
    row.append(left, sub);

    row.addEventListener('click', () => setActive(idx), { signal });
    row.addEventListener(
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
    dirList.append(row);
    return row;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op2-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (dir) {
    if (actions && actions.parentElement === dir) {
      dir.insertBefore(dirList, actions);
      actions.prepend(inspectBtn);
    } else {
      dir.append(dirList, inspectBtn);
    }
  } else {
    blk.prepend(dirList);
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op2-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op2-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op2-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op2-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op2-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op2-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op2-dlg-btn';
  closeBtn.textContent = L.close;
  if (plates.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op2-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op2-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op2-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op2-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const p = plates[activeIdx];
    const total = String(plates.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}${p.work ? ' · ' + p.work : ''}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap || p.work;
    dlgCap.textContent = p.cap;
    dlgCap.hidden = p.cap === '';
    dlgExif.textContent = p.exif;
    dlgExif.hidden = p.exif === '';
  };

  const setActive = (next) => {
    const total = plates.length;
    activeIdx = ((next % total) + total) % total;
    plates.forEach((p, i) => p.el.classList.toggle('is-active', i === activeIdx));
    rowBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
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
      if (plates.length <= 1) return;
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        setActive(activeIdx + 1);
      } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setActive(activeIdx - 1);
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    plates.forEach((p) => p.el.classList.remove('is-active'));
    dirList.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
