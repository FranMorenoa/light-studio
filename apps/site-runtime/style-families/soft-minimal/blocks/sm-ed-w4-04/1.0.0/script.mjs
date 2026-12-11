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
  const ledger = root.querySelector('.sm-ed44-ledger');
  const entries = [...root.querySelectorAll('.sm-ed44-entry')];
  if (!ledger || entries.length === 0) return () => {};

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
    active = (idx + entries.length) % entries.length;
    entries.forEach((el, i) => el.classList.toggle('is-active', i === active));
    pills.forEach((p, i) => {
      const on = i === active;
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (scroll) {
      entries[active]?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  if (entries.length > 1) {
    bar = tag(doc.createElement('div'));
    bar.className = 'sm-ed44-bar';
    bar.setAttribute('role', 'tablist');
    bar.setAttribute(
      'aria-label',
      pickLoc4(doc, '编目台账索引', '編目臺帳索引', 'Swiss ledger index', '台帳インデックス'),
    );
    entries.forEach((entry, i) => {
      const idx = entry.querySelector('.sm-ed44-idx')?.textContent?.trim() || pad2(i + 1);
      const title = entry.querySelector('.sm-ed44-titlelink')?.textContent?.trim() || '';
      const btn = tag(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-ed44-pill';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      btn.textContent = title ? `${idx} · ${title.slice(0, 14)}` : idx;
      btn.addEventListener('click', () => setActive(i, true), { signal });
      bar.appendChild(btn);
      pills.push(btn);
    });
    ledger.parentNode.insertBefore(bar, ledger);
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

  entries.forEach((entry, i) => {
    entry.addEventListener('pointerenter', () => setActive(i, false), { signal });
    entry.addEventListener('focusin', () => setActive(i, false), { signal });
  });

  return () => {
    bar?.remove();
    entries.forEach((el) => el.classList.remove('is-active'));
  };
}
