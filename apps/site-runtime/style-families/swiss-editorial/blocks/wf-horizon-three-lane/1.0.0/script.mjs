export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-wf-horizon-three-lane');
  const lanesHost = root.querySelector('.se-whtl-lanes');
  if (!host || !lanesHost) return;

  const cards = Array.from(lanesHost.querySelectorAll('.se-whtl-card'));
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

  const estHeights = [180, 265, 180];
  const targetWeights = [0.88, 1.0, 1.12];
  const laneBuckets = [
    { width: 0, items: [], cls: 'is-top' },
    { width: 0, items: [], cls: 'is-mid' },
    { width: 0, items: [], cls: 'is-bot' },
  ];

  for (let i = 0; i < cards.length; i += 1) {
    const card = cards[i];
    const img = card.querySelector('img');
    const w = Number(img?.getAttribute('width')) || img?.naturalWidth || 1500;
    const h = Number(img?.getAttribute('height')) || img?.naturalHeight || 1000;
    const ratio = h > 0 && w > 0 ? w / h : 1.5;

    let best = 0;
    let bestScore = Infinity;
    for (let k = 0; k < 3; k += 1) {
      const score = laneBuckets[k].width / targetWeights[k];
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    laneBuckets[best].items.push({ card, idx: i });
    laneBuckets[best].width += estHeights[best] * ratio + 12;
  }

  const jumpIndices = [];
  const jumpTargetCount = Math.min(4, total);
  if (jumpTargetCount === 1) {
    jumpIndices.push(0);
  } else {
    for (let i = 0; i < jumpTargetCount; i += 1) {
      const idx = Math.round((i * (total - 1)) / (jumpTargetCount - 1));
      if (!jumpIndices.includes(idx)) jumpIndices.push(idx);
    }
  }

  const bar = mk('div', 'se-whtl-bar');
  const controls = mk('div', 'se-whtl-controls');
  const resetBtn = mk('button', 'se-whtl-btn', tr('归首 ↺', '歸首 ↺', 'Reset ↺', '先頭へ ↺'));
  resetBtn.type = 'button';

  const jumpGroup = mk('span', 'se-whtl-jump-group');
  jumpGroup.setAttribute('role', 'group');
  jumpGroup.setAttribute('aria-label', tr('帧位', '幀位', 'Frame', 'フレーム'));
  const jumpLabel = mk('span', 'se-whtl-jump-lbl', tr('帧位', '幀位', 'Frame', 'フレーム'));
  jumpGroup.append(jumpLabel);

  const jumpBtns = jumpIndices.map((idx, pos) => {
    const b = mk('button', `se-whtl-btn is-chip${pos === 0 ? ' is-active' : ''}`, pad2(idx + 1));
    b.type = 'button';
    b.dataset.whtlJump = String(idx);
    b.setAttribute('aria-pressed', pos === 0 ? 'true' : 'false');
    jumpGroup.append(b);
    return b;
  });
  controls.append(resetBtn, jumpGroup);

  const scrubWrap = mk('div', 'se-whtl-scrub-wrap');
  const rangeEl = mk('input', 'se-whtl-range');
  rangeEl.type = 'range';
  rangeEl.min = '0';
  rangeEl.max = '1000';
  rangeEl.value = '0';
  rangeEl.setAttribute(
    'aria-label',
    tr(
      '三行长卷横向控制条',
      '三行長捲橫向控制列',
      'Triple-lane horizontal scroll control',
      '3段横スクロール操作',
    ),
  );
  const statusEl = mk('span', 'se-whtl-status', '0.86× · 1.00× · 1.14× · 0%');
  scrubWrap.append(rangeEl, statusEl);
  bar.append(controls, scrubWrap);

  const scroller = mk('div', 'se-whtl-scroller');
  scroller.setAttribute('tabindex', '0');
  scroller.setAttribute(
    'aria-label',
    tr(
      '三行异速横向全景画廊',
      '三行異速橫向全景畫廊',
      'Triple-lane differential horizontal panorama',
      '3段異速横パノラマギャラリー',
    ),
  );
  const scrollBody = mk('div', 'se-whtl-scroll-body');
  const sticky = mk('div', 'se-whtl-sticky');

  const laneEls = laneBuckets.map((bucket, laneIdx) => {
    const lane = mk('div', `se-whtl-lane ${bucket.cls}`);
    lane.dataset.whtlLane = String(laneIdx);
    for (let i = 0; i < bucket.items.length; i += 1) {
      const { card, idx } = bucket.items[i];
      card.dataset.whtlIdx = String(idx);
      card.dataset.whtlLaneIdx = String(laneIdx);
      lane.append(card);
    }
    sticky.append(lane);
    return lane;
  });

  scrollBody.append(sticky);
  scroller.append(scrollBody);

  host.insertBefore(bar, lanesHost);
  host.insertBefore(scroller, lanesHost);
  lanesHost.remove();
  host.dataset.whtlEnhanced = 'true';

  const speeds = [0.86, 1.0, 1.14];
  let travels = [0, 0, 0];
  let vw = 0;
  let maxTravel = 0;
  let rafId = 0;
  let isScrubbing = false;
  let disposed = false;

  const isSyncedMode = () => {
    const width = win.innerWidth || doc.documentElement?.clientWidth || 1024;
    return reducedMotion || width <= 767;
  };

  const measure = () => {
    vw = scroller.clientWidth || 1;
    sticky.style.setProperty('--se-whtl-vw', `${vw}px`);
    if (inst) sticky.style.setProperty(`--${inst}-se-whtl-vw`, `${vw}px`);
    travels = laneEls.map((el) => Math.max(0, el.scrollWidth - vw));
    const synced = isSyncedMode();
    if (synced) {
      maxTravel = Math.max(...travels, 0);
    } else {
      const needForLanes = travels.map((t, k) => (t > 0 ? t / speeds[k] : 0));
      maxTravel = Math.max(...needForLanes, 0);
    }
    scrollBody.style.inlineSize = `${Math.max(vw, vw + maxTravel)}px`;
  };

  const applyPositions = () => {
    rafId = 0;
    if (disposed || signal?.aborted) return;
    const synced = isSyncedMode();
    const sl = scroller.scrollLeft;
    const maxSl = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const prog = maxSl > 0 ? Math.max(0, Math.min(1, sl / maxSl)) : 0;

    for (let k = 0; k < 3; k += 1) {
      const offset = synced ? prog * travels[k] : Math.max(0, Math.min(travels[k], sl * speeds[k]));
      laneEls[k].style.transform = `translate3d(${(-offset).toFixed(2)}px, 0, 0)`;
    }

    if (!isScrubbing) {
      rangeEl.value = String(Math.round(prog * 1000));
    }

    const pct = Math.round(prog * 100);
    const modeText = synced
      ? tr('1:1 同步', '1:1 同步', '1:1 Sync', '1:1 同期')
      : '0.86× · 1.00× · 1.14×';
    statusEl.textContent = `${modeText} · ${pct}%`;

    const denom = Math.max(1, total - 1);
    const nearestJump = jumpIndices.reduce((best, j) => {
      const bestDiff = Math.abs(best / denom - prog);
      const curDiff = Math.abs(j / denom - prog);
      return curDiff < bestDiff ? j : best;
    }, jumpIndices[0] ?? 0);

    for (let i = 0; i < jumpBtns.length; i += 1) {
      const on = Number(jumpBtns[i].dataset.whtlJump) === nearestJump;
      jumpBtns[i].classList.toggle('is-active', on);
      jumpBtns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };

  const scheduleApply = () => {
    if (rafId || disposed || signal?.aborted) return;
    rafId = win.requestAnimationFrame(applyPositions);
  };

  const syncAll = () => {
    measure();
    applyPositions();
  };

  const jumpToIndex = (targetIdx) => {
    const tile = scroller.querySelector(`[data-whtl-idx="${targetIdx}"]`);
    if (!tile) return;
    const laneIdx = Number(tile.dataset.whtlLaneIdx || 1);
    const laneT = travels[laneIdx] || 0;
    const tileCenter = tile.offsetLeft + tile.offsetWidth / 2;
    const desiredOffset = Math.max(0, Math.min(laneT, tileCenter - vw / 2));
    const maxSl = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const synced = isSyncedMode();
    let targetSl = synced
      ? laneT > 0
        ? (desiredOffset / laneT) * maxSl
        : 0
      : desiredOffset / speeds[laneIdx];
    targetSl = Math.max(0, Math.min(maxSl, targetSl));
    scroller.scrollTo({
      left: targetSl,
      behavior: isSyncedMode() ? 'auto' : 'smooth',
    });
  };

  resetBtn.addEventListener(
    'click',
    () => {
      scroller.scrollTo({ left: 0, behavior: isSyncedMode() ? 'auto' : 'smooth' });
    },
    { signal },
  );

  for (let i = 0; i < jumpBtns.length; i += 1) {
    jumpBtns[i].addEventListener(
      'click',
      (e) => {
        const idx = Number(e.currentTarget.dataset.whtlJump);
        jumpToIndex(idx);
      },
      { signal },
    );
  }

  rangeEl.addEventListener(
    'pointerdown',
    () => {
      isScrubbing = true;
    },
    { signal },
  );
  const endScrub = () => {
    isScrubbing = false;
  };
  rangeEl.addEventListener('pointerup', endScrub, { signal });
  rangeEl.addEventListener('change', endScrub, { signal });
  rangeEl.addEventListener(
    'input',
    () => {
      const maxSl = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
      const val = Number(rangeEl.value || 0) / 1000;
      scroller.scrollLeft = val * maxSl;
      scheduleApply();
    },
    { signal },
  );

  scroller.addEventListener('scroll', scheduleApply, { passive: true, signal });
  sticky.addEventListener(
    'focusin',
    (e) => {
      const tile = e.target?.closest?.('[data-whtl-idx]');
      if (!tile) return;
      const idx = Number(tile.dataset.whtlIdx);
      if (Number.isFinite(idx)) jumpToIndex(idx);
    },
    { signal },
  );

  let active = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let startScroll = 0;
  let suppressClick = false;
  let clearTimer = 0;

  sticky.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (e.target?.closest?.('button, input, a, label, select, textarea')) return;
      active = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      startScroll = scroller.scrollLeft;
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
        sticky.classList.add('is-dragging');
      }
      e.preventDefault();
      scroller.scrollLeft = startScroll - dx;
    },
    { passive: false, signal },
  );

  const endDrag = () => {
    if (!active) return;
    active = false;
    sticky.classList.remove('is-dragging');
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
  sticky.addEventListener(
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
  sticky.addEventListener('dragstart', (e) => e.preventDefault(), { signal });

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(syncAll);
    ro.observe(scroller);
  }

  syncAll();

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
    const frag = doc.createDocumentFragment();
    for (let i = 0; i < cards.length; i += 1) {
      delete cards[i].dataset.whtlIdx;
      delete cards[i].dataset.whtlLaneIdx;
      frag.append(cards[i]);
    }
    lanesHost.replaceChildren(frag);
    host.insertBefore(lanesHost, bar);
    delete host.dataset.whtlEnhanced;
    bar.remove();
    scroller.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
