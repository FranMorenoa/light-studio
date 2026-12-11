export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-triptych');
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
    promote: pick4('设为主幅', '設為主幅', 'Set Primary', 'メインにする'),
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4('选择主幅画面', '選擇主幅畫面', 'Select primary frame', 'メイン作品選択'),
  };

  const right = blk.querySelector('.sm-op6-right');
  const actions = blk.querySelector('.sm-op6-actions');
  const plateEls = Array.from(blk.querySelectorAll('.sm-op6-plate'));
  if (plateEls.length === 0) return () => {};

  const plates = plateEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op6-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op6-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op6-cap')?.textContent?.trim() || '',
    };
  });

  let primaryIdx = 0;
  blk.classList.add('is-enhanced');

  const controls = stamp(doc.createElement('div'));
  controls.className = 'sm-op6-controls';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', L.group);

  const pillBtns = [];
  if (plates.length > 1) {
    plates.forEach((p, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op6-pill';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      btn.textContent = p.counter;
      btn.addEventListener('click', () => setPrimary(idx), { signal });
      controls.append(btn);
      pillBtns.push(btn);
    });
  }

  const promoteBtns = plates.map((p, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-op6-promote-btn';
    btn.textContent = L.promote;
    btn.addEventListener('click', () => setPrimary(idx), { signal });
    p.el.append(btn);
    return btn;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op6-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (right) {
    if (plates.length > 1) right.prepend(controls);
    if (actions) actions.prepend(inspectBtn);
    else right.append(inspectBtn);
  } else {
    if (plates.length > 1) blk.prepend(controls);
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op6-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op6-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op6-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op6-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op6-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op6-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op6-dlg-btn';
  closeBtn.textContent = L.close;
  if (plates.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op6-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op6-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op6-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const p = plates[primaryIdx];
    const total = String(plates.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}${p.work ? ' · ' + p.work : ''}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap || p.work;
    dlgCap.textContent = p.cap;
    dlgCap.hidden = p.cap === '';
  };

  const setPrimary = (next) => {
    const total = plates.length;
    primaryIdx = ((next % total) + total) % total;
    plates.forEach((p, i) => p.el.classList.toggle('is-primary', i === primaryIdx));
    pillBtns.forEach((b, i) => {
      const on = Boolean(i === primaryIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setPrimary(0);

  inspectBtn.addEventListener(
    'click',
    () => {
      syncDialog();
      if (typeof dlg.showModal === 'function') dlg.showModal();
    },
    { signal },
  );
  prevBtn.addEventListener('click', () => setPrimary(primaryIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setPrimary(primaryIdx + 1), { signal });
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
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        setPrimary(primaryIdx + 1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setPrimary(primaryIdx - 1);
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    plates.forEach((p) => p.el.classList.remove('is-primary'));
    promoteBtns.forEach((b) => b.remove());
    controls.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
