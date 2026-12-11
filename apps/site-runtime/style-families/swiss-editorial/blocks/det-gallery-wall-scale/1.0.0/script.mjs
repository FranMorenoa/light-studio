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

  const section = root.querySelector('.se-det-gallery-wall-scale');
  const room = root.querySelector('.se-dgws-room');
  const mounts = Array.from(root.querySelectorAll('.se-dgws-mount'));
  if (!section || !room || mounts.length === 0) return;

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

  const initialTone = section.getAttribute('data-psb-param-wallsurface');
  let wallTone =
    initialTone === 'charcoal-room'
      ? 'charcoal'
      : initialTone === 'studio-white'
        ? 'white'
        : 'theme';
  let wallScale =
    section.getAttribute('data-psb-param-viewingdistance') === 'close-hang' ? 'close' : 'far';
  let activeIdx = 0;
  let zoomed = false;

  const toolbar = el('div', 'se-dgws-toolbar');
  const switchers = el('div', 'se-dgws-switchers');

  const toneGroup = el('div', 'se-dgws-seg');
  toneGroup.setAttribute('role', 'group');
  toneGroup.setAttribute(
    'aria-label',
    tr('展墙底色对比', '展牆底色對比', 'Gallery Wall Tone', '展示壁のトーン'),
  );
  toneGroup.append(el('span', 'se-dgws-seglbl', tr('展墙', '展牆', 'WALL', '壁面')));
  const toneDefs = [
    ['theme', tr('跟随网页', '跟隨網頁', 'Follow Site', 'サイトに連動')],
    ['charcoal', tr('暗房炭墙', '暗房炭牆', 'Charcoal Wall', 'チャコール壁')],
    ['white', tr('美术馆白墙', '美術館白牆', 'Gallery White', 'ホワイト壁')],
  ];
  const toneBtns = toneDefs.map(([id, label]) => {
    const b = el('button', 'se-dgws-btn', label);
    b.type = 'button';
    b.dataset.wallTone = id;
    toneGroup.append(b);
    return b;
  });

  const scaleGroup = el('div', 'se-dgws-seg');
  scaleGroup.setAttribute('role', 'group');
  scaleGroup.setAttribute(
    'aria-label',
    tr('观片距离视角', '觀片距離視角', 'Viewing Distance', '鑑賞距離'),
  );
  scaleGroup.append(el('span', 'se-dgws-seglbl', tr('观距', '觀距', 'SCALE', '縮尺')));
  const scaleDefs = [
    ['far', tr('远距大留白', '遠距大留白', 'Distance Scale', '引き表示')],
    ['close', tr('走近细观', '走近細觀', 'Close Study', '近接表示')],
  ];
  const scaleBtns = scaleDefs.map(([id, label]) => {
    const b = el('button', 'se-dgws-btn', label);
    b.type = 'button';
    b.dataset.wallScale = id;
    scaleGroup.append(b);
    return b;
  });

  switchers.append(toneGroup, scaleGroup);

  const nav = el('div', 'se-dgws-nav');
  const zoomBtn = el(
    'button',
    'se-dgws-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);

  toolbar.append(switchers, nav);

  const ruler = el('div', 'se-dgws-ruler');
  const rulerLeft = el('span');
  const rulerRight = el('span');
  ruler.append(rulerLeft, rulerRight);

  const syncWall = () => {
    section.setAttribute('data-wall-tone', wallTone);
    section.setAttribute('data-wall-scale', wallScale);
    toneBtns.forEach((b) => setAriaState(b, 'pressed', String(b.dataset.wallTone === wallTone)));
    scaleBtns.forEach((b) => setAriaState(b, 'pressed', String(b.dataset.wallScale === wallScale)));
    const img = mounts[activeIdx]?.querySelector('img');
    const w = img?.naturalWidth || parseInt(img?.getAttribute('width') || '0', 10);
    const h = img?.naturalHeight || parseInt(img?.getAttribute('height') || '0', 10);
    const dim = w && h ? `${w} × ${h}` : '';
    rulerLeft.textContent =
      wallScale === 'far'
        ? tr(
            `1.8m 远距挂墙比例${dim ? ` · ${dim}` : ''}`,
            `1.8m 遠距掛牆比例${dim ? ` · ${dim}` : ''}`,
            `1.8m GALLERY DISTANCE${dim ? ` · ${dim}` : ''}`,
            `1.8m 展示壁距離スケール${dim ? ` · ${dim}` : ''}`,
          )
        : tr(
            `0.45m 走近细观满台${dim ? ` · ${dim}` : ''}`,
            `0.45m 走近細觀滿台${dim ? ` · ${dim}` : ''}`,
            `0.45m CLOSE INSPECTION${dim ? ` · ${dim}` : ''}`,
            `0.45m 近接詳細検視${dim ? ` · ${dim}` : ''}`,
          );
    const counter = mounts[activeIdx]?.querySelector('.se-counter')?.textContent?.trim();
    rulerRight.textContent =
      counter ||
      `${String(activeIdx + 1).padStart(2, '0')} / ${String(mounts.length).padStart(2, '0')}`;
  };

  const syncZoom = () => {
    const frame = mounts[activeIdx]?.querySelector('.se-dgws-frame');
    const img = frame?.querySelector('img');
    if (frame) frame.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  toneBtns.forEach((b) => {
    b.addEventListener(
      'click',
      () => {
        wallTone = b.dataset.wallTone || 'theme';
        syncWall();
      },
      { signal },
    );
  });

  scaleBtns.forEach((b) => {
    b.addEventListener(
      'click',
      () => {
        wallScale = b.dataset.wallScale || 'far';
        syncWall();
      },
      { signal },
    );
  });

  mounts.forEach((m, idx) => {
    const frame = m.querySelector('.se-dgws-frame');
    const img = frame?.querySelector('img');
    if (!frame || !img) return;
    frame.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = frame.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    frame.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = frame.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
      },
      { signal },
    );
    img.addEventListener(
      'load',
      () => {
        if (idx === activeIdx) syncWall();
      },
      { signal },
    );
  });

  zoomBtn.addEventListener(
    'click',
    () => {
      zoomed = !zoomed;
      const img = mounts[activeIdx]?.querySelector('img');
      if (img && zoomed) img.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  room.before(toolbar);
  room.prepend(ruler);

  if (mounts.length > 1) {
    const prevBtn = el('button', 'se-dgws-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dgws-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(mounts.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dgws-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('同专题缩略图', '同專題縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );

    const thumbBtns = mounts.map((m, i) => {
      const img = m.querySelector('img');
      const b = el('button', 'se-dgws-thumb');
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
      const len = mounts.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      mounts.forEach((m, i) => {
        m.hidden = i !== activeIdx;
      });
      thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncZoom();
      syncWall();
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

    room.after(strip);
    selectFrame(0);
  } else {
    syncWall();
    syncZoom();
  }
}
