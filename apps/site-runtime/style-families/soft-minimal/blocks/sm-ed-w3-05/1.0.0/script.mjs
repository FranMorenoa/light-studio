function pickLoc4(doc, zh, tw, en, ja) {
  const lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  if (
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo')
  ) {
    return tw;
  }
  if (lang.startsWith('ja')) return ja;
  if (lang.startsWith('en')) return en;
  return zh;
}

export function init({ root, signal, reducedMotion }) {
  const rowsBox = root.querySelector('.sm-ed35-rows');
  const rows = [...root.querySelectorAll('.sm-ed35-row')];
  if (!rowsBox || rows.length === 0) return () => {};

  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let active = 0;
  let bar = null;
  const pills = [];

  const setActive = (idx, scroll) => {
    active = (idx + rows.length) % rows.length;
    rows.forEach((r, i) => r.classList.toggle('is-active', i === active));
    pills.forEach((p, i) => {
      const on = i === active;
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (scroll) {
      rows[active]?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  if (rows.length > 1) {
    bar = tag(doc.createElement('div'));
    bar.className = 'sm-ed35-bar';
    bar.setAttribute('role', 'tablist');
    bar.setAttribute(
      'aria-label',
      pickLoc4(doc, '轨序目录', '軌序目錄', 'Track index', 'トラック目次'),
    );
    rows.forEach((row, i) => {
      const title = row.querySelector('.sm-ed35-headlink')?.textContent?.trim() || '';
      const num = row.querySelector('.sm-ed35-num')?.textContent?.trim() || pad2(i + 1);
      const btn = tag(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-ed35-pill';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      btn.textContent = title ? `${num} · ${title.slice(0, 16)}` : num;
      btn.addEventListener('click', () => setActive(i, true), { signal });
      bar.appendChild(btn);
      pills.push(btn);
    });
    rowsBox.parentNode.insertBefore(bar, rowsBox);
    bar.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        setActive(active + (e.key === 'ArrowRight' ? 1 : -1), true);
        pills[active]?.focus();
      },
      { signal },
    );
    setActive(0, false);
  }

  return () => {
    bar?.remove();
    rows.forEach((r) => r.classList.remove('is-active'));
  };
}
