export function init({ root, params, signal }) {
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

  const sheet = root.querySelector('.se-al-sheet');
  const topEl = root.querySelector('.se-al-top');
  if (!sheet || !topEl) return;

  let quiet = params?.tracking === 'quiet';
  let soft = params?.paperTint === 'warm-dim';
  sheet.setAttribute('data-lt-quiet', String(quiet));
  sheet.setAttribute('data-lt-soft', String(soft));

  const ctrls = el('div', 'se-al-ctrls');
  const spBtn = el('button', 'se-al-ctrl', isZh ? '疏朗阅读行距' : 'Quiet Reading Spacing');
  spBtn.type = 'button';
  setAriaState(spBtn, 'pressed', String(quiet));

  const softBtn = el('button', 'se-al-ctrl', isZh ? '暗房柔光纸底' : 'Soft Paper Tint');
  softBtn.type = 'button';
  setAriaState(softBtn, 'pressed', String(soft));

  spBtn.addEventListener(
    'click',
    () => {
      quiet = !quiet;
      sheet.setAttribute('data-lt-quiet', String(quiet));
      setAriaState(spBtn, 'pressed', String(quiet));
    },
    { signal },
  );

  softBtn.addEventListener(
    'click',
    () => {
      soft = !soft;
      sheet.setAttribute('data-lt-soft', String(soft));
      setAriaState(softBtn, 'pressed', String(soft));
    },
    { signal },
  );

  ctrls.append(spBtn, softBtn);
  topEl.append(ctrls);
}
