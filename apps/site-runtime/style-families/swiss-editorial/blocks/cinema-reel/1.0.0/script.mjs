export function init({ root, signal, reducedMotion }) {
  const wrap = root.querySelector('.se-cur-reel');
  const track = root.querySelector('.se-creel-track');
  if (!wrap || !track) return;

  const reelFrames = Array.from(track.querySelectorAll('.se-creel-frame'));
  if (reelFrames.length <= 1) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const el = (tag, cls, text) => {
    const node =
      tag === 'button'
        ? document.createElement('button')
        : tag === 'span'
          ? document.createElement('span')
          : document.createElement('div');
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

  track.tabIndex = 0;
  track.setAttribute('role', 'region');
  track.setAttribute(
    'aria-label',
    tr(
      '电影宽幅横向胶片卷',
      '電影寬幅橫向膠片捲',
      'Horizontal cinema reel',
      '横スクロールシネマリール',
    ),
  );

  const controls = el('div', 'se-creel-controls');
  const nav = el('div', 'se-creel-nav');
  const prevBtn = el('button', 'se-creel-nav-btn', '‹');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一帧', '上一幀', 'Previous frame', '前のフレーム'));
  const nextBtn = el('button', 'se-creel-nav-btn', '›');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一帧', '下一幀', 'Next frame', '次のフレーム'));
  nav.append(prevBtn, nextBtn);

  const progress = el('div', 'se-creel-progress');
  progress.setAttribute('aria-hidden', 'true');
  const progressFill = el('div', 'se-creel-progress-fill');
  progress.append(progressFill);

  const pad2 = (n) => String(n).padStart(2, '0');
  const status = el('span', 'se-creel-status', `01 / ${pad2(reelFrames.length)}`);
  controls.append(nav, progress, status);
  wrap.append(controls);

  let currentIdx = 0;
  let rafId = 0;

  const syncMetrics = () => {
    rafId = 0;
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, track.scrollLeft / maxScroll)) : 0;
    const minRatio = 1 / Math.max(1, reelFrames.length);
    const scale = maxScroll > 0 ? Math.max(minRatio, ratio) : 1;
    progressFill.style.transform = `scaleX(${scale.toFixed(4)})`;

    const viewCenter = track.scrollLeft + track.clientWidth * 0.5;
    let bestIdx = 0;
    let bestDist = Infinity;
    reelFrames.forEach((frame, idx) => {
      const center = frame.offsetLeft + frame.offsetWidth * 0.5;
      const dist = Math.abs(center - viewCenter);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    currentIdx = bestIdx;
    status.textContent = `${pad2(currentIdx + 1)} / ${pad2(reelFrames.length)}`;
    prevBtn.disabled = track.scrollLeft <= 4;
    nextBtn.disabled = maxScroll > 0 ? track.scrollLeft >= maxScroll - 4 : true;
  };

  const scheduleSync = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(syncMetrics);
  };

  const scrollToFrame = (idx) => {
    const clamped = Math.max(0, Math.min(reelFrames.length - 1, idx));
    const target = reelFrames.at(clamped);
    if (!target) return;
    const left = Math.max(0, target.offsetLeft - (track.clientWidth - target.offsetWidth) * 0.5);
    track.scrollTo({
      left,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  prevBtn.addEventListener('click', () => scrollToFrame(currentIdx - 1), { signal });
  nextBtn.addEventListener('click', () => scrollToFrame(currentIdx + 1), { signal });

  track.addEventListener('scroll', scheduleSync, { passive: true, signal });
  track.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        scrollToFrame(currentIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        scrollToFrame(currentIdx - 1);
      }
    },
    { signal },
  );

  let resizeObserver = null;
  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver(scheduleSync);
    resizeObserver.observe(track);
  }
  window.addEventListener('resize', scheduleSync, { passive: true, signal });

  syncMetrics();

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
        resizeObserver = null;
      }
      controls.remove();
    },
    { once: true },
  );
}
