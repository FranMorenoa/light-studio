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

  const stage = root.querySelector('.se-dca-stage');
  const plates = Array.from(root.querySelectorAll('.se-dca-plate'));
  const foot = root.querySelector('.se-dca-foot');
  if (!stage || plates.length === 0) return;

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

  const dock = el('div', 'se-dca-dock');
  const dockbar = el('div', 'se-dca-dockbar');
  const nav = el('div', 'se-dca-nav');

  const zoomBtn = el('button', 'se-dca-btn', isZh ? '2400px 原图' : '2400px Zoom');
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');

  const syncZoom = () => {
    const media = plates[activeIdx]?.querySelector('.se-dca-media');
    const img = media?.querySelector('img');
    if (media) media.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? isZh
        ? '退出放大'
        : 'Exit Zoom'
      : isZh
        ? '2400px 原图'
        : '2400px Zoom';
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  plates.forEach((p, idx) => {
    const media = p.querySelector('.se-dca-media');
    const img = media?.querySelector('img');
    if (!media || !img) return;
    media.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = media.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    media.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = media.getBoundingClientRect();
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

  dockbar.append(nav, zoomBtn);
  dock.append(dockbar);

  if (plates.length > 1) {
    const prevBtn = el('button', 'se-dca-btn', isZh ? '← 上一帧' : '← Prev');
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dca-btn', isZh ? '下一帧 →' : 'Next →');
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    nav.append(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dca-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute('aria-label', isZh ? '胶片联系条' : 'Contact Filmstrip');

    const thumbs = plates.map((p, i) => {
      const img = p.querySelector('img');
      const b = el('button', 'se-dca-thumb');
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

    const selectPlate = (nextIdx) => {
      const len = plates.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      plates.forEach((p, i) => {
        p.hidden = i !== activeIdx;
      });
      thumbs.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncZoom();
    };

    prevBtn.addEventListener('click', () => selectPlate(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectPlate(activeIdx + 1), { signal });
    thumbs.forEach((b, i) => b.addEventListener('click', () => selectPlate(i), { signal }));

    root.addEventListener(
      'keydown',
      (e) => {
        if (!root.contains(document.activeElement)) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectPlate(activeIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectPlate(activeIdx + 1);
        }
      },
      { signal },
    );

    dock.append(strip);
    selectPlate(0);
  }

  if (foot && foot.textContent.trim().length > 0) {
    let open = false;
    foot.hidden = true;
    const noteBtn = el('button', 'se-dca-btn', isZh ? '展开参数手记' : 'Notes & EXIF');
    noteBtn.type = 'button';
    setAriaState(noteBtn, 'expanded', 'false');
    noteBtn.addEventListener(
      'click',
      () => {
        open = !open;
        foot.hidden = !open;
        setAriaState(noteBtn, 'expanded', String(open));
        noteBtn.textContent = open
          ? isZh
            ? '收起参数手记'
            : 'Hide Notes'
          : isZh
            ? '展开参数手记'
            : 'Notes & EXIF';
      },
      { signal },
    );
    dockbar.append(noteBtn);
  }

  stage.after(dock);
}
