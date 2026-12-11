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

  const band = root.querySelector('.se-dw-band');
  const frameEls = Array.from(root.querySelectorAll('.se-dw-frame'));
  const note = root.querySelector('.se-dw-note');
  if (!band || frameEls.length === 0) return;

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

  const controls = el('div', 'se-dw-controls');
  const zoomBtn = el(
    'button',
    'se-dw-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  zoomBtn.setAttribute('data-active', 'false');
  controls.append(zoomBtn);

  const hasNote = Boolean(note && note.textContent && note.textContent.trim().length > 0);
  if (hasNote) {
    let noteOpen = false;
    note.hidden = true;
    const noteBtn = el(
      'button',
      'se-dw-btn',
      tr('展开宽银幕手记', '展開寬銀幕手記', 'Show Notes', 'ワイドスクリーンメモを開く'),
    );
    noteBtn.type = 'button';
    setAriaState(noteBtn, 'expanded', 'false');
    noteBtn.setAttribute('data-active', 'false');
    noteBtn.addEventListener(
      'click',
      () => {
        noteOpen = !noteOpen;
        note.hidden = !noteOpen;
        setAriaState(noteBtn, 'expanded', String(noteOpen));
        noteBtn.setAttribute('data-active', String(noteOpen));
        noteBtn.textContent = noteOpen
          ? tr('收起宽银幕手记', '收合寬銀幕手記', 'Hide Notes', 'ワイドスクリーンメモを閉じる')
          : tr('展开宽银幕手记', '展開寬銀幕手記', 'Show Notes', 'ワイドスクリーンメモを開く');
      },
      { signal },
    );
    controls.append(noteBtn);
  }

  band.before(controls);

  const syncZoom = () => {
    const media = frameEls[activeIdx]?.querySelector('.se-dw-media');
    const img = media?.querySelector('img');
    if (media) media.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.setAttribute('data-active', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  frameEls.forEach((f, idx) => {
    const media = f.querySelector('.se-dw-media');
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
      const img = frameEls[activeIdx]?.querySelector('img');
      if (img && zoomed) img.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  if (frameEls.length > 1) {
    const prevBtn = el('button', 'se-dw-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dw-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(frameEls.length).padStart(2, '0')}`);
    controls.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dw-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('同专题缩略图', '同專題縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );

    const thumbBtns = frameEls.map((f, i) => {
      const img = f.querySelector('img');
      const b = el('button', 'se-dw-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.setAttribute('data-selected', i === 0 ? 'true' : 'false');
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
      const len = frameEls.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      frameEls.forEach((f, i) => {
        f.hidden = i !== activeIdx;
      });
      thumbBtns.forEach((b, i) => {
        const on = String(i === activeIdx);
        b.setAttribute('aria-selected', on);
        b.setAttribute('data-selected', on);
      });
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

    band.after(strip);
    selectFrame(0);
  } else {
    syncZoom();
  }
}
