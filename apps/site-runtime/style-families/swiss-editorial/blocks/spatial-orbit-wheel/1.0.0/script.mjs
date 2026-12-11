export function init({ root, params, signal, reducedMotion }) {
  const rootEl = root.querySelector('.se-sow');
  const wrapEl = root.querySelector('[data-sow-wrap]');
  const dialEl = root.querySelector('[data-sow-dial]');
  const svgEl = root.querySelector('[data-sow-svg]');
  const itemEls = Array.from(root.querySelectorAll('[data-sow-item]'));
  const numEl = root.querySelector('[data-sow-num]');
  const degEl = root.querySelector('[data-sow-deg]');
  const titleEl = root.querySelector('[data-sow-title]');
  const capEl = root.querySelector('[data-sow-cap]');
  const exifEl = root.querySelector('[data-sow-exif]');
  const stepBtns = Array.from(root.querySelectorAll('[data-sow-step]'));
  if (!rootEl || !wrapEl || !dialEl || itemEls.length === 0) return;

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
  const dialAxis = params?.dialAxis || rootEl.getAttribute('data-psb-param-dialaxis') || 'vertical';
  const arcSweep = params?.arcSweep || rootEl.getAttribute('data-psb-param-arcsweep') || 'wide';
  const showCaptions =
    params?.showCaptions !== undefined
      ? Boolean(params.showCaptions)
      : rootEl.getAttribute('data-psb-param-showcaptions') !== 'false';

  wrapEl.setAttribute('data-axis', dialAxis === 'horizontal' ? 'horizontal' : 'vertical');
  if (stepBtns[0])
    stepBtns[0].setAttribute(
      'aria-label',
      tr('上一幅作品', '上一幅作品', 'Previous plate', '前の作品'),
    );
  if (stepBtns[1])
    stepBtns[1].setAttribute(
      'aria-label',
      tr('下一幅作品', '下一幅作品', 'Next plate', '次の作品'),
    );

  const n = itemEls.length;
  const pad2 = (v) => String(v).padStart(2, '0');
  const nodes = itemEls.map((el, idx) => {
    const img = el.querySelector('img');
    const wAttr = Number(img?.getAttribute('width') || 0);
    const hAttr = Number(img?.getAttribute('height') || 0);
    const ratio = wAttr > 0 && hAttr > 0 ? wAttr / hAttr : 1.5;
    return {
      idx,
      el,
      ratio: Math.max(0.62, Math.min(2.35, ratio)),
      caption: el.querySelector('.se-sow-item-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.se-sow-item-exif')?.textContent?.trim() || '',
      w: 360,
      h: 240,
    };
  });

  let activeIdx = 0;
  let curPos = 0;
  let tgtPos = 0;
  let drag = null;
  let suppressNextClick = false;
  let rafId = 0;
  let disposed = false;

  const isHorizontalMode = () => dialAxis === 'horizontal' || (window.innerWidth || 1200) <= 860;

  function syncMeta(idx) {
    const safe = ((idx % n) + n) % n;
    activeIdx = safe;
    const nd = nodes[safe];
    const deg = Math.round((safe / n) * 360);
    if (numEl) numEl.textContent = pad2(safe + 1);
    if (degEl) degEl.textContent = `/ ${pad2(n)} · ${String(deg).padStart(3, '0')}°`;
    if (titleEl) {
      titleEl.textContent = '';
      titleEl.hidden = true;
    }
    if (capEl) {
      capEl.textContent = nd.caption;
      capEl.hidden = !showCaptions || nd.caption === '';
    }
    if (exifEl) {
      exifEl.textContent = nd.exif;
      exifEl.hidden = !showCaptions || nd.exif === '';
    }
    nodes.forEach((item, i) => {
      item.el.setAttribute('aria-pressed', String(i === safe));
    });
    stepBtns.forEach((b) => {
      b.hidden = n <= 1;
    });
  }

  function sizeNodes() {
    const dw = Math.max(260, dialEl.clientWidth || 760);
    const dh = Math.max(240, dialEl.clientHeight || 600);
    const horiz = isHorizontalMode();
    const maxW = horiz ? Math.min(dw * 0.56, 460) : Math.min(dw * 0.58, 500);
    const maxH = horiz ? dh * 0.72 : dh * 0.56;
    nodes.forEach((nd) => {
      let w = maxW;
      let h = w / nd.ratio;
      if (h > maxH) {
        h = maxH;
        w = h * nd.ratio;
      }
      nd.w = w;
      nd.h = h;
      nd.el.style.inlineSize = `${w.toFixed(1)}px`;
      nd.el.style.blockSize = `${h.toFixed(1)}px`;
    });
  }

  function paintArcGuide(cx, cy, r) {
    if (!svgEl || !svgEl.namespaceURI) return;
    const circle = document.createElementNS(svgEl.namespaceURI, 'circle');
    if (inst) circle.setAttribute('data-psb-instance', inst);
    circle.setAttribute('cx', cx.toFixed(1));
    circle.setAttribute('cy', cy.toFixed(1));
    circle.setAttribute('r', r.toFixed(1));
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', 'currentColor');
    circle.setAttribute('stroke-opacity', '0.14');
    circle.setAttribute('stroke-width', '1');
    svgEl.replaceChildren(circle);
  }

  function paintDial() {
    const dw = Math.max(260, dialEl.clientWidth || 760);
    const dh = Math.max(240, dialEl.clientHeight || 600);
    const horiz = isHorizontalMode();
    const tight = arcSweep === 'tight';

    if (horiz) {
      const r = dw < 560 ? Math.max(420, dw * 1.1) : Math.max(680, dw * 0.85);
      paintArcGuide(dw * 0.5, dh * 0.52 + r, r);
    } else {
      const r = Math.max(820, dh * (tight ? 1.85 : 1.45));
      paintArcGuide(dw * 0.44 + r, dh * 0.5, r);
    }

    nodes.forEach((nd, idx) => {
      let rel = (idx - curPos) % n;
      if (rel > n * 0.5) rel -= n;
      if (rel < -n * 0.5) rel += n;
      const absRel = Math.abs(rel);

      let x;
      let y;
      let rotDeg;
      const scale = Math.max(0.64, 1 - absRel * 0.16);
      let opacity = Math.max(0, 1 - absRel * 0.3);
      if (absRel > 2.45) opacity = 0;

      if (horiz) {
        const r = dw < 560 ? Math.max(420, dw * 1.1) : Math.max(680, dw * 0.85);
        const stepRad = dw < 560 ? (tight ? 0.22 : 0.28) : tight ? 0.3 : 0.4;
        const ang = rel * stepRad;
        x = dw * 0.5 + Math.sin(ang) * r;
        y = dh * 0.52 + (1 - Math.cos(ang)) * r;
        rotDeg = ((ang * 180) / Math.PI) * (tight ? 0.5 : 0.72);
      } else {
        const r = Math.max(820, dh * (tight ? 1.85 : 1.45));
        const stepRad = tight ? 0.19 : 0.25;
        const ang = rel * stepRad;
        x = dw * 0.44 + (1 - Math.cos(ang)) * r;
        y = dh * 0.5 + Math.sin(ang) * r;
        rotDeg = ((-ang * 180) / Math.PI) * (tight ? 0.48 : 0.65);
      }

      nd.el.style.opacity = opacity.toFixed(3);
      nd.el.style.zIndex = String(100 - Math.round(absRel * 15));
      nd.el.style.pointerEvents = opacity < 0.1 ? 'none' : 'auto';
      nd.el.style.transform = `translate3d(${(x - nd.w * 0.5).toFixed(1)}px, ${(y - nd.h * 0.5).toFixed(1)}px, 0) rotate(${rotDeg.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    });
  }

  function tick() {
    rafId = 0;
    if (disposed) return;
    const lerp = reducedMotion ? 1 : 0.14;
    const dp = tgtPos - curPos;
    if (Math.abs(dp) > 0.001) {
      curPos += dp * lerp;
      const near = ((Math.round(curPos) % n) + n) % n;
      if (near !== activeIdx) syncMeta(near);
      paintDial();
      if (!reducedMotion) requestTick();
      else {
        curPos = tgtPos;
        paintDial();
      }
    } else {
      curPos = tgtPos;
      paintDial();
    }
  }

  function requestTick() {
    if (disposed) return;
    if (reducedMotion) {
      curPos = tgtPos;
      const near = ((Math.round(curPos) % n) + n) % n;
      syncMeta(near);
      paintDial();
      return;
    }
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  function stepTo(idx) {
    if (n <= 1) {
      syncMeta(0);
      return;
    }
    const safe = ((idx % n) + n) % n;
    let delta = (safe - curPos) % n;
    if (delta > n * 0.5) delta -= n;
    if (delta < -n * 0.5) delta += n;
    tgtPos = curPos + delta;
    syncMeta(safe);
    requestTick();
  }

  dialEl.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (n <= 1) return;
      suppressNextClick = false;
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
      };
    },
    { signal },
  );

  dialEl.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const horiz = isHorizontalMode();
      const dist = horiz ? Math.abs(e.clientX - drag.startX) : Math.abs(e.clientY - drag.startY);
      if (dist > 6 && !drag.moved) {
        drag.moved = true;
        suppressNextClick = true;
        dialEl.classList.add('is-dragging');
        try {
          dialEl.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
      }
      if (!drag.moved) return;
      const delta = horiz ? e.clientX - drag.lastX : e.clientY - drag.lastY;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      tgtPos -= delta / 230;
      curPos = tgtPos;
      const near = ((Math.round(curPos) % n) + n) % n;
      if (near !== activeIdx) syncMeta(near);
      paintDial();
    },
    { signal },
  );

  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const wasMoved = drag.moved;
    drag = null;
    dialEl.classList.remove('is-dragging');
    if (wasMoved) {
      stepTo(Math.round(tgtPos));
    }
  };
  dialEl.addEventListener('pointerup', endDrag, { signal });
  dialEl.addEventListener('pointercancel', endDrag, { signal });

  dialEl.addEventListener(
    'click',
    (e) => {
      if (suppressNextClick) {
        suppressNextClick = false;
        return;
      }
      const itemBtn = e.target.closest('[data-sow-item]');
      if (!itemBtn) return;
      const idx = itemEls.indexOf(itemBtn);
      if (idx >= 0) stepTo(idx);
    },
    { signal },
  );

  dialEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        stepTo(activeIdx + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        stepTo(activeIdx - 1);
      }
    },
    { signal },
  );

  let lastWheelTs = 0;
  dialEl.addEventListener(
    'wheel',
    (e) => {
      if (n <= 1) return;
      const dy = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(dy) < 4) return;
      const dir = dy > 0 ? 1 : -1;
      if ((activeIdx === 0 && dir < 0) || (activeIdx === n - 1 && dir > 0)) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastWheelTs < 240) return;
      lastWheelTs = now;
      stepTo(activeIdx + dir);
    },
    { passive: false, signal },
  );

  stepBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const dir = Number(btn.getAttribute('data-sow-step')) || 1;
        stepTo(activeIdx + dir);
      },
      { signal },
    );
  });

  const ro = new ResizeObserver(() => {
    sizeNodes();
    paintDial();
  });
  ro.observe(dialEl);

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
    { once: true },
  );

  sizeNodes();
  syncMeta(0);
  paintDial();
}
