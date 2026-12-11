export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-kinetic') || root;
  const actions = host.querySelector('.se-kg-actions');
  const field = host.querySelector('.se-kg-field');
  const plates = [...host.querySelectorAll('.se-kg-plate')];
  if (!field || plates.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };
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

  host.classList.add('se-js-active');
  if (reducedMotion) host.dataset.reducedMotion = 'true';

  const depths = [14, -18, 12, -14, 16, -12];
  let hotIdx = -1;
  let curX = 0;
  let curY = 0;
  let tgtX = 0;
  let tgtY = 0;
  let rafId = 0;
  let disposed = false;

  const applyHover = (idx) => {
    hotIdx = idx;
    const active = idx >= 0;
    field.dataset.hovered = active ? 'true' : 'false';
    plates.forEach((plate, i) => {
      plate.classList.toggle('is-hot', i === idx);
    });
  };

  const paintDrift = () => {
    const disabled = reducedMotion || window.innerWidth <= 767;
    plates.forEach((plate, idx) => {
      if (disabled) {
        plate.style.transform = '';
        return;
      }
      const d = depths[idx % depths.length] ?? 12;
      plate.style.transform = `translate3d(${(curX * d).toFixed(2)}px, ${(curY * d * 0.8).toFixed(2)}px, 0)`;
    });
  };

  const tick = () => {
    rafId = 0;
    if (disposed) return;
    const dx = tgtX - curX;
    const dy = tgtY - curY;
    if (Math.abs(dx) > 0.002 || Math.abs(dy) > 0.002) {
      curX += dx * 0.12;
      curY += dy * 0.12;
      paintDrift();
      rafId = requestAnimationFrame(tick);
    } else {
      curX = tgtX;
      curY = tgtY;
      paintDrift();
    }
  };

  if (plates.length > 1 && actions) {
    const cycleBtn = document.createElement('button');
    cycleBtn.type = 'button';
    cycleBtn.className = 'se-kg-cycle';
    cycleBtn.textContent = tr('焦点轮换 ↻', '焦點輪換 ↻', 'Cycle focus ↻', 'フォーカス切替 ↻');
    cycleBtn.addEventListener(
      'click',
      () => {
        const next = (hotIdx + 1) % plates.length;
        applyHover(next);
      },
      { signal },
    );
    stamp(cycleBtn);
    actions.append(cycleBtn);
  }

  plates.forEach((plate, idx) => {
    plate.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType !== 'touch') applyHover(idx);
      },
      { signal },
    );
    plate.addEventListener(
      'click',
      () => {
        applyHover(hotIdx === idx ? -1 : idx);
      },
      { signal },
    );
  });

  field.addEventListener(
    'pointerleave',
    () => {
      applyHover(-1);
    },
    { signal },
  );

  host.addEventListener(
    'pointermove',
    (e) => {
      if (reducedMotion || e.pointerType === 'touch' || window.innerWidth <= 767) return;
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      tgtX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      tgtY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (!rafId) rafId = requestAnimationFrame(tick);
    },
    { signal, passive: true },
  );

  host.addEventListener(
    'pointerleave',
    () => {
      tgtX = 0;
      tgtY = 0;
      if (!rafId && !reducedMotion) rafId = requestAnimationFrame(tick);
    },
    { signal },
  );

  window.addEventListener('resize', paintDrift, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );
}
