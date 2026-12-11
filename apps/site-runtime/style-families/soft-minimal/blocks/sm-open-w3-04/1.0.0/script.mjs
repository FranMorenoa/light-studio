export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w3-04');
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
    prev: pick4('上一组', '上一組', 'Prev', '前へ'),
    next: pick4('下一组', '下一組', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4(
      '切换建筑对开视窗',
      '切換建築對開視窗',
      'Switch architectural spread',
      '見開き切替',
    ),
  };

  const bridge = blk.querySelector('.sm-op10-bridge');
  const actions = blk.querySelector('.sm-op10-actions');
  const grid = blk.querySelector('.sm-op10-grid');
  const paneEls = Array.from(blk.querySelectorAll('.sm-op10-pane'));
  if (paneEls.length === 0) return () => {};

  const panes = paneEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op10-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op10-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op10-cap')?.textContent?.trim() || '',
    };
  });

  blk.classList.add('is-enhanced');

  const pairs = [];
  for (let i = 0; i < panes.length; i += 2) {
    pairs.push(i + 1 < panes.length ? [i, i + 1] : [i]);
  }
  let pairIdx = 0;
  let dlgIdx = 0;

  const nav = stamp(doc.createElement('div'));
  nav.className = 'sm-op10-nav';
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', L.group);

  const idxLabel = stamp(doc.createElement('span'));
  idxLabel.className = 'sm-op10-nav-idx';

  const prevSpread = stamp(doc.createElement('button'));
  prevSpread.type = 'button';
  prevSpread.className = 'sm-op10-btn';
  prevSpread.textContent = L.prev;
  prevSpread.addEventListener('click', () => setPair(pairIdx - 1), { signal });

  const nextSpread = stamp(doc.createElement('button'));
  nextSpread.type = 'button';
  nextSpread.className = 'sm-op10-btn';
  nextSpread.textContent = L.next;
  nextSpread.addEventListener('click', () => setPair(pairIdx + 1), { signal });

  if (pairs.length > 1) {
    nav.append(idxLabel, prevSpread, nextSpread);
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op10-btn';
  inspectBtn.textContent = L.inspect;

  if (actions) {
    if (pairs.length > 1) actions.prepend(nav);
    actions.prepend(inspectBtn);
  } else if (bridge) {
    if (pairs.length > 1) bridge.append(nav);
    bridge.append(inspectBtn);
  } else {
    blk.prepend(nav, inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op10-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op10-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op10-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op10-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op10-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op10-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op10-btn';
  closeBtn.textContent = L.close;
  if (panes.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op10-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op10-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op10-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const p = panes[dlgIdx];
    const total = String(panes.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}${p.work ? ' · ' + p.work : ''}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap || p.work;
    dlgCap.textContent = p.cap;
    dlgCap.hidden = p.cap === '';
  };

  const setPair = (nextIdx) => {
    pairIdx = ((nextIdx % pairs.length) + pairs.length) % pairs.length;
    const activeSet = new Set(pairs[pairIdx]);
    panes.forEach((p, i) => p.el.classList.toggle('is-pair-hidden', !activeSet.has(i)));
    idxLabel.textContent = `${String(pairIdx + 1).padStart(2, '0')} / ${String(pairs.length).padStart(2, '0')}`;
    dlgIdx = pairs[pairIdx][0] ?? 0;
  };

  setPair(0);

  if (grid && pairs.length > 1) {
    let wheelLockUntil = 0;
    grid.addEventListener(
      'wheel',
      (ev) => {
        const useX = Math.abs(ev.deltaX) > Math.abs(ev.deltaY);
        const delta = useX ? ev.deltaX : ev.deltaY;
        if (Math.abs(delta) < 8) return;
        const cand = pairIdx + (delta > 0 ? 1 : -1);
        if (cand < 0 || cand >= pairs.length) return;
        ev.preventDefault();
        const now = Date.now();
        if (now < wheelLockUntil) return;
        wheelLockUntil = now + 260;
        setPair(cand);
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
      dlgIdx = (dlgIdx - 1 + panes.length) % panes.length;
      syncDialog();
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx + 1) % panes.length;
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
      if (dlg.open) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          dlgIdx = (dlgIdx + 1) % panes.length;
          syncDialog();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          dlgIdx = (dlgIdx - 1 + panes.length) % panes.length;
          syncDialog();
        }
      } else if (pairs.length > 1) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          setPair(pairIdx + 1);
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          setPair(pairIdx - 1);
        }
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    panes.forEach((p) => p.el.classList.remove('is-pair-hidden'));
    nav.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
