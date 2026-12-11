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

  // QR zoom toggle if QR badges are present
  const qrsWrap = root.querySelector('.se-avc-qrs');
  if (qrsWrap && qrsWrap.querySelector('img')) {
    let zoomed = false;
    const zoomBtn = el(
      'button',
      'se-avc-qr-btn',
      tr('放大二维码', '放大 QR Code', 'Enlarge QR', 'QRコードを拡大'),
    );
    zoomBtn.type = 'button';
    setAriaState(zoomBtn, 'expanded', 'false');
    zoomBtn.addEventListener(
      'click',
      () => {
        zoomed = !zoomed;
        qrsWrap.setAttribute('data-qr-zoom', String(zoomed));
        setAriaState(zoomBtn, 'expanded', String(zoomed));
        zoomBtn.textContent = zoomed
          ? tr('收起二维码', '收合 QR Code', 'Shrink QR', 'QRコードを縮小')
          : tr('放大二维码', '放大 QR Code', 'Enlarge QR', 'QRコードを拡大');
      },
      { signal },
    );
    qrsWrap.append(zoomBtn);
  }

  // Visiting card copy & contact copy
  const card = root.querySelector('.se-avc-card');
  let actions = root.querySelector('.se-avc-links');
  if (!actions && card) {
    actions = el('div', 'se-actions se-avc-links');
    card.append(actions);
  }
  if (card && actions) {
    const fallback = el('code', 'se-avc-copy-fallback');
    fallback.setAttribute('role', 'status');
    fallback.tabIndex = 0;
    fallback.hidden = true;

    const doCopy = async (text, btn, idleLabel) => {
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
        btn.textContent = tr('已复制 ✓', '已複製 ✓', 'Copied ✓', 'コピー済み ✓');
        fallback.hidden = true;
        const t = setTimeout(() => {
          btn.textContent = idleLabel;
          timers.delete(t);
        }, 1800);
        timers.add(t);
      } else {
        fallback.textContent = tr(
          `请手动复制：${text}`,
          `請手動複製：${text}`,
          `Copy manually: ${text}`,
          `手動でコピー：${text}`,
        );
        fallback.hidden = false;
      }
    };

    const copyCardLabel = tr(
      '复制整张名片',
      '複製整張名片',
      'Copy Visiting Card',
      '名刺全体をコピー',
    );
    const copyCardBtn = el('button', 'se-avc-copy-btn', copyCardLabel);
    copyCardBtn.type = 'button';
    copyCardBtn.addEventListener(
      'click',
      () => {
        const title = root.querySelector('.se-avc-title')?.textContent?.trim() || '';
        const cols = Array.from(root.querySelectorAll('.se-avc-col'))
          .map((c) => c.textContent?.trim() || '')
          .filter(Boolean);
        const links = Array.from(root.querySelectorAll('.se-avc-links a[href]')).map((a) => {
          const raw = a.getAttribute('href') || '';
          const val = /^(mailto:|tel:)/i.test(raw) ? raw.replace(/^(mailto:|tel:)/i, '') : a.href;
          return `${a.textContent?.trim() || ''}: ${val}`;
        });
        const payload = [title, ...cols, ...links].filter(Boolean).join('\n');
        if (payload) doCopy(payload, copyCardBtn, copyCardLabel);
      },
      { signal },
    );
    actions.append(copyCardBtn);

    const emailLink = Array.from(root.querySelectorAll('.se-avc-links a[href]')).find((a) =>
      /^(mailto:|tel:)/i.test(a.getAttribute('href') || ''),
    );
    if (emailLink) {
      const val = (emailLink.getAttribute('href') || '').replace(/^(mailto:|tel:)/i, '').trim();
      if (val) {
        const contactLabel = tr('复制联系方式', '複製聯絡方式', 'Copy Contact', '連絡先をコピー');
        const contactBtn = el('button', 'se-avc-copy-btn', contactLabel);
        contactBtn.type = 'button';
        contactBtn.addEventListener('click', () => doCopy(val, contactBtn, contactLabel), {
          signal,
        });
        actions.append(contactBtn);
      }
    }

    actions.append(fallback);
  }
}
