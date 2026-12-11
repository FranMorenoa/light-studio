export function init({ root, params, signal, reducedMotion }) {
  const rootEl = root.querySelector('.se-smb');
  const wrapEl = root.querySelector('[data-smb-wrap]');
  const stageEl = root.querySelector('[data-smb-stage]');
  const cellEls = Array.from(root.querySelectorAll('[data-smb-cell]'));
  const backBtn = root.querySelector('[data-smb-back]');
  const fMeta = root.querySelector('[data-smb-fmeta]');
  const fTitle = root.querySelector('[data-smb-ftitle]');
  const fExif = root.querySelector('[data-smb-fexif]');
  const stepBtns = Array.from(root.querySelectorAll('[data-smb-step]'));
  const toggleBtn = root.querySelector('[data-smb-toggle]');
  if (!rootEl || !wrapEl || !stageEl || cellEls.length === 0) return;

  const loc = (() => {
    const docLang = (document?.documentElement?.lang || '').toLowerCase();
    if (docLang.startsWith('ja')) return 'ja';
    if (docLang.startsWith('zh')) {
      return docLang.includes('tw') ||
        docLang.includes('hant') ||
        docLang.includes('hk') ||
        docLang.includes('mo')
        ? 'zh-TW'
        : 'zh-CN';
    }
    if (docLang.startsWith('en')) return 'en';
    return 'zh-CN';
  })();
  const tr = (cn, tw, en, ja) =>
    loc === 'zh-TW' ? tw : loc === 'ja' ? ja : loc === 'en' ? en : cn;
  const mortarGap =
    params?.mortarGap || rootEl.getAttribute('data-psb-param-mortargap') || 'hairline';
  const bloomTension =
    params?.bloomTension || rootEl.getAttribute('data-psb-param-bloomtension') || 'dramatic';
  const showCaptions =
    params?.showCaptions !== undefined
      ? Boolean(params.showCaptions)
      : rootEl.getAttribute('data-psb-param-showcaptions') !== 'false';

  wrapEl.setAttribute('data-gap', mortarGap);
  if (backBtn)
    backBtn.textContent = tr(
      '← 返回矩阵',
      '← 返回矩陣',
      '← Return to Matrix',
      '← マトリクスへ戻る',
    );
  if (stepBtns[0])
    stepBtns[0].setAttribute(
      'aria-label',
      tr('上一幅作品', '上一幅作品', 'Previous plate', '前の作品'),
    );
  if (stepBtns[1])
    stepBtns[1].setAttribute(
      'aria-label',
      tr('下一幅作品', '下一幅作品', 'Next plate', '次の作品'),
    );

  const n = cellEls.length;
  const pad2 = (v) => String(v).padStart(2, '0');
  const items = cellEls.map((el, idx) => ({
    idx,
    el,
    counter: el.querySelector('.se-smb-idx')?.textContent?.trim() || pad2(idx + 1),
    caption: el.querySelector('.se-smb-label')?.textContent?.trim() || '',
    exif: el.querySelector('.se-smb-exif')?.textContent?.trim() || '',
  }));

  let hoverIdx = -1;
  let soloIdx = -1;
  let activeIdx = 0;
  let curCols = [];
  let tgtCols = [];
  let curRows = [];
  let tgtRows = [];
  let rafId = 0;
  let disposed = false;

  const isMobile = () => (stageEl.clientWidth || window.innerWidth || 1200) <= 860;

  function gridDims() {
    if (n <= 1) return { cols: 1, rows: 1 };
    if (n === 2) return { cols: 2, rows: 1 };
    if (n === 4) return { cols: 2, rows: 2 };
    const cols = isMobile() ? 2 : 3;
    return { cols, rows: Math.max(1, Math.ceil(n / cols)) };
  }

  function baseCols(cols) {
    if (cols === 1) return [1];
    if (cols === 2) return [1, 1];
    return [1.14, 0.96, 0.9];
  }

  function baseRows(rows) {
    if (rows === 1) return [1];
    if (rows === 2) return [1.06, 0.94];
    return Array.from({ length: rows }, () => 1);
  }

  function resetArraysForDims() {
    const { cols, rows } = gridDims();
    if (curCols.length !== cols) {
      curCols = baseCols(cols);
      tgtCols = [...curCols];
    }
    if (curRows.length !== rows) {
      curRows = baseRows(rows);
      tgtRows = [...curRows];
    }
  }

  function syncFooter(idx) {
    const safe = ((idx % n) + n) % n;
    activeIdx = safe;
    const it = items[safe];
    if (fMeta) {
      fMeta.textContent = `${pad2(safe + 1)} / ${pad2(n)}`;
      fMeta.hidden = false;
    }
    if (fTitle) {
      fTitle.textContent = it.caption;
      fTitle.hidden = !showCaptions || it.caption === '';
    }
    if (fExif) {
      fExif.textContent = it.exif;
      fExif.hidden = !showCaptions || it.exif === '';
    }
    if (toggleBtn) {
      toggleBtn.textContent =
        soloIdx >= 0
          ? tr('返回矩阵', '返回矩陣', 'Show Matrix', 'マトリクスへ戻る')
          : tr('单幅全展开', '單幅全展開', 'Solo Frame', '1枚を全展開');
      toggleBtn.setAttribute('aria-pressed', String(soloIdx >= 0));
    }
    stepBtns.forEach((b) => {
      b.hidden = n <= 1;
    });
  }

  function computeTargets() {
    resetArraysForDims();
    const { cols, rows } = gridDims();
    if (soloIdx >= 0) {
      const sc = soloIdx % cols;
      const sr = Math.floor(soloIdx / cols);
      tgtCols = Array.from({ length: cols }, (_, i) => (i === sc ? 1 : 0.0001));
      tgtRows = Array.from({ length: rows }, (_, i) => (i === sr ? 1 : 0.0001));
    } else if (hoverIdx >= 0 && !reducedMotion && n > 1) {
      const hc = hoverIdx % cols;
      const hr = Math.floor(hoverIdx / cols);
      const dram = bloomTension !== 'gentle';
      const hiC = dram ? 2.45 : 1.72;
      const loC = dram ? 0.55 : 0.78;
      const hiR = dram ? 1.88 : 1.44;
      const loR = dram ? 0.56 : 0.74;
      tgtCols = Array.from({ length: cols }, (_, i) => (i === hc ? hiC : loC));
      tgtRows = Array.from({ length: rows }, (_, i) => (i === hr ? hiR : loR));
    } else {
      tgtCols = baseCols(cols);
      tgtRows = baseRows(rows);
    }

    const focusTarget = soloIdx >= 0 ? soloIdx : hoverIdx;
    stageEl.setAttribute('data-has-focus', String(focusTarget >= 0));
    cellEls.forEach((el, i) => {
      el.classList.toggle('is-hot', i === focusTarget);
      el.classList.toggle('is-solo', i === soloIdx);
      el.setAttribute('aria-pressed', String(i === soloIdx));
    });
    wrapEl.setAttribute('data-solo', String(soloIdx >= 0));
    if (backBtn) backBtn.hidden = soloIdx < 0;
  }

  function paintGrid() {
    stageEl.style.gridTemplateColumns = curCols
      .map((v) => `${Math.max(0.0001, v).toFixed(4)}fr`)
      .join(' ');
    stageEl.style.gridTemplateRows = curRows
      .map((v) => `${Math.max(0.0001, v).toFixed(4)}fr`)
      .join(' ');
  }

  function tick() {
    rafId = 0;
    if (disposed) return;
    const lerp = reducedMotion ? 1 : 0.16;
    let moving = false;
    for (let i = 0; i < curCols.length; i += 1) {
      const d = tgtCols[i] - curCols[i];
      if (Math.abs(d) > 0.0015) {
        curCols[i] += d * lerp;
        moving = true;
      } else {
        curCols[i] = tgtCols[i];
      }
    }
    for (let i = 0; i < curRows.length; i += 1) {
      const d = tgtRows[i] - curRows[i];
      if (Math.abs(d) > 0.0015) {
        curRows[i] += d * lerp;
        moving = true;
      } else {
        curRows[i] = tgtRows[i];
      }
    }
    paintGrid();
    if (moving) requestTick();
  }

  function requestTick() {
    if (disposed) return;
    if (reducedMotion) {
      curCols = [...tgtCols];
      curRows = [...tgtRows];
      paintGrid();
      return;
    }
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  stageEl.addEventListener(
    'pointerover',
    (e) => {
      if (soloIdx >= 0 || e.pointerType === 'touch') return;
      const btn = e.target.closest('[data-smb-cell]');
      if (!btn) return;
      const idx = cellEls.indexOf(btn);
      if (idx >= 0 && idx !== hoverIdx) {
        hoverIdx = idx;
        syncFooter(idx);
        computeTargets();
        requestTick();
      }
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointerleave',
    () => {
      if (soloIdx >= 0) return;
      hoverIdx = -1;
      computeTargets();
      requestTick();
    },
    { signal },
  );

  stageEl.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('[data-smb-cell]');
      if (!btn) return;
      const idx = cellEls.indexOf(btn);
      if (idx < 0) return;
      if (soloIdx === idx) {
        soloIdx = -1;
        hoverIdx = -1;
      } else {
        soloIdx = idx;
        hoverIdx = idx;
      }
      syncFooter(idx);
      computeTargets();
      requestTick();
    },
    { signal },
  );

  backBtn?.addEventListener(
    'click',
    () => {
      soloIdx = -1;
      hoverIdx = -1;
      syncFooter(activeIdx);
      computeTargets();
      requestTick();
    },
    { signal },
  );

  toggleBtn?.addEventListener(
    'click',
    () => {
      if (soloIdx >= 0) {
        soloIdx = -1;
        hoverIdx = -1;
      } else {
        soloIdx = activeIdx;
        hoverIdx = activeIdx;
      }
      syncFooter(activeIdx);
      computeTargets();
      requestTick();
    },
    { signal },
  );

  stepBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        if (n <= 1) return;
        const dir = Number(btn.getAttribute('data-smb-step')) || 1;
        const next = (((activeIdx + dir) % n) + n) % n;
        if (soloIdx >= 0) soloIdx = next;
        hoverIdx = next;
        syncFooter(next);
        computeTargets();
        requestTick();
      },
      { signal },
    );
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && soloIdx >= 0) {
        soloIdx = -1;
        hoverIdx = -1;
        syncFooter(activeIdx);
        computeTargets();
        requestTick();
      }
    },
    { signal },
  );

  const ro = new ResizeObserver(() => {
    resetArraysForDims();
    computeTargets();
    paintGrid();
  });
  ro.observe(stageEl);

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
    { once: true },
  );

  syncFooter(0);
  computeTargets();
  paintGrid();
}
