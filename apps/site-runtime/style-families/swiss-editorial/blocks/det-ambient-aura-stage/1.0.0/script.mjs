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
  const isZh = (document.documentElement.lang || '').toLowerCase().startsWith('zh');

  const section = root.querySelector('.se-det-ambient-aura-stage');
  const platesWrap = root.querySelector('.se-daas-plates');
  const plates = Array.from(root.querySelectorAll('.se-daas-plate'));
  const foot = root.querySelector('.se-daas-foot');
  const note = root.querySelector('.se-daas-note');
  if (!section || !platesWrap || plates.length === 0) return;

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

  let activeIdx = 0;
  let zoomed = false;
  let auraTone = 'theme';

  const dockWrap = el('div', 'se-daas-dockwrap');
  const dock = el('div', 'se-daas-dock');
  dock.setAttribute('role', 'toolbar');
  dock.setAttribute('aria-label', isZh ? '沉浸看图控制条' : 'Ambient Stage Controls');

  const zoomBtn = el('button', 'se-daas-btn', isZh ? '2400px 放大' : '2400px Zoom');
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  dock.append(zoomBtn);

  const auraBtns = [
    ['theme', isZh ? '默认光晕' : 'Default Aura'],
    ['amber', isZh ? '暖琥珀' : 'Amber Dusk'],
    ['mist', isZh ? '中性雾' : 'Neutral Mist'],
  ].map(([id, label]) => {
    const b = el('button', 'se-daas-btn', label);
    b.type = 'button';
    b.dataset.aura = id;
    setAriaState(b, 'pressed', id === 'theme' ? 'true' : 'false');
    b.addEventListener(
      'click',
      () => {
        auraTone = id;
        if (id === 'theme') section.removeAttribute('data-aura-tone');
        else section.setAttribute('data-aura-tone', id);
        auraBtns.forEach((btn) =>
          setAriaState(btn, 'pressed', String(btn.dataset.aura === auraTone)),
        );
      },
      { signal },
    );
    dock.append(b);
    return b;
  });

  const hasNote = Boolean(note && note.textContent && note.textContent.trim().length > 0);
  if (foot && hasNote) {
    let drawerOpen = false;
    foot.hidden = true;
    const noteBtn = el('button', 'se-daas-btn', isZh ? '参数档案' : 'Notes');
    noteBtn.type = 'button';
    setAriaState(noteBtn, 'expanded', 'false');
    noteBtn.addEventListener(
      'click',
      () => {
        drawerOpen = !drawerOpen;
        foot.hidden = !drawerOpen;
        setAriaState(noteBtn, 'expanded', String(drawerOpen));
        noteBtn.textContent = drawerOpen
          ? isZh
            ? '收起档案'
            : 'Hide Notes'
          : isZh
            ? '参数档案'
            : 'Notes';
      },
      { signal },
    );
    dock.append(noteBtn);
  }

  dockWrap.append(dock);
  platesWrap.after(dockWrap);

  const syncZoom = () => {
    const halo = plates[activeIdx]?.querySelector('.se-daas-halo');
    const img = halo?.querySelector('img');
    if (halo) halo.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? isZh
        ? '退出放大'
        : 'Exit Zoom'
      : isZh
        ? '2400px 放大'
        : '2400px Zoom';
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  plates.forEach((p, idx) => {
    const halo = p.querySelector('.se-daas-halo');
    const img = halo?.querySelector('img');
    if (!halo || !img) return;
    halo.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = halo.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    halo.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = halo.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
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
    const prevBtn = el('button', 'se-daas-btn', isZh ? '← 上一帧' : '← Prev');
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-daas-btn', isZh ? '下一帧 →' : 'Next →');
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    dock.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-daas-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('aria-label', isZh ? '同专题缩略图' : 'Series thumbnails');

    const thumbBtns = plates.map((p, i) => {
      const img = p.querySelector('img');
      const b = el('button', 'se-daas-thumb');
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

    dockWrap.after(strip);
    selectFrame(0);
  } else {
    syncZoom();
  }
}
