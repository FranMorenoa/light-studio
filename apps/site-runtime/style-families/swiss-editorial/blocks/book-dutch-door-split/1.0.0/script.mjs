export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const bookEl = seRoot.querySelector('.se-bd-book');
  const leaves = Array.from(seRoot.querySelectorAll('.se-bd-leaf'));
  if (!bookEl || leaves.length === 0) return;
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
  bookEl.classList.add('se-bk-stage');
  bookEl.setAttribute('tabindex', '0');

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

  let topIdx = 0;
  let botIdx = leaves.length > 1 ? 1 : 0;
  let flipTimer = 0;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const topNextBtn = makeEl('button', 'se-bk-btn', '↑↓ A');
  topNextBtn.type = 'button';
  topNextBtn.setAttribute(
    'aria-label',
    tr('翻开上半页', '翻開上半頁', 'Turn upper split leaf', '上段ページをめくる'),
  );
  const botNextBtn = makeEl('button', 'se-bk-btn', '↑↓ B');
  botNextBtn.type = 'button';
  botNextBtn.setAttribute(
    'aria-label',
    tr('翻开下半页', '翻開下半頁', 'Turn lower split leaf', '下段ページをめくる'),
  );
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一跨页', '上一跨頁', 'Previous spread', '前の見開き'));
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一跨页', '下一跨頁', 'Next spread', '次の見開き'));
  if (leaves.length <= 1) {
    topNextBtn.disabled = true;
    botNextBtn.disabled = true;
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(topNextBtn, botNextBtn, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  seRoot.append(bar);

  function sync(dir) {
    leaves.forEach((leaf, idx) => {
      const isTop = idx === topIdx;
      const isBot = leaves.length > 1 && idx === botIdx && idx !== topIdx;
      const show = isTop || isBot;
      leaf.classList.toggle('se-bk-item-off', !show);
      leaf.dataset.active = String(show);
      leaf.dataset.tier = isTop ? 'top' : isBot ? 'bottom' : 'hidden';
      leaf.setAttribute('aria-hidden', String(!show));
      leaf.style.order = isTop ? '1' : isBot ? '2' : '3';
    });
    if (!reducedMotion && dir) {
      if (flipTimer) clearTimeout(flipTimer);
      bookEl.dataset.flip = dir;
      flipTimer = window.setTimeout(() => {
        flipTimer = 0;
        if (bookEl.isConnected) bookEl.dataset.flip = 'idle';
      }, 250);
    } else {
      bookEl.dataset.flip = 'idle';
    }
    counterEl.textContent =
      leaves.length > 1
        ? pad2(topIdx + 1) + ' + ' + pad2(botIdx + 1) + ' / ' + pad2(leaves.length)
        : '01 / 01';
    const c1 = leaves[topIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
    const c2 =
      leaves.length > 1
        ? leaves[botIdx]?.querySelector('.se-caption')?.textContent?.trim() || ''
        : '';
    titleEl.textContent = [c1, c2].filter(Boolean).join(' · ');
  }

  function stepPair(delta, dir) {
    if (leaves.length <= 1) return;
    topIdx = (((topIdx + delta) % leaves.length) + leaves.length) % leaves.length;
    botIdx = (topIdx + 1) % leaves.length;
    sync(dir);
  }

  function stepUpper() {
    if (leaves.length <= 1) return;
    topIdx = (topIdx + 1) % leaves.length;
    if (topIdx === botIdx && leaves.length > 1) topIdx = (topIdx + 1) % leaves.length;
    sync('next');
  }

  function stepLower() {
    if (leaves.length <= 1) return;
    botIdx = (botIdx + 1) % leaves.length;
    if (botIdx === topIdx && leaves.length > 1) botIdx = (botIdx + 1) % leaves.length;
    sync('next');
  }

  topNextBtn.addEventListener('click', stepUpper, { signal });
  botNextBtn.addEventListener('click', stepLower, { signal });
  prevBtn.addEventListener('click', () => stepPair(-1, 'prev'), { signal });
  nextBtn.addEventListener('click', () => stepPair(1, 'next'), { signal });

  seRoot.addEventListener(
    'keydown',
    (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPair(1, 'next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPair(-1, 'prev');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        stepUpper();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        stepLower();
      }
    },
    { signal },
  );

  bindSwipe(
    bookEl,
    () => stepPair(-1, 'prev'),
    () => stepPair(1, 'next'),
  );

  signal.addEventListener(
    'abort',
    () => {
      if (flipTimer) clearTimeout(flipTimer);
    },
    { once: true },
  );
  sync('');
}
