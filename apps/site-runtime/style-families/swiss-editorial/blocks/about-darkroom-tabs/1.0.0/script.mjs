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

  const foldersWrap = root.querySelector('.se-at-folders');
  const folders = Array.from(root.querySelectorAll('.se-at-folder')).filter((f) => {
    const prose = f.querySelector('.se-prose');
    return prose && prose.textContent.trim().length > 0;
  });

  if (foldersWrap && folders.length > 0) {
    foldersWrap.setAttribute('data-enhanced', 'true');
    const bar = el('div', 'se-at-tabs-bar');
    const tablist = el('div', 'se-at-tablist');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', isZh ? '档案页签' : 'Dossier tabs');

    const tabs = folders.map((folder, idx) => {
      const idxText =
        folder.querySelector('.se-at-idx')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
      const labelText =
        folder.querySelector('.se-at-label')?.textContent?.trim() || `TAB ${idx + 1}`;
      const btn = el('button', 'se-at-tab-btn');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
      btn.tabIndex = idx === 0 ? 0 : -1;
      btn.append(el('span', 'se-at-idx', idxText), el('span', 'se-at-tab-lbl', labelText));
      tablist.append(btn);
      folder.setAttribute('role', 'tabpanel');
      return btn;
    });

    let activeIdx = 0;
    const selectTab = (nextIdx, moveFocus = false) => {
      const len = folders.length;
      activeIdx = ((nextIdx % len) + len) % len;
      folders.forEach((f, i) => {
        const active = i === activeIdx;
        f.hidden = !active;
        const btn = tabs[i];
        setAriaState(btn, 'selected', active ? 'true' : 'false');
        btn.tabIndex = active ? 0 : -1;
      });
      if (moveFocus) tabs[activeIdx].focus();
    };

    tabs.forEach((btn, idx) => {
      btn.addEventListener('click', () => selectTab(idx), { signal });
    });

    tablist.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectTab(activeIdx + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectTab(activeIdx - 1, true);
        } else if (e.key === 'Home') {
          e.preventDefault();
          selectTab(0, true);
        } else if (e.key === 'End') {
          e.preventDefault();
          selectTab(folders.length - 1, true);
        }
      },
      { signal },
    );

    bar.append(tablist);

    if (folders.length > 1) {
      const stepper = el('div', 'se-at-stepper');
      const prevBtn = el('button', 'se-at-step-btn', '←');
      prevBtn.type = 'button';
      prevBtn.setAttribute('aria-label', isZh ? '上一页签' : 'Previous tab');
      const nextBtn = el('button', 'se-at-step-btn', '→');
      nextBtn.type = 'button';
      nextBtn.setAttribute('aria-label', isZh ? '下一页签' : 'Next tab');
      prevBtn.addEventListener('click', () => selectTab(activeIdx - 1), { signal });
      nextBtn.addEventListener('click', () => selectTab(activeIdx + 1), { signal });
      stepper.append(prevBtn, nextBtn);
      bar.append(stepper);
    }

    foldersWrap.prepend(bar);
    selectTab(0);
  }

  // Contact / Action one-click copy with smooth inline selectable fallback
  const actionsWrap = root.querySelector('.se-actions');
  const actionLinks = Array.from(root.querySelectorAll('.se-actions a[href]'));
  const copyTarget =
    actionLinks.find((a) => /^(mailto:|tel:)/i.test(a.getAttribute('href') || '')) ||
    actionLinks[0];
  if (actionsWrap && copyTarget) {
    const rawHref = copyTarget.getAttribute('href') || '';
    const copyVal = /^(mailto:|tel:)/i.test(rawHref)
      ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
      : `${copyTarget.textContent?.trim() || ''} ${copyTarget.href}`.trim();
    if (copyVal) {
      const copyBtn = el('button', 'se-at-copy-btn', isZh ? '复制联络方式' : 'Copy Contact');
      copyBtn.type = 'button';
      const status = el('code', 'se-at-copy-status');
      status.setAttribute('role', 'status');
      status.tabIndex = 0;
      status.hidden = true;
      let timer = null;
      signal.addEventListener('abort', () => {
        if (timer) clearTimeout(timer);
      });
      copyBtn.addEventListener(
        'click',
        async () => {
          let copied = false;
          try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
              await navigator.clipboard.writeText(copyVal);
              copied = true;
            }
          } catch {
            copied = false;
          }
          if (timer) clearTimeout(timer);
          if (copied) {
            copyBtn.textContent = isZh ? '已复制 ✓' : 'Copied ✓';
            status.hidden = true;
            timer = setTimeout(() => {
              copyBtn.textContent = isZh ? '复制联络方式' : 'Copy Contact';
            }, 1800);
          } else {
            status.textContent = isZh ? `请手动复制：${copyVal}` : `Copy manually: ${copyVal}`;
            status.hidden = false;
          }
        },
        { signal },
      );
      actionsWrap.append(copyBtn, status);
    }
  }
}
