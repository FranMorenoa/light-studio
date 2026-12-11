export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-cinema-reel-stage') || root;
  const wrap = host.querySelector('.se-hcrs-wrap');
  const reel = host.querySelector('.se-hcrs-reel');
  const items = [...host.querySelectorAll('.se-hcrs-item')];
  if (!wrap || !reel || items.length === 0) return;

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

  const aspects = [
    { key: 'natural', label: tr('原比例', '原比例', 'Natural', 'オリジナル') },
    { key: 'scope-235', label: '2.35:1' },
    { key: 'classic-32', label: '3:2' },
    { key: 'square-11', label: '1:1' },
  ];

  let activeAspect =
    typeof params?.aspectPreset === 'string' && aspects.some((a) => a.key === params.aspectPreset)
      ? params.aspectPreset
      : 'natural';
  let activeIdx = 0;

  const bar = document.createElement('div');
  bar.className = 'se-hcrs-toolbar';

  const tabGroup = document.createElement('div');
  tabGroup.className = 'se-hcrs-tabs';
  tabGroup.setAttribute('role', 'tablist');
  tabGroup.setAttribute(
    'aria-label',
    tr('切换画幅比例', '切換畫幅比例', 'Switch aspect ratio', 'アスペクト比を切り替え'),
  );

  const tabBtns = aspects.map((asp) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'se-hcrs-tab';
    btn.setAttribute('role', 'tab');
    btn.textContent = asp.label;
    btn.addEventListener(
      'click',
      () => {
        activeAspect = asp.key;
        syncAspect();
      },
      { signal },
    );
    tabGroup.append(btn);
    return { key: asp.key, btn };
  });

  bar.append(tabGroup);

  let readoutEl = null;
  if (items.length > 1) {
    const stepWrap = document.createElement('div');
    stepWrap.className = 'se-hcrs-steps';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'se-hcrs-step';
    prevBtn.setAttribute('aria-label', tr('上一帧', '上一幀', 'Previous frame', '前のフレーム'));
    prevBtn.textContent = '‹';

    readoutEl = document.createElement('span');
    readoutEl.className = 'se-counter se-hcrs-count';

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'se-hcrs-step';
    nextBtn.setAttribute('aria-label', tr('下一帧', '下一幀', 'Next frame', '次のフレーム'));
    nextBtn.textContent = '›';

    prevBtn.addEventListener('click', () => syncFrame(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => syncFrame(activeIdx + 1), { signal });
    stepWrap.append(prevBtn, readoutEl, nextBtn);
    bar.append(stepWrap);
  }

  stamp(bar);
  wrap.append(bar);

  const syncAspect = () => {
    host.setAttribute('data-psb-param-aspectpreset', activeAspect);
    tabBtns.forEach(({ key, btn }) => {
      const on = key === activeAspect;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('data-pressed', on ? 'true' : 'false');
    });
  };

  const syncFrame = (next) => {
    const norm = ((next % items.length) + items.length) % items.length;
    activeIdx = norm;
    items.forEach((item, idx) => {
      item.classList.toggle('is-active', idx === norm);
      item.setAttribute('aria-hidden', idx === norm ? 'false' : 'true');
    });
    if (readoutEl) {
      readoutEl.textContent = `${String(norm + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    }
  };

  tabGroup.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const idx = aspects.findIndex((a) => a.key === activeAspect);
      const next =
        (((idx + (e.key === 'ArrowRight' ? 1 : -1)) % aspects.length) + aspects.length) %
        aspects.length;
      activeAspect = aspects[next].id;
      syncAspect();
      tabBtns[next]?.btn.focus({ preventScroll: true });
    },
    { signal },
  );

  syncAspect();
  syncFrame(0);
}
