function parseHighestSrc(img) {
  const rawSet = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of rawSet.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const match = (tokens[1] || '').match(/^(\d+)w$/);
    const w = match ? Number(match[1]) : 0;
    if (w >= bestW) {
      bestW = w;
      bestUrl = url;
    }
  }
  return bestUrl || img.currentSrc || img.getAttribute('src') || '';
}

function getLinearPalette() {
  const isLight = document.body?.dataset?.psbLight === 'true';
  return isLight ? { emptyRgb: [0.87, 0.86, 0.83] } : { emptyRgb: [0.06, 0.065, 0.08] };
}

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const THREE = globalThis.THREE;
  if (!THREE) return;

  const blockRoot = root.querySelector('.se-tfg');
  const ssrStage = root.querySelector('.se-tfg-stage');
  if (!blockRoot || !ssrStage) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = [...ssrStage.querySelectorAll('.se-tfg-item')]
    .map((node, idx) => {
      const img = node.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      const w = Number(img.getAttribute('width')) || img.naturalWidth || 1440;
      const h = Number(img.getAttribute('height')) || img.naturalHeight || 960;
      const rawCounter = node.querySelector('.se-counter')?.textContent?.trim() || '';
      const counter = rawCounter || String(idx + 1).padStart(2, '0');
      const caption = node.querySelector('.se-caption')?.textContent?.trim() || '';
      const exifLine = node.querySelector('.se-exif')?.textContent?.trim() || '';
      return {
        src,
        highSrc: parseHighestSrc(img),
        alt: img.getAttribute('alt') || caption || '',
        w,
        h,
        counter,
        caption,
        exifLine,
      };
    })
    .filter(Boolean);

  if (items.length === 0) return;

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
  let ribStyle = params?.ribPitch === 'broad' ? 'wide' : 'fine';
  let veilMode = params?.veilMode === 'full' ? 'full' : 'split';
  let activeIdx = 0;

  const shell = mk('div', 'se-3d-shell');
  const stageEl = mk('div', 'se-3d-glass-stage');
  stageEl.tabIndex = 0;
  stageEl.setAttribute('data-veil', veilMode);
  stageEl.setAttribute(
    'aria-label',
    tr(
      '长虹压花玻璃光学折射舞台，拖动或点击按钮推开玻璃帘查看原片',
      '長虹壓花玻璃光學折射舞台，拖動或點擊按鈕推開玻璃簾查看原片',
      'Fluted glass optical refraction stage; drag or toggle to inspect sharp image',
      'リブガラス光学屈折ステージ・ドラッグまたはボタンで原版を検視',
    ),
  );
  const canvasEl = mk('canvas', 'se-3d-canvas');
  stageEl.append(canvasEl);

  const probe = document.createElement('canvas');
  const probeGl =
    probe.getContext('webgl2') ||
    probe.getContext('webgl') ||
    probe.getContext('experimental-webgl');
  if (!probeGl) return;
  probeGl.getExtension?.('WEBGL_lose_context')?.loseContext?.();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  } catch {
    return;
  }

  const bar = mk('div', 'se-3d-bar');
  const copyBox = mk('div', 'se-3d-copy');
  const counterEl = mk('span', 'se-counter');
  const captionEl = mk('span', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  copyBox.append(counterEl, captionEl, exifEl);

  const ctrls = mk('div', 'se-3d-ctrls');
  const tabsWrap = mk('div', 'se-3d-tabs');
  tabsWrap.setAttribute('role', 'group');
  tabsWrap.setAttribute('aria-label', tr('选择画幅', '選擇畫幅', 'Select frame', '作品を選択'));

  const tabBtns = items.map((it, idx) => {
    const btn = mk('button', 'psb-mini-btn');
    btn.type = 'button';
    btn.textContent = String(idx + 1).padStart(2, '0');
    btn.setAttribute('aria-pressed', String(idx === 0));
    btn.classList.toggle('is-active', idx === 0);
    btn.setAttribute('aria-label', it.caption || `${tr('第', '第', 'Plate ', '作品 ')}${idx + 1}`);
    tabsWrap.append(btn);
    return btn;
  });

  const actsWrap = mk('div', 'se-3d-acts');
  const toggleBtn = mk('button', 'psb-btn');
  toggleBtn.type = 'button';

  const styleLabels = tr(
    [
      ['fine', '细密长虹'],
      ['wide', '宽棱压花'],
      ['frosted', '微雾亚克力'],
    ],
    [
      ['fine', '細密長虹'],
      ['wide', '寬稜壓花'],
      ['frosted', '微霧壓克力'],
    ],
    [
      ['fine', 'Fine Reeds'],
      ['wide', 'Wide Reeds'],
      ['frosted', 'Frosted'],
    ],
    [
      ['fine', '細縦リブ'],
      ['wide', '広縦リブ'],
      ['frosted', 'すりガラス調'],
    ],
  );
  const styleBtns = styleLabels.map(([key, label]) => {
    const btn = mk('button', 'psb-mini-btn');
    btn.type = 'button';
    btn.textContent = label;
    btn.setAttribute('data-style-key', key);
    btn.setAttribute('aria-pressed', String(key === ribStyle));
    btn.classList.toggle('is-active', key === ribStyle);
    actsWrap.append(btn);
    return btn;
  });

  const prevBtn = mk('button', 'psb-mini-btn');
  prevBtn.type = 'button';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', tr('上一张', '上一張', 'Previous', '前へ'));

  const nextBtn = mk('button', 'psb-mini-btn');
  nextBtn.type = 'button';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', tr('下一张', '下一張', 'Next', '次へ'));

  if (items.length > 1) {
    actsWrap.append(prevBtn, nextBtn);
  }
  actsWrap.append(toggleBtn);

  if (items.length > 1) ctrls.append(tabsWrap);
  ctrls.append(actsWrap);
  bar.append(copyBox, ctrls);
  shell.append(stageEl, bar);

  ssrStage.replaceWith(shell);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    uMap: { value: null },
    uHasTex: { value: 0 },
    uCanvasSize: { value: new THREE.Vector2(960, 550) },
    uPhotoSize: { value: new THREE.Vector2(items[0].w, items[0].h) },
    uEmptyColor: { value: new THREE.Color(...getLinearPalette().emptyRgb) },
    uSplit: { value: veilMode === 'split' ? 0.48 : 0.0 },
    uVeilMode: { value: veilMode === 'full' ? 1.0 : 0.0 },
    uStyle: { value: ribStyle === 'wide' ? 1.0 : 0.0 },
    uPointer: { value: new THREE.Vector2(0.5, 0.5) },
  };

  const vert = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  const frag = `
    precision highp float;
    uniform sampler2D uMap;
    uniform float uHasTex;
    uniform vec2 uCanvasSize;
    uniform vec2 uPhotoSize;
    uniform vec3 uEmptyColor;
    uniform float uSplit;
    uniform float uVeilMode;
    uniform float uStyle;
    uniform vec2 uPointer;
    varying vec2 vUv;

    vec2 coverUv(vec2 uv, vec2 canSize, vec2 texSize) {
      float canAspect = canSize.x / max(1.0, canSize.y);
      float texAspect = texSize.x / max(1.0, texSize.y);
      vec2 scale = vec2(1.0);
      if (canAspect > texAspect) {
        scale.y = texAspect / canAspect;
      } else {
        scale.x = canAspect / texAspect;
      }
      return (uv - 0.5) * scale + 0.5;
    }

    vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
    vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

    vec3 samplePhoto(vec2 cuv) {
      if (uHasTex < 0.5) return uEmptyColor;
      return toLinear(texture2D(uMap, clamp(cuv, 0.001, 0.999)).rgb);
    }

    void main() {
      vec2 baseCuv = coverUv(vUv, uCanvasSize, uPhotoSize);
      vec3 clearCol = samplePhoto(baseCuv);
      float glassMask = 0.0;
      if (uVeilMode < 0.5) {
        glassMask = uSplit > 0.004 ? 1.0 - smoothstep(uSplit - 0.002, uSplit + 0.002, vUv.x) : 0.0;
      } else {
        float aspect = uCanvasSize.x / max(1.0, uCanvasSize.y);
        float dist = length((vUv - uPointer) * vec2(aspect, 1.0));
        glassMask = smoothstep(0.14, 0.30, dist);
      }

      vec3 outCol = clearCol;
      if (glassMask > 0.001) {
        vec3 glassLin = vec3(0.0);
        float ribSpec = 0.0;
        if (uStyle > 1.5) {
          float r1 = fract(sin(dot(vUv * uCanvasSize, vec2(12.9898, 78.233))) * 43758.5453);
          float r2 = fract(sin(dot(vUv * uCanvasSize + 19.7, vec2(39.346, 11.135))) * 24634.6345);
          vec2 jit = (vec2(r1, r2) - 0.5) * 0.0065;
          vec2 tap = vec2(0.009, 0.009 * (uCanvasSize.x / max(1.0, uCanvasSize.y)));
          glassLin += samplePhoto(coverUv(vUv + jit, uCanvasSize, uPhotoSize)) * 0.28;
          glassLin += samplePhoto(coverUv(vUv + vec2(tap.x, 0.0) + jit * 0.5, uCanvasSize, uPhotoSize)) * 0.18;
          glassLin += samplePhoto(coverUv(vUv - vec2(tap.x, 0.0) + jit * 0.5, uCanvasSize, uPhotoSize)) * 0.18;
          glassLin += samplePhoto(coverUv(vUv + vec2(0.0, tap.y), uCanvasSize, uPhotoSize)) * 0.18;
          glassLin += samplePhoto(coverUv(vUv - vec2(0.0, tap.y), uCanvasSize, uPhotoSize)) * 0.18;
          float sheen = pow(max(0.0, 1.0 - length(vUv - vec2(uPointer.x * 0.8 + 0.1, 0.72))), 2.2);
          ribSpec = sheen * 0.048 + 0.014;
        } else {
          float ribs = uStyle > 0.5 ? 16.0 : 36.0;
          float amp = uStyle > 0.5 ? 0.025 : 0.0135;
          float phase = (vUv.x - 0.5) * ribs * 6.2831853;
          float slope = cos(phase);
          float crest = sin(phase);
          float dispX = -slope * amp + crest * amp * 0.22;
          float dispY = slope * 0.0022;
          float vBlur = 0.0065;
          vec2 cR = coverUv(vUv + vec2(dispX * 1.12, dispY), uCanvasSize, uPhotoSize);
          vec2 cG = coverUv(vUv + vec2(dispX, dispY), uCanvasSize, uPhotoSize);
          vec2 cB = coverUv(vUv + vec2(dispX * 0.88, -dispY), uCanvasSize, uPhotoSize);
          vec2 cTop = coverUv(vUv + vec2(dispX * 0.94, vBlur), uCanvasSize, uPhotoSize);
          vec2 cBot = coverUv(vUv + vec2(dispX * 0.94, -vBlur), uCanvasSize, uPhotoSize);
          vec3 core = vec3(samplePhoto(cR).r, samplePhoto(cG).g, samplePhoto(cB).b);
          vec3 softVert = 0.5 * (samplePhoto(cTop) + samplePhoto(cBot));
          glassLin = mix(core, softVert, 0.42);
          glassLin *= vec3(0.96, 0.99, 0.975);
          vec3 nGlass = normalize(vec3(slope * 0.62, 0.06 * sin(vUv.y * 10.0), 1.0));
          vec3 lDir = normalize(vec3((uPointer.x - 0.5) * 1.5 + 0.25, (uPointer.y - 0.5) * 0.7 + 0.55, 1.0));
          vec3 hDir = normalize(lDir + vec3(0.0, 0.0, 1.0));
          ribSpec = pow(max(0.0, dot(nGlass, hDir)), 24.0) * 0.16 + pow(abs(slope), 6.0) * 0.015;
        }
        glassLin += vec3(ribSpec);
        outCol = mix(clearCol, glassLin, glassMask);
      }

      if (uVeilMode < 0.5 && uSplit > 0.008 && uSplit < 0.992) {
        float pxDist = (vUv.x - uSplit) * uCanvasSize.x;
        if (pxDist <= 0.0 && pxDist > -2.2) {
          outCol += vec3(0.28) * (1.0 - smoothstep(0.0, 2.2, -pxDist));
        } else if (pxDist > 0.0 && pxDist < 8.5) {
          outCol *= mix(1.0, 0.72, 1.0 - smoothstep(0.0, 8.5, pxDist));
        }
      }
      gl_FragColor = vec4(toSrgb(outCol), 1.0);
    }
  `;

  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new THREE.Mesh(geo, mat);
  scene.add(quad);

  const texCache = new Map();
  let targetSplit = veilMode === 'split' ? 0.48 : 0.0;
  let curSplit = targetSplit;
  let targetPtrX = 0.5;
  let targetPtrY = 0.5;
  let curPtrX = 0.5;
  let curPtrY = 0.5;
  let drag = null;
  let rafId = 0;
  let isVisible = true;
  let disposed = false;

  const syncToggleLabel = () => {
    if (veilMode === 'full') {
      toggleBtn.textContent = tr('切换切幕模式', '切換切幕模式', 'Split Mode', '分割モード切替');
      return;
    }
    const hiddenNow = targetSplit < 0.08;
    toggleBtn.textContent = hiddenNow
      ? tr('覆上长虹玻璃', '覆上長虹玻璃', 'Cover with Glass', 'ガラスを戻す')
      : tr('推开玻璃帘', '推開玻璃簾', 'Slide Glass Away', 'ガラスを開く');
  };

  const syncMeta = (idx) => {
    activeIdx = ((idx % items.length) + items.length) % items.length;
    const it = items[activeIdx];
    counterEl.textContent = it.counter;
    captionEl.textContent = it.caption;
    exifEl.textContent = it.exifLine;
    tabBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === activeIdx));
      b.classList.toggle('is-active', i === activeIdx);
    });
    syncToggleLabel();
    return it;
  };

  const requestDraw = () => {
    if (disposed || rafId || !isVisible) return;
    rafId = requestAnimationFrame(tick);
  };

  function tick() {
    rafId = 0;
    if (disposed || !isVisible) return;
    let moving = false;
    const ds = targetSplit - curSplit;
    if (Math.abs(ds) > 0.0005) {
      curSplit += ds * 0.22;
      moving = true;
    } else {
      curSplit = targetSplit;
    }
    const dx = targetPtrX - curPtrX;
    const dy = targetPtrY - curPtrY;
    if (Math.abs(dx) > 0.0005 || Math.abs(dy) > 0.0005) {
      curPtrX += dx * 0.22;
      curPtrY += dy * 0.22;
      moving = true;
    } else {
      curPtrX = targetPtrX;
      curPtrY = targetPtrY;
    }
    uniforms.uSplit.value = curSplit;
    uniforms.uPointer.value.set(curPtrX, curPtrY);
    renderer.render(scene, camera);
    if (moving) requestDraw();
  }

  const loadTexture = (idx) => {
    const it = syncMeta(idx);
    const cached = texCache.get(it.highSrc);
    if (cached) {
      uniforms.uMap.value = cached;
      uniforms.uPhotoSize.value.set(
        cached.image?.naturalWidth || it.w,
        cached.image?.naturalHeight || it.h,
      );
      uniforms.uHasTex.value = 1;
      requestDraw();
      return;
    }
    uniforms.uHasTex.value = 0;
    uniforms.uPhotoSize.value.set(it.w, it.h);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = true;
      tex.anisotropy = Math.min(4, renderer.capabilities?.getMaxAnisotropy?.() || 1);
      tex.needsUpdate = true;
      texCache.set(it.highSrc, tex);
      if (items[activeIdx]?.highSrc === it.highSrc) {
        uniforms.uMap.value = tex;
        uniforms.uPhotoSize.value.set(img.naturalWidth || it.w, img.naturalHeight || it.h);
        uniforms.uHasTex.value = 1;
        requestDraw();
      }
    };
    img.src = it.highSrc;
  };

  const resize = () => {
    if (disposed) return;
    const w = Math.max(240, stageEl.clientWidth || 960);
    const h = Math.max(180, stageEl.clientHeight || 540);
    renderer.setSize(w, h, false);
    uniforms.uCanvasSize.value.set(w, h);
    requestDraw();
  };

  stageEl.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      drag = { id: e.pointerId, startX: e.clientX, moved: false };
      try {
        stageEl.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointermove',
    (e) => {
      const rect = stageEl.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, 1.0 - (e.clientY - rect.top) / Math.max(1, rect.height)));
      targetPtrX = nx;
      targetPtrY = ny;
      if (drag && e.pointerId === drag.id && veilMode === 'split') {
        if (Math.abs(e.clientX - drag.startX) > 4) {
          drag.moved = true;
          targetSplit = Math.max(0.0, Math.min(0.94, nx));
          syncToggleLabel();
        }
      }
      requestDraw();
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointerup',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const moved = drag.moved;
      drag = null;
      if (!moved && veilMode === 'split') {
        targetSplit = targetSplit < 0.08 ? 0.48 : 0.0;
        syncToggleLabel();
        requestDraw();
      }
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointercancel',
    () => {
      drag = null;
    },
    { signal },
  );

  stageEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowLeft' && veilMode === 'split') {
        e.preventDefault();
        targetSplit = Math.max(0.0, targetSplit - 0.14);
        syncToggleLabel();
        requestDraw();
      } else if (e.key === 'ArrowRight' && veilMode === 'split') {
        e.preventDefault();
        targetSplit = Math.min(0.94, targetSplit + 0.14);
        syncToggleLabel();
        requestDraw();
      }
    },
    { signal },
  );

  toggleBtn.addEventListener(
    'click',
    () => {
      if (veilMode === 'full') {
        veilMode = 'split';
        uniforms.uVeilMode.value = 0.0;
        targetSplit = 0.48;
      } else {
        targetSplit = targetSplit < 0.08 ? 0.48 : 0.0;
      }
      stageEl.setAttribute('data-veil', veilMode);
      syncToggleLabel();
      requestDraw();
    },
    { signal },
  );

  styleBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const key = btn.getAttribute('data-style-key') || 'fine';
        ribStyle = key;
        uniforms.uStyle.value = key === 'wide' ? 1.0 : key === 'frosted' ? 2.0 : 0.0;
        styleBtns.forEach((b) => {
          const on = b.getAttribute('data-style-key') === key;
          b.setAttribute('aria-pressed', String(on));
          b.classList.toggle('is-active', on);
        });
        requestDraw();
      },
      { signal },
    );
  });

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => loadTexture(idx), { signal });
  });

  prevBtn.addEventListener('click', () => loadTexture(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => loadTexture(activeIdx + 1), { signal });

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(resize);
    ro.observe(stageEl);
  }
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        isVisible = entry ? entry.isIntersecting : true;
        if (isVisible) requestDraw();
      },
      { threshold: 0.02 },
    );
    io.observe(stageEl);
  }

  let mo = null;
  if (typeof MutationObserver !== 'undefined' && document.body) {
    mo = new MutationObserver(() => {
      uniforms.uEmptyColor.value.setRGB(...getLinearPalette().emptyRgb);
      requestDraw();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-psb-light'] });
  }

  resize();
  loadTexture(0);

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
      mo?.disconnect();
      texCache.forEach((t) => {
        try {
          t.dispose();
        } catch {
          // ignore
        }
      });
      texCache.clear();
      geo.dispose();
      mat.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      shell.replaceWith(ssrStage);
    },
    { once: true },
  );
}
