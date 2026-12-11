export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const boxEl = seRoot.querySelector('.se-bfc-box');
  const wellEl = seRoot.querySelector('.se-bfc-well');
  const prints = Array.from(seRoot.querySelectorAll('.se-bfc-print'));
  if (!boxEl || !wellEl || prints.length === 0) return;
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
  wellEl.classList.add('se-bk-stage');
  wellEl.setAttribute('tabindex', '0');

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
  let lidClosed = false;
  let pullTimer = 0;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const lidBtn = makeEl('button', 'se-bk-btn', tr('盒盖', '盒蓋', 'LID', 'フタ'));
  lidBtn.type = 'button';
  setPressed(lidBtn, 'false');
  const dotsWrap = makeEl('div', 'se-bk-dots');
  const dotBtns = prints.map((p, idx) => {
    const b = makeEl('button', 'se-bk-dot', pad2(idx + 1));
    b.type = 'button';
    setPressed(b, String(idx === 0));
    b.addEventListener('click', () => goTo(idx, idx > activeIdx ? 'next' : 'prev'), { signal });
    dotsWrap.append(b);
    return b;
  });
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一幅', '上一幅', 'Previous plate', '前の作品'));
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一幅', '下一幅', 'Next plate', '次の作品'));
  if (prints.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(lidBtn, dotsWrap, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  boxEl.append(bar);

  function sync(dir) {
    boxEl.dataset.lidClosed = String(lidClosed);
    setPressed(lidBtn, String(lidClosed));
    prints.forEach((p, i) => {
      const show = i === activeIdx;
      p.classList.toggle('se-bk-item-off', !show);
      p.dataset.active = String(show);
      p.setAttribute('aria-hidden', String(!show));
    });
    if (!reducedMotion && dir) {
      if (pullTimer) clearTimeout(pullTimer);
      wellEl.dataset.pull = dir;
      pullTimer = window.setTimeout(() => {
        pullTimer = 0;
        if (wellEl.isConnected) wellEl.dataset.pull = 'idle';
      }, 240);
    } else {
      wellEl.dataset.pull = 'idle';
    }
    dotBtns.forEach((b, i) => setPressed(b, String(i === activeIdx)));
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(prints.length);
    titleEl.textContent =
      prints[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
  }

  function goTo(rawIdx, dir) {
    if (prints.length <= 1) return;
    activeIdx = ((rawIdx % prints.length) + prints.length) % prints.length;
    sync(dir || 'next');
  }

  lidBtn.addEventListener(
    'click',
    () => {
      lidClosed = !lidClosed;
      sync('');
    },
    { signal },
  );
  prevBtn.addEventListener('click', () => goTo(activeIdx - 1, 'prev'), { signal });
  nextBtn.addEventListener('click', () => goTo(activeIdx + 1, 'next'), { signal });
  seRoot.addEventListener(
    'keydown',
    (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(activeIdx + 1, 'next');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(activeIdx - 1, 'prev');
      }
    },
    { signal },
  );
  bindSwipe(
    wellEl,
    () => goTo(activeIdx - 1, 'prev'),
    () => goTo(activeIdx + 1, 'next'),
  );
  signal.addEventListener(
    'abort',
    () => {
      if (pullTimer) clearTimeout(pullTimer);
    },
    { once: true },
  );
  sync('');
}
