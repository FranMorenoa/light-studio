export function init({ root, signal }) {
  const setAriaState = (n, k, v) => {
    const s = String(v);
    if (k === 'pressed') {
      n.setAttribute('aria-pressed', s);
      n.setAttribute('data-pressed', s);
    } else if (k === 'selected') {
      n.setAttribute('aria-selected', s);
      n.setAttribute('data-selected', s);
    } else if (k === 'expanded') {
      n.setAttribute('aria-expanded', s);
      n.setAttribute('data-expanded', s);
    } else if (k === 'current') {
      n.setAttribute('aria-current', s);
      n.setAttribute('data-current', s);
    }
  };
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const makeTag = (tag) => {
    switch (tag) {
      case 'button':
        return document.createElement('button');
      case 'span':
        return document.createElement('span');
      case 'img':
        return document.createElement('img');
      case 'code':
        return document.createElement('code');
      case 'p':
        return document.createElement('p');
      case 'figure':
        return document.createElement('figure');
      case 'figcaption':
        return document.createElement('figcaption');
      case 'aside':
        return document.createElement('aside');
      case 'nav':
        return document.createElement('nav');
      case 'article':
        return document.createElement('article');
      case 'strong':
        return document.createElement('strong');
      case 'small':
        return document.createElement('small');
      case 'dl':
        return document.createElement('dl');
      case 'dt':
        return document.createElement('dt');
      case 'dd':
        return document.createElement('dd');
      default:
        return document.createElement('div');
    }
  };
  const el = (tag, cls, text) => {
    const node = makeTag(tag);
    if (inst) node.setAttribute('data-psb-instance', inst);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const isZh = (document.documentElement.lang || '').toLowerCase().startsWith('zh');

  const biosCol = root.querySelector('.se-apk-bios');
  const panels = Array.from(root.querySelectorAll('[data-apk-tier]')).filter(
    (p) => p.textContent.trim().length > 0 && getComputedStyle(p).display !== 'none',
  );

  const labelMap = {
    short: isZh ? '一句话短介' : 'Short Bio',
    standard: isZh ? '标准简介' : 'Standard Bio',
    credit: isZh ? '署名规范' : 'Credit Line',
  };

  let activeIdx = 0;
  const timers = new Set();
  signal.addEventListener('abort', () => {
    for (const t of timers) clearTimeout(t);
    timers.clear();
  });

  const copyWithFallback = async (text, btn, idleLabel, fallbackEl) => {
    let copied = false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (copied) {
      btn.textContent = isZh ? '已复制 ✓' : 'Copied ✓';
      if (fallbackEl) fallbackEl.hidden = true;
      const t = setTimeout(() => {
        btn.textContent = idleLabel;
        timers.delete(t);
      }, 1800);
      timers.add(t);
    } else if (fallbackEl) {
      fallbackEl.textContent = isZh ? `请手动复制：${text}` : `Select to copy: ${text}`;
      fallbackEl.hidden = false;
    }
  };

  if (biosCol && panels.length > 0) {
    const toolbar = el('div', 'se-apk-toolbar');
    const tablist = el('div', 'se-apk-tablist');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', isZh ? '媒体简介档位' : 'Bio tiers');

    const tabs = panels.map((panel, idx) => {
      const key = panel.getAttribute('data-apk-tier') || `t${idx}`;
      const btn = el('button', 'se-apk-tier-btn', labelMap[key] || key);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
      btn.tabIndex = idx === 0 ? 0 : -1;
      panel.setAttribute('role', 'tabpanel');
      tablist.append(btn);
      return btn;
    });

    const selectTab = (nextIdx, moveFocus = false) => {
      const len = panels.length;
      activeIdx = ((nextIdx % len) + len) % len;
      panels.forEach((p, i) => {
        const active = i === activeIdx;
        p.hidden = !active;
        setAriaState(tabs[i], 'selected', active ? 'true' : 'false');
        tabs[i].tabIndex = active ? 0 : -1;
      });
      if (moveFocus) tabs[activeIdx].focus();
    };

    tabs.forEach((btn, idx) => btn.addEventListener('click', () => selectTab(idx), { signal }));

    tablist.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectTab(activeIdx + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectTab(activeIdx - 1, true);
        }
      },
      { signal },
    );

    const copyBioLabel = isZh ? '复制当前文本' : 'Copy Active Bio';
    const copyBioBtn = el('button', 'se-apk-copy-btn is-primary', copyBioLabel);
    copyBioBtn.type = 'button';

    const copyRow = el('div', 'se-apk-copy-row');
    const fallbackEl = el('code', 'se-apk-copy-fallback');
    fallbackEl.setAttribute('role', 'status');
    fallbackEl.tabIndex = 0;
    fallbackEl.hidden = true;

    copyBioBtn.addEventListener(
      'click',
      () => {
        const text = panels[activeIdx]?.textContent?.trim() || '';
        if (text) copyWithFallback(text, copyBioBtn, copyBioLabel, fallbackEl);
      },
      { signal },
    );

    toolbar.append(tablist, copyBioBtn);
    copyRow.append(fallbackEl);

    // Also add quick credit / contact chip copy button if actions exist
    const actionsWrap = root.querySelector('.se-actions');
    const contactLink = actionsWrap?.querySelector('a[href]');
    if (contactLink) {
      const rawHref = contactLink.getAttribute('href') || '';
      const contactVal = /^(mailto:|tel:)/i.test(rawHref)
        ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
        : `${contactLink.textContent?.trim() || ''} ${contactLink.href}`.trim();
      if (contactVal) {
        const chipLabel = isZh ? '复制联络/署名' : 'Copy Contact';
        const chipBtn = el('button', 'se-apk-copy-btn', chipLabel);
        chipBtn.type = 'button';
        chipBtn.addEventListener(
          'click',
          () => copyWithFallback(contactVal, chipBtn, chipLabel, fallbackEl),
          { signal },
        );
        copyRow.prepend(chipBtn);
      }
    }

    biosCol.prepend(toolbar);
    biosCol.append(copyRow);
    selectTab(0);
  }
}
