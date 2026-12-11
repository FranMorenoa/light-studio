export function init({ root, signal, reducedMotion }) {
  const section = root.querySelector('.se-scs');
  if (!section) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (inst && el) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const make = (tag, cls, text) => {
    let el;
    if (tag === 'button') el = document.createElement('button');
    else if (tag === 'span') el = document.createElement('span');
    else el = document.createElement('div');
    stamp(el);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  const cells = Array.from(section.querySelectorAll('.se-scs-cell'));
  if (!cells.length) return;

  const pad2 = (n) => String(n).padStart(2, '0');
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

  let rafId = 0;
  let manualLock = false;

  const ctrl = make('div', 'se-scs-ctrl');
  const meta = make('div', 'se-scs-ctrl-meta');
  const countEl = make('span', '', `FRAME 01 / ${pad2(cells.length)}`);
  meta.appendChild(countEl);

  const pillsWrap = make('div', 'se-scs-ctrl-pills');
  pillsWrap.setAttribute('role', 'group');
  pillsWrap.setAttribute(
    'aria-label',
    tr('接触印相帧序', '接觸印相幀序', 'Contact sheet frames', 'コンタクトシートコマ一覧'),
  );

  const pills = cells.map((cell, i) => {
    const btn = make('button', 'se-scs-pill', pad2(i + 1));
    btn.type = 'button';
    btn.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', i === 0 ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        manualLock = true;
        applyFrame(i);
        cell.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      },
      { signal },
    );
    pillsWrap.appendChild(btn);
    return btn;
  });

  ctrl.append(meta, pillsWrap);

  const essayCol = section.querySelector('.se-scs-essay-col');
  const layout = section.querySelector('.se-scs-layout');
  if (essayCol) {
    essayCol.appendChild(ctrl);
  } else if (layout) {
    layout.insertBefore(ctrl, layout.firstChild);
  }

  function applyFrame(idx) {
    const clamped = Math.max(0, Math.min(cells.length - 1, idx));
    countEl.textContent = `FRAME ${pad2(clamped + 1)} / ${pad2(cells.length)}`;
    pills.forEach((p, i) => {
      p.setAttribute('aria-pressed', i === clamped ? 'true' : 'false');
      p.setAttribute('data-pressed', i === clamped ? 'true' : 'false');
    });
    cells.forEach((cell, i) => {
      cell.setAttribute('data-active', i === clamped ? 'true' : 'false');
    });
  }

  cells.forEach((cell, i) => {
    cell.addEventListener(
      'pointerenter',
      () => {
        applyFrame(i);
      },
      { signal },
    );
  });

  function sync() {
    rafId = 0;
    if (manualLock) {
      manualLock = false;
      return;
    }
    const vh = Math.max(1, window.innerHeight || 900);
    const focusY = vh * 0.44;
    let bestIdx = 0;
    let bestDist = Infinity;
    cells.forEach((cell, i) => {
      const rect = cell.getBoundingClientRect();
      const center = rect.top + rect.height * 0.5;
      const dist = Math.abs(center - focusY);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });
    applyFrame(bestIdx);
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.classList.add('se-js-active');
  if (!reducedMotion) {
    window.addEventListener('scroll', scheduleSync, { passive: true, signal });
    window.addEventListener('resize', scheduleSync, { passive: true, signal });
    sync();
  } else {
    applyFrame(0);
  }

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      ctrl.remove();
      cells.forEach((cell) => cell.removeAttribute('data-active'));
    },
    { once: true },
  );
}
