function pickBestSrc(img) {
  if (!img) return '';
  const rawSet = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of rawSet.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const match = /^(\d+)w$/i.exec(tokens[1] || '');
    const w = match ? Number(match[1]) : 0;
    if (w > bestW) {
      bestW = w;
      bestUrl = url;
    }
  }
  return bestUrl || img.getAttribute('src') || '';
}

function el(tag, className, inst, attrs) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (inst) node.setAttribute('data-psb-instance', inst);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val !== undefined && val !== null) node.setAttribute(key, String(val));
    }
  }
  return node;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smooth01(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function init({ root, params, signal, reducedMotion }) {
  if (!root || signal?.aborted) return;
  const host = root.querySelector('.se-sdc');
  const hall = root.querySelector('.se-sdc-hall');
  if (!host || !hall) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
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

  const rawItems = Array.from(hall.querySelectorAll('.se-sdc-wing'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const w = Number(img.getAttribute('width')) || 0;
      const h = Number(img.getAttribute('height')) || 0;
      const link = fig.querySelector('.se-sdc-link');
      const href =
        link && !link.hasAttribute('data-psb-no-link') ? link.getAttribute('href') || '' : '';
      return {
        idx,
        src: pickBestSrc(img),
        alt: img.getAttribute('alt') || '',
        width: w,
        height: h,
        ratio: w > 0 && h > 0 ? w / h : 1.5,
        counter:
          fig.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: fig.querySelector('.se-sdc-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

  let topology = params?.corridorMode === 'rotunda' ? 'rotunda' : 'corridor';
  const depthSubtle = params?.depthIntensity === 'subtle';
  const showCaptions = params?.showCaptions !== false;

  let activeIdx = 0;
  let camPos = 0;
  let targetPos = 0;
  let ptrX = 0;
  let ptrY = 0;
  let curPtrX = 0;
  let curPtrY = 0;
  let drag = null;
  let rafId = 0;
  let isVisible = true;

  const stage = el('div', 'se-sdc-stage', inst, {
    tabindex: '0',
    role: 'region',
    'data-topology': topology,
    'aria-label': tr(
      '无界纵深美术馆空间，左右拖拽穿行，点击远处作品走近观看',
      '無界縱深美術館空間，左右拖曳穿行，點擊遠處作品走近觀看',
      'Borderless 3D gallery space; drag to walk, click any distant frame to step forward',
      '奥行ギャラリー空間・左右ドラッグで移動、遠景クリックで接近',
    ),
  });
  const spaceEl = el('div', 'se-sdc-space', inst);
  stage.append(spaceEl);

  const cards = rawItems.map((item, idx) => {
    const btn = el('button', 'se-sdc-item', inst, {
      type: 'button',
      'data-idx': String(idx),
      'aria-label': `${item.counter}${item.title ? ' · ' + item.title : ''}`,
    });
    const img = el('img', '', inst, {
      src: item.src,
      alt: item.alt,
      loading: 'eager',
      decoding: 'async',
    });
    if (item.width) img.width = item.width;
    if (item.height) img.height = item.height;
    btn.append(img);
    spaceEl.append(btn);
    return { idx, item, el: btn, w: 480, h: 320 };
  });

  const foot = el('div', 'se-sdc-foot', inst);
  const copyEl = el('div', 'se-sdc-copy', inst);
  const monoEl = el('span', 'se-sdc-mono', inst);
  const titleEl = el('h3', 'se-sdc-title', inst);
  const capEl = el('p', 'se-sdc-cap', inst);
  const exifEl = el('p', 'se-sdc-exif', inst);
  copyEl.append(monoEl, titleEl, capEl, exifEl);

  const navEl = el('div', 'se-sdc-nav', inst);
  const ticksWrap = el('div', 'se-sdc-ticks', inst, {
    role: 'group',
    'aria-label': tr('步进到指定展品', '步進到指定展品', 'Step to artwork', '指定の作品へ進む'),
  });
  const tickBtns = rawItems.map((it, idx) => {
    const b = el('button', idx === 0 ? 'se-sdc-tick is-active' : 'se-sdc-tick', inst, {
      type: 'button',
      'data-tick': String(idx),
      'aria-pressed': idx === 0 ? 'true' : 'false',
    });
    b.textContent = it.counter;
    ticksWrap.append(b);
    return b;
  });
  if (rawItems.length <= 1) ticksWrap.hidden = true;

  const actsEl = el('div', 'se-sdc-acts', inst);
  const corrBtn = el(
    'button',
    topology === 'corridor' ? 'se-sdc-pill is-active' : 'se-sdc-pill',
    inst,
    {
      type: 'button',
      'aria-pressed': String(topology === 'corridor'),
    },
  );
  corrBtn.textContent = tr('纵深长廊', '縱深長廊', 'Z-Corridor', '奥行き回廊');
  const rotBtn = el(
    'button',
    topology === 'rotunda' ? 'se-sdc-pill is-active' : 'se-sdc-pill',
    inst,
    {
      type: 'button',
      'aria-pressed': String(topology === 'rotunda'),
    },
  );
  rotBtn.textContent = tr('弧形环廊', '弧形環廊', 'Rotunda Ring', '円形ロトンダ');
  const prevBtn = el('button', 'se-sdc-pill', inst, {
    type: 'button',
    'aria-label': tr('上一幅', '上一幅', 'Previous', '前へ'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-sdc-pill', inst, {
    type: 'button',
    'aria-label': tr('下一幅', '下一幅', 'Next', '次へ'),
  });
  nextBtn.textContent = '→';
  const detailLink = el('a', 'se-sdc-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');

  actsEl.append(corrBtn, rotBtn);
  if (rawItems.length > 1) actsEl.append(prevBtn, nextBtn);
  actsEl.append(detailLink);

  if (!ticksWrap.hidden) navEl.append(ticksWrap);
  navEl.append(actsEl);
  foot.append(copyEl, navEl);

  hall.replaceWith(stage, foot);

  function syncMeta(idx) {
    const n = rawItems.length;
    const safe = ((idx % n) + n) % n;
    activeIdx = safe;
    const item = rawItems[safe];
    const topoLabel =
      topology === 'rotunda'
        ? tr('弧形环廊', '弧形環廊', 'ROTUNDA RING', '円形ロトンダ')
        : tr('纵深长廊', '縱深長廊', 'DEPTH CORRIDOR', '奥行き回廊');
    monoEl.textContent = `${item.counter} / ${String(n).padStart(2, '0')} · ${topoLabel}`;
    titleEl.textContent = item.title || item.caption || item.counter;

    capEl.textContent = item.caption || '';
    capEl.hidden = !showCaptions || !item.caption;

    exifEl.textContent = item.exifLine || '';
    exifEl.hidden = !showCaptions || !item.exifLine;

    if (item.href) {
      detailLink.href = item.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }

    tickBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === safe));
      b.classList.toggle('is-active', i === safe);
    });
  }

  function sizeCards() {
    const sw = Math.max(280, stage.clientWidth || 1200);
    const sh = Math.max(220, stage.clientHeight || 560);
    const maxW = sw < 680 ? sw * 0.68 : Math.min(sw * 0.42, 580);
    const maxH = sh * 0.78;
    cards.forEach((c) => {
      const r = Math.max(0.55, Math.min(2.4, c.item.ratio || 1.5));
      let w = maxW;
      let h = w / r;
      if (h > maxH) {
        h = maxH;
        w = h * r;
      }
      c.w = w;
      c.h = h;
      c.el.style.inlineSize = `${w.toFixed(1)}px`;
      c.el.style.blockSize = `${h.toFixed(1)}px`;
    });
  }

  function paintSpace() {
    const sw = Math.max(280, stage.clientWidth || 1200);
    const isRotunda = topology === 'rotunda';
    const n = cards.length || 1;
    const depthScale = depthSubtle ? 0.62 : 1;
    const useBlur = !depthSubtle && !reducedMotion;

    stage.style.perspectiveOrigin = `${(50 + curPtrX * 6.5).toFixed(2)}% ${(50 + curPtrY * 5).toFixed(2)}%`;

    cards.forEach((c, idx) => {
      let rel = (idx - camPos) % n;
      if (rel > n * 0.5) rel -= n;
      if (rel < -n * 0.5) rel += n;
      const absRel = Math.abs(rel);
      const sign = rel < 0 ? -1 : 1;

      let tx;
      let ty = 0;
      let tz;
      let ry;
      let opacity;
      let blurPx;
      const zOrder = 100 - Math.round(absRel * 14);

      if (isRotunda) {
        const stepRad = sw < 680 ? 0.62 : 0.44;
        const ang = rel * stepRad;
        const radius = sw < 680 ? 420 : Math.min(sw * 0.72, 980);
        tx = Math.sin(ang) * radius;
        tz = (Math.cos(ang) - 1) * radius * 0.72 * depthScale + 40;
        ry = ((-ang * 180) / Math.PI) * 0.78 * depthScale;
        opacity = Math.max(0, 1 - absRel * 0.24);
        blurPx = useBlur && absRel > 0.55 ? Math.min(2.4, (absRel - 0.55) * 1.0) : 0;
        if (absRel > 3.1) opacity = 0;
      } else {
        const wingStep1 = sw < 680 ? sw * 0.52 : Math.min(sw * 0.34, 460);
        const wingStepN = sw < 680 ? sw * 0.25 : Math.min(sw * 0.17, 230);
        const tSide = smooth01(absRel / 0.92);
        tx = sign * (tSide * wingStep1 + Math.max(0, absRel - 1) * wingStepN);
        tz = 65 - absRel * (sw < 680 ? 190 : 245) * depthScale;
        ty = Math.sin(absRel * 1.4) * (sw < 680 ? 8 : 16) * depthScale;
        ry = -sign * Math.min(38, tSide * 28 + Math.max(0, absRel - 1) * 5) * depthScale;
        opacity = Math.max(0, 1 - absRel * 0.21);
        blurPx = useBlur && absRel > 0.55 ? Math.min(2.2, (absRel - 0.55) * 0.85) : 0;
        if (absRel > 3.2) opacity = 0;
      }

      c.el.style.opacity = opacity.toFixed(3);
      c.el.style.zIndex = String(zOrder);
      c.el.style.pointerEvents = opacity < 0.12 ? 'none' : 'auto';
      c.el.style.filter = blurPx > 0.08 ? `blur(${blurPx.toFixed(2)}px)` : 'none';
      c.el.style.transform = `translate3d(${(tx - c.w * 0.5).toFixed(1)}px, ${(ty - c.h * 0.5).toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg)`;
    });
  }

  function requestTick() {
    if (signal?.aborted || rafId || !isVisible) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    if (signal?.aborted || !isVisible) return;
    const lerp = reducedMotion ? 1.0 : 0.15;
    let moving = false;

    const dp = targetPos - camPos;
    if (Math.abs(dp) > 0.001) {
      camPos += dp * lerp;
      moving = true;
    } else {
      camPos = targetPos;
    }

    const dx = (reducedMotion ? 0 : ptrX) - curPtrX;
    const dy = (reducedMotion ? 0 : ptrY) - curPtrY;
    if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
      curPtrX += dx * 0.12;
      curPtrY += dy * 0.12;
      moving = true;
    }

    const n = cards.length || 1;
    const near = ((Math.round(camPos) % n) + n) % n;
    if (near !== activeIdx) syncMeta(near);

    paintSpace();
    if (moving) requestTick();
  }

  function stepTo(idx) {
    const n = cards.length || 1;
    const safe = ((idx % n) + n) % n;
    let delta = (safe - camPos) % n;
    if (delta > n * 0.5) delta -= n;
    if (delta < -n * 0.5) delta += n;
    targetPos = camPos + delta;
    if (reducedMotion) {
      camPos = targetPos;
      syncMeta(safe);
      paintSpace();
      return;
    }
    syncMeta(safe);
    requestTick();
  }

  function setTopology(nextTopo) {
    topology = nextTopo === 'rotunda' ? 'rotunda' : 'corridor';
    stage.setAttribute('data-topology', topology);
    corrBtn.setAttribute('aria-pressed', String(topology === 'corridor'));
    corrBtn.classList.toggle('is-active', topology === 'corridor');
    rotBtn.setAttribute('aria-pressed', String(topology === 'rotunda'));
    rotBtn.classList.toggle('is-active', topology === 'rotunda');
    syncMeta(activeIdx);
    paintSpace();
  }

  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const itemBtn = e.target.closest('.se-sdc-item');
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        lastX: e.clientX,
        moved: false,
        clickedIdx: itemBtn ? Number(itemBtn.getAttribute('data-idx')) : -1,
      };
      stage.classList.add('is-dragging');
      try {
        stage.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    },
    { signal },
  );

  stage.addEventListener(
    'pointermove',
    (e) => {
      const rect = stage.getBoundingClientRect();
      if (!reducedMotion) {
        ptrX = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
        ptrY = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      }
      if (drag && e.pointerId === drag.id) {
        if (Math.abs(e.clientX - drag.startX) > 6) drag.moved = true;
        const dx = e.clientX - drag.lastX;
        drag.lastX = e.clientX;
        targetPos -= dx / 220;
        camPos = targetPos;
        paintSpace();
      } else if (!reducedMotion) {
        requestTick();
      }
    },
    { signal },
  );

  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const st = drag;
    drag = null;
    stage.classList.remove('is-dragging');
    if (!st.moved && st.clickedIdx >= 0) {
      if (st.clickedIdx === activeIdx && cards.length > 1) {
        stepTo(activeIdx + 1);
      } else {
        stepTo(st.clickedIdx);
      }
    } else {
      stepTo(Math.round(targetPos));
    }
  };

  stage.addEventListener('pointerup', endDrag, { signal });
  stage.addEventListener('pointercancel', endDrag, { signal });
  stage.addEventListener(
    'pointerleave',
    () => {
      ptrX = 0;
      ptrY = 0;
      if (!reducedMotion) requestTick();
    },
    { signal },
  );

  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        stepTo(Math.round(targetPos) + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        stepTo(Math.round(targetPos) - 1);
      }
    },
    { signal },
  );

  tickBtns.forEach((b) =>
    b.addEventListener(
      'click',
      (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-tick')) || 0;
        stepTo(idx);
      },
      { signal },
    ),
  );
  prevBtn.addEventListener('click', () => stepTo(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => stepTo(activeIdx + 1), { signal });
  corrBtn.addEventListener('click', () => setTopology('corridor'), { signal });
  rotBtn.addEventListener('click', () => setTopology('rotunda'), { signal });

  const ro = new ResizeObserver(() => {
    sizeCards();
    paintSpace();
  });
  ro.observe(stage);

  const io = new IntersectionObserver(
    (entries) => {
      isVisible = Boolean(entries[0]?.isIntersecting ?? true);
      if (isVisible && Math.abs(targetPos - camPos) > 0.001) requestTick();
    },
    { threshold: 0.01 },
  );
  io.observe(stage);

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      foot.remove();
      stage.replaceWith(hall);
    },
    { once: true },
  );

  sizeCards();
  syncMeta(0);
  paintSpace();
}
