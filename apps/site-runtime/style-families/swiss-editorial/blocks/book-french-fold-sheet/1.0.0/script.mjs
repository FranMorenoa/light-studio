export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const stageEl = seRoot.querySelector('.se-bff-sheets');
  const pages = Array.from(seRoot.querySelectorAll('.se-bff-sheet'));
  if (!stageEl || pages.length === 0) return;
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
  stageEl.classList.add('se-bk-stage');
  if (!stageEl.hasAttribute('tabindex')) stageEl.setAttribute('tabindex', '0');
  if (!stageEl.hasAttribute('role')) stageEl.setAttribute('role', 'region');

  function setPressed(el, on) {
    if (!el) return;
    el.setAttribute('aria-pressed', String(on));
    el.dataset.pressed = String(on);
  }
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
  function pad2(n) {
    return String(n).padStart(2, '0');
  }
  function bindSwipe(stageEl, onPrev, onNext) {
    if (!stageEl) return;
    let startX = 0;
    let startY = 0;
    let tracking = false;
    stageEl.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('button, input, a, label')) return;
        startX = e.clientX;
        startY = e.clientY;
        tracking = true;
      },
      { signal },
    );
    stageEl.addEventListener(
      'pointerup',
      (e) => {
        if (!tracking) return;
        tracking = false;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.35) {
          if (dx < 0) onNext();
          else onPrev();
        }
      },
      { signal },
    );
    stageEl.addEventListener(
      'pointercancel',
      () => {
        tracking = false;
      },
      { signal },
    );
  }

  // Group pages into spreads
  const spreads = [];
  for (let i = 0; i < pages.length; i += 2) {
    spreads.push(pages.slice(i, i + 2));
  }
  let spreadIdx = 0;
  let flipTimer = 0;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const dotsWrap = makeEl('div', 'se-bk-dots');
  const dotBtns = spreads.map((_, idx) => {
    const b = makeEl('button', 'se-bk-dot', pad2(idx + 1));
    b.type = 'button';
    setPressed(b, String(idx === 0));
    b.addEventListener('click', () => goTo(idx, idx > spreadIdx ? 'next' : 'prev'), { signal });
    dotsWrap.append(b);
    return b;
  });
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一跨页', '上一跨頁', 'Previous spread', '前の見開き'));
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一跨页', '下一跨頁', 'Next spread', '次の見開き'));
  if (spreads.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(dotsWrap, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  seRoot.append(bar);

  let peek = false;
  const peekBtn = makeEl('button', 'se-bk-btn', tr('折边', '摺邊', 'FOLD EDGE', '袋とじ'));
  peekBtn.type = 'button';
  setPressed(peekBtn, 'false');
  peekBtn.addEventListener(
    'click',
    () => {
      peek = !peek;
      stageEl.dataset.peek = String(peek);
      setPressed(peekBtn, String(peek));
    },
    { signal },
  );
  ctrls.prepend(peekBtn);

  function renderSpread(dir) {
    const activeSet = new Set(spreads[spreadIdx]);
    pages.forEach((p) => {
      const visible = activeSet.has(p);
      p.dataset.active = String(visible);
      p.dataset.side = visible
        ? spreads[spreadIdx].indexOf(p) === 0
          ? 'left'
          : 'right'
        : 'hidden';
      p.setAttribute('aria-hidden', String(!visible));
      p.classList.toggle('se-bk-item-off', !visible);
    });
    stageEl.dataset.singleSpread = String(spreads[spreadIdx].length === 1);
    if (!reducedMotion && dir) {
      if (flipTimer) clearTimeout(flipTimer);
      stageEl.dataset.flip = dir;
      flipTimer = window.setTimeout(() => {
        flipTimer = 0;
        if (stageEl.isConnected) stageEl.dataset.flip = 'idle';
      }, 280);
    } else {
      stageEl.dataset.flip = 'idle';
    }
    counterEl.textContent = pad2(spreadIdx + 1) + ' / ' + pad2(spreads.length);
    const caps = spreads[spreadIdx]
      .map((p) => p.querySelector('.se-caption')?.textContent?.trim())
      .filter(Boolean);
    titleEl.textContent = caps.join(' · ');
    dotBtns.forEach((b, i) => setPressed(b, String(i === spreadIdx)));
  }

  function goTo(rawIdx, dir) {
    if (spreads.length <= 1) return;
    const next = ((rawIdx % spreads.length) + spreads.length) % spreads.length;
    if (next === spreadIdx) return;
    spreadIdx = next;
    renderSpread(dir || 'next');
  }

  prevBtn.addEventListener('click', () => goTo(spreadIdx - 1, 'prev'), { signal });
  nextBtn.addEventListener('click', () => goTo(spreadIdx + 1, 'next'), { signal });

  seRoot.addEventListener(
    'keydown',
    (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(spreadIdx + 1, 'next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(spreadIdx - 1, 'prev');
      } else if (e.key === 'Home') {
        e.preventDefault();
        goTo(0, 'prev');
      } else if (e.key === 'End') {
        e.preventDefault();
        goTo(spreads.length - 1, 'next');
      }
    },
    { signal },
  );

  bindSwipe(
    stageEl,
    () => goTo(spreadIdx - 1, 'prev'),
    () => goTo(spreadIdx + 1, 'next'),
  );

  signal.addEventListener(
    'abort',
    () => {
      if (flipTimer) {
        clearTimeout(flipTimer);
        flipTimer = 0;
      }
    },
    { once: true },
  );

  renderSpread('');
}
