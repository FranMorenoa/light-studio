export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const detailsList = Array.from(seRoot.querySelectorAll('.se-ad-item'));
  if (detailsList.length === 0) return;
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

  const bar = makeEl('div', 'se-acc-bar');
  const counterEl = makeEl('span', 'se-counter se-acc-counter', '01 / ' + pad2(detailsList.length));
  const labelEl = makeEl('span', 'se-caption se-acc-active-label');
  const btnsWrap = makeEl('div', 'se-acc-btns');
  const prevBtn = makeEl('button', 'se-acc-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一张', '上一張', 'Previous', '前へ'));
  const nextBtn = makeEl('button', 'se-acc-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一张', '下一張', 'Next', '次へ'));
  if (detailsList.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  btnsWrap.append(prevBtn, nextBtn);
  bar.append(counterEl, labelEl, btnsWrap);
  seRoot.append(bar);

  function syncState(nextIdx, focusSummary = false) {
    if (nextIdx >= 0) {
      activeIdx = ((nextIdx % detailsList.length) + detailsList.length) % detailsList.length;
    }
    detailsList.forEach((det, idx) => {
      const shouldOpen = nextIdx === -1 ? det.open : idx === activeIdx;
      det.open = shouldOpen;
      det.dataset.active = String(shouldOpen);
      const sum = det.querySelector('.se-ad-summary');
      if (sum) sum.setAttribute('aria-expanded', String(shouldOpen));
    });
    const openCount = detailsList.filter((d) => d.open).length;
    counterEl.textContent =
      (openCount > 0 ? pad2(activeIdx + 1) : '00') + ' / ' + pad2(detailsList.length);
    const activeCap =
      detailsList[activeIdx]?.querySelector('.se-caption')?.textContent?.trim() || '';
    labelEl.textContent = activeCap;
    if (focusSummary && nextIdx >= 0) {
      detailsList[activeIdx]?.querySelector('.se-ad-summary')?.focus();
    }
  }

  detailsList.forEach((det, idx) => {
    const sum = det.querySelector('.se-ad-summary');
    if (!sum) return;
    sum.addEventListener(
      'click',
      (e) => {
        e.preventDefault();
        if (det.open) {
          det.open = false;
          det.dataset.active = 'false';
          sum.setAttribute('aria-expanded', 'false');
          counterEl.textContent = '00 / ' + pad2(detailsList.length);
        } else {
          syncState(idx, false);
        }
      },
      { signal },
    );
    sum.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          syncState(idx + 1, true);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          syncState(idx - 1, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          syncState(0, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          syncState(detailsList.length - 1, true);
        }
      },
      { signal },
    );
  });

  prevBtn.addEventListener('click', () => syncState(activeIdx - 1, false), { signal });
  nextBtn.addEventListener('click', () => syncState(activeIdx + 1, false), { signal });

  syncState(0, false);
}
