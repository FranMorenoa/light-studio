export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const trayEl = seRoot.querySelector('.se-bpc-tray');
  const cards = Array.from(seRoot.querySelectorAll('.se-bpc-card'));
  if (!trayEl || cards.length === 0) return;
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
  trayEl.classList.add('se-bk-stage');
  trayEl.setAttribute('tabindex', '0');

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

  let activeIdx = 0;
  let flipped = false;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const flipBtn = makeEl('button', 'se-bk-btn', tr('翻面', '翻面', 'FLIP', '裏返す'));
  flipBtn.type = 'button';
  setPressed(flipBtn, 'false');
  const dotsWrap = makeEl('div', 'se-bk-dots');
  const dotBtns = cards.map((c, idx) => {
    const b = makeEl('button', 'se-bk-dot', pad2(idx + 1));
    b.type = 'button';
    setPressed(b, String(idx === 0));
    b.addEventListener(
      'click',
      () => {
        activeIdx = idx;
        sync();
      },
      { signal },
    );
    dotsWrap.append(b);
    return b;
  });
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一张卡', '上一張卡', 'Previous card', '前のカード'));
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一张卡', '下一張卡', 'Next card', '次のカード'));
  if (cards.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(flipBtn, dotsWrap, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  seRoot.append(bar);

  function sync() {
    cards.forEach((c, i) => {
      const show = i === activeIdx;
      c.classList.toggle('se-bk-item-off', !show);
      c.dataset.active = String(show);
      c.dataset.flipped = String(show && flipped);
      c.setAttribute('aria-hidden', String(!show));
    });
    setPressed(flipBtn, String(flipped));
    dotBtns.forEach((b, i) => setPressed(b, String(i === activeIdx)));
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(cards.length);
    titleEl.textContent = cards[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
  }

  function step(delta) {
    if (cards.length <= 1) return;
    activeIdx = (((activeIdx + delta) % cards.length) + cards.length) % cards.length;
    sync();
  }

  function toggleFlip() {
    flipped = !flipped;
    sync();
  }

  flipBtn.addEventListener('click', toggleFlip, { signal });
  cards.forEach((c) => c.addEventListener('click', toggleFlip, { signal }));
  prevBtn.addEventListener('click', () => step(-1), { signal });
  nextBtn.addEventListener('click', () => step(1), { signal });
  seRoot.addEventListener(
    'keydown',
    (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step(-1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('button')) return;
        e.preventDefault();
        toggleFlip();
      }
    },
    { signal },
  );
  bindSwipe(
    trayEl,
    () => step(-1),
    () => step(1),
  );
  sync();
}
