export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-screening');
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
    group: pick4('选择放映画幅', '選擇放映畫幅', 'Select screening frame', '比率切替'),
  };

  const ctrl = blk.querySelector('.sm-op5s-ctrl');
  const actions = blk.querySelector('.sm-op5s-actions');
  const stack = blk.querySelector('.sm-op5s-stack');
  const itemEls = Array.from(blk.querySelectorAll('.sm-op5s-item'));
  if (itemEls.length === 0) return () => {};

  const items = itemEls.map((el, i) => {
    const img = el.querySelector('img');
    const cells = el.querySelectorAll('.sm-op5s-cell .sm-op5s-val');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter: cells[0]?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: cells[1]?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op5s-cell-exif')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op5s-cap')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const segTrack = stamp(doc.createElement('div'));
  segTrack.className = 'sm-op5s-seg-track';
  segTrack.setAttribute('role', 'group');
  segTrack.setAttribute('aria-label', L.group);

  const segBtns = items.map((it, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-op5s-seg-btn';
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(idx === 0));
    const label = it.work ? `${it.counter} · ${it.work}` : it.counter;
    btn.textContent = label.length > 16 ? it.counter : label;
    btn.addEventListener('click', () => setActive(idx), { signal });
    segTrack.append(btn);
    return btn;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op5s-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (ctrl) {
    if (items.length > 1) ctrl.prepend(segTrack);
    if (actions) actions.prepend(inspectBtn);
    else ctrl.append(inspectBtn);
  } else {
    if (items.length > 1) blk.prepend(segTrack);
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op5s-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op5s-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op5s-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op5s-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op5s-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op5s-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op5s-dlg-btn';
  closeBtn.textContent = L.close;
  if (items.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op5s-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op5s-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op5s-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op5s-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const it = items[activeIdx];
    const total = String(items.length).padStart(2, '0');
    dlgMeta.textContent = `${it.counter} / ${total}${it.work ? ' · ' + it.work : ''}`;
    dlgImg.src = it.src;
    dlgImg.alt = it.alt || it.cap || it.work;
    dlgCap.textContent = it.cap;
    dlgCap.hidden = it.cap === '';
    dlgExif.textContent = it.exif;
    dlgExif.hidden = it.exif === '';
  };

  const setActive = (next) => {
    const total = items.length;
    activeIdx = ((next % total) + total) % total;
    items.forEach((it, i) => it.el.classList.toggle('is-active', i === activeIdx));
    segBtns.forEach((b, i) => {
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
      if (items.length <= 1) return;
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

  if (stack && items.length > 1) {
    let downX = 0;
    let downY = 0;
    let tracking = false;
    stack.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    stack.addEventListener(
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
    stack.addEventListener(
      'pointercancel',
      () => {
        tracking = false;
      },
      { signal },
    );
  }

  return () => {
    blk.classList.remove('is-enhanced');
    items.forEach((it) => it.el.classList.remove('is-active'));
    segTrack.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
