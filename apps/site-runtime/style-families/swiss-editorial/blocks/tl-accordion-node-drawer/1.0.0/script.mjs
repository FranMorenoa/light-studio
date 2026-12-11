export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const items = Array.from(seRoot.querySelectorAll('.se-tlnd-item'));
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

  let activeIdx = 0;

  const bar = makeEl('div', 'se-tl-bar');
  const pillsWrap = makeEl('div', 'se-tl-pills');
  const toggleAllBtn = makeEl('button', 'se-tl-btn', tr('全部', '全部', 'ALL', 'すべて'));
  toggleAllBtn.type = 'button';
  toggleAllBtn.setAttribute('aria-pressed', 'false');
  const ctrlsWrap = makeEl('div', 'se-tl-ctrls');
  const counterEl = makeEl('span', 'se-counter', '01 / ' + pad2(items.length));
  const prevBtn = makeEl('button', 'se-tl-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一节点', '上一節點', 'Previous node', '前のノード'));
  const nextBtn = makeEl('button', 'se-tl-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一节点', '下一節點', 'Next node', '次のノード'));
  if (items.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  pillsWrap.append(toggleAllBtn);
  ctrlsWrap.append(counterEl, prevBtn, nextBtn);
  bar.append(pillsWrap, ctrlsWrap);

  const spine = seRoot.querySelector('.se-tlnd-spine');
  if (spine) spine.after(bar);
  else seRoot.append(bar);

  function syncOpen(targetIdx, focusSum = false) {
    activeIdx = ((targetIdx % items.length) + items.length) % items.length;
    items.forEach((det, idx) => {
      const open = idx === activeIdx;
      det.open = open;
      det.dataset.active = String(open);
      det.dataset.passed = String(idx <= activeIdx);
      const sum = det.querySelector('.se-tlnd-sum');
      if (sum) sum.setAttribute('aria-expanded', String(open));
    });
    setPressed(toggleAllBtn, false);
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(items.length);
    if (focusSum) items[activeIdx]?.querySelector('.se-tlnd-sum')?.focus();
  }

  items.forEach((det, idx) => {
    const sum = det.querySelector('.se-tlnd-sum');
    if (!sum) return;
    sum.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (det.open) {
          det.open = false;
          det.dataset.active = 'false';
          sum.setAttribute('aria-expanded', 'false');
        } else {
          syncOpen(idx, false);
        }
      },
      { signal },
    );
    sum.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          syncOpen(idx + 1, true);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          syncOpen(idx - 1, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          syncOpen(0, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          syncOpen(items.length - 1, true);
        }
      },
      { signal },
    );
  });

  toggleAllBtn.addEventListener(
    'click',
    () => {
      const allOpen = items.every((d) => d.open);
      items.forEach((d) => {
        d.open = !allOpen;
        d.dataset.active = String(!allOpen);
        const sum = d.querySelector('.se-tlnd-sum');
        if (sum) sum.setAttribute('aria-expanded', String(!allOpen));
      });
      setPressed(toggleAllBtn, !allOpen);
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => syncOpen(activeIdx - 1, false), { signal });
  nextBtn.addEventListener('click', () => syncOpen(activeIdx + 1, false), { signal });
  syncOpen(0, false);
}
