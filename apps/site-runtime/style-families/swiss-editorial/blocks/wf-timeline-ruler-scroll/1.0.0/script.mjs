export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-wf-timeline-ruler-scroll');
  const track = root.querySelector('.se-wtrs-track');
  if (!host || !track) return;

  const cards = Array.from(track.querySelectorAll('.se-wtrs-card'));
  if (!cards.length) return;

  const doc = root.ownerDocument;
  const win = doc?.defaultView;
  if (!win) return;

  const loc = (() => {
    const docLang = (doc?.documentElement?.lang || '').toLowerCase();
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
  const inst =
    host.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    (root.id.startsWith('block-') ? root.id.slice(6) : '');

  const mk = (tag, cls, text) => {
    const el =
      tag === 'button'
        ? doc.createElement('button')
        : tag === 'span'
          ? doc.createElement('span')
          : tag === 'input'
            ? doc.createElement('input')
            : tag === 'strong'
              ? doc.createElement('strong')
              : tag === 'code'
                ? doc.createElement('code')
                : doc.createElement('div');
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    if (inst) el.dataset.psbInstance = inst;
    return el;
  };

  const pad2 = (n) => String(n).padStart(2, '0');
  const total = cards.length;

  const metaForCard = (idx) => {
    const card = cards[idx];
    const counter = card?.querySelector('.se-counter')?.textContent?.trim() || pad2(idx + 1);
    const title = card?.querySelector('.se-caption')?.textContent?.trim() || '';
    const exif = card?.querySelector('.se-exif')?.textContent?.trim() || '';
    return {
      idxText: `${counter} / ${pad2(total)}`,
      title,
      exif,
    };
  };

  const anchorIndices = [];
  const desiredCount = Math.min(6, total);
  if (desiredCount === 1) {
    anchorIndices.push(0);
  } else {
    for (let i = 0; i < desiredCount; i += 1) {
      const idx = Math.round((i * (total - 1)) / (desiredCount - 1));
      if (!anchorIndices.includes(idx)) anchorIndices.push(idx);
    }
  }

  const head = mk('div', 'se-wtrs-head');
  const ruler = mk('div', 'se-wtrs-ruler-bar');
  ruler.setAttribute('role', 'navigation');
  ruler.setAttribute(
    'aria-label',
    tr('帧序进度标尺', '幀序進度標尺', 'Frame sequence ruler', 'フレーム進行目盛'),
  );

  const anchorsRow = mk('div', 'se-wtrs-anchors');
  const anchorBtns = anchorIndices.map((idx, pos) => {
    const btn = mk('button', `se-wtrs-anchor${pos === 0 ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.dataset.wtrsAnchor = String(idx);
    btn.setAttribute('aria-pressed', pos === 0 ? 'true' : 'false');
    const tick = mk('span', 'se-wtrs-tick');
    tick.setAttribute('aria-hidden', 'true');
    const num = mk('span', 'se-wtrs-num', pad2(idx + 1));
    btn.append(tick, num);
    anchorsRow.append(btn);
    return btn;
  });

  const scrubRow = mk('div', 'se-wtrs-scrub-row');
  const scrubber = mk('input', 'se-wtrs-scrubber');
  scrubber.type = 'range';
  scrubber.min = '0';
  scrubber.max = '1000';
  scrubber.value = '0';
  scrubber.setAttribute(
    'aria-label',
    tr('卷轴进度滑杆', '捲軸進度滑桿', 'Reel position scrubber', 'リール位置スライダー'),
  );
  scrubRow.append(scrubber);
  ruler.append(anchorsRow, scrubRow);

  const firstMeta = metaForCard(0);
  const telemetry = mk('div', 'se-wtrs-telemetry');
  const telIdx = mk('span', 'se-wtrs-tel-idx', firstMeta.idxText);
  const telTitle = mk('span', 'se-wtrs-tel-title', firstMeta.title);
  const telExif = mk('span', 'se-wtrs-tel-exif', firstMeta.exif);
  telemetry.append(telIdx, telTitle, telExif);

  head.append(ruler, telemetry);
  host.insertBefore(head, track);
  track.setAttribute('tabindex', '0');
  host.dataset.wtrsEnhanced = 'true';

  let rafId = 0;
  let isScrubbing = false;
  let disposed = false;

  const syncUi = () => {
    rafId = 0;
    if (disposed || signal?.aborted) return;
    const maxSl = Math.max(0, track.scrollWidth - track.clientWidth);
    const ratio = maxSl > 0 ? Math.max(0, Math.min(1, track.scrollLeft / maxSl)) : 0;

    if (!isScrubbing) {
      scrubber.value = String(Math.round(ratio * 1000));
    }

    const vpRect = track.getBoundingClientRect();
    const vpCenter = vpRect.left + vpRect.width / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < cards.length; i += 1) {
      const r = cards[i].getBoundingClientRect();
      const dist = Math.abs(r.left + r.width / 2 - vpCenter);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }

    for (let i = 0; i < cards.length; i += 1) {
      cards[i].classList.toggle('is-focused', i === bestIdx);
    }

    const meta = metaForCard(bestIdx);
    telIdx.textContent = meta.idxText;
    telTitle.textContent = meta.title;
    telExif.textContent = meta.exif;

    let nearestAnchor = anchorIndices[0] ?? 0;
    let anchorDist = Infinity;
    for (let i = 0; i < anchorIndices.length; i += 1) {
      const d = Math.abs(anchorIndices[i] - bestIdx);
      if (d < anchorDist) {
        anchorDist = d;
        nearestAnchor = anchorIndices[i];
      }
    }

    for (let i = 0; i < anchorBtns.length; i += 1) {
      const active = Number(anchorBtns[i].dataset.wtrsAnchor) === nearestAnchor;
      anchorBtns[i].classList.toggle('is-active', active);
      anchorBtns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };

  const scheduleSync = () => {
    if (rafId || disposed || signal?.aborted) return;
    rafId = win.requestAnimationFrame(syncUi);
  };

  for (let i = 0; i < anchorBtns.length; i += 1) {
    anchorBtns[i].addEventListener(
      'click',
      (e) => {
        const idx = Number(e.currentTarget.dataset.wtrsAnchor);
        const card = cards[idx];
        if (!card) return;
        const left = Math.max(0, card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2);
        track.scrollTo({
          left,
          behavior: reducedMotion ? 'auto' : 'smooth',
        });
      },
      { signal },
    );
  }

  scrubber.addEventListener(
    'pointerdown',
    () => {
      isScrubbing = true;
    },
    { signal },
  );
  const endScrub = () => {
    isScrubbing = false;
  };
  scrubber.addEventListener('pointerup', endScrub, { signal });
  scrubber.addEventListener('change', endScrub, { signal });
  scrubber.addEventListener(
    'input',
    () => {
      const maxSl = Math.max(0, track.scrollWidth - track.clientWidth);
      const val = Number(scrubber.value || 0) / 1000;
      track.scrollLeft = val * maxSl;
      scheduleSync();
    },
    { signal },
  );

  track.addEventListener('scroll', scheduleSync, { passive: true, signal });

  let active = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startScroll = 0;
  let suppressClick = false;
  let clearTimer = 0;

  track.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (e.target?.closest?.('button, input, a, label, select, textarea')) return;
      active = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startScroll = track.scrollLeft;
    },
    { signal },
  );

  win.addEventListener(
    'pointermove',
    (e) => {
      if (!active) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) <= 6) return;
        moved = true;
        track.classList.add('is-dragging');
      }
      e.preventDefault();
      track.scrollLeft = startScroll - dx;
    },
    { passive: false, signal },
  );

  const endDrag = () => {
    if (!active) return;
    active = false;
    track.classList.remove('is-dragging');
    if (moved) {
      suppressClick = true;
      if (clearTimer) win.clearTimeout(clearTimer);
      clearTimer = win.setTimeout(() => {
        suppressClick = false;
        clearTimer = 0;
      }, 120);
    }
    moved = false;
  };

  win.addEventListener('pointerup', endDrag, { signal });
  win.addEventListener('pointercancel', endDrag, { signal });
  track.addEventListener(
    'click',
    (e) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (clearTimer) {
        win.clearTimeout(clearTimer);
        clearTimer = 0;
      }
      e.preventDefault();
      e.stopPropagation();
    },
    { capture: true, signal },
  );
  track.addEventListener('dragstart', (e) => e.preventDefault(), { signal });

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(scheduleSync);
    ro.observe(track);
  }

  syncUi();

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      win.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (clearTimer) {
      win.clearTimeout(clearTimer);
      clearTimer = 0;
    }
    ro?.disconnect();
    track.classList.remove('is-dragging');
    track.removeAttribute('tabindex');
    for (let i = 0; i < cards.length; i += 1) {
      cards[i].classList.remove('is-focused');
    }
    delete host.dataset.wtrsEnhanced;
    head.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
