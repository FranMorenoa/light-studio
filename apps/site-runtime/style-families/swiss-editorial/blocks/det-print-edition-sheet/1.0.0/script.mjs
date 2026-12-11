export function init({ root, signal }) {
  const setAriaState = (n, k, v) => {
    const s = String(v);
    if (k === 'pressed') {
      n.setAttribute('aria-pressed', s);
      n.setAttribute('data-pressed', s);
    } else if (k === 'selected') {
      n.setAttribute('aria-selected', s);
      n.setAttribute('data-selected', s);
    } else if (k === 'expanded') {
      n.setAttribute('aria-expanded', s);
      n.setAttribute('data-expanded', s);
    } else if (k === 'current') {
      n.setAttribute('aria-current', s);
      n.setAttribute('data-current', s);
    }
  };
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const makeTag = (tag) => {
    switch (tag) {
      case 'button':
        return document.createElement('button');
      case 'span':
        return document.createElement('span');
      case 'img':
        return document.createElement('img');
      case 'code':
        return document.createElement('code');
      case 'p':
        return document.createElement('p');
      case 'figure':
        return document.createElement('figure');
      case 'figcaption':
        return document.createElement('figcaption');
      case 'aside':
        return document.createElement('aside');
      case 'nav':
        return document.createElement('nav');
      case 'article':
        return document.createElement('article');
      case 'strong':
        return document.createElement('strong');
      case 'small':
        return document.createElement('small');
      case 'dl':
        return document.createElement('dl');
      case 'dt':
        return document.createElement('dt');
      case 'dd':
        return document.createElement('dd');
      default:
        return document.createElement('div');
    }
  };
  const el = (tag, cls, text) => {
    const node = makeTag(tag);
    if (inst) node.setAttribute('data-psb-instance', inst);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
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

  const section = root.querySelector('.se-det-print-edition-sheet');
  const layout = root.querySelector('.se-dpes-layout');
  const gallery = root.querySelector('.se-dpes-gallery');
  const plates = Array.from(root.querySelectorAll('.se-dpes-plate'));
  const spec = root.querySelector('.se-dpes-spec');
  if (!section || !layout || !gallery || plates.length === 0) return;

  const bestSrc = (img) => {
    const ss = img?.getAttribute('srcset') || '';
    let url = img?.currentSrc || img?.getAttribute('src') || '';
    let bestW = 0;
    for (const part of ss.split(',')) {
      const tokens = part.trim().split(/\s+/);
      const u = tokens[0];
      const w = parseInt(tokens[1] || '0', 10);
      if (u && w > bestW) {
        bestW = w;
        url = u;
      }
    }
    return url;
  };

  let mode = 'plate';
  let wallTone = 'charcoal';
  let activeIdx = 0;
  let zoomed = false;

  const toolbar = el('div', 'se-dpes-toolbar');
  const toggles = el('div', 'se-dpes-toggles');

  const modeSeg = el('div', 'se-dpes-seg');
  modeSeg.setAttribute('role', 'group');
  modeSeg.setAttribute(
    'aria-label',
    tr('预览模式切换', '預覽模式切換', 'View Mode', '表示モード切替'),
  );
  const modeBtns = [
    ['plate', tr('原片精看', '原片精看', 'Full Plate', '全画面表示')],
    ['wall', tr('画廊挂墙比例', '畫廊掛牆比例', 'Wall Reference', '展示壁スケール')],
  ].map(([id, label]) => {
    const b = el('button', 'se-dpes-btn', label);
    b.type = 'button';
    b.dataset.printMode = id;
    modeSeg.append(b);
    return b;
  });

  const wallSeg = el('div', 'se-dpes-seg');
  wallSeg.setAttribute('role', 'group');
  wallSeg.setAttribute(
    'aria-label',
    tr('挂墙墙面色调', '掛牆牆面色調', 'Gallery Wall Surface', '展示壁の質感'),
  );
  const wallBtns = [
    ['charcoal', tr('深炭哑光墙', '深炭啞光牆', 'Matte Charcoal', 'マットチャコール壁')],
    ['gallery', tr('亮白画廊墙', '亮白畫廊牆', 'Light Gallery', 'ライトギャラリー壁')],
  ].map(([id, label]) => {
    const b = el('button', 'se-dpes-btn', label);
    b.type = 'button';
    b.dataset.printWall = id;
    wallSeg.append(b);
    return b;
  });

  toggles.append(modeSeg, wallSeg);

  const nav = el('div', 'se-dpes-nav');
  const zoomBtn = el(
    'button',
    'se-dpes-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);

  toolbar.append(toggles, nav);
  layout.before(toolbar);

  const wallMeta = el('div', 'se-dpes-wallmeta');
  const dimText = el('span');
  const bench = el('div', 'se-dpes-bench');
  bench.setAttribute('aria-hidden', 'true');
  const benchTop = el('span', 'se-dpes-benchtop');
  const benchLegs = el('span', 'se-dpes-benchlegs');
  benchLegs.append(el('span'), el('span'));
  const benchLbl = el(
    'span',
    '',
    tr(
      '180 cm 画廊展凳比例参考',
      '180 cm 畫廊展凳比例參考',
      '180 cm GALLERY BENCH SCALE REF',
      '180 cm ギャラリーベンチ縮尺基準',
    ),
  );
  bench.append(benchTop, benchLegs, benchLbl);
  wallMeta.append(dimText, bench);
  gallery.append(wallMeta);

  const metrics = el('dl', 'se-dpes-metrics');
  const createMetric = (label) => {
    const box = el('div', 'se-dpes-metric');
    const dt = el('dt', '', label);
    const dd = el('dd', '', '—');
    box.append(dt, dd);
    metrics.append(box);
    return dd;
  };
  const ddPx = createMetric(
    tr('原始像素尺幅', '原始像素尺幅', 'PIXEL DIMENSIONS', '原版ピクセル寸法'),
  );
  const ddCm = createMetric(
    tr('300 DPI 无损微喷', '300 DPI 無損微噴', '300 DPI LOSSLESS PRINT', '300 DPI ジークレー出力'),
  );
  if (spec) spec.append(metrics);

  const syncMetrics = () => {
    const img = plates[activeIdx]?.querySelector('img');
    const w = img?.naturalWidth || parseInt(img?.getAttribute('width') || '2400', 10) || 2400;
    const h = img?.naturalHeight || parseInt(img?.getAttribute('height') || '1600', 10) || 1600;
    const cmW = ((w / 300) * 2.54).toFixed(1);
    const cmH = ((h / 300) * 2.54).toFixed(1);
    const mp = ((w * h) / 1e6).toFixed(1);
    ddPx.textContent = `${w} × ${h} px (${mp} MP)`;
    ddCm.textContent = `${cmW} × ${cmH} cm`;
    dimText.textContent = `↔ ${cmW} cm × ${cmH} cm @ 300 DPI`;
  };

  const syncMode = () => {
    section.setAttribute('data-print-mode', mode);
    section.setAttribute('data-print-wall', wallTone);
    modeBtns.forEach((b) => setAriaState(b, 'pressed', String(b.dataset.printMode === mode)));
    wallBtns.forEach((b) => setAriaState(b, 'pressed', String(b.dataset.printWall === wallTone)));
    syncMetrics();
  };

  const syncZoom = () => {
    const paper = plates[activeIdx]?.querySelector('.se-dpes-paper');
    const img = paper?.querySelector('img');
    if (paper) paper.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  modeBtns.forEach((b) => {
    b.addEventListener(
      'click',
      () => {
        mode = b.dataset.printMode === 'wall' ? 'wall' : 'plate';
        syncMode();
      },
      { signal },
    );
  });

  wallBtns.forEach((b) => {
    b.addEventListener(
      'click',
      () => {
        wallTone = b.dataset.printWall === 'gallery' ? 'gallery' : 'charcoal';
        mode = 'wall';
        syncMode();
      },
      { signal },
    );
  });

  plates.forEach((p, idx) => {
    const paper = p.querySelector('.se-dpes-paper');
    const img = paper?.querySelector('img');
    if (!paper || !img) return;
    paper.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = paper.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    paper.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = paper.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
      },
      { signal },
    );
    img.addEventListener(
      'load',
      () => {
        if (idx === activeIdx) syncMetrics();
      },
      { signal },
    );
  });

  zoomBtn.addEventListener(
    'click',
    () => {
      zoomed = !zoomed;
      const img = plates[activeIdx]?.querySelector('img');
      if (img && zoomed) img.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  if (plates.length > 1) {
    const prevBtn = el('button', 'se-dpes-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dpes-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dpes-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('同专题缩略图', '同專題縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );

    const thumbBtns = plates.map((p, i) => {
      const img = p.querySelector('img');
      const b = el('button', 'se-dpes-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', i === 0 ? 'true' : 'false');
      b.setAttribute('aria-label', `${String(i + 1).padStart(2, '0')} · ${img?.alt || ''}`);
      const ti = el('img');
      ti.loading = 'eager';
      ti.src = img?.getAttribute('src') || '';
      ti.alt = img?.alt || '';
      b.append(ti);
      strip.append(b);
      return b;
    });

    const selectFrame = (nextIdx) => {
      const len = plates.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      plates.forEach((p, i) => {
        p.hidden = i !== activeIdx;
      });
      thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncZoom();
      syncMetrics();
    };

    prevBtn.addEventListener('click', () => selectFrame(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectFrame(activeIdx + 1), { signal });
    thumbBtns.forEach((b, i) => b.addEventListener('click', () => selectFrame(i), { signal }));

    root.addEventListener(
      'keydown',
      (e) => {
        if (!root.contains(document.activeElement)) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectFrame(activeIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectFrame(activeIdx + 1);
        }
      },
      { signal },
    );

    gallery.append(strip);
    selectFrame(0);
    syncMode();
  } else {
    syncMode();
    syncZoom();
  }
}
