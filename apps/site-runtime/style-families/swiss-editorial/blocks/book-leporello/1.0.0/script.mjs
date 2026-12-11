export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const ribbonEl = seRoot.querySelector('.se-blp-ribbon');
  const panels = Array.from(seRoot.querySelectorAll('.se-blp-panel'));
  if (!ribbonEl || panels.length === 0) return;

  seRoot.dataset.enhanced = 'true';
  if (reducedMotion) seRoot.dataset.reducedMotion = 'true';
  seRoot.querySelectorAll('img').forEach((im) => {
    im.loading = 'eager';
  });
  ribbonEl.classList.add('se-bk-stage');
  ribbonEl.setAttribute('tabindex', '0');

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
  let foldDeg = reducedMotion ? 0 : 24;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const rangeEl = makeEl('input', 'se-blp-range');
  rangeEl.type = 'range';
  rangeEl.min = '0';
  rangeEl.max = '48';
  rangeEl.value = String(foldDeg);
  rangeEl.setAttribute('aria-label', 'Concertina fold angle');
  const flatBtn = makeEl('button', 'se-bk-btn', '0° FLAT');
  flatBtn.type = 'button';
  setPressed(flatBtn, String(foldDeg === 0));
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', 'Previous panel');
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', 'Next panel');
  if (panels.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(rangeEl, flatBtn, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  seRoot.append(bar);

  function sync(scrollInto) {
    setVar(seRoot, '--lep-angle', String(foldDeg));
    rangeEl.value = String(foldDeg);
    setPressed(flatBtn, String(foldDeg === 0));
    panels.forEach((p, i) => {
      const act = i === activeIdx;
      p.dataset.active = String(act);
      p.setAttribute('aria-current', act ? 'true' : 'false');
    });
    if (scrollInto) {
      panels[activeIdx]?.scrollIntoView?.({
        block: 'nearest',
        inline: 'center',
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
    counterEl.textContent =
      pad2(activeIdx + 1) + ' / ' + pad2(panels.length) + ' · ' + foldDeg + '°';
    titleEl.textContent =
      panels[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
  }

  function step(delta) {
    if (panels.length <= 1) return;
    activeIdx = (((activeIdx + delta) % panels.length) + panels.length) % panels.length;
    sync(true);
  }

  rangeEl.addEventListener(
    'input',
    () => {
      foldDeg = Number(rangeEl.value) || 0;
      sync(false);
    },
    { signal },
  );
  flatBtn.addEventListener(
    'click',
    () => {
      foldDeg = foldDeg === 0 ? (reducedMotion ? 0 : 28) : 0;
      sync(false);
    },
    { signal },
  );
  panels.forEach((p, idx) => {
    p.addEventListener(
      'click',
      () => {
        activeIdx = idx;
        sync(false);
      },
      { signal },
    );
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
      }
    },
    { signal },
  );
  bindSwipe(
    ribbonEl,
    () => step(-1),
    () => step(1),
  );
  sync(false);
}
