export function init({ root, signal, reducedMotion }) {
  const seRoot = root.querySelector('.se-root');
  if (!seRoot) return;
  const inst =
    seRoot.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const nodes = Array.from(seRoot.querySelectorAll('.se-tlmtr-station'));
  if (nodes.length === 0) return;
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
  function setVar(el, name, val) {
    if (!el) return;
    el.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      el.style.setProperty('--' + inst + '-' + name.slice(2), val);
    }
  }
  function pad2(n) {
    return String(n).padStart(2, '0');
  }
  function readNodeMeta(node, idx) {
    const img = node.querySelector('img');
    const link = node.querySelector('a.se-tile-link');
    const num = node.querySelector('.se-counter')?.textContent?.trim() || pad2(idx + 1);
    const cap = node.querySelector('.se-caption')?.textContent?.trim() || '';
    const exif = node.querySelector('.se-exif')?.textContent?.trim() || '';
    const note = node.querySelector('.se-prose')?.textContent?.trim() || '';
    const href = link?.getAttribute('href') || '';
    return { img, link, num, cap, exif, note, href };
  }

  let activeIdx = 0;
  const scrollWrap = null;

  const bar = makeEl('div', 'se-tl-bar');
  const pillsWrap = makeEl('div', 'se-tl-pills');
  pillsWrap.setAttribute('role', 'group');
  pillsWrap.setAttribute(
    'aria-label',
    tr('时间轴节点', '時間軸節點', 'Timeline nodes', 'タイムラインノード'),
  );
  const ctrlsWrap = makeEl('div', 'se-tl-ctrls');
  const counterEl = makeEl('span', 'se-counter', '01 / ' + pad2(nodes.length));
  const prevBtn = makeEl('button', 'se-tl-btn', '←');
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', tr('上一节点', '上一節點', 'Previous node', '前のノード'));
  const nextBtn = makeEl('button', 'se-tl-btn', '→');
  nextBtn.type = 'button';
  nextBtn.setAttribute('aria-label', tr('下一节点', '下一節點', 'Next node', '次のノード'));
  if (nodes.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }
  ctrlsWrap.append(counterEl, prevBtn, nextBtn);

  const pills = nodes.map((node, idx) => {
    const meta = readNodeMeta(node, idx);
    const btn = makeEl('button', 'se-tl-pill', meta.num);
    btn.type = 'button';
    setPressed(btn, idx === 0);
    btn.addEventListener('click', () => activate(idx, true), { signal });
    pillsWrap.append(btn);
    return btn;
  });

  bar.append(pillsWrap, ctrlsWrap);
  const mp = seRoot.querySelector('.se-tlmtr-map');
  if (mp) mp.before(bar);
  else seRoot.prepend(bar);

  const stagePanel = makeEl('div', 'se-tl-stage-panel');
  stagePanel.setAttribute('aria-live', 'polite');
  const stageImgWrap = makeEl('div', 'se-tl-stage-imgwrap');
  const stageImg = makeEl('img');
  stageImgWrap.append(stageImg);
  const stageInfo = makeEl('div', 'se-tl-stage-info');
  const stageNum = makeEl('span', 'se-counter');
  const stageCap = makeEl('strong', 'se-caption');
  const stageExif = makeEl('span', 'se-exif');
  const stageNote = makeEl('p', 'se-prose');
  const stageLink = makeEl('a', 'se-tl-stage-link', 'VIEW WORK ↗');
  stageInfo.append(stageNum, stageCap, stageExif, stageNote, stageLink);
  stagePanel.append(stageImgWrap, stageInfo);
  bar.after(stagePanel);

  function activate(rawIdx, doScroll = false) {
    if (nodes.length === 0) return;
    activeIdx = ((rawIdx % nodes.length) + nodes.length) % nodes.length;
    nodes.forEach((node, idx) => {
      const isAct = idx === activeIdx;
      node.dataset.active = String(isAct);
      node.dataset.passed = String(idx <= activeIdx);
      node.setAttribute('aria-current', isAct ? 'step' : 'false');
    });
    pills.forEach((p, idx) => setPressed(p, idx === activeIdx));
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(nodes.length);
    if (doScroll) {
      nodes[activeIdx]?.scrollIntoView?.({
        block: 'nearest',
        inline: 'center',
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }

    const actMeta = readNodeMeta(nodes[activeIdx], activeIdx);
    if (actMeta.img) {
      stageImg.src = actMeta.img.currentSrc || actMeta.img.getAttribute('src') || '';
      stageImg.alt = actMeta.img.getAttribute('alt') || '';
      if (actMeta.img.naturalWidth || actMeta.img.getAttribute('width')) {
        stageImg.width =
          Number(actMeta.img.getAttribute('width')) || actMeta.img.naturalWidth || 1200;
        stageImg.height =
          Number(actMeta.img.getAttribute('height')) || actMeta.img.naturalHeight || 800;
      }
    }
    stageNum.textContent = actMeta.num + ' / ' + pad2(nodes.length);
    stageCap.textContent = actMeta.cap;
    stageCap.hidden = !actMeta.cap;
    stageExif.textContent = actMeta.exif;
    stageExif.hidden = !actMeta.exif;
    stageNote.textContent = actMeta.note;
    stageNote.hidden = !actMeta.note;
    if (actMeta.href) {
      stageLink.setAttribute('href', actMeta.href);
      stageLink.hidden = false;
    } else {
      stageLink.removeAttribute('href');
      stageLink.hidden = true;
    }
  }

  prevBtn.addEventListener(
    'click',
    () => {
      activate(activeIdx - 1, true);
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      activate(activeIdx + 1, true);
    },
    { signal },
  );

  nodes.forEach((node, idx) => {
    node.addEventListener(
      'pointerenter',
      () => {
        activate(idx, false);
      },
      { signal },
    );
    node.addEventListener(
      'focusin',
      () => {
        activate(idx, false);
      },
      { signal },
    );
    node.addEventListener(
      'click',
      () => {
        activate(idx, false);
      },
      { signal },
    );
  });

  if (scrollWrap) {
    scrollWrap.setAttribute('tabindex', '0');
    scrollWrap.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activate(activeIdx + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activate(activeIdx - 1, true);
        }
      },
      { signal },
    );
    let scrollTick = 0;
    scrollWrap.addEventListener(
      'scroll',
      () => {
        if (scrollTick) return;
        scrollTick = window.requestAnimationFrame(() => {
          scrollTick = 0;
          if (!scrollWrap.isConnected) return;
          const maxScroll = Math.max(1, scrollWrap.scrollWidth - scrollWrap.clientWidth);
          const pct = Math.min(100, Math.max(0, (scrollWrap.scrollLeft / maxScroll) * 100));
          setVar(seRoot, '--tl-progress', pct.toFixed(1) + '%');
        });
      },
      { passive: true, signal },
    );
    signal.addEventListener(
      'abort',
      () => {
        if (scrollTick) cancelAnimationFrame(scrollTick);
      },
      { once: true },
    );
  }

  if (typeof IntersectionObserver === 'function' && nodes.length > 1) {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.45) {
            const idx = nodes.indexOf(entry.target);
            if (idx !== -1 && idx !== activeIdx) {
              activate(idx, false);
            }
          }
        }
      },
      { threshold: [0.45] },
    );
    nodes.forEach((n) => io.observe(n));
    signal.addEventListener('abort', () => io.disconnect(), { once: true });
  }

  activate(0, false);
}
