const LABELS = {
  'zh-CN': { nav: '纪年节点跳转', prev: '上一节点', next: '下一节点' },
  'zh-TW': { nav: '紀年節點跳轉', prev: '上一節點', next: '下一節點' },
  en: { nav: 'Chronology nodes', prev: 'Previous node', next: 'Next node' },
  ja: { nav: '年表ノード移動', prev: '前のノード', next: '次のノード' },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-tl-horizontal');
  const controlsSlot = host?.querySelector('.se-tlhz-controls');
  const ruler = host?.querySelector('.se-tlhz-ruler');
  const nodes = [...(host?.querySelectorAll('.se-tlhz-node') || [])];
  if (!host || !controlsSlot || !ruler || nodes.length === 0) return;

  const t = LABELS[pickLocale()];
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };

  host.setAttribute('data-enhanced', 'true');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const pad2 = (n) => String(n).padStart(2, '0');
  let activeIdx = 0;

  const bar = document.createElement('div');
  bar.className = 'se-tlhz-bar';

  const pillsWrap = document.createElement('div');
  pillsWrap.className = 'se-tlhz-pills';
  pillsWrap.setAttribute('role', 'group');
  pillsWrap.setAttribute('aria-label', t.nav);

  const ctrlsWrap = document.createElement('div');
  ctrlsWrap.className = 'se-tlhz-ctrls';

  const counterEl = document.createElement('span');
  counterEl.className = 'se-meta';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'se-tlhz-btn';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', t.prev);

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'se-tlhz-btn';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', t.next);

  if (nodes.length <= 1) {
    prevBtn.disabled = true;
    nextBtn.disabled = true;
  }

  const pills = [];
  const activate = (rawIdx, doScroll = false) => {
    activeIdx = ((rawIdx % nodes.length) + nodes.length) % nodes.length;
    nodes.forEach((node, idx) => {
      const on = idx === activeIdx;
      node.setAttribute('data-active', on ? 'true' : 'false');
    });
    pills.forEach((pill, idx) => {
      const val = idx === activeIdx ? 'step' : 'false';
      pill.setAttribute('aria-current', val);
      pill.setAttribute('data-current', val);
    });
    counterEl.textContent = `${pad2(activeIdx + 1)} / ${pad2(nodes.length)}`;
    if (doScroll) {
      nodes[activeIdx]?.scrollIntoView?.({
        block: 'nearest',
        inline: 'center',
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  };

  nodes.forEach((node, idx) => {
    const label = node.querySelector('.se-counter')?.textContent?.trim() || pad2(idx + 1);
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'se-tlhz-pill';
    pill.textContent = label;
    pill.setAttribute('aria-current', idx === 0 ? 'step' : 'false');
    pill.addEventListener('click', () => activate(idx, true), { signal });
    pillsWrap.append(pill);
    pills.push(pill);

    node.addEventListener('focusin', () => activate(idx, false), { signal });
    node.addEventListener('pointerenter', () => activate(idx, false), { signal });
  });

  ctrlsWrap.append(counterEl, prevBtn, nextBtn);
  bar.append(pillsWrap, ctrlsWrap);
  stamp(bar);
  controlsSlot.append(bar);

  prevBtn.addEventListener('click', () => activate(activeIdx - 1, true), { signal });
  nextBtn.addEventListener('click', () => activate(activeIdx + 1, true), { signal });

  const onKey = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      activate(activeIdx + 1, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      activate(activeIdx - 1, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      activate(0, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      activate(nodes.length - 1, true);
    }
  };
  ruler.addEventListener('keydown', onKey, { signal });
  bar.addEventListener('keydown', onKey, { signal });

  activate(0, false);
}
