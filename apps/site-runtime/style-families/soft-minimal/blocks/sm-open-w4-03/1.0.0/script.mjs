export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w4-03');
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
    prev: pick4('上一张', '上一張', 'Prev', '前へ'),
    next: pick4('下一张', '下一張', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4('切换并置立幅', '切換並置立幅', 'Select diptych focus', '縦構図切替'),
  };

  const typo = blk.querySelector('.sm-op14-typo');
  const actions = blk.querySelector('.sm-op14-actions');
  const slotEls = Array.from(blk.querySelectorAll('.sm-op14-slot'));
  if (slotEls.length === 0) return () => {};

  const slots = slotEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op14-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      cap: el.querySelector('.sm-op14-cap')?.textContent?.trim() || '',
    };
  });

  blk.classList.add('is-enhanced');

  const pairs = [];
  for (let i = 0; i < slots.length; i += 2) {
    pairs.push(i + 1 < slots.length ? [i, i + 1] : [i]);
  }
  let pairIdx = 0;
  let activeIdx = 0;

  const bar = stamp(doc.createElement('div'));
  bar.className = 'sm-op14-bar';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', L.group);

  const pairBtns = [];
  if (pairs.length > 1) {
    pairs.forEach((pair, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op14-pill';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      btn.textContent = pair.map((n) => slots[n].counter).join(' × ');
      btn.addEventListener('click', () => setPair(idx), { signal });
      bar.append(btn);
      pairBtns.push(btn);
    });
  }

  const focusBtns = slots.map((s, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-op14-pill';
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(idx === 0));
    btn.textContent = s.counter;
    btn.addEventListener('click', () => setFocus(idx), { signal });
    bar.append(btn);
    return btn;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op14-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (typo) {
    if (actions) actions.prepend(inspectBtn);
    else typo.append(inspectBtn);
    if (slots.length > 1) typo.append(bar);
  } else {
    blk.prepend(bar, inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op14-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op14-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op14-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op14-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op14-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op14-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op14-dlg-btn';
  closeBtn.textContent = L.close;
  if (slots.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op14-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op14-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op14-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const s = slots[activeIdx];
    const total = String(slots.length).padStart(2, '0');
    dlgMeta.textContent = `${s.counter} / ${total}`;
    dlgImg.src = s.src;
    dlgImg.alt = s.alt || s.cap;
    dlgCap.textContent = s.cap;
    dlgCap.hidden = s.cap === '';
  };

  const setPair = (nextPair) => {
    pairIdx = ((nextPair % pairs.length) + pairs.length) % pairs.length;
    const activeSet = new Set(pairs[pairIdx]);
    slots.forEach((s, i) => s.el.classList.toggle('is-pair-hidden', !activeSet.has(i)));
    pairBtns.forEach((b, i) => {
      const on = Boolean(i === pairIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (!activeSet.has(activeIdx)) setFocus(pairs[pairIdx][0] ?? 0);
  };

  const setFocus = (nextIdx) => {
    const total = slots.length;
    activeIdx = ((nextIdx % total) + total) % total;
    const ownerPair = pairs.findIndex((pair) => pair.includes(activeIdx));
    if (ownerPair >= 0 && ownerPair !== pairIdx) {
      pairIdx = ownerPair;
      const activeSet = new Set(pairs[pairIdx]);
      slots.forEach((s, i) => s.el.classList.toggle('is-pair-hidden', !activeSet.has(i)));
      pairBtns.forEach((b, i) => {
        const on = Boolean(i === pairIdx);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.classList.toggle('is-active', on);
      });
    }
    slots.forEach((s, i) => s.el.classList.toggle('is-focused', i === activeIdx));
    focusBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setPair(0);
  setFocus(0);

  slots.forEach((s, idx) => {
    s.el.addEventListener(
      'pointerenter',
      (ev) => {
        if (ev.pointerType && ev.pointerType !== 'mouse') return;
        setFocus(idx);
      },
      { signal },
    );
  });

  inspectBtn.addEventListener(
    'click',
    () => {
      syncDialog();
      if (typeof dlg.showModal === 'function') dlg.showModal();
    },
    { signal },
  );
  prevBtn.addEventListener('click', () => setFocus(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setFocus(activeIdx + 1), { signal });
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
      if (slots.length <= 1) return;
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        setFocus(activeIdx + 1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setFocus(activeIdx - 1);
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    slots.forEach((s) => {
      s.el.classList.remove('is-pair-hidden');
      s.el.classList.remove('is-focused');
    });
    bar.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
