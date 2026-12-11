export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const stageEl = seRoot.querySelector('.se-bgf-triptych');
  const wings = Array.from(seRoot.querySelectorAll('.se-bgf-wing'));
  if (!stageEl || wings.length === 0) return;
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
  stageEl.setAttribute('tabindex', '0');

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

  const groups = [];
  for (let i = 0; i < wings.length; i += 3) {
    groups.push(wings.slice(i, i + 3));
  }
  let groupIdx = 0;
  let gateOpen = true;

  const bar = makeEl('div', 'se-bk-bar');
  const metaGroup = makeEl('div', 'se-bk-meta-group');
  const counterEl = makeEl('span', 'se-counter se-bk-counter');
  const titleEl = makeEl('span', 'se-caption se-bk-title');
  metaGroup.append(counterEl, titleEl);

  const ctrls = makeEl('div', 'se-bk-ctrls');
  const foldBtn = makeEl('button', 'se-bk-btn', tr('折页', '摺頁', 'FOLD / OPEN', '観音開き'));
  foldBtn.type = 'button';
  setPressed(foldBtn, 'true');
  const prevBtn = makeEl('button', 'se-bk-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute(
    'aria-label',
    tr('上一折页', '上一摺頁', 'Previous gatefold', '前の観音開き'),
  );
  const nextBtn = makeEl('button', 'se-bk-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一折页', '下一摺頁', 'Next gatefold', '次の観音開き'));
  if (groups.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrls.append(foldBtn, prevBtn, nextBtn);
  bar.append(metaGroup, ctrls);
  seRoot.append(bar);

  function sync() {
    const active = groups[groupIdx];
    const activeSet = new Set(active);
    stageEl.dataset.gateOpen = String(gateOpen);
    stageEl.dataset.singleGroup = String(active.length === 1);
    wings.forEach((w) => {
      const show = activeSet.has(w);
      w.classList.toggle('se-bk-item-off', !show);
      w.setAttribute('aria-hidden', String(!show));
      const pos = active.indexOf(w);
      w.dataset.role = pos === 0 ? 'left' : pos === 1 ? 'center' : pos === 2 ? 'right' : 'hidden';
    });
    setPressed(foldBtn, String(gateOpen));
    counterEl.textContent = pad2(groupIdx + 1) + ' / ' + pad2(groups.length);
    titleEl.textContent = active
      .map((w) => w.querySelector('.se-caption')?.textContent?.trim())
      .filter(Boolean)
      .join(' · ');
  }

  function step(delta) {
    if (groups.length <= 1) return;
    groupIdx = (((groupIdx + delta) % groups.length) + groups.length) % groups.length;
    sync();
  }

  function toggleGate() {
    gateOpen = !gateOpen;
    sync();
  }

  foldBtn.addEventListener('click', toggleGate, { signal });
  wings.forEach((w) => w.addEventListener('click', toggleGate, { signal }));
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
        toggleGate();
      }
    },
    { signal },
  );

  bindSwipe(
    stageEl,
    () => step(-1),
    () => step(1),
  );
  sync();
}
