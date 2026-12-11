function parseHighestSrc(img) {
  const rawSet = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of rawSet.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const match = (tokens[1] || '').match(/^(\d+)w$/);
    const w = match ? Number(match[1]) : 0;
    if (w >= bestW) {
      bestW = w;
      bestUrl = url;
    }
  }
  return bestUrl || img.currentSrc || img.getAttribute('src') || '';
}

function buildRoutePath(points) {
  if (points.length === 0) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const cx = ((a.x + b.x) / 2).toFixed(1);
    const cy = ((a.y + b.y) / 2 - (i % 2 === 0 ? 22 : 14)).toFixed(1);
    d += ` Q ${cx} ${cy} ${b.x} ${b.y}`;
  }
  return d;
}

export function init({ root, params, signal }) {
  const blockRoot = root.querySelector('.se-int-geo');
  const ssrGrid = root.querySelector('.se-igj-grid');
  const existingSvg = root.querySelector('.se-igj-svg');
  if (!blockRoot || !ssrGrid || !existingSvg) return;

  const svgNs = existingSvg.namespaceURI;
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };
  const mkSvg = (tag, cls) => {
    const el = document.createElementNS(svgNs, tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.setAttribute('class', cls);
    return el;
  };

  const rawItems = [...ssrGrid.querySelectorAll('.se-igj-stop')]
    .map((stopEl, idx) => {
      const img = stopEl.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      return {
        idx,
        counter:
          stopEl.querySelector('.se-counter')?.textContent?.trim() ||
          String(idx + 1).padStart(2, '0'),
        loc: stopEl.querySelector('.se-igj-loc')?.textContent?.trim() || '',
        caption: stopEl.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: stopEl.querySelector('.se-exif')?.textContent?.trim() || '',
        src,
        highSrc: parseHighestSrc(img),
        alt: img.getAttribute('alt') || '',
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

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
  const groups = [];
  const byLoc = new Map();
  for (const item of rawItems) {
    const key = item.loc || `__stop_${item.idx}`;
    if (!byLoc.has(key)) {
      const grp = {
        label:
          item.loc ||
          `${tr('站点', '站點', 'Stop', '地点')} ${String(groups.length + 1).padStart(2, '0')}`,
        items: [],
      };
      byLoc.set(key, grp);
      groups.push(grp);
    }
    byLoc.get(key).items.push(item);
  }

  const stations = groups.map((g, i) => {
    const n = groups.length;
    const t = n <= 1 ? 0.5 : i / (n - 1);
    const x = Math.round(90 + t * 580);
    const y = Math.round(230 + Math.sin(t * Math.PI * 1.45 + 0.4) * -110);
    return { ...g, x, y };
  });

  const backdropMode = params?.backdropMode === 'contour' ? 'contour' : 'graticule';
  let stopIdx = 0;
  let photoIdx = 0;

  const enh = mk('div', 'se-igj-enh');
  const mapPanel = mk('div', 'se-igj-map-panel');
  const mapWrap = mk('div', 'se-igj-map-wrap');
  const svg = mkSvg('svg', 'se-igj-map-svg');
  svg.setAttribute('viewBox', '0 0 760 440');
  svg.setAttribute('role', 'img');
  svg.setAttribute(
    'aria-label',
    tr('拍摄足迹轨迹图', '拍攝足跡軌跡圖', 'Location trajectory map', '撮影地軌跡マップ'),
  );

  if (backdropMode === 'contour') {
    const g = mkSvg('g', 'se-igj-contours');
    const paths = [
      'M 48 390 C 140 350, 230 340, 310 365 C 390 390, 480 392, 580 340',
      'M 120 65 C 220 110, 330 140, 440 150 C 550 160, 640 120, 710 80',
      'M 65 250 C 160 220, 260 245, 360 265 C 460 285, 580 250, 700 205',
    ];
    for (const d of paths) {
      const p = mkSvg('path');
      p.setAttribute('d', d);
      g.append(p);
    }
    svg.append(g);
  } else {
    const g = mkSvg('g', 'se-igj-graticule');
    for (const y of [80, 160, 240, 320, 400]) {
      const line = mkSvg('line');
      line.setAttribute('x1', '28');
      line.setAttribute('y1', String(y));
      line.setAttribute('x2', '732');
      line.setAttribute('y2', String(y));
      g.append(line);
    }
    for (const x of [110, 230, 350, 470, 590, 700]) {
      const line = mkSvg('line');
      line.setAttribute('x1', String(x));
      line.setAttribute('y1', '24');
      line.setAttribute('x2', String(x));
      line.setAttribute('y2', '416');
      g.append(line);
    }
    svg.append(g);
  }

  const routeBg = mkSvg('path', 'se-igj-route-bg');
  routeBg.setAttribute('d', buildRoutePath(stations));
  const routeFg = mkSvg('path', 'se-igj-route-fg');
  svg.append(routeBg, routeFg);

  const pinNodes = stations.map((st, i) => {
    const g = mkSvg('g', 'se-igj-pin');
    g.setAttribute('role', 'button');
    g.setAttribute('tabindex', '0');
    g.setAttribute('aria-label', st.label);
    const halo = mkSvg('circle', 'se-igj-pin-halo');
    halo.setAttribute('cx', String(st.x));
    halo.setAttribute('cy', String(st.y));
    halo.setAttribute('r', '14');
    const dot = mkSvg('circle', 'se-igj-pin-dot');
    dot.setAttribute('cx', String(st.x));
    dot.setAttribute('cy', String(st.y));
    dot.setAttribute('r', '5');
    const lbl = mkSvg('text', 'se-igj-pin-lbl');
    lbl.setAttribute('x', String(st.x));
    lbl.setAttribute('y', String(st.y - 18));
    lbl.setAttribute('text-anchor', st.x > 560 ? 'end' : st.x < 180 ? 'start' : 'middle');
    lbl.textContent = `${String(i + 1).padStart(2, '0')} ${st.label}`;
    g.append(halo, dot, lbl);
    svg.append(g);
    return { g, halo, dot };
  });

  mapWrap.append(svg);
  mapPanel.append(mapWrap);

  const stopList = mk('div', 'se-igj-stop-list');
  stopList.setAttribute('role', 'group');
  stopList.setAttribute('aria-label', tr('选择站点', '選擇站點', 'Select stop', '地点を選択'));
  const stopBtns = stations.map((st, i) => {
    const btn = mk('button', 'psb-mini-btn se-igj-stop-btn');
    btn.type = 'button';
    const left = mk('span');
    left.textContent = `${String(i + 1).padStart(2, '0')} · ${st.label}`;
    const right = mk('span', 'se-counter');
    right.textContent = `${st.items.length}`;
    btn.append(left, right);
    stopList.append(btn);
    return btn;
  });
  mapPanel.append(stopList);

  const ssrNote = ssrGrid.querySelector('.se-igj-note');
  if (ssrNote && ssrNote.textContent.trim() !== '') {
    const noteClone = ssrNote.cloneNode(true);
    if (inst) {
      noteClone.setAttribute('data-psb-instance', inst);
      noteClone.querySelectorAll('*').forEach((n) => n.setAttribute('data-psb-instance', inst));
    }
    mapPanel.append(noteClone);
  }

  const stage = mk('div', 'se-igj-stage');
  const stageHead = mk('div', 'se-igj-stage-head');
  const stageLoc = mk('span', 'se-igj-loc');
  const stageCounter = mk('span', 'se-counter');
  stageHead.append(stageLoc, stageCounter);

  const photoWrap = mk('div', 'se-igj-photo-wrap');
  const stageImg = mk('img');
  stageImg.loading = 'eager';
  photoWrap.append(stageImg);

  const thumbsWrap = mk('div', 'se-igj-thumbs');
  thumbsWrap.setAttribute('role', 'group');
  thumbsWrap.setAttribute(
    'aria-label',
    tr('切换站点内作品', '切換站點內作品', 'Switch frame at stop', '地点内の作品を切替'),
  );

  const stageCap = mk('p', 'se-caption');
  const stageExif = mk('span', 'se-exif');

  const stageNav = mk('div', 'se-igj-stage-nav');
  stageNav.classList.add('se-actions');
  const prevStopBtn = mk('button', 'psb-mini-btn');
  prevStopBtn.type = 'button';
  prevStopBtn.textContent = tr('← 上一站', '← 上一站', '← Prev Stop', '← 前の地点');
  const nextStopBtn = mk('button', 'psb-mini-btn');
  nextStopBtn.type = 'button';
  nextStopBtn.textContent = tr('下一站 →', '下一站 →', 'Next Stop →', '次の地点へ →');
  if (stations.length > 1) stageNav.append(prevStopBtn, nextStopBtn);

  stage.append(stageHead, photoWrap, thumbsWrap, stageCap, stageExif, stageNav);
  enh.append(mapPanel, stage);

  ssrGrid.replaceWith(enh);

  const renderThumbs = (st) => {
    thumbsWrap.replaceChildren();
    thumbsWrap.hidden = st.items.length <= 1;
    if (st.items.length <= 1) return;
    st.items.forEach((it, idx) => {
      const btn = mk('button', 'se-igj-thumb');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(idx === photoIdx));
      btn.classList.toggle('is-active', idx === photoIdx);
      btn.setAttribute('aria-label', it.caption || it.counter);
      const im = mk('img');
      im.src = it.src;
      im.alt = '';
      im.loading = 'lazy';
      btn.append(im);
      btn.addEventListener(
        'click',
        () => {
          photoIdx = idx;
          syncView();
        },
        { signal },
      );
      thumbsWrap.append(btn);
    });
  };

  function syncView() {
    const st = stations[stopIdx];
    photoIdx = Math.max(0, Math.min(st.items.length - 1, photoIdx));
    const item = st.items[photoIdx];

    routeFg.setAttribute('d', stopIdx > 0 ? buildRoutePath(stations.slice(0, stopIdx + 1)) : '');
    pinNodes.forEach((node, i) => {
      const active = i === stopIdx;
      const passed = i <= stopIdx;
      node.g.classList.toggle('is-active', active);
      node.g.classList.toggle('is-passed', passed);
      node.g.setAttribute('aria-pressed', String(active));
      node.halo.setAttribute('r', active ? '17' : '12');
      node.dot.setAttribute('r', active ? '7' : '5');
    });
    stopBtns.forEach((btn, i) => {
      btn.setAttribute('aria-pressed', String(i === stopIdx));
      btn.classList.toggle('is-active', i === stopIdx);
    });

    stageLoc.textContent = item.loc || st.label;
    stageCounter.textContent = `${String(stopIdx + 1).padStart(2, '0')} / ${String(stations.length).padStart(2, '0')} · ${item.counter}`;
    stageImg.src = item.highSrc;
    stageImg.alt = item.alt;
    stageCap.textContent = item.caption;
    stageExif.textContent = item.exifLine;
    renderThumbs(st);
  }

  const selectStop = (next) => {
    stopIdx = ((next % stations.length) + stations.length) % stations.length;
    photoIdx = 0;
    syncView();
  };

  stopBtns.forEach((btn, i) => btn.addEventListener('click', () => selectStop(i), { signal }));
  pinNodes.forEach((node, i) => {
    node.g.addEventListener('click', () => selectStop(i), { signal });
    node.g.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectStop(i);
        }
      },
      { signal },
    );
  });
  prevStopBtn.addEventListener('click', () => selectStop(stopIdx - 1), { signal });
  nextStopBtn.addEventListener('click', () => selectStop(stopIdx + 1), { signal });

  syncView();

  signal.addEventListener(
    'abort',
    () => {
      enh.replaceWith(ssrGrid);
    },
    { once: true },
  );
}
