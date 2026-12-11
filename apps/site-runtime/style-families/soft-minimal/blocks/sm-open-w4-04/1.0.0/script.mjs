export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w4-04');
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
    inspect: pick4('查看原图', '檢視原圖', 'Inspect', '拡大表示'),
    stepBack: pick4('反向推流', '反向推流', 'Drift −', '戻す'),
    stepFwd: pick4('正向推流', '正向推流', 'Drift +', '進める'),
    prev: pick4('上一张', '上一張', 'Prev', '前へ'),
    next: pick4('下一张', '下一張', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
  };

  const foot = blk.querySelector('.sm-op15-foot');
  const actions = blk.querySelector('.sm-op15-actions');
  const cols = blk.querySelector('.sm-op15-cols');
  const cardEls = Array.from(blk.querySelectorAll('.sm-op15-card'));
  if (cardEls.length === 0) return () => {};

  const cards = cardEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op15-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      cap: el.querySelector('.sm-op15-cap')?.textContent?.trim() || '',
    };
  });

  let progress = 0;
  let dlgIdx = 0;

  blk.classList.add('is-enhanced');
  if (reducedMotion) blk.classList.add('is-reduced-motion');

  const setDrift = (nextP) => {
    progress = Math.max(0, Math.min(1, nextP));
    const val = progress.toFixed(3);
    blk.style.setProperty('--drift', val);
    if (inst) blk.style.setProperty(`--${inst}-drift`, val);
    pctEl.textContent = `${String(Math.round(progress * 100)).padStart(2, '0')}%`;
  };

  const driftBar = stamp(doc.createElement('div'));
  driftBar.className = 'sm-op15-drift-bar';
  const pctEl = stamp(doc.createElement('span'));
  pctEl.className = 'sm-op15-pct';
  pctEl.textContent = '00%';
  const backBtn = stamp(doc.createElement('button'));
  backBtn.type = 'button';
  backBtn.className = 'sm-op15-btn';
  backBtn.textContent = L.stepBack;
  backBtn.addEventListener('click', () => setDrift(progress - 0.25), { signal });
  const fwdBtn = stamp(doc.createElement('button'));
  fwdBtn.type = 'button';
  fwdBtn.className = 'sm-op15-btn';
  fwdBtn.textContent = L.stepFwd;
  fwdBtn.addEventListener('click', () => setDrift(progress + 0.25), { signal });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op15-btn';
  inspectBtn.textContent = L.inspect;

  if (!reducedMotion) driftBar.append(pctEl, backBtn, fwdBtn);
  if (actions) actions.prepend(inspectBtn);
  else driftBar.append(inspectBtn);
  if (foot) foot.append(driftBar);
  else blk.prepend(driftBar);

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op15-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op15-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op15-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op15-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op15-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op15-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op15-btn';
  closeBtn.textContent = L.close;
  if (cards.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op15-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op15-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op15-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const c = cards[dlgIdx];
    const total = String(cards.length).padStart(2, '0');
    dlgMeta.textContent = `${c.counter} / ${total}`;
    dlgImg.src = c.src;
    dlgImg.alt = c.alt || c.cap;
    dlgCap.textContent = c.cap;
    dlgCap.hidden = c.cap === '';
  };

  setDrift(0);

  if (cols && !reducedMotion) {
    cols.addEventListener(
      'wheel',
      (ev) => {
        const dy = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
        if (Math.abs(dy) < 4) return;
        const dir = dy > 0 ? 1 : -1;
        if ((dir > 0 && progress >= 0.999) || (dir < 0 && progress <= 0.001)) return;
        ev.preventDefault();
        setDrift(progress + Math.max(-0.18, Math.min(0.18, dy / 600)));
      },
      { signal, passive: false },
    );
  }

  inspectBtn.addEventListener(
    'click',
    () => {
      syncDialog();
      if (typeof dlg.showModal === 'function') dlg.showModal();
    },
    { signal },
  );
  prevBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx - 1 + cards.length) % cards.length;
      syncDialog();
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx + 1) % cards.length;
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
      if (dlg.open && cards.length > 1) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          dlgIdx = (dlgIdx + 1) % cards.length;
          syncDialog();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          dlgIdx = (dlgIdx - 1 + cards.length) % cards.length;
          syncDialog();
        }
      } else if (!reducedMotion) {
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
          if (progress < 1) {
            ev.preventDefault();
            setDrift(progress + 0.15);
          }
        } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
          if (progress > 0) {
            ev.preventDefault();
            setDrift(progress - 0.15);
          }
        }
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    blk.classList.remove('is-reduced-motion');
    blk.style.removeProperty('--drift');
    if (inst) blk.style.removeProperty(`--${inst}-drift`);
    driftBar.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
