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

  const stage = root.querySelector('.se-drf-stage');
  const slots = Array.from(root.querySelectorAll('.se-drf-slot'));
  const colophon = root.querySelector('.se-drf-colophon');
  if (!stage || slots.length === 0) return;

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

  const controls = el('div', 'se-drf-controls');
  const nav = el('div', 'se-drf-nav');
  const zoomBtn = el(
    'button',
    'se-drf-btn',
    tr('2400px 放大', '2400px 放大', '2400px Zoom', '2400px 拡大'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);
  controls.append(nav);

  const syncZoom = () => {
    const screen = slots[activeIdx]?.querySelector('.se-drf-screen');
    const img = screen?.querySelector('img');
    if (screen) screen.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大', '2400px 放大', '2400px Zoom', '2400px 拡大');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  slots.forEach((s, idx) => {
    const screen = s.querySelector('.se-drf-screen');
    const img = screen?.querySelector('img');
    if (!screen || !img) return;
    screen.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = screen.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    screen.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = screen.getBoundingClientRect();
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
      const img = slots[activeIdx]?.querySelector('img');
      if (img && zoomed) img.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  if (slots.length > 1) {
    const radarBar = el('div', 'se-drf-radarbar');
    const readout = el('span', 'se-drf-readout', '');
    const track = el('div', 'se-drf-track');
    track.setAttribute('role', 'tablist');
    track.setAttribute(
      'aria-label',
      tr('全卷缩略雷达轨', '全捲縮略雷達軌', 'Sequence radar track', 'レーダートラック'),
    );

    const slotMeta = slots.map((s, i) => {
      const num =
        s.querySelector('.se-counter')?.textContent?.trim() || String(i + 1).padStart(2, '0');
      const cap = s.querySelector('.se-caption')?.textContent?.trim() || '';
      const exif = s.querySelector('.se-exif')?.textContent?.trim() || '';
      return [num, cap, exif].filter(Boolean).join(' · ');
    });

    const thumbs = slots.map((s, i) => {
      const img = s.querySelector('img');
      const b = el('button', 'se-drf-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', i === 0 ? 'true' : 'false');
      b.setAttribute('aria-label', slotMeta[i] || String(i + 1));
      const ti = el('img');
      ti.loading = 'eager';
      ti.src = img?.getAttribute('src') || '';
      ti.alt = img?.alt || '';
      b.append(ti);
      b.addEventListener(
        'mouseenter',
        () => {
          readout.textContent = slotMeta[i];
        },
        { signal },
      );
      b.addEventListener(
        'focus',
        () => {
          readout.textContent = slotMeta[i];
        },
        { signal },
      );
      b.addEventListener(
        'mouseleave',
        () => {
          readout.textContent = slotMeta[activeIdx];
        },
        { signal },
      );
      b.addEventListener(
        'blur',
        () => {
          readout.textContent = slotMeta[activeIdx];
        },
        { signal },
      );
      track.append(b);
      return b;
    });

    const prevBtn = el('button', 'se-drf-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-drf-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(slots.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const selectSlot = (nextIdx) => {
      const len = slots.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      slots.forEach((s, i) => {
        s.hidden = i !== activeIdx;
      });
      thumbs.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      readout.textContent = slotMeta[activeIdx];
      syncZoom();
    };

    prevBtn.addEventListener('click', () => selectSlot(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectSlot(activeIdx + 1), { signal });
    thumbs.forEach((b, i) => b.addEventListener('click', () => selectSlot(i), { signal }));

    root.addEventListener(
      'keydown',
      (e) => {
        if (!root.contains(document.activeElement)) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectSlot(activeIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectSlot(activeIdx + 1);
        }
      },
      { signal },
    );

    radarBar.append(readout, track);
    stage.parentNode.insertBefore(radarBar, stage);
    selectSlot(0);
  }

  if (colophon && colophon.textContent.trim().length > 0) {
    let open = false;
    colophon.hidden = true;
    const toggleBtn = el(
      'button',
      'se-drf-btn',
      tr('展开参数手记', '展開參數手記', 'Full EXIF & Notes', '詳細EXIF・メモ'),
    );
    toggleBtn.type = 'button';
    setAriaState(toggleBtn, 'expanded', 'false');
    toggleBtn.addEventListener(
      'click',
      () => {
        open = !open;
        colophon.hidden = !open;
        setAriaState(toggleBtn, 'expanded', String(open));
        toggleBtn.textContent = open
          ? tr('收起参数手记', '收合參數手記', 'Hide Notes', 'メモを閉じる')
          : tr('展开参数手记', '展開參數手記', 'Full EXIF & Notes', '詳細EXIF・メモ');
      },
      { signal },
    );
    controls.append(toggleBtn);
  }

  stage.after(controls);
}
