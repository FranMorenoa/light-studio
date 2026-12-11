export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.sm-scr-w4-04') || root;
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const inst =
    host.getAttribute('data-psb-root') ||
    host.getAttribute('data-psb-instance') ||
    root.getAttribute('data-psb-root') ||
    '';
  const layers = Array.from(host.querySelectorAll('.sm-ssw44-layer'));
  if (!layers.length) return () => {};

  const tagInst = (el) => {
    if (inst) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const setVar = (el, name, val) => {
    el.style.setProperty(`--${name}`, val);
    if (inst) el.style.setProperty(`--${inst}-${name}`, val);
  };

  host.classList.add('is-enhanced');
  if (reducedMotion) host.classList.add('is-reduced-motion');

  const pad2 = (n) => String(n + 1).padStart(2, '0');
  const totalStr = String(layers.length).padStart(2, '0');

  const stack = host.querySelector('.sm-ssw44-stack') || host;
  const hud = tagInst(doc.createElement('div'));
  hud.className = 'sm-ssw44-hud';

  const meta = tagInst(doc.createElement('div'));
  meta.className = 'sm-ssw44-hud-meta';
  const countEl = tagInst(doc.createElement('span'));
  countEl.className = 'sm-ssw44-hud-count';
  const titleEl = tagInst(doc.createElement('span'));
  titleEl.className = 'sm-ssw44-hud-title';
  meta.append(countEl, titleEl);

  const controls = tagInst(doc.createElement('div'));
  controls.className = 'sm-ssw44-hud-controls';
  controls.setAttribute('role', 'navigation');
  controls.setAttribute('aria-label', 'Chapter steps');

  const prevBtn = tagInst(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-ssw44-btn';
  prevBtn.setAttribute('aria-label', 'Previous layer');
  prevBtn.textContent = 'Prev';

  const nextBtn = tagInst(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-ssw44-btn';
  nextBtn.setAttribute('aria-label', 'Next layer');
  nextBtn.textContent = 'Next';

  const stepBtns = layers.map((layer, idx) => {
    const btn = tagInst(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-ssw44-btn';
    btn.textContent = pad2(idx);
    const label = layer.querySelector('.sm-ssw44-title')?.textContent?.trim();
    btn.setAttribute('aria-label', label ? `Layer ${idx + 1}: ${label}` : `Layer ${idx + 1}`);
    return btn;
  });

  controls.append(prevBtn, ...stepBtns, nextBtn);

  const track = tagInst(doc.createElement('div'));
  track.className = 'sm-ssw44-track';
  const fill = tagInst(doc.createElement('div'));
  fill.className = 'sm-ssw44-fill';
  track.append(fill);

  hud.append(meta, controls, track);
  stack.parentNode.insertBefore(hud, stack);

  // Lightbox dialog
  const dialog = tagInst(doc.createElement('dialog'));
  dialog.className = 'sm-ssw44-lightbox';
  dialog.setAttribute('aria-label', 'Enlarged frame view');

  const lbShell = tagInst(doc.createElement('div'));
  lbShell.className = 'sm-ssw44-lb-shell';
  const lbBar = tagInst(doc.createElement('div'));
  lbBar.className = 'sm-ssw44-lb-bar';
  const lbCount = tagInst(doc.createElement('span'));
  lbCount.className = 'sm-ssw44-hud-count';
  const lbNav = tagInst(doc.createElement('div'));
  lbNav.className = 'sm-ssw44-lb-nav';
  const lbPrev = tagInst(doc.createElement('button'));
  lbPrev.type = 'button';
  lbPrev.className = 'sm-ssw44-btn';
  lbPrev.setAttribute('aria-label', 'Previous image');
  lbPrev.textContent = 'Prev';
  const lbNext = tagInst(doc.createElement('button'));
  lbNext.type = 'button';
  lbNext.className = 'sm-ssw44-btn';
  lbNext.setAttribute('aria-label', 'Next image');
  lbNext.textContent = 'Next';
  const lbClose = tagInst(doc.createElement('button'));
  lbClose.type = 'button';
  lbClose.className = 'sm-ssw44-btn';
  lbClose.setAttribute('aria-label', 'Close lightbox');
  lbClose.textContent = 'Close';
  lbNav.append(lbPrev, lbNext, lbClose);
  lbBar.append(lbCount, lbNav);

  const lbFig = tagInst(doc.createElement('figure'));
  lbFig.className = 'sm-ssw44-lb-figure';
  const lbImg = tagInst(doc.createElement('img'));
  lbImg.className = 'sm-ssw44-lb-img';
  const lbCap = tagInst(doc.createElement('figcaption'));
  lbCap.className = 'sm-ssw44-lb-cap';
  lbFig.append(lbImg, lbCap);
  lbShell.append(lbBar, lbFig);
  dialog.append(lbShell);
  host.append(dialog);

  let activeIdx = 0;
  let lbIdx = 0;
  let rafId = 0;
  let cleaned = false;
  const cleanups = [];

  const on = (el, evt, fn, opts) => {
    el.addEventListener(evt, fn, opts);
    cleanups.push(() => el.removeEventListener(evt, fn, opts));
  };

  const getLayerData = (idx) => {
    const layer = layers[idx];
    const img = layer.querySelector('img');
    const title = layer.querySelector('.sm-ssw44-title')?.textContent?.trim() || '';
    const cap = layer.querySelector('.sm-ssw44-cap')?.textContent?.trim() || '';
    const exif = layer.querySelector('.sm-ssw44-exif')?.textContent?.trim() || '';
    return { layer, img, title, cap, exif };
  };

  const setActive = (idx, syncProg = true) => {
    const next = Math.max(0, Math.min(layers.length - 1, idx));
    activeIdx = next;
    layers.forEach((layer, i) => {
      layer.classList.toggle('is-active', i === next);
    });
    stepBtns.forEach((btn, i) => {
      const current = i === next;
      btn.classList.toggle('is-active', current);
      if (current) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
    prevBtn.disabled = next === 0;
    nextBtn.disabled = next === layers.length - 1;
    const { title } = getLayerData(next);
    countEl.textContent = `${pad2(next)} / ${totalStr}`;
    titleEl.textContent = title || `Layer ${next + 1}`;
    if (syncProg) {
      const ratio = layers.length > 1 ? (next + 1) / layers.length : 1;
      setVar(host, 'prog', ratio.toFixed(4));
    }
  };

  const jumpTo = (idx) => {
    const target = Math.max(0, Math.min(layers.length - 1, idx));
    setActive(target, true);
    layers[target].scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  };

  const renderLightbox = (idx) => {
    const target = ((idx % layers.length) + layers.length) % layers.length;
    lbIdx = target;
    const { img, title, cap, exif } = getLayerData(target);
    if (img) {
      lbImg.src = img.currentSrc || img.getAttribute('src') || '';
      lbImg.alt = img.alt || title || '';
    }
    lbCount.textContent = `${pad2(target)} / ${totalStr}`;
    lbCap.textContent = [title, cap, exif].filter(Boolean).join(' — ');
  };

  const openLightbox = (idx) => {
    renderLightbox(idx);
    if (!dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal();
    }
  };

  on(prevBtn, 'click', () => jumpTo(activeIdx - 1));
  on(nextBtn, 'click', () => jumpTo(activeIdx + 1));
  stepBtns.forEach((btn, idx) => on(btn, 'click', () => jumpTo(idx)));

  layers.forEach((layer, idx) => {
    const img = layer.querySelector('img');
    if (img) {
      on(img, 'click', () => openLightbox(idx));
    }
  });

  on(lbPrev, 'click', () => renderLightbox(lbIdx - 1));
  on(lbNext, 'click', () => renderLightbox(lbIdx + 1));
  on(lbClose, 'click', () => {
    if (dialog.open) dialog.close();
  });
  on(dialog, 'click', (e) => {
    if (e.target === dialog && dialog.open) dialog.close();
  });
  on(dialog, 'keydown', (e) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      renderLightbox(lbIdx - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      renderLightbox(lbIdx + 1);
    }
  });

  on(host, 'keydown', (e) => {
    if (dialog.open) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      if (e.target && e.target.closest('.sm-ssw44-hud-controls')) {
        e.preventDefault();
        jumpTo(activeIdx - 1);
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      if (e.target && e.target.closest('.sm-ssw44-hud-controls')) {
        e.preventDefault();
        jumpTo(activeIdx + 1);
      }
    }
  });

  let io = null;
  if ('IntersectionObserver' in doc.defaultView) {
    io = new doc.defaultView.IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = layers.indexOf(entry.target);
          if (idx !== -1 && entry.intersectionRatio >= bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestIdx = idx;
          }
        }
        if (bestIdx !== -1) setActive(bestIdx, reducedMotion);
      },
      { threshold: [0.25, 0.55, 0.8] },
    );
    layers.forEach((layer) => io.observe(layer));
  }

  const updateScrollProg = () => {
    rafId = 0;
    const rect = host.getBoundingClientRect();
    const vh = view?.innerHeight || 800;
    const total = Math.max(1, rect.height - vh * 0.45);
    const passed = Math.max(0, Math.min(total, vh * 0.35 - rect.top));
    const ratio = Math.max(1 / layers.length, Math.min(1, passed / total));
    setVar(host, 'prog', ratio.toFixed(4));
  };

  if (!reducedMotion && view) {
    const scheduleProg = () => {
      if (!rafId) rafId = view.requestAnimationFrame(updateScrollProg);
    };
    on(view, 'scroll', scheduleProg, { passive: true });
    on(view, 'resize', scheduleProg, { passive: true });
  }

  setActive(0, true);

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (rafId && view) view.cancelAnimationFrame(rafId);
    if (io) io.disconnect();
    cleanups.forEach((fn) => fn());
    if (dialog.open) dialog.close();
    dialog.remove();
    hud.remove();
    layers.forEach((layer) => layer.classList.remove('is-active'));
    host.classList.remove('is-enhanced', 'is-reduced-motion');
    host.style.removeProperty('--prog');
    if (inst) host.style.removeProperty(`--${inst}-prog`);
  };

  if (signal) {
    if (signal.aborted) cleanup();
    else on(signal, 'abort', cleanup, { once: true });
  }

  return cleanup;
}
