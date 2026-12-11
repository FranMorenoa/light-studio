export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const platesEl = seRoot.querySelector('.se-bc-plates');
  const mats = Array.from(seRoot.querySelectorAll('.se-bc-mat'));
  if (!platesEl || mats.length === 0) return;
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
  platesEl.classList.add('se-bk-stage');
  platesEl.setAttribute('tabindex', '0');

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

  const idxRow = makeEl('div', 'se-bc-index');
  idxRow.setAttribute('role', 'group');
  idxRow.setAttribute('aria-label', tr('画幅索引', '畫幅索引', 'Plate index', '作品目次'));
  const idxBtns = mats.map((m, i) => {
    const num = m.querySelector('.se-counter')?.textContent?.trim() || pad2(i + 1);
    const btn = makeEl('button', 'se-bc-idx-btn', num);
    btn.type = 'button';
    setPressed(btn, String(i === 0));
    btn.addEventListener('click', () => goTo(i), { signal });
    idxRow.append(btn);
    return btn;
  });
  platesEl.prepend(idxRow);

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);
  const ctrls = makeEl('div', 'se-bk-ctrls');
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一幅', '上一幅', 'Previous plate', '前の作品'));
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一幅', '下一幅', 'Next plate', '次の作品'));
  if (mats.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  platesEl.append(bar);

  function sync() {
    mats.forEach((m, i) => {
      const show = i === activeIdx;
      m.classList.toggle('se-bk-item-off', !show);
      m.dataset.active = String(show);
      m.setAttribute('aria-hidden', String(!show));
    });
    idxBtns.forEach((b, i) => setPressed(b, String(i === activeIdx)));
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(mats.length);
    titleEl.textContent = mats[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
  }

  function goTo(rawIdx) {
    if (mats.length <= 1) return;
    activeIdx = ((rawIdx % mats.length) + mats.length) % mats.length;
    sync();
  }

  prevBtn.addEventListener('click', () => goTo(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => goTo(activeIdx + 1), { signal });
  seRoot.addEventListener(
    'keydown',
    (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(activeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(activeIdx - 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goTo(mats.length - 1);
      }
    },
    { signal },
  );
  bindSwipe(
    platesEl,
    () => goTo(activeIdx - 1),
    () => goTo(activeIdx + 1),
  );
  sync();
}
