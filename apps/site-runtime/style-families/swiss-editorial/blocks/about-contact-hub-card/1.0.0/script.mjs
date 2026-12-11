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
  const loc = (() => {
    const docLang = (document?.documentElement?.lang || '').toLowerCase();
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

  const timers = new Set();
  signal.addEventListener('abort', () => {
    for (const t of timers) clearTimeout(t);
    timers.clear();
  });

  // One-click copy button per channel row
  const channels = Array.from(root.querySelectorAll('.se-hub-channel'));
  const copyIdle = tr('复制', '複製', 'Copy', 'コピー');
  channels.forEach((row) => {
    const link = row.querySelector('a[href]');
    if (!link) return;
    const rawHref = link.getAttribute('href') || '';
    const copyVal = /^(mailto:|tel:)/i.test(rawHref)
      ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
      : `${link.querySelector('.se-hub-label')?.textContent?.trim() || ''} (${link.href})`.trim();
    if (!copyVal) return;

    const btn = el('button', 'se-hub-copy-btn', copyIdle);
    btn.type = 'button';
    btn.setAttribute('aria-label', `${copyIdle} ${link.textContent?.trim() || ''}`);
    const fallback = el('code', 'se-hub-copy-fallback');
    fallback.setAttribute('role', 'status');
    fallback.tabIndex = 0;
    fallback.hidden = true;

    btn.addEventListener(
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
        if (copied) {
          btn.textContent = tr('已复制 ✓', '已複製 ✓', 'Copied ✓', 'コピー済み ✓');
          fallback.hidden = true;
          const t = setTimeout(() => {
            btn.textContent = copyIdle;
            timers.delete(t);
          }, 1800);
          timers.add(t);
        } else {
          fallback.textContent = tr(
            `请手动复制：${copyVal}`,
            `請手動複製：${copyVal}`,
            `Copy manually: ${copyVal}`,
            `手動でコピー：${copyVal}`,
          );
          fallback.hidden = false;
        }
      },
      { signal },
    );
    row.append(btn, fallback);
  });

  // Dual-QR tab switcher when 2+ QR images exist
  const qrCol = root.querySelector('.se-hub-qrcol');
  const qrs = Array.from(root.querySelectorAll('.se-hub-qr'));
  if (qrCol && qrs.length > 1) {
    const tablist = el('div', 'se-hub-qrtabs');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute(
      'aria-label',
      tr('二维码切换', 'QR Code 切換', 'QR Switcher', 'QRコード切替'),
    );

    let activeIdx = 0;
    const tabs = qrs.map((_, idx) => {
      const btn = el('button', 'se-hub-qrtab', `QR 0${idx + 1}`);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
      btn.tabIndex = idx === 0 ? 0 : -1;
      tablist.append(btn);
      return btn;
    });

    const selectQr = (nextIdx, moveFocus = false) => {
      const len = qrs.length;
      activeIdx = ((nextIdx % len) + len) % len;
      qrs.forEach((item, i) => {
        const active = i === activeIdx;
        item.hidden = !active;
        setAriaState(tabs[i], 'selected', active ? 'true' : 'false');
        tabs[i].tabIndex = active ? 0 : -1;
      });
      if (moveFocus) tabs[activeIdx].focus();
    };

    tabs.forEach((btn, idx) => btn.addEventListener('click', () => selectQr(idx), { signal }));
    tablist.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectQr(activeIdx + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectQr(activeIdx - 1, true);
        }
      },
      { signal },
    );

    qrCol.prepend(tablist);
    selectQr(0);
  }
}
