export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-scr-w3-05');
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
    jumps: pick4('建筑双页章节', '建築雙頁章節', 'Dialogue chapters', 'チャプター選択'),
  };

  const aside = blk.querySelector('.sm-ssw35-aside');
  const plateEls = Array.from(blk.querySelectorAll('.sm-ssw35-plate'));
  if (plateEls.length === 0) return () => {};

  const plates = plateEls.map((el, i) => {
    const img = el.querySelector('img');
    const imgBox = el.querySelector('.sm-ssw35-img');
    return {
      el,
      imgBox,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-ssw35-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      title: el.querySelector('.sm-ssw35-title')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-ssw35-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-ssw35-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  let dlgIdx = 0;
  blk.classList.add('is-enhanced');
  if (reducedMotion) blk.classList.add('is-reduced-motion');

  const setProgress = (p) => {
    const clamped = Math.max(0.05, Math.min(1, p)).toFixed(4);
    blk.style.setProperty('--prog', clamped);
    if (inst) blk.style.setProperty(`--${inst}-prog`, clamped);
  };

  const syncBox = stamp(doc.createElement('div'));
  syncBox.className = 'sm-ssw35-sync';
  const syncRow = stamp(doc.createElement('div'));
  syncRow.className = 'sm-ssw35-sync-row';
  const syncIdx = stamp(doc.createElement('span'));
  syncIdx.className = 'sm-ssw35-sync-idx';
  const syncTitle = stamp(doc.createElement('span'));
  syncTitle.className = 'sm-ssw35-sync-title';
  syncRow.append(syncIdx, syncTitle);

  const syncCap = stamp(doc.createElement('p'));
  syncCap.className = 'sm-ssw35-sync-cap';

  const jumps = stamp(doc.createElement('div'));
  jumps.className = 'sm-ssw35-jumps';
  jumps.setAttribute('role', 'group');
  jumps.setAttribute('aria-label', L.jumps);

  const jumpBtns = plates.map((p, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-ssw35-jump';
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(idx === 0));
    btn.textContent = p.counter;
    btn.addEventListener(
      'click',
      () => {
        setActive(idx);
        p.el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    jumps.append(btn);
    return btn;
  });

  const lbBtn = stamp(doc.createElement('button'));
  lbBtn.type = 'button';
  lbBtn.className = 'sm-ssw35-lb-btn';
  lbBtn.textContent = L.inspect;
  jumps.append(lbBtn);

  const trace = stamp(doc.createElement('div'));
  trace.className = 'sm-ssw35-trace';
  const traceFill = stamp(doc.createElement('div'));
  traceFill.className = 'sm-ssw35-trace-fill';
  trace.append(traceFill);

  syncBox.append(syncRow, syncCap, jumps, trace);
  if (aside) aside.append(syncBox);
  else blk.prepend(syncBox);

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-ssw35-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-ssw35-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-ssw35-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-ssw35-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-ssw35-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-ssw35-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-ssw35-dlg-btn';
  closeBtn.textContent = L.close;
  if (plates.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-ssw35-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-ssw35-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-ssw35-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-ssw35-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const p = plates[dlgIdx];
    const total = String(plates.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}${p.title ? ' · ' + p.title : ''}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap || p.title;
    dlgCap.textContent = p.cap;
    dlgCap.hidden = p.cap === '';
    dlgExif.textContent = p.exif;
    dlgExif.hidden = p.exif === '';
  };

  const setActive = (idx) => {
    activeIdx = Math.max(0, Math.min(plates.length - 1, idx));
    dlgIdx = activeIdx;
    const total = plates.length;
    plates.forEach((p, i) => p.el.classList.toggle('is-active', i === activeIdx));
    jumpBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    const cur = plates[activeIdx];
    syncIdx.textContent = `${cur.counter} / ${String(total).padStart(2, '0')}`;
    syncTitle.textContent = cur.title;
    syncCap.textContent = cur.cap;
    syncCap.hidden = cur.cap === '';
    setProgress((activeIdx + 1) / total);
  };

  setActive(0);

  let observer = null;
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = activeIdx;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const idx = plates.findIndex((p) => p.el === entry.target);
            if (idx >= 0) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        }
        if (bestRatio > 0 && bestIdx !== activeIdx) setActive(bestIdx);
      },
      { threshold: [0.25, 0.5, 0.75] },
    );
    plates.forEach((p) => observer.observe(p.el));
  }

  plates.forEach((p, idx) => {
    if (p.imgBox) {
      p.imgBox.addEventListener(
        'click',
        () => {
          dlgIdx = idx;
          syncDialog();
          if (typeof dlg.showModal === 'function') dlg.showModal();
        },
        { signal },
      );
    }
  });
  lbBtn.addEventListener(
    'click',
    () => {
      dlgIdx = activeIdx;
      syncDialog();
      if (typeof dlg.showModal === 'function') dlg.showModal();
    },
    { signal },
  );
  prevBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx - 1 + plates.length) % plates.length;
      syncDialog();
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx + 1) % plates.length;
      syncDialog();
    },
    { signal },
  );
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
      if (dlg.open && plates.length > 1) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          dlgIdx = (dlgIdx + 1) % plates.length;
          syncDialog();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          dlgIdx = (dlgIdx - 1 + plates.length) % plates.length;
          syncDialog();
        }
      }
    },
    { signal },
  );

  return () => {
    if (observer) observer.disconnect();
    blk.classList.remove('is-enhanced');
    blk.classList.remove('is-reduced-motion');
    blk.style.removeProperty('--prog');
    if (inst) blk.style.removeProperty(`--${inst}-prog`);
    plates.forEach((p) => p.el.classList.remove('is-active'));
    syncBox.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
