export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const items = Array.from(seRoot.querySelectorAll('.se-sr-piece'));
  if (items.length === 0) return;
  const loc = (() => {
    const docLang = ((root.ownerDocument || document)?.documentElement?.lang || '').toLowerCase();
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

  seRoot.dataset.enhanced = 'true';
  if (reducedMotion) seRoot.dataset.reducedMotion = 'true';
  seRoot.querySelectorAll('img').forEach((im) => {
    im.loading = 'eager';
  });

  function stamp(el) {
    if (!inst || !el) return el;
    if (el.nodeType === 1) el.setAttribute('data-psb-instance', inst);
    el.querySelectorAll?.('*').forEach((child) => child.setAttribute('data-psb-instance', inst));
    return el;
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return stamp(el);
  }

  function setVar(el, name, val) {
    if (!el) return;
    el.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      el.style.setProperty('--' + inst + '-' + name.slice(2), val);
    }
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  const defaultIdx = 0;
  let activeIdx = Math.max(0, Math.min(items.length - 1, defaultIdx));
  let hoverTimer = 0;
  let lastScrollAt = 0;
  let lastClickAt = 0;
  const fineHover =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(hover: hover) and (pointer: fine)')
      : { matches: false };

  const wallEl = seRoot.querySelector('.se-sr-wall');
  const didactic = makeEl('div', 'se-sr-didactic');
  didactic.setAttribute('aria-live', 'polite');
  const dMeta = makeEl('span', 'se-counter');
  const dTitle = makeEl('strong', 'se-caption');
  const dExif = makeEl('span', 'se-exif');
  didactic.append(dMeta, dTitle, dExif);
  if (wallEl) wallEl.after(didactic);

  // Subtle prev/next & counter bar
  const bar = makeEl('div', 'se-acc-bar');
  const counterEl = makeEl(
    'span',
    'se-counter se-acc-counter',
    pad2(activeIdx + 1) + ' / ' + pad2(items.length),
  );
  const labelEl = makeEl('span', 'se-caption se-acc-active-label');
  const btnsWrap = makeEl('div', 'se-acc-btns');
  const prevBtn = makeEl('button', 'se-acc-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一张', '上一張', 'Previous', '前へ'));
  const nextBtn = makeEl('button', 'se-acc-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一张', '下一張', 'Next', '次へ'));
  if (items.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  btnsWrap.append(prevBtn, nextBtn);
  bar.append(counterEl, labelEl, btnsWrap);
  seRoot.append(bar);

  function getItemTitle(el, idx) {
    const cap = el.querySelector('.se-caption')?.textContent?.trim();
    const num = el.querySelector('.se-counter')?.textContent?.trim() || pad2(idx + 1);
    return cap ? num + ' · ' + cap : num;
  }

  function applyActive(nextIdx, focusTarget = false) {
    activeIdx = ((nextIdx % items.length) + items.length) % items.length;
    items.forEach((el, idx) => {
      const isAct = idx === activeIdx;
      const side = idx < activeIdx ? 'left' : idx > activeIdx ? 'right' : 'active';
      el.dataset.active = String(isAct);
      el.dataset.side = side;
      el.setAttribute('aria-expanded', String(isAct));
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      if (!el.hasAttribute('aria-label')) {
        el.setAttribute('aria-label', getItemTitle(el, idx));
      }
    });
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(items.length);
    const activeCap = items[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
    labelEl.textContent = activeCap;

    if (wallEl) {
      const actEl = items[activeIdx];
      const col = activeIdx % 3;
      const bx = col === 0 ? '18%' : col === 1 ? '50%' : '82%';
      const by = activeIdx < 3 ? '26%' : '74%';
      setVar(wallEl, '--beam-x', bx);
      setVar(wallEl, '--beam-y', by);
      if (actEl) {
        dMeta.textContent =
          (actEl.querySelector('.se-counter')?.textContent?.trim() || pad2(activeIdx + 1)) +
          ' / ' +
          pad2(items.length);
        dTitle.textContent = actEl.querySelector('.se-caption')?.textContent?.trim() || '';
        dExif.textContent = actEl.querySelector('.se-exif')?.textContent?.trim() || '';
      }
    }

    if (focusTarget) {
      items[activeIdx]?.focus();
    }
  }

  items.forEach((el, idx) => {
    el.addEventListener(
      'click',
      (e) => {
        if (e.target.closest('a, button') && e.target.closest('a, button') !== el) return;
        lastClickAt = performance.now();
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = 0;
        }
        applyActive(idx, false);
      },
      { signal },
    );
    el.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          lastClickAt = performance.now();
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = 0;
          }
          applyActive(idx, false);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          lastClickAt = performance.now();
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = 0;
          }
          applyActive(idx + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          lastClickAt = performance.now();
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = 0;
          }
          applyActive(idx - 1, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          lastClickAt = performance.now();
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = 0;
          }
          applyActive(0, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          lastClickAt = performance.now();
          if (hoverTimer) {
            clearTimeout(hoverTimer);
            hoverTimer = 0;
          }
          applyActive(items.length - 1, true);
        }
      },
      { signal },
    );
    el.addEventListener(
      'pointerenter',
      () => {
        if (!fineHover.matches) return;
        if (typeof window !== 'undefined' && window.innerWidth <= 767) return;
        if (performance.now() - lastClickAt < 450) return;
        if (hoverTimer) clearTimeout(hoverTimer);
        hoverTimer = window.setTimeout(() => {
          hoverTimer = 0;
          if (!seRoot.isConnected) return;
          if (typeof window !== 'undefined' && window.innerWidth <= 767) return;
          if (performance.now() - lastClickAt < 450) return;
          if (performance.now() - lastScrollAt < 200) return;
          applyActive(idx, false);
        }, 95);
      },
      { signal },
    );
    el.addEventListener(
      'pointerleave',
      () => {
        if (hoverTimer) {
          clearTimeout(hoverTimer);
          hoverTimer = 0;
        }
      },
      { signal },
    );
  });

  prevBtn.addEventListener(
    'click',
    () => {
      lastClickAt = performance.now();
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = 0;
      }
      applyActive(activeIdx - 1, false);
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      lastClickAt = performance.now();
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = 0;
      }
      applyActive(activeIdx + 1, false);
    },
    { signal },
  );
  window.addEventListener(
    'scroll',
    () => {
      lastScrollAt = performance.now();
    },
    { passive: true, signal },
  );

  signal.addEventListener(
    'abort',
    () => {
      if (hoverTimer) {
        clearTimeout(hoverTimer);
        hoverTimer = 0;
      }
    },
    { once: true },
  );

  applyActive(activeIdx, false);
}
