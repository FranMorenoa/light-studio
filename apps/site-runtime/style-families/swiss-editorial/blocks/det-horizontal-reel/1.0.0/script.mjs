export function init({ root, signal, reducedMotion }) {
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

  const track = root.querySelector('.se-dhr-track');
  const frameEls = Array.from(root.querySelectorAll('.se-dhr-frame'));
  const foot = root.querySelector('.se-dhr-foot');
  const note = root.querySelector('.se-dhr-note');
  if (!track || frameEls.length === 0) return;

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

  const controls = el('div', 'se-dhr-controls');
  const nav = el('div', 'se-dhr-nav');
  const zoomBtn = el(
    'button',
    'se-dhr-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);

  const hasNote = Boolean(note && note.textContent && note.textContent.trim().length > 0);
  if (foot && hasNote) {
    let notesOpen = false;
    foot.hidden = true;
    const notesBtn = el(
      'button',
      'se-dhr-btn',
      tr('展开详细说明', '展開詳細說明', 'Show Notes', '詳細を開く'),
    );
    notesBtn.type = 'button';
    setAriaState(notesBtn, 'expanded', 'false');
    notesBtn.addEventListener(
      'click',
      () => {
        notesOpen = !notesOpen;
        foot.hidden = !notesOpen;
        setAriaState(notesBtn, 'expanded', String(notesOpen));
        notesBtn.textContent = notesOpen
          ? tr('收起详细说明', '收合詳細說明', 'Hide Notes', '詳細を閉じる')
          : tr('展开详细说明', '展開詳細說明', 'Show Notes', '詳細を開く');
      },
      { signal },
    );
    nav.append(notesBtn);
  }

  controls.append(nav);
  track.before(controls);

  const syncZoom = () => {
    frameEls.forEach((f, idx) => {
      const box = f.querySelector('.se-dhr-imgbox');
      const img = box?.querySelector('img');
      const on = idx === activeIdx && zoomed;
      if (box) box.setAttribute('data-zoom', String(on));
      if (img && on) {
        const hi = bestSrc(img);
        if (hi) img.src = hi;
      }
    });
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
  };

  let thumbBtns = [];
  let counter = null;

  const selectFrame = (nextIdx, shouldScroll = true) => {
    const len = frameEls.length;
    activeIdx = ((nextIdx % len) + len) % len;
    zoomed = false;
    frameEls.forEach((f, i) => f.setAttribute('data-active', String(i === activeIdx)));
    thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
    if (counter) {
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
    }
    syncZoom();
    if (shouldScroll) {
      const target = frameEls[activeIdx];
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          inline: 'center',
          block: 'nearest',
        });
      }
    }
  };

  frameEls.forEach((f, idx) => {
    const box = f.querySelector('.se-dhr-imgbox');
    const img = box?.querySelector('img');
    if (!box || !img) return;
    box.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) {
          selectFrame(idx, true);
          return;
        }
        const r = box.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    box.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = box.getBoundingClientRect();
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
    const prevBtn = el('button', 'se-dhr-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dhr-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    counter = el('span', 'se-meta', `01 / ${String(frameEls.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const scrub = el('div', 'se-dhr-scrub');
    scrub.setAttribute('role', 'tablist');
    scrub.setAttribute(
      'aria-label',
      tr('整卷快速定位条', '整捲快速定位條', 'Roll Quick-Scrub Rail', 'スクラブバー'),
    );

    thumbBtns = frameEls.map((f, i) => {
      const img = f.querySelector('img');
      const b = el('button', 'se-dhr-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', i === 0 ? 'true' : 'false');
      b.setAttribute('aria-label', `${String(i + 1).padStart(2, '0')} · ${img?.alt || ''}`);
      const ti = el('img');
      ti.loading = 'eager';
      ti.src = img?.getAttribute('src') || '';
      ti.alt = img?.alt || '';
      const num = el('span', '', String(i + 1).padStart(2, '0'));
      b.append(ti, num);
      scrub.append(b);
      return b;
    });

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

    track.before(scrub);
  }

  selectFrame(0, false);
}
