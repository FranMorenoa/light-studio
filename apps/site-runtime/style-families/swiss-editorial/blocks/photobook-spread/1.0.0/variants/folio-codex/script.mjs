const LABELS = {
  'zh-CN': {
    spread: '逐组对开',
    index: '全卷目录纵览',
    prev: '上一跨页',
    next: '下一跨页',
    viewer: '图版灯箱检视',
    close: '关闭',
  },
  'zh-TW': {
    spread: '逐組對開',
    index: '全卷目錄縱覽',
    prev: '上一跨頁',
    next: '下一跨頁',
    viewer: '圖版燈箱檢視',
    close: '關閉',
  },
  en: {
    spread: 'Spread View',
    index: 'Index Grid',
    prev: 'Previous spread',
    next: 'Next spread',
    viewer: 'Plate lightbox viewer',
    close: 'Close',
  },
  ja: {
    spread: '見開き表示',
    index: '一覧インデックス',
    prev: '前の見開き',
    next: '次の見開き',
    viewer: '図版拡大ビュー',
    close: '閉じる',
  },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

function bestImageUrl(img) {
  const srcset = img?.getAttribute('srcset') || '';
  let best = img?.currentSrc || img?.getAttribute('src') || '';
  let bestW = 0;
  for (const part of srcset.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    const width = parseInt(tokens[1] || '0', 10);
    if (url && width > bestW) {
      bestW = width;
      best = url;
    }
  }
  return best;
}

export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-photobook-codex');
  const toolbar = host?.querySelector('.se-pbc-toolbar');
  const codex = host?.querySelector('.se-pbc-codex');
  const leaves = [...(host?.querySelectorAll('.se-pbc-leaf') || [])];
  if (!host || !toolbar || !codex || leaves.length === 0) return;

  const t = LABELS[pickLocale()];
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };

  host.setAttribute('data-enhanced', 'true');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const spreads = [];
  for (let i = 0; i < leaves.length; i += 2) {
    spreads.push(leaves.slice(i, i + 2));
  }

  let viewMode =
    params?.initialView === 'index' || host.getAttribute('data-psb-param-initialview') === 'index'
      ? 'index'
      : 'spread';
  let spreadIdx = 0;

  const viewsWrap = document.createElement('div');
  viewsWrap.className = 'se-pbc-views';
  const btnSpread = document.createElement('button');
  btnSpread.type = 'button';
  btnSpread.className = 'se-pbc-btn';
  btnSpread.textContent = t.spread;
  const btnIndex = document.createElement('button');
  btnIndex.type = 'button';
  btnIndex.className = 'se-pbc-btn';
  btnIndex.textContent = t.index;
  viewsWrap.append(btnSpread, btnIndex);

  const ctrlsWrap = document.createElement('div');
  ctrlsWrap.className = 'se-pbc-ctrls';
  const counterEl = document.createElement('span');
  counterEl.className = 'se-meta';
  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'se-pbc-btn';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', t.prev);
  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'se-pbc-btn';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', t.next);
  if (spreads.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrlsWrap.append(counterEl, prevBtn, nextBtn);

  toolbar.append(viewsWrap, ctrlsWrap);
  stamp(toolbar);

  const sync = () => {
    host.setAttribute('data-view-mode', viewMode);
    btnSpread.setAttribute('aria-pressed', String(viewMode === 'spread'));
    btnSpread.setAttribute('data-pressed', String(viewMode === 'spread'));
    btnIndex.setAttribute('aria-pressed', String(viewMode === 'index'));
    btnIndex.setAttribute('data-pressed', String(viewMode === 'index'));
    ctrlsWrap.hidden = viewMode === 'index';

    const activeSet = new Set(spreads[spreadIdx] || []);
    leaves.forEach((leaf) => {
      const inSpread = viewMode === 'index' || activeSet.has(leaf);
      leaf.setAttribute('data-in-spread', inSpread ? 'true' : 'false');
      leaf.setAttribute('aria-hidden', inSpread ? 'false' : 'true');
    });
    codex.setAttribute(
      'data-single-spread',
      String(viewMode === 'spread' && (spreads[spreadIdx]?.length || 0) === 1),
    );
    counterEl.textContent = `${String(spreadIdx + 1).padStart(2, '0')} / ${String(spreads.length).padStart(2, '0')}`;
  };

  const goToSpread = (rawIdx) => {
    if (spreads.length <= 1) return;
    spreadIdx = ((rawIdx % spreads.length) + spreads.length) % spreads.length;
    sync();
  };

  btnSpread.addEventListener(
    'click',
    () => {
      viewMode = 'spread';
      sync();
    },
    { signal },
  );
  btnIndex.addEventListener(
    'click',
    () => {
      viewMode = 'index';
      sync();
    },
    { signal },
  );
  prevBtn.addEventListener('click', () => goToSpread(spreadIdx - 1), { signal });
  nextBtn.addEventListener('click', () => goToSpread(spreadIdx + 1), { signal });

  codex.addEventListener(
    'keydown',
    (e) => {
      if (viewMode !== 'spread') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToSpread(spreadIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToSpread(spreadIdx - 1);
      }
    },
    { signal },
  );

  // Lightbox for plate clicks
  const items = leaves.map((leaf, idx) => {
    const img = leaf.querySelector('img');
    return {
      src: img?.getAttribute('src') || '',
      hiSrc: () => bestImageUrl(img),
      alt: img?.getAttribute('alt') || '',
      counter:
        leaf.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
      caption: leaf.querySelector('.se-caption')?.textContent?.trim() || '',
      exif: leaf.querySelector('.se-exif')?.textContent?.trim() || '',
      btn: leaf.querySelector('.se-pbc-platebtn'),
    };
  });

  let dlg = null;
  let lbImg = null;
  let lbCount = null;
  let lbCap = null;
  let lbExif = null;
  let lbIdx = 0;

  const updateDialog = (rawIdx) => {
    lbIdx = ((rawIdx % items.length) + items.length) % items.length;
    const item = items[lbIdx];
    if (lbImg) {
      lbImg.setAttribute('src', item.hiSrc() || item.src);
      lbImg.setAttribute('alt', item.alt);
    }
    if (lbCount) {
      lbCount.textContent = `${String(lbIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    }
    if (lbCap) {
      lbCap.textContent = item.caption;
      lbCap.hidden = !item.caption;
    }
    if (lbExif) {
      lbExif.textContent = item.exif;
      lbExif.hidden = !item.exif;
    }
  };
  const closeDialog = () => {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  };
  const openDialog = (startIdx) => {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.className = 'se-lb-dialog';
      dlg.setAttribute('aria-label', t.viewer);

      const head = document.createElement('div');
      head.className = 'se-lb-head';
      lbCount = document.createElement('span');
      lbCount.className = 'se-meta';
      const actions = document.createElement('div');
      actions.className = 'se-lb-actions';

      const lbPrev = document.createElement('button');
      lbPrev.type = 'button';
      lbPrev.className = 'se-pbc-btn';
      lbPrev.textContent = '←';
      lbPrev.setAttribute('aria-label', t.prev);
      const lbNext = document.createElement('button');
      lbNext.type = 'button';
      lbNext.className = 'se-pbc-btn';
      lbNext.textContent = '→';
      lbNext.setAttribute('aria-label', t.next);
      const lbClose = document.createElement('button');
      lbClose.type = 'button';
      lbClose.className = 'se-pbc-btn';
      lbClose.textContent = '×';
      lbClose.setAttribute('aria-label', t.close);

      actions.append(lbPrev, lbNext, lbClose);
      head.append(lbCount, actions);

      const lbStage = document.createElement('div');
      lbStage.className = 'se-lb-stage';
      lbImg = document.createElement('img');
      lbImg.className = 'se-lb-img';
      lbImg.decoding = 'async';
      lbStage.append(lbImg);

      const foot = document.createElement('div');
      foot.className = 'se-lb-foot';
      lbCap = document.createElement('span');
      lbCap.className = 'se-caption';
      lbExif = document.createElement('span');
      lbExif.className = 'se-exif';
      foot.append(lbCap, lbExif);

      dlg.append(head, lbStage, foot);
      stamp(dlg);
      host.append(dlg);

      lbPrev.addEventListener('click', () => updateDialog(lbIdx - 1), { signal });
      lbNext.addEventListener('click', () => updateDialog(lbIdx + 1), { signal });
      lbClose.addEventListener('click', closeDialog, { signal });
      dlg.addEventListener(
        'click',
        (e) => {
          if (e.target === dlg) closeDialog();
        },
        { signal },
      );
      dlg.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            updateDialog(lbIdx - 1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            updateDialog(lbIdx + 1);
          }
        },
        { signal },
      );
    }
    updateDialog(startIdx);
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  };

  items.forEach((item, idx) => {
    item.btn?.addEventListener('click', () => openDialog(idx), { signal });
  });

  signal.addEventListener(
    'abort',
    () => {
      closeDialog();
      if (dlg && dlg.parentNode) dlg.parentNode.removeChild(dlg);
      dlg = null;
    },
    { once: true },
  );

  sync();
}
