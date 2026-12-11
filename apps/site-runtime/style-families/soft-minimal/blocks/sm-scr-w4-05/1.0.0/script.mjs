function pickLoc4(doc, zh, tw, en, ja) {
  const lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  if (
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo')
  ) {
    return tw;
  }
  if (lang.startsWith('ja')) return ja;
  if (lang.startsWith('en')) return en;
  return zh;
}

export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.sm-scr-w4-05') || root;
  const doc = root.ownerDocument;
  const view = doc.defaultView;
  const inst =
    host.getAttribute('data-psb-root') ||
    host.getAttribute('data-psb-instance') ||
    root.getAttribute('data-psb-root') ||
    '';
  const acts = Array.from(host.querySelectorAll('.sm-ssw45-act'));
  if (!acts.length) return () => {};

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
  const totalStr = String(acts.length).padStart(2, '0');

  const actsWrap = host.querySelector('.sm-ssw45-acts') || host;
  const hud = tagInst(doc.createElement('div'));
  hud.className = 'sm-ssw45-hud';

  const meta = tagInst(doc.createElement('div'));
  meta.className = 'sm-ssw45-hud-meta';
  const countEl = tagInst(doc.createElement('span'));
  countEl.className = 'sm-ssw45-hud-count';
  const titleEl = tagInst(doc.createElement('span'));
  titleEl.className = 'sm-ssw45-hud-title';
  meta.append(countEl, titleEl);

  const controls = tagInst(doc.createElement('div'));
  controls.className = 'sm-ssw45-hud-controls';
  controls.setAttribute('role', 'navigation');
  controls.setAttribute(
    'aria-label',
    pickLoc4(doc, '揭幕序列', '揭幕序列', 'Unveil sequence', '展開シークエンス'),
  );

  const prevBtn = tagInst(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-ssw45-btn';
  prevBtn.setAttribute('aria-label', pickLoc4(doc, '上一幕', '上一幕', 'Previous act', '前の幕'));
  prevBtn.textContent = pickLoc4(doc, '上一张', '上一張', 'Prev', '前へ');

  const nextBtn = tagInst(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-ssw45-btn';
  nextBtn.setAttribute('aria-label', pickLoc4(doc, '下一幕', '下一幕', 'Next act', '次の幕'));
  nextBtn.textContent = pickLoc4(doc, '下一张', '下一張', 'Next', '次へ');

  const stepBtns = acts.map((act, idx) => {
    const btn = tagInst(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-ssw45-btn';
    btn.textContent = pad2(idx);
    const label = act.querySelector('.sm-ssw45-title')?.textContent?.trim();
    btn.setAttribute(
      'aria-label',
      label
        ? pickLoc4(
            doc,
            `第 ${idx + 1} 幕: ${label}`,
            `第 ${idx + 1} 幕: ${label}`,
            `Act ${idx + 1}: ${label}`,
            `第 ${idx + 1} 幕: ${label}`,
          )
        : pickLoc4(
            doc,
            `第 ${idx + 1} 幕`,
            `第 ${idx + 1} 幕`,
            `Act ${idx + 1}`,
            `第 ${idx + 1} 幕`,
          ),
    );
    return btn;
  });

  controls.append(prevBtn, ...stepBtns, nextBtn);

  const track = tagInst(doc.createElement('div'));
  track.className = 'sm-ssw45-track';
  const fill = tagInst(doc.createElement('div'));
  fill.className = 'sm-ssw45-fill';
  track.append(fill);

  hud.append(meta, controls, track);
  actsWrap.parentNode.insertBefore(hud, actsWrap);

  // Lightbox dialog
  const dialog = tagInst(doc.createElement('dialog'));
  dialog.className = 'sm-ssw45-lightbox';
  dialog.setAttribute(
    'aria-label',
    pickLoc4(doc, '大图检视', '大圖檢視', 'Enlarged frame view', '拡大プレビュー'),
  );

  const lbShell = tagInst(doc.createElement('div'));
  lbShell.className = 'sm-ssw45-lb-shell';
  const lbBar = tagInst(doc.createElement('div'));
  lbBar.className = 'sm-ssw45-lb-bar';
  const lbCount = tagInst(doc.createElement('span'));
  lbCount.className = 'sm-ssw45-hud-count';
  const lbNav = tagInst(doc.createElement('div'));
  lbNav.className = 'sm-ssw45-lb-nav';
  const lbPrev = tagInst(doc.createElement('button'));
  lbPrev.type = 'button';
  lbPrev.className = 'sm-ssw45-btn';
  lbPrev.setAttribute(
    'aria-label',
    pickLoc4(doc, '上一张', '上一張', 'Previous image', '前の画像へ'),
  );
  lbPrev.textContent = pickLoc4(doc, '上一张', '上一張', 'Prev', '前へ');
  const lbNext = tagInst(doc.createElement('button'));
  lbNext.type = 'button';
  lbNext.className = 'sm-ssw45-btn';
  lbNext.setAttribute('aria-label', pickLoc4(doc, '下一张', '下一張', 'Next image', '次の画像へ'));
  lbNext.textContent = pickLoc4(doc, '下一张', '下一張', 'Next', '次へ');
  const lbClose = tagInst(doc.createElement('button'));
  lbClose.type = 'button';
  lbClose.className = 'sm-ssw45-btn';
  lbClose.setAttribute(
    'aria-label',
    pickLoc4(doc, '关闭灯箱', '關閉燈箱', 'Close lightbox', '拡大表示を閉じる'),
  );
  lbClose.textContent = pickLoc4(doc, '关闭', '關閉', 'Close', '閉じる');
  lbNav.append(lbPrev, lbNext, lbClose);
  lbBar.append(lbCount, lbNav);

  const lbFig = tagInst(doc.createElement('figure'));
  lbFig.className = 'sm-ssw45-lb-figure';
  const lbImg = tagInst(doc.createElement('img'));
  lbImg.className = 'sm-ssw45-lb-img';
  const lbCap = tagInst(doc.createElement('figcaption'));
  lbCap.className = 'sm-ssw45-lb-cap';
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

  const getActData = (idx) => {
    const act = acts[idx];
    const img = act.querySelector('img');
    const title = act.querySelector('.sm-ssw45-title')?.textContent?.trim() || '';
    const cap = act.querySelector('.sm-ssw45-cap')?.textContent?.trim() || '';
    const exif = act.querySelector('.sm-ssw45-exif')?.textContent?.trim() || '';
    return { act, img, title, cap, exif };
  };

  const setActive = (idx, syncProg = true) => {
    const next = Math.max(0, Math.min(acts.length - 1, idx));
    activeIdx = next;
    acts.forEach((act, i) => {
      act.classList.toggle('is-active', i === next);
    });
    stepBtns.forEach((btn, i) => {
      const current = i === next;
      btn.classList.toggle('is-active', current);
      if (current) btn.setAttribute('aria-current', 'step');
      else btn.removeAttribute('aria-current');
    });
    prevBtn.disabled = next === 0;
    nextBtn.disabled = next === acts.length - 1;
    const { title } = getActData(next);
    countEl.textContent = `${pad2(next)} / ${totalStr}`;
    titleEl.textContent =
      title ||
      pickLoc4(
        doc,
        `第 ${next + 1} 幕`,
        `第 ${next + 1} 幕`,
        `Act ${next + 1}`,
        `第 ${next + 1} 幕`,
      );
    if (syncProg) {
      const ratio = acts.length > 1 ? (next + 1) / acts.length : 1;
      setVar(host, 'prog', ratio.toFixed(4));
    }
  };

  const jumpTo = (idx) => {
    const target = Math.max(0, Math.min(acts.length - 1, idx));
    setActive(target, true);
    acts[target].scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'center',
    });
  };

  const renderLightbox = (idx) => {
    const target = ((idx % acts.length) + acts.length) % acts.length;
    lbIdx = target;
    const { img, title, cap, exif } = getActData(target);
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

  acts.forEach((act, idx) => {
    const img = act.querySelector('img');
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
      if (e.target && e.target.closest('.sm-ssw45-hud-controls')) {
        e.preventDefault();
        jumpTo(activeIdx - 1);
      }
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      if (e.target && e.target.closest('.sm-ssw45-hud-controls')) {
        e.preventDefault();
        jumpTo(activeIdx + 1);
      }
    }
  });

  let io = null;
  if (view && 'IntersectionObserver' in view) {
    io = new view.IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = acts.indexOf(entry.target);
          if (idx !== -1 && entry.intersectionRatio >= bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestIdx = idx;
          }
        }
        if (bestIdx !== -1) setActive(bestIdx, reducedMotion);
      },
      { threshold: [0.25, 0.55, 0.8] },
    );
    acts.forEach((act) => io.observe(act));
  }

  const updateScrollProg = () => {
    rafId = 0;
    const rect = host.getBoundingClientRect();
    const vh = view?.innerHeight || 800;
    const total = Math.max(1, rect.height - vh * 0.45);
    const passed = Math.max(0, Math.min(total, vh * 0.35 - rect.top));
    const ratio = Math.max(1 / acts.length, Math.min(1, passed / total));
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
    acts.forEach((act) => act.classList.remove('is-active'));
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
