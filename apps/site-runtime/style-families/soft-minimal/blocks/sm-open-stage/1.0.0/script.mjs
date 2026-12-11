export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-stage');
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
    inspect: pick4('查看原图', '檢視原圖', 'Inspect Frame', '拡大表示'),
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4('切换开场画面', '切換開場畫面', 'Switch opening frame', 'オープニング切替'),
  };

  const stage = blk.querySelector('.sm-op1-stage');
  const aside = blk.querySelector('.sm-op1-aside');
  const frameEls = Array.from(blk.querySelectorAll('.sm-op1-frame'));
  if (frameEls.length === 0) return () => {};

  const frameItems = frameEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op1-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op1-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op1-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op1-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const controls = stamp(doc.createElement('div'));
  controls.className = 'sm-op1-controls';

  const liveRow = stamp(doc.createElement('div'));
  liveRow.className = 'sm-op1-live-row';
  const liveIdx = stamp(doc.createElement('span'));
  liveIdx.className = 'sm-op1-live-idx';
  const liveWork = stamp(doc.createElement('span'));
  liveWork.className = 'sm-op1-live-work';
  liveRow.append(liveIdx, liveWork);
  controls.append(liveRow);

  const pillBtns = [];
  if (frameItems.length > 1) {
    const picks = stamp(doc.createElement('div'));
    picks.className = 'sm-op1-picks';
    picks.setAttribute('role', 'group');
    picks.setAttribute('aria-label', L.group);
    frameItems.forEach((f, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op1-pill';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      const shortTitle = f.work ? `${f.counter} ${f.work}` : f.counter;
      btn.textContent = shortTitle.length > 14 ? `${f.counter}` : shortTitle;
      btn.addEventListener('click', () => setActive(idx), { signal });
      picks.append(btn);
      pillBtns.push(btn);
    });
    controls.append(picks);
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op1-inspect-btn';
  inspectBtn.textContent = L.inspect;
  controls.append(inspectBtn);

  if (aside) {
    aside.prepend(controls);
  } else {
    blk.append(controls);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op1-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op1-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op1-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op1-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op1-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op1-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op1-dlg-btn';
  closeBtn.textContent = L.close;
  if (frameItems.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op1-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op1-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op1-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op1-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const f = frameItems.at(activeIdx);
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
    pillBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    const cur = frameItems.at(activeIdx);
    liveIdx.textContent = `${cur.counter} / ${String(total).padStart(2, '0')}`;
    liveWork.textContent = cur.work;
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

  if (stage && frameItems.length > 1) {
    let downX = 0;
    let downY = 0;
    let tracking = false;
    stage.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    stage.addEventListener(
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
    stage.addEventListener(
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
    controls.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
