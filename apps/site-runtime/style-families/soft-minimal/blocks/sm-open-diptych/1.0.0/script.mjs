export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-diptych');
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
    inspect: pick4('灯箱对照', '燈箱對照', 'Inspect Pair', '拡大比較'),
    prev: pick4('上一张', '上一張', 'Prev', '前へ'),
    next: pick4('下一张', '下一張', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    pairGroup: pick4('切换双联组合', '切換雙聯組合', 'Select diptych pair', 'ペア切替'),
    focusLeft: pick4('聚焦左幅', '聚焦左幅', 'Focus Left', '左にフォーカス'),
    focusRight: pick4('聚焦右幅', '聚焦右幅', 'Focus Right', '右にフォーカス'),
  };

  const pairGrid = blk.querySelector('.sm-op4-pair');
  const rightBar = blk.querySelector('.sm-op4-right');
  const actions = blk.querySelector('.sm-op4-actions');
  const plateEls = Array.from(blk.querySelectorAll('.sm-op4-plate'));
  if (plateEls.length === 0) return () => {};

  const plates = plateEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op4-code')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op4-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op4-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op4-exif')?.textContent?.trim() || '',
    };
  });

  blk.classList.add('is-enhanced');

  const pairs = [];
  for (let i = 0; i < plates.length; i += 2) {
    pairs.push(i + 1 < plates.length ? [i, i + 1] : [i]);
  }
  let pairIdx = 0;
  let focusSlot = -1;
  let dlgIdx = 0;

  const bar = stamp(doc.createElement('div'));
  bar.className = 'sm-op4-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', L.pairGroup);

  const pairBtns = [];
  if (pairs.length > 1) {
    pairs.forEach((pair, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op4-pill';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      btn.textContent = pair.map((n) => plates[n].counter).join(' × ');
      btn.addEventListener('click', () => setPair(idx), { signal });
      bar.append(btn);
      pairBtns.push(btn);
    });
  }

  const focusBtns = [];
  if (plates.length >= 2) {
    [L.focusLeft, L.focusRight].forEach((label, slot) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op4-pill';
      btn.setAttribute('aria-pressed', 'false');
      btn.classList.remove('is-active');
      btn.textContent = label;
      btn.addEventListener(
        'click',
        () => {
          setFocusSlot(focusSlot === slot ? -1 : slot);
        },
        { signal },
      );
      bar.append(btn);
      focusBtns.push(btn);
    });
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op4-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (rightBar) {
    rightBar.prepend(bar);
  } else {
    blk.prepend(bar);
  }
  if (actions) {
    actions.prepend(inspectBtn);
  } else {
    bar.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op4-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op4-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op4-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op4-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op4-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op4-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op4-dlg-btn';
  closeBtn.textContent = L.close;
  if (plates.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op4-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op4-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op4-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op4-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const p = plates[dlgIdx];
    const total = String(plates.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}${p.work ? ' · ' + p.work : ''}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap || p.work;
    dlgCap.textContent = p.cap;
    dlgCap.hidden = p.cap === '';
    dlgExif.textContent = p.exif;
    dlgExif.hidden = p.exif === '';
  };

  const setFocusSlot = (slot) => {
    focusSlot = slot;
    const activePair = pairs[pairIdx] || [];
    if (pairGrid) pairGrid.classList.toggle('has-focus', slot >= 0);
    plates.forEach((p, i) => {
      const targetIdx = activePair[slot];
      p.el.classList.toggle('is-focused', slot >= 0 && i === targetIdx);
    });
    focusBtns.forEach((b, idx) => {
      const on = Boolean(idx === slot);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
  };

  const setPair = (nextIdx) => {
    pairIdx = ((nextIdx % pairs.length) + pairs.length) % pairs.length;
    const activeSet = new Set(pairs[pairIdx]);
    plates.forEach((p, i) => p.el.classList.toggle('is-pair-hidden', !activeSet.has(i)));
    pairBtns.forEach((b, i) => {
      const on = Boolean(i === pairIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    dlgIdx = pairs[pairIdx][0] ?? 0;
    setFocusSlot(-1);
  };

  setPair(0);

  plates.forEach((p, i) => {
    p.el.addEventListener(
      'pointerenter',
      (ev) => {
        if (ev.pointerType && ev.pointerType !== 'mouse') return;
        const slot = pairs[pairIdx].indexOf(i);
        if (slot >= 0) setFocusSlot(slot);
      },
      { signal },
    );
  });
  if (pairGrid) {
    pairGrid.addEventListener(
      'pointerleave',
      () => {
        if (focusBtns.every((b) => b.getAttribute('aria-pressed') === 'false')) {
          setFocusSlot(-1);
        }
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
      if (dlg.open) {
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          dlgIdx = (dlgIdx + 1) % plates.length;
          syncDialog();
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          dlgIdx = (dlgIdx - 1 + plates.length) % plates.length;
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
    if (pairGrid) pairGrid.classList.remove('has-focus');
    plates.forEach((p) => {
      p.el.classList.remove('is-pair-hidden');
      p.el.classList.remove('is-focused');
    });
    bar.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
