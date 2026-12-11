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

  const sheet = root.querySelector('.se-dccs-sheet');
  const frameEls = Array.from(root.querySelectorAll('.se-dccs-frame'));
  const foot = root.querySelector('.se-dccs-foot');
  const note = root.querySelector('.se-dccs-note');
  if (!sheet || frameEls.length === 0) return;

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

  const controls = el('div', 'se-dccs-controls');
  const zoomBtn = el(
    'button',
    'se-dccs-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  controls.append(zoomBtn);

  const hasNote = Boolean(note && note.textContent && note.textContent.trim().length > 0);
  if (foot && hasNote) {
    let noteOpen = false;
    foot.hidden = true;
    const noteBtn = el(
      'button',
      'se-dccs-btn',
      tr('展开接触印相注记', '展開接觸印相注記', 'Show Notes', '注記を開く'),
    );
    noteBtn.type = 'button';
    setAriaState(noteBtn, 'expanded', 'false');
    noteBtn.addEventListener(
      'click',
      () => {
        noteOpen = !noteOpen;
        foot.hidden = !noteOpen;
        setAriaState(noteBtn, 'expanded', String(noteOpen));
        noteBtn.textContent = noteOpen
          ? tr('收起注记', '收合注記', 'Hide Notes', '注記を閉じる')
          : tr('展开接触印相注记', '展開接觸印相注記', 'Show Notes', '注記を開く');
      },
      { signal },
    );
    controls.append(noteBtn);
  }

  sheet.before(controls);

  if (frameEls.length === 1) {
    const cell = frameEls[0].querySelector('.se-dccs-cell');
    const img = cell?.querySelector('img');
    const syncSingle = () => {
      if (cell) cell.setAttribute('data-zoom', String(zoomed));
      setAriaState(zoomBtn, 'pressed', String(zoomed));
      zoomBtn.textContent = zoomed
        ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
        : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
      if (img && zoomed) {
        const hi = bestSrc(img);
        if (hi) img.src = hi;
      }
    };
    if (cell && img) {
      cell.addEventListener(
        'click',
        (e) => {
          const r = cell.getBoundingClientRect();
          if (r.width && r.height) {
            img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
          }
          zoomed = !zoomed;
          syncSingle();
        },
        { signal },
      );
      cell.addEventListener(
        'pointermove',
        (e) => {
          if (!zoomed || e.pointerType === 'touch') return;
          const r = cell.getBoundingClientRect();
          if (r.width && r.height) {
            img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
          }
        },
        { signal },
      );
    }
    zoomBtn.addEventListener(
      'click',
      () => {
        zoomed = !zoomed;
        if (img && zoomed) img.style.transformOrigin = '50% 50%';
        syncSingle();
      },
      { signal },
    );
    return;
  }

  sheet.setAttribute('data-sheet-active', 'true');
  sheet.setAttribute('role', 'tablist');
  sheet.setAttribute(
    'aria-label',
    tr('接触印相邻帧索引', '接觸印相鄰幀索引', 'Contact Sheet Neighbors', '隣接コマ索引'),
  );

  const lead = el('figure', 'se-dccs-lead');
  const leadCell = el('div', 'se-dccs-leadcell');
  const leadImg = el('img');
  leadCell.append(leadImg);
  const leadCap = el('figcaption', 'se-dccs-cap');
  const leadCounter = el('span', 'se-counter');
  const leadCaption = el('span', 'se-caption');
  const leadExif = el('span', 'se-exif');
  leadCap.append(leadCounter, leadCaption, leadExif);
  lead.append(leadCell, leadCap);
  sheet.before(lead);

  const prevBtn = el('button', 'se-dccs-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
  prevBtn.type = 'button';
  const nextBtn = el('button', 'se-dccs-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
  nextBtn.type = 'button';
  const counter = el('span', 'se-meta', `01 / ${String(frameEls.length).padStart(2, '0')}`);
  controls.prepend(prevBtn, counter, nextBtn);

  const thumbBtns = frameEls.map((f, idx) => {
    const children = Array.from(f.children);
    const img = f.querySelector('img');
    const btn = el('button', 'se-dccs-thumbbtn');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
    btn.setAttribute('aria-label', `${String(idx + 1).padStart(2, '0')} · ${img?.alt || ''}`);
    children.forEach((c) => btn.append(c));
    f.append(btn);
    return btn;
  });

  const syncZoom = () => {
    leadCell.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
    if (zoomed) {
      const hi = bestSrc(leadImg);
      if (hi) leadImg.src = hi;
    }
  };

  const selectFrame = (nextIdx) => {
    const len = frameEls.length;
    activeIdx = ((nextIdx % len) + len) % len;
    zoomed = false;
    const srcFrame = frameEls[activeIdx];
    const srcImg = srcFrame?.querySelector('img');
    if (srcImg) {
      const ss = srcImg.getAttribute('srcset') || '';
      if (ss) leadImg.setAttribute('srcset', ss);
      else leadImg.removeAttribute('srcset');
      leadImg.src = srcImg.currentSrc || srcImg.getAttribute('src') || '';
      leadImg.alt = srcImg.alt || '';
    }
    const cText = srcFrame?.querySelector('.se-counter')?.textContent || '';
    const capText = srcFrame?.querySelector('.se-caption')?.textContent || '';
    const exifText = srcFrame?.querySelector('.se-exif')?.textContent || '';
    leadCounter.textContent =
      cText || `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
    leadCaption.textContent = capText;
    leadExif.textContent = exifText;
    thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
    counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
    syncZoom();
  };

  leadCell.addEventListener(
    'click',
    (e) => {
      const r = leadCell.getBoundingClientRect();
      if (r.width && r.height) {
        leadImg.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
      }
      zoomed = !zoomed;
      syncZoom();
    },
    { signal },
  );
  leadCell.addEventListener(
    'pointermove',
    (e) => {
      if (!zoomed || e.pointerType === 'touch') return;
      const r = leadCell.getBoundingClientRect();
      if (r.width && r.height) {
        leadImg.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
      }
    },
    { signal },
  );
  zoomBtn.addEventListener(
    'click',
    () => {
      zoomed = !zoomed;
      if (zoomed) leadImg.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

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

  selectFrame(0);
}
