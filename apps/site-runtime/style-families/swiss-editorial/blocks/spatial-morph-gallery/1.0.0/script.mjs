export function init({ root, params, signal, reducedMotion }) {
  const rootEl = root.querySelector('.se-smg');
  const stageEl = root.querySelector('[data-smg-stage]');
  const cardEls = Array.from(root.querySelectorAll('[data-smg-card]'));
  const focusBar = root.querySelector('[data-smg-focusbar]');
  const fMeta = root.querySelector('[data-smg-fmeta]');
  const fTitle = root.querySelector('[data-smg-ftitle]');
  const fExif = root.querySelector('[data-smg-fexif]');
  const backBtn = root.querySelector('[data-smg-back]');
  const stepBtns = Array.from(root.querySelectorAll('[data-smg-step]'));
  if (!rootEl || !stageEl || cardEls.length === 0) return;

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
  const railSide = params?.railSide || rootEl.getAttribute('data-psb-param-railside') || 'right';
  const showCaptions =
    params?.showCaptions !== undefined
      ? Boolean(params.showCaptions)
      : rootEl.getAttribute('data-psb-param-showcaptions') !== 'false';

  if (backBtn) {
    backBtn.textContent = tr('← 返回全景', '← 返回全景', '← Back to Spread', '← 全体へ戻る');
  }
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

  const n = cardEls.length;
  const pad2 = (v) => String(v).padStart(2, '0');
  const items = cardEls.map((el, idx) => {
    const img = el.querySelector('img');
    const imgbox = el.querySelector('.se-smg-imgbox');
    const w = Number(img?.getAttribute('width') || 0);
    const h = Number(img?.getAttribute('height') || 0);
    if (imgbox && w > 0 && h > 0) {
      imgbox.style.aspectRatio = `${w} / ${h}`;
    }
    return {
      idx,
      el,
      counter: el.querySelector('.se-smg-idx')?.textContent?.trim() || pad2(idx + 1),
      caption: el.querySelector('.se-smg-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.se-smg-exif')?.textContent?.trim() || '',
    };
  });

  stageEl.setAttribute('data-rail', railSide === 'left' ? 'left' : 'right');
  if (n === 1) stageEl.setAttribute('data-single', 'true');

  let focusedIdx = -1;
  let clearTimer = 0;

  function syncFocusBar(idx) {
    const isFocus = idx >= 0 && idx < n;
    if (focusBar) focusBar.hidden = !isFocus;
    if (!isFocus) return;
    const item = items[idx];
    if (fMeta) {
      fMeta.textContent = `${pad2(idx + 1)} / ${pad2(n)}`;
      fMeta.hidden = false;
    }
    if (fTitle) {
      fTitle.textContent = item.caption;
      fTitle.hidden = !showCaptions || item.caption === '';
    }
    if (fExif) {
      fExif.textContent = item.exif;
      fExif.hidden = !showCaptions || item.exif === '';
    }
    stepBtns.forEach((b) => {
      b.hidden = n <= 1;
    });
  }

  function applyStateDom(nextIdx) {
    focusedIdx = nextIdx;
    const isFocus = nextIdx >= 0 && nextIdx < n;
    stageEl.setAttribute('data-mode', isFocus ? 'focus' : 'spread');
    const desktop = (stageEl.clientWidth || window.innerWidth || 1200) > 767;
    items.forEach((item, i) => {
      const isHero = isFocus && i === nextIdx;
      const isRail = isFocus && i !== nextIdx;
      item.el.classList.toggle('is-hero', isHero);
      item.el.classList.toggle('is-rail', isRail);
      item.el.setAttribute('aria-pressed', String(isHero));
      if (isHero && desktop && n > 1) {
        item.el.style.gridRow = `1 / span ${n - 1}`;
      } else {
        item.el.style.gridRow = '';
      }
    });
    syncFocusBar(nextIdx);
  }

  function runFlipMorph(nextIdx) {
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = 0;
    }
    if (reducedMotion) {
      applyStateDom(nextIdx);
      return;
    }
    const firstBoxes = cardEls.map((el) => el.getBoundingClientRect());
    applyStateDom(nextIdx);
    const lastBoxes = cardEls.map((el) => el.getBoundingClientRect());

    cardEls.forEach((el, i) => {
      const f = firstBoxes[i];
      const l = lastBoxes[i];
      if (!f || !l || l.width < 1 || l.height < 1) return;
      const dx = f.left - l.left;
      const dy = f.top - l.top;
      const sx = f.width / l.width;
      const sy = f.height / l.height;
      el.style.transition = 'none';
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    });

    void stageEl.offsetWidth;

    cardEls.forEach((el) => {
      el.style.transition = 'transform 640ms cubic-bezier(0.22, 1, 0.36, 1), opacity 280ms ease';
      el.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
    });

    clearTimer = setTimeout(() => {
      clearTimer = 0;
      cardEls.forEach((el) => {
        el.style.transition = '';
        el.style.transform = '';
      });
    }, 660);
  }

  stageEl.addEventListener(
    'click',
    (e) => {
      const card = e.target.closest('[data-smg-card]');
      if (!card) return;
      const idx = cardEls.indexOf(card);
      if (idx < 0) return;
      const nextIdx = focusedIdx === idx ? -1 : idx;
      runFlipMorph(nextIdx);
    },
    { signal },
  );

  backBtn?.addEventListener(
    'click',
    () => {
      if (focusedIdx < 0) return;
      runFlipMorph(-1);
    },
    { signal },
  );

  stepBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        if (n <= 1) return;
        const dir = Number(btn.getAttribute('data-smg-step')) || 1;
        const base = focusedIdx < 0 ? 0 : focusedIdx;
        const next = (((base + dir) % n) + n) % n;
        runFlipMorph(next);
      },
      { signal },
    );
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && focusedIdx >= 0) {
        runFlipMorph(-1);
      }
    },
    { signal },
  );

  const ro = new ResizeObserver(() => {
    if (focusedIdx >= 0) applyStateDom(focusedIdx);
  });
  ro.observe(stageEl);

  signal.addEventListener(
    'abort',
    () => {
      if (clearTimer) clearTimeout(clearTimer);
      ro.disconnect();
    },
    { once: true },
  );
}
