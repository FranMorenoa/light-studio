const CFG = {
  mode: 'vellum',
  folioSel: '.kbw34-folio',
  spreadSel: '.kbw34-spread',
  pageSel: '.kbw34-page',
  capSel: '.kbw34-cap-text',
  exifSel: '.kbw34-exif',
  vellumSel: '.kbw34-tissue',
};

function pickHiResSrc(img) {
  const srcset = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of srcset.split(',')) {
    const tokens = part.trim().split(/\s+/);
    if (!tokens[0]) continue;
    const wMatch = tokens[1] && /^(\d+)w$/i.exec(tokens[1]);
    const w = wMatch ? Number(wMatch[1]) : 0;
    if (w >= bestW) {
      bestW = w;
      bestUrl = tokens[0];
    }
  }
  return bestUrl || img.currentSrc || img.getAttribute('src') || '';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('[data-psb-root]') || root;
  const inst = blk.getAttribute('data-psb-root') || blk.getAttribute('data-psb-instance') || '';
  const cleanups = [];
  const created = [];
  let destroyed = false;

  const _lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  const _loc =
    _lang.startsWith('zh-tw') ||
    _lang.startsWith('zh-hant') ||
    _lang.startsWith('zh-hk') ||
    _lang.startsWith('zh-mo')
      ? 1
      : _lang.startsWith('ja')
        ? 3
        : _lang.startsWith('en')
          ? 2
          : 0;
  const L = (zh, tw, en, ja) => [zh, tw, en, ja][_loc];

  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (inst) n.setAttribute('data-psb-instance', inst);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const track = (n) => {
    created.push(n);
    return n;
  };
  const on = (target, type, fn, opts) => {
    if (!target) return;
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };
  const setVar = (target, name, val) => {
    if (!target) return;
    target.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      target.style.setProperty('--' + inst + '-' + name.slice(2), val);
    }
  };
  const setBtnState = (btn, attr, active) => {
    if (!btn) return;
    btn.setAttribute(attr, active ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(active));
  };

  const pageEls = [...blk.querySelectorAll(CFG.pageSel)];
  const pages = pageEls
    .map((pageEl, idx) => {
      const img = pageEl.querySelector('img');
      if (!img) return null;
      const capEl = CFG.capSel ? pageEl.querySelector(CFG.capSel) : null;
      const exifEl = CFG.exifSel ? pageEl.querySelector(CFG.exifSel) : null;
      return {
        idx,
        pageEl,
        img,
        caption: capEl ? capEl.textContent.trim() : img.getAttribute('alt') || '',
        exif: exifEl ? exifEl.textContent.trim() : '',
      };
    })
    .filter(Boolean);

  if (pages.length === 0) {
    return () => {};
  }

  const folioEl = blk.querySelector(CFG.folioSel) || pages[0].pageEl.parentElement;
  const spreadEl = blk.querySelector(CFG.spreadSel) || folioEl;
  spreadEl.classList.add('sm-book-swipe-zone');
  cleanups.push(() => spreadEl.classList.remove('sm-book-swipe-zone'));

  const perSpread = CFG.mode === 'leporello' || CFG.mode === 'gatefold' ? 3 : 2;
  const totalSpreads = Math.max(1, Math.ceil(pages.length / perSpread));
  let spreadIdx = 0;
  let activePageIdx = 0;
  let showAll = false;
  let activeDialog = null;
  let peelTimer = null;

  const closeDialog = () => {
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };

  const openLightbox = (startIdx) => {
    closeDialog();
    let lbIdx = ((startIdx % pages.length) + pages.length) % pages.length;
    const dlg = el('dialog', 'sm-lb-dialog');
    dlg.setAttribute(
      'aria-label',
      L('画册页检视', '畫冊頁檢視', 'Book plate view', '画集ページプレビュー'),
    );

    const wrap = el('div', 'sm-lb-wrap');
    const head = el('div', 'sm-lb-head');
    const countEl = el('span', 'sm-ui-readout');
    const navGroup = el('div', 'sm-ui-group');
    const prevBtn = el('button', 'sm-ui-btn', '← ' + L('上一页', '上一頁', 'Prev', '前のページ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'sm-ui-btn', L('下一页', '下一頁', 'Next', '次のページ') + ' →');
    nextBtn.type = 'button';
    const closeBtn = el('button', 'sm-ui-btn', L('关闭', '關閉', 'Close', '閉じる'));
    closeBtn.type = 'button';
    if (pages.length <= 1) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
    }
    navGroup.append(prevBtn, nextBtn, closeBtn);
    head.append(countEl, navGroup);

    const stage = el('div', 'sm-lb-stage');
    const lbImg = el('img');
    stage.append(lbImg);

    const foot = el('div', 'sm-lb-foot');
    const capSpan = el('span', '');
    const exifSpan = el('span', 'sm-ui-readout');
    foot.append(capSpan, exifSpan);
    wrap.append(head, stage, foot);
    dlg.append(wrap);
    blk.append(dlg);
    activeDialog = dlg;

    const renderLb = () => {
      const cur = pages[lbIdx];
      lbImg.src = pickHiResSrc(cur.img);
      lbImg.alt = cur.img.getAttribute('alt') || '';
      countEl.textContent = pad2(lbIdx + 1) + ' / ' + pad2(pages.length);
      capSpan.textContent = cur.caption;
      exifSpan.textContent = cur.exif;
      foot.hidden = !cur.caption && !cur.exif;
    };
    const step = (d) => {
      lbIdx = (((lbIdx + d) % pages.length) + pages.length) % pages.length;
      renderLb();
    };
    const onKey = (ev) => {
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        step(-1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        step(1);
      }
    };
    dlg.addEventListener('keydown', onKey);
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) closeDialog();
    });
    dlg.addEventListener('close', () => {
      dlg.removeEventListener('keydown', onKey);
      if (activeDialog === dlg) activeDialog = null;
      dlg.remove();
    });
    prevBtn.addEventListener('click', () => step(-1));
    nextBtn.addEventListener('click', () => step(1));
    closeBtn.addEventListener('click', closeDialog);
    renderLb();
    dlg.showModal();
  };

  const bar = track(el('div', 'sm-ui-bar'));
  const leftGroup = el('div', 'sm-ui-group');
  const rightGroup = el('div', 'sm-ui-group');

  const counterEl = el('span', 'sm-ui-readout');
  const prevBtn = el(
    'button',
    'sm-ui-btn',
    '← ' + L('上翻页', '上翻頁', 'Prev Spread', '前の見開き'),
  );
  prevBtn.type = 'button';
  const nextBtn = el(
    'button',
    'sm-ui-btn',
    L('下翻页', '下翻頁', 'Next Spread', '次の見開き') + ' →',
  );
  nextBtn.type = 'button';
  leftGroup.append(counterEl, prevBtn, nextBtn);

  if (totalSpreads <= 1 && pages.length <= 1) {
    prevBtn.hidden = true;
    nextBtn.hidden = true;
  }

  // Thumb-notch or spread jump pills
  const notchBtns = [];
  if (CFG.mode === 'notch' || (totalSpreads > 1 && totalSpreads <= 6)) {
    const countTarget = CFG.mode === 'notch' ? pages.length : totalSpreads;
    for (let i = 0; i < countTarget; i += 1) {
      const nb = el('button', 'sm-ui-btn', pad2(i + 1));
      nb.type = 'button';
      setBtnState(nb, 'aria-pressed', i === 0);
      leftGroup.append(nb);
      notchBtns.push(nb);
      on(nb, 'click', () => {
        if (CFG.mode === 'notch') {
          activePageIdx = i;
          setSpread(Math.floor(i / perSpread));
        } else {
          setSpread(i);
        }
      });
    }
  }

  if (totalSpreads > 1) {
    const allBtn = el('button', 'sm-ui-btn', L('全览', '全覽', 'All Pages', '全ページ'));
    allBtn.type = 'button';
    setBtnState(allBtn, 'aria-pressed', false);
    rightGroup.append(allBtn);
    on(allBtn, 'click', () => {
      showAll = !showAll;
      setBtnState(allBtn, 'aria-pressed', showAll);
      renderSpread();
    });
  }

  // Mode-specific physical book controls
  if (CFG.mode === 'pull') {
    let pulled = false;
    const pullBtn = el(
      'button',
      'sm-ui-btn',
      L('抽拉出函', '抽拉出函', 'Pull Spine', '函を引き出す'),
    );
    pullBtn.type = 'button';
    setBtnState(pullBtn, 'aria-pressed', false);
    rightGroup.append(pullBtn);
    on(pullBtn, 'click', () => {
      pulled = !pulled;
      setBtnState(pullBtn, 'aria-pressed', pulled);
      setVar(spreadEl, '--sm-pull', pulled ? '24px' : '0px');
      spreadEl.classList.toggle('sm-book-pulled', pulled);
    });
    cleanups.push(() => spreadEl.classList.remove('sm-book-pulled'));
  }

  if (CFG.mode === 'vellum') {
    let lifted = false;
    const vellumEl = CFG.vellumSel ? blk.querySelector(CFG.vellumSel) : null;
    const vBtn = el(
      'button',
      'sm-ui-btn',
      L('掀开硫酸纸', '掀開硫酸紙', 'Lift Vellum', 'グラシン紙をめくる'),
    );
    vBtn.type = 'button';
    setBtnState(vBtn, 'aria-pressed', false);
    rightGroup.append(vBtn);
    on(vBtn, 'click', () => {
      lifted = !lifted;
      setBtnState(vBtn, 'aria-pressed', lifted);
      vBtn.textContent = lifted
        ? L('盖回护页', '蓋回護頁', 'Lower Vellum', 'グラシン紙を戻す')
        : L('掀开硫酸纸', '掀開硫酸紙', 'Lift Vellum', 'グラシン紙をめくる');
      if (vellumEl) vellumEl.classList.toggle('sm-book-vellum-lifted', lifted);
    });
    cleanups.push(() => vellumEl?.classList.remove('sm-book-vellum-lifted'));
  }

  if (CFG.mode === 'leporello') {
    let flat = false;
    const foldBtn = el(
      'button',
      'sm-ui-btn',
      L('展平经折', '展平經摺', 'Flatten Fold', '蛇腹を平らにする'),
    );
    foldBtn.type = 'button';
    setBtnState(foldBtn, 'aria-pressed', false);
    rightGroup.append(foldBtn);
    const applyFold = () => {
      setBtnState(foldBtn, 'aria-pressed', flat);
      foldBtn.textContent = flat
        ? L('恢复折角', '恢復摺角', 'Pleat Fold', '蛇腹折り')
        : L('展平经折', '展平經摺', 'Flatten Fold', '蛇腹を平らにする');
      pages.forEach((pg, i) => {
        const deg = flat ? 0 : i % 2 === 0 ? 12 : -12;
        setVar(pg.pageEl, '--sm-fold', deg + 'deg');
        pg.pageEl.classList.toggle('sm-book-folded', !flat && !reducedMotion);
      });
    };
    applyFold();
    on(foldBtn, 'click', () => {
      flat = !flat;
      applyFold();
    });
    cleanups.push(() => {
      for (const pg of pages) pg.pageEl.classList.remove('sm-book-folded');
    });
  }

  if (CFG.mode === 'gatefold') {
    let unfolded = false;
    const gateBtn = el(
      'button',
      'sm-ui-btn',
      L('展开拉页', '展開拉頁', 'Unfold Gatefold', '観音開きを開く'),
    );
    gateBtn.type = 'button';
    setBtnState(gateBtn, 'aria-pressed', false);
    rightGroup.append(gateBtn);
    on(gateBtn, 'click', () => {
      unfolded = !unfolded;
      setBtnState(gateBtn, 'aria-pressed', unfolded);
      gateBtn.textContent = unfolded
        ? L('收拢对开', '收攏對開', 'Fold Wings', '観音開きを閉じる')
        : L('展开拉页', '展開拉頁', 'Unfold Gatefold', '観音開きを開く');
      spreadEl.classList.toggle('sm-book-gatefold-open', unfolded);
      if (unfolded) {
        showAll = true;
        renderSpread();
      } else {
        showAll = false;
        renderSpread();
      }
    });
    cleanups.push(() => spreadEl.classList.remove('sm-book-gatefold-open'));
  }

  const lbBtn = el('button', 'sm-ui-btn', L('大图检视', '大圖檢視', 'Inspect Plate', '拡大表示'));
  lbBtn.type = 'button';
  rightGroup.append(lbBtn);
  on(lbBtn, 'click', () => openLightbox(activePageIdx));

  bar.append(leftGroup, rightGroup);
  if (folioEl && folioEl.parentElement) {
    folioEl.parentElement.insertBefore(bar, folioEl);
  } else {
    blk.prepend(bar);
  }

  function renderSpread() {
    const start = spreadIdx * perSpread;
    const end = start + perSpread;
    pages.forEach((pg, idx) => {
      const visible = showAll || (idx >= start && idx < end);
      pg.pageEl.classList.toggle('sm-book-page-hidden', !visible);
      pg.pageEl.classList.toggle('sm-book-active-page', idx === activePageIdx);
    });
    if (showAll) {
      counterEl.textContent = '01–' + pad2(pages.length) + ' / ' + pad2(pages.length);
    } else {
      const visEnd = Math.min(pages.length, end);
      counterEl.textContent =
        pad2(start + 1) +
        (visEnd > start + 1 ? '–' + pad2(visEnd) : '') +
        ' / ' +
        pad2(pages.length);
    }
    notchBtns.forEach((nb, i) => {
      const isAct = CFG.mode === 'notch' ? i === activePageIdx : i === spreadIdx;
      setBtnState(nb, 'aria-pressed', isAct);
    });
  }

  function setSpread(nextIdx) {
    showAll = false;
    if (totalSpreads > 1) {
      spreadIdx = ((nextIdx % totalSpreads) + totalSpreads) % totalSpreads;
      activePageIdx = Math.min(pages.length - 1, spreadIdx * perSpread);
    } else {
      activePageIdx = ((nextIdx % pages.length) + pages.length) % pages.length;
    }
    if (CFG.mode === 'peel' && !reducedMotion) {
      spreadEl.classList.add('sm-book-peel');
      if (peelTimer) clearTimeout(peelTimer);
      peelTimer = setTimeout(() => {
        if (!destroyed) spreadEl.classList.remove('sm-book-peel');
      }, 240);
    }
    renderSpread();
  }

  renderSpread();

  on(prevBtn, 'click', () => setSpread((totalSpreads > 1 ? spreadIdx : activePageIdx) - 1));
  on(nextBtn, 'click', () => setSpread((totalSpreads > 1 ? spreadIdx : activePageIdx) + 1));

  pages.forEach((pg) => {
    on(pg.pageEl, 'click', () => {
      activePageIdx = pg.idx;
      renderSpread();
      openLightbox(pg.idx);
    });
  });

  // PointerEvent horizontal swipe on touch without blocking vertical scroll
  let swipeActive = false;
  let startX = 0;
  let startY = 0;
  on(spreadEl, 'pointerdown', (ev) => {
    if (ev.button && ev.button !== 0) return;
    swipeActive = true;
    startX = ev.clientX;
    startY = ev.clientY;
  });
  on(spreadEl, 'pointerup', (ev) => {
    if (!swipeActive) return;
    swipeActive = false;
    const dx = ev.clientX - startX;
    const dy = ev.clientY - startY;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      const cur = totalSpreads > 1 ? spreadIdx : activePageIdx;
      setSpread(dx < 0 ? cur + 1 : cur - 1);
    }
  });
  on(spreadEl, 'pointercancel', () => {
    swipeActive = false;
  });

  // Keyboard ArrowLeft/ArrowRight
  if (!blk.hasAttribute('tabindex')) {
    blk.setAttribute('tabindex', '0');
    cleanups.push(() => blk.removeAttribute('tabindex'));
  }
  on(blk, 'keydown', (ev) => {
    if (activeDialog && activeDialog.open) return;
    const cur = totalSpreads > 1 ? spreadIdx : activePageIdx;
    if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setSpread(cur - 1);
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      setSpread(cur + 1);
    }
  });

  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    if (peelTimer) {
      clearTimeout(peelTimer);
      peelTimer = null;
    }
    closeDialog();
    while (cleanups.length) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
    for (const n of created) {
      try {
        n.remove();
      } catch {
        /* ignore */
      }
    }
    for (const pg of pages) {
      pg.pageEl.classList.remove('sm-book-page-hidden', 'sm-book-active-page', 'sm-book-folded');
    }
    spreadEl.classList.remove('sm-book-peel');
  };

  if (signal) {
    if (signal.aborted) cleanup();
    else signal.addEventListener('abort', cleanup, { once: true });
  }

  return cleanup;
}
