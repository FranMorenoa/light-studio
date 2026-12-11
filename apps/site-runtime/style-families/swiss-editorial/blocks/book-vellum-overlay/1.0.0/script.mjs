export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const folioEl = seRoot.querySelector('.se-bv-folio');
  const leaves = Array.from(seRoot.querySelectorAll('.se-bv-leaf'));
  if (!folioEl || leaves.length === 0) return;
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
  folioEl.classList.add('se-bk-stage');
  folioEl.setAttribute('tabindex', '0');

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
  let peel = 0;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const rangeEl = makeEl('input', 'se-bv-range');
  rangeEl.type = 'range';
  rangeEl.min = '0';
  rangeEl.max = '100';
  rangeEl.value = '0';
  rangeEl.setAttribute(
    'aria-label',
    tr('硫酸纸翻掀比例', '硫酸紙翻掀比例', 'Vellum peel percentage', 'トレシングペーパーめくり量'),
  );

  const liftBtn = makeEl('button', 'se-bk-btn', tr('硫酸纸', '硫酸紙', 'VELLUM', '薄紙'));
  liftBtn.type = 'button';
  setPressed(liftBtn, 'false');
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一幅', '上一幅', 'Previous plate', '前の作品'));
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一幅', '下一幅', 'Next plate', '次の作品'));
  if (leaves.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(rangeEl, liftBtn, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  seRoot.append(bar);

  function sync() {
    leaves.forEach((leaf, idx) => {
      const show = idx === activeIdx;
      leaf.classList.toggle('se-bk-item-off', !show);
      leaf.dataset.active = String(show);
      leaf.dataset.peeled = String(peel >= 60);
      leaf.setAttribute('aria-hidden', String(!show));
      setVar(leaf, '--peel', String(peel));
    });
    rangeEl.value = String(peel);
    setPressed(liftBtn, String(peel >= 60));
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(leaves.length);
    titleEl.textContent =
      leaves[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
  }

  function step(delta) {
    if (leaves.length <= 1) return;
    activeIdx = (((activeIdx + delta) % leaves.length) + leaves.length) % leaves.length;
    sync();
  }

  function toggleLift() {
    peel = peel >= 60 ? 0 : 100;
    sync();
  }

  rangeEl.addEventListener(
    'input',
    () => {
      peel = Number(rangeEl.value) || 0;
      sync();
    },
    { signal },
  );
  liftBtn.addEventListener('click', toggleLift, { signal });
  leaves.forEach((leaf) => {
    leaf.addEventListener('click', toggleLift, { signal });
  });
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
        if (e.target.closest('button, input')) return;
        e.preventDefault();
        toggleLift();
      }
    },
    { signal },
  );

  bindSwipe(
    folioEl,
    () => step(-1),
    () => step(1),
  );
  sync();
}
