export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-scr-04');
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
    jumps: pick4('片门过片定位', '片門過片定位', 'Advance reel frame', 'フィルムコマ移動'),
  };

  const gate = blk.querySelector('.sm-ss04-gate');
  const frameEls = Array.from(blk.querySelectorAll('.sm-ss04-frame'));
  if (frameEls.length === 0) return () => {};

  const frameItems = frameEls.map((el, i) => {
    const img = el.querySelector('img');
    const plate = el.querySelector('.sm-ss04-plate');
    return {
      el,
      plate,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-ss04-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      title: el.querySelector('.sm-ss04-title')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-ss04-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-ss04-exif')?.textContent?.trim() || '',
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

  const hud = stamp(doc.createElement('div'));
  hud.className = 'sm-ss04-hud';
  const hudRow = stamp(doc.createElement('div'));
  hudRow.className = 'sm-ss04-hud-row';
  const hudInfo = stamp(doc.createElement('div'));
  hudInfo.className = 'sm-ss04-hud-info';
  const hudIdx = stamp(doc.createElement('span'));
  hudIdx.className = 'sm-ss04-hud-idx';
  const hudTitle = stamp(doc.createElement('span'));
  hudTitle.className = 'sm-ss04-hud-title';
  hudInfo.append(hudIdx, hudTitle);

  const jumps = stamp(doc.createElement('div'));
  jumps.className = 'sm-ss04-hud-jumps';
  jumps.setAttribute('role', 'group');
  jumps.setAttribute('aria-label', L.jumps);

  const jumpBtns = frameItems.map((f, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-ss04-jump';
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(idx === 0));
    btn.textContent = f.counter;
    btn.addEventListener(
      'click',
      () => {
        setActive(idx);
        if (gate) {
          gate.scrollTo({
            left: Math.max(0, f.el.offsetLeft - 24),
            behavior: reducedMotion ? 'auto' : 'smooth',
          });
        }
      },
      { signal },
    );
    jumps.append(btn);
    return btn;
  });

  const lbBtn = stamp(doc.createElement('button'));
  lbBtn.type = 'button';
  lbBtn.className = 'sm-ss04-lb-btn';
  lbBtn.textContent = L.inspect;
  jumps.append(lbBtn);

  hudRow.append(hudInfo, jumps);
  const trace = stamp(doc.createElement('div'));
  trace.className = 'sm-ss04-trace';
  const traceFill = stamp(doc.createElement('div'));
  traceFill.className = 'sm-ss04-trace-fill';
  trace.append(traceFill);
  hud.append(hudRow, trace);

  if (gate) blk.insertBefore(hud, gate);
  else blk.prepend(hud);

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-ss04-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-ss04-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-ss04-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-ss04-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-ss04-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-ss04-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-ss04-dlg-btn';
  closeBtn.textContent = L.close;
  if (frameItems.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-ss04-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-ss04-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-ss04-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-ss04-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const f = frameItems.at(dlgIdx);
    const total = String(frameItems.length).padStart(2, '0');
    dlgMeta.textContent = `${f.counter} / ${total}${f.title ? ' · ' + f.title : ''}`;
    dlgImg.src = f.src;
    dlgImg.alt = f.alt || f.cap || f.title;
    dlgCap.textContent = f.cap;
    dlgCap.hidden = f.cap === '';
    dlgExif.textContent = f.exif;
    dlgExif.hidden = f.exif === '';
  };

  const setActive = (idx) => {
    activeIdx = Math.max(0, Math.min(frameItems.length - 1, idx));
    dlgIdx = activeIdx;
    const total = frameItems.length;
    frameItems.forEach((f, i) => f.el.classList.toggle('is-active', i === activeIdx));
    jumpBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    const cur = frameItems.at(activeIdx);
    hudIdx.textContent = `${cur.counter} / ${String(total).padStart(2, '0')}`;
    hudTitle.textContent = cur.title || cur.cap;
    setProgress((activeIdx + 1) / total);
  };

  setActive(0);

  let observer = null;
  if (typeof IntersectionObserver !== 'undefined' && gate) {
    observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = activeIdx;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const idx = frameItems.findIndex((f) => f.el === entry.target);
            if (idx >= 0) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        }
        if (bestRatio > 0 && bestIdx !== activeIdx) setActive(bestIdx);
      },
      { root: gate, threshold: [0.35, 0.65] },
    );
    frameItems.forEach((f) => observer.observe(f.el));
  }

  frameItems.forEach((f, idx) => {
    if (f.plate) {
      f.plate.addEventListener(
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
      dlgIdx = (dlgIdx - 1 + frameItems.length) % frameItems.length;
      syncDialog();
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx + 1) % frameItems.length;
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
      if (dlg.open && frameItems.length > 1) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          dlgIdx = (dlgIdx + 1) % frameItems.length;
          syncDialog();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          dlgIdx = (dlgIdx - 1 + frameItems.length) % frameItems.length;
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
    frameItems.forEach((f) => f.el.classList.remove('is-active'));
    hud.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
