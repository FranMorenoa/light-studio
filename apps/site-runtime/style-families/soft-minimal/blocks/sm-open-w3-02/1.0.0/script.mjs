export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w3-02');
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
    inspect: pick4('查看聚焦画幅', '檢視聚焦畫幅', 'Inspect Quad', '拡大表示'),
    prev: pick4('上一象限', '上一象限', 'Prev', '前へ'),
    next: pick4('下一象限', '下一象限', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4('聚焦象限', '聚焦象限', 'Focus quadrant', '象限フォーカス'),
  };

  const aside = blk.querySelector('.sm-op08-aside');
  const actions = blk.querySelector('.sm-op08-actions');
  const wall = blk.querySelector('.sm-op08-wall');
  const quadEls = Array.from(blk.querySelectorAll('.sm-op08-quad'));
  if (quadEls.length === 0) return () => {};

  const quads = quadEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op08-tag')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op08-qtitle')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op08-qcap')?.textContent?.trim() || '',
    };
  });

  let focusedIdx = -1;
  let dlgIdx = 0;

  const bar = stamp(doc.createElement('div'));
  bar.className = 'sm-op08-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', L.group);

  const pillBtns = quads.map((q, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-op08-pill';
    btn.setAttribute('aria-pressed', 'false');
    btn.classList.remove('is-active');
    btn.textContent = q.counter;
    btn.addEventListener(
      'click',
      () => {
        setFocus(focusedIdx === idx ? -1 : idx, true);
      },
      { signal },
    );
    bar.append(btn);
    return btn;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op08-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (aside) {
    if (quads.length > 1) aside.prepend(bar);
    if (actions) actions.prepend(inspectBtn);
    else aside.append(inspectBtn);
  } else {
    if (quads.length > 1) blk.prepend(bar);
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op08-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op08-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op08-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op08-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op08-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op08-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op08-dlg-btn';
  closeBtn.textContent = L.close;
  if (quads.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op08-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op08-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op08-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const q = quads[dlgIdx];
    const total = String(quads.length).padStart(2, '0');
    dlgMeta.textContent = `${q.counter} / ${total}${q.work ? ' · ' + q.work : ''}`;
    dlgImg.src = q.src;
    dlgImg.alt = q.alt || q.cap || q.work;
    dlgCap.textContent = q.cap;
    dlgCap.hidden = q.cap === '';
  };

  let locked = false;
  const setFocus = (idx, lockState = false) => {
    focusedIdx = idx;
    if (lockState) locked = idx >= 0;
    if (wall) wall.classList.toggle('has-focus', idx >= 0);
    quads.forEach((q, i) => q.el.classList.toggle('is-focused', i === idx));
    pillBtns.forEach((b, i) => {
      const on = Boolean(lockState && i === idx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (idx >= 0) dlgIdx = idx;
  };

  quads.forEach((q, idx) => {
    q.el.addEventListener(
      'pointerenter',
      (ev) => {
        if (ev.pointerType && ev.pointerType !== 'mouse') return;
        const view = doc.defaultView;
        if (
          view &&
          typeof view.matchMedia === 'function' &&
          view.matchMedia('(hover: hover) and (pointer: fine)').matches
        ) {
          setFocus(idx, false);
        }
      },
      { signal },
    );
    q.el.addEventListener('focusin', () => setFocus(idx, false), { signal });
  });

  if (wall) {
    wall.addEventListener(
      'pointerleave',
      () => {
        if (!locked) setFocus(-1, false);
      },
      { signal },
    );
    wall.addEventListener(
      'focusout',
      () => {
        if (!locked) setFocus(-1, false);
      },
      { signal },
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
      dlgIdx = (dlgIdx - 1 + quads.length) % quads.length;
      syncDialog();
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      dlgIdx = (dlgIdx + 1) % quads.length;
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
      if (dlg.open && quads.length > 1) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          dlgIdx = (dlgIdx + 1) % quads.length;
          syncDialog();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          dlgIdx = (dlgIdx - 1 + quads.length) % quads.length;
          syncDialog();
        }
      }
    },
    { signal },
  );

  return () => {
    if (wall) wall.classList.remove('has-focus');
    quads.forEach((q) => q.el.classList.remove('is-focused'));
    bar.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
