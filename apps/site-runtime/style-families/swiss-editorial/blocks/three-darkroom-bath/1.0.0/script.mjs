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

  const blockRoot = root.querySelector('.se-tdb');
  const ssrTrays = root.querySelector('.se-tdb-trays');
  if (!blockRoot || !ssrTrays) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = [...ssrTrays.querySelectorAll('.se-tdb-tray')]
    .map((node, idx) => {
      const img = node.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      const w = Number(img.getAttribute('width')) || img.naturalWidth || 1440;
      const h = Number(img.getAttribute('height')) || img.naturalHeight || 960;
      const counter =
        node.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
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
  let bathTone = params?.bathTone === 'warm' ? 'warm' : 'natural';
  let rippleStrength = params?.rippleMode === 'deep' ? 1.85 : 1.0;
  let activeIdx = 0;

  const shell = mk('div', 'se-3d-shell');
  const stageEl = mk('div', 'se-3d-bath-stage');
  stageEl.tabIndex = 0;
  stageEl.setAttribute(
    'aria-label',
    tr(
      '暗房显影液面微波舞台，滑动或点击激起显影液面涟漪',
      '暗房顯影液面微波舞台，滑動或點擊激起顯影液面漣漪',
      'Darkroom developer surface; hover or tap to trigger liquid ripples',
      '暗室現像液の波紋ステージ・スワイプまたはタップで波紋を発生',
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
  tabsWrap.setAttribute(
    'aria-label',
    tr('选择显影画幅', '選擇顯影畫幅', 'Select developer plate', '現像作品を選択'),
  );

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
  const toneBtn = mk('button', 'psb-mini-btn');
  toneBtn.type = 'button';
  toneBtn.setAttribute('aria-pressed', String(bathTone === 'warm'));
  toneBtn.classList.toggle('is-active', bathTone === 'warm');
  toneBtn.textContent = tr('温调琥珀液', '溫調琥珀液', 'Warm Amber Bath', '温調アンバー現像');

  const prevBtn = mk('button', 'psb-mini-btn');
  prevBtn.type = 'button';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', tr('上一帧', '上一幀', 'Previous', '前へ'));

  const nextBtn = mk('button', 'psb-btn');
  nextBtn.type = 'button';
  nextBtn.textContent = tr('下一帧显影 →', '下一幀顯影 →', 'Develop Next →', '次のコマを現像 →');

  actsWrap.append(toneBtn);
  if (items.length > 1) {
    actsWrap.append(prevBtn, nextBtn);
    ctrls.append(tabsWrap);
  }
  ctrls.append(actsWrap);
  bar.append(copyBox, ctrls);
  shell.append(stageEl, bar);

  ssrTrays.replaceWith(shell);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const ripples = Array.from({ length: 6 }, () => new THREE.Vector4(0.5, 0.5, -10, 0));

  const uniforms = {
    uMapA: { value: null },
    uMapB: { value: null },
    uHasA: { value: 0 },
    uHasB: { value: 0 },
    uSizeA: { value: new THREE.Vector2(items[0].w, items[0].h) },
    uSizeB: { value: new THREE.Vector2(items[0].w, items[0].h) },
    uCanvasSize: { value: new THREE.Vector2(960, 600) },
    uEmptyColor: { value: new THREE.Color(...getLinearPalette().emptyRgb) },
    uTime: { value: 0 },
    uMix: { value: 1.0 },
    uStrength: { value: rippleStrength },
    uWarm: { value: bathTone === 'warm' ? 1.0 : 0.0 },
    uRipples: { value: ripples },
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
    uniform sampler2D uMapA;
    uniform sampler2D uMapB;
    uniform float uHasA;
    uniform float uHasB;
    uniform vec2 uSizeA;
    uniform vec2 uSizeB;
    uniform vec2 uCanvasSize;
    uniform vec3 uEmptyColor;
    uniform float uTime;
    uniform float uMix;
    uniform float uStrength;
    uniform float uWarm;
    uniform vec4 uRipples[6];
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

    float heightAt(vec2 uv, vec2 aspVec) {
      float h = 0.0;
      for (int i = 0; i < 6; i++) {
        float amp = uRipples[i].w;
        if (amp > 0.0005) {
          float age = uTime - uRipples[i].z;
          if (age > 0.0 && age < 2.6) {
            float d = length((uv - uRipples[i].xy) * aspVec);
            float ring = exp(-pow((d - age * 0.44) * 7.2, 2.0) * 0.34);
            float env = ring * exp(-d * 2.0) * exp(-age * 1.45);
            h += sin((d - age * 0.44) * 32.0) * env * amp;
          }
        }
      }
      return h * uStrength;
    }

    void main() {
      vec2 aspVec = vec2(uCanvasSize.x / max(1.0, uCanvasSize.y), 1.0);
      float eps = 0.0028;
      float hc = heightAt(vUv, aspVec);
      float hx = heightAt(vUv + vec2(eps, 0.0), aspVec) - heightAt(vUv - vec2(eps, 0.0), aspVec);
      float hy = heightAt(vUv + vec2(0.0, eps), aspVec) - heightAt(vUv - vec2(0.0, eps), aspVec);
      vec2 grad = vec2(hx, hy) / (2.0 * eps);

      vec2 uvRef = clamp(vUv + grad * 0.0046, 0.002, 0.998);
      vec3 colA = uHasA > 0.5 ? toLinear(texture2D(uMapA, clamp(coverUv(uvRef, uCanvasSize, uSizeA), 0.001, 0.999)).rgb) : uEmptyColor;
      vec3 colB = uHasB > 0.5 ? toLinear(texture2D(uMapB, clamp(coverUv(uvRef, uCanvasSize, uSizeB), 0.001, 0.999)).rgb) : colA;

      float waveReveal = uMix;
      if (uMix > 0.001 && uMix < 0.999) {
        float rad = length((vUv - 0.5) * aspVec) / 1.15;
        float n = fract(sin(dot(vUv * 85.0, vec2(12.9898, 78.233))) * 43758.5453) * 0.04;
        float front = smoothstep(uMix * 1.25 - 0.3, uMix * 1.25, rad - hc * 0.65 + n);
        waveReveal = 1.0 - front;
      }
      vec3 col = mix(colA, colB, waveReveal);

      float rippleActivity = min(1.0, length(grad) * 0.42);
      if (rippleActivity > 0.002) {
        vec3 N = normalize(vec3(-grad.x * 0.52, -grad.y * 0.52, 1.0));
        vec3 L = normalize(vec3(0.28, 0.48, 1.0));
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(0.0, dot(N, H)), 32.0) * 0.26 * rippleActivity;
        vec3 specTint = mix(vec3(1.0), vec3(1.0, 0.85, 0.62), uWarm);
        col += specTint * spec;
      }

      if (uWarm > 0.5) {
        float luma = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 amberMono = vec3(luma * 1.06, luma * 0.96, luma * 0.82);
        col = mix(col, amberMono, 0.22);
      }
      gl_FragColor = vec4(toSrgb(col), 1.0);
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
  scene.add(new THREE.Mesh(geo, mat));

  const texCache = new Map();
  let slotCursor = 0;
  let startTime = performance.now();
  let lastFrameMs = startTime;
  let lastPointerRippleMs = 0;
  let lastRippleX = -1;
  let lastRippleY = -1;
  let mixVal = 1.0;
  let rafId = 0;
  let isVisible = true;
  let disposed = false;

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
    return it;
  };

  const hasActiveRipples = (t) =>
    ripples.some((r) => r.w > 0.0005 && t - r.z >= 0 && t - r.z < 2.6);

  const requestDraw = () => {
    if (disposed || rafId || !isVisible) return;
    rafId = requestAnimationFrame(tick);
  };

  const addRipple = (nx, ny, strength) => {
    const t = (performance.now() - startTime) / 1000;
    ripples[slotCursor].set(nx, ny, t, strength);
    slotCursor = (slotCursor + 1) % ripples.length;
    uniforms.uTime.value = t;
    requestDraw();
  };

  function tick(now) {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameMs) / 1000));
    lastFrameMs = now;
    const t = (now - startTime) / 1000;
    uniforms.uTime.value = t;
    let keepGoing = false;
    if (mixVal < 1.0) {
      mixVal = Math.min(1.0, mixVal + dt / 0.85);
      uniforms.uMix.value = mixVal;
      keepGoing = true;
    }
    if (hasActiveRipples(t)) keepGoing = true;
    renderer.render(scene, camera);
    if (keepGoing) requestDraw();
  }

  const loadTex = (item, cb) => {
    const cached = texCache.get(item.highSrc);
    if (cached) {
      cb(cached);
      return;
    }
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
      texCache.set(item.highSrc, tex);
      cb(tex);
    };
    img.src = item.highSrc;
  };

  const developTo = (idx, withTransition) => {
    const incoming = syncMeta(idx);
    if (withTransition && uniforms.uHasB.value > 0.5 && uniforms.uMapB.value) {
      uniforms.uMapA.value = uniforms.uMapB.value;
      uniforms.uSizeA.value.copy(uniforms.uSizeB.value);
      uniforms.uHasA.value = 1;
      mixVal = 0.0;
      uniforms.uMix.value = 0.0;
      addRipple(0.5, 0.5, 0.052);
    }
    uniforms.uHasB.value = 0;
    loadTex(incoming, (tex) => {
      if (disposed || items[activeIdx]?.highSrc !== incoming.highSrc) return;
      const iw = tex.image?.naturalWidth || incoming.w;
      const ih = tex.image?.naturalHeight || incoming.h;
      uniforms.uMapB.value = tex;
      uniforms.uSizeB.value.set(iw, ih);
      uniforms.uHasB.value = 1;
      if (!withTransition) {
        uniforms.uMapA.value = tex;
        uniforms.uSizeA.value.set(iw, ih);
        uniforms.uHasA.value = 1;
      }
      requestDraw();
    });
  };

  const resize = () => {
    if (disposed) return;
    const w = Math.max(240, stageEl.clientWidth || 960);
    const h = Math.max(180, stageEl.clientHeight || 600);
    renderer.setSize(w, h, false);
    uniforms.uCanvasSize.value.set(w, h);
    requestDraw();
  };

  stageEl.addEventListener(
    'pointermove',
    (e) => {
      const now = performance.now();
      const rect = stageEl.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
      const ny = 1.0 - (e.clientY - rect.top) / Math.max(1, rect.height);
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return;
      const dist = Math.hypot((nx - lastRippleX) * rect.width, (ny - lastRippleY) * rect.height);
      if (now - lastPointerRippleMs > 95 && dist > 14) {
        lastPointerRippleMs = now;
        lastRippleX = nx;
        lastRippleY = ny;
        addRipple(nx, ny, 0.028);
      }
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointerdown',
    (e) => {
      const rect = stageEl.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, 1.0 - (e.clientY - rect.top) / Math.max(1, rect.height)));
      addRipple(nx, ny, 0.044);
    },
    { signal },
  );

  stageEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight' && items.length > 1) {
        e.preventDefault();
        developTo(activeIdx + 1, true);
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        e.preventDefault();
        developTo(activeIdx - 1, true);
      }
    },
    { signal },
  );

  toneBtn.addEventListener(
    'click',
    () => {
      bathTone = bathTone === 'warm' ? 'natural' : 'warm';
      uniforms.uWarm.value = bathTone === 'warm' ? 1.0 : 0.0;
      toneBtn.setAttribute('aria-pressed', String(bathTone === 'warm'));
      toneBtn.classList.toggle('is-active', bathTone === 'warm');
      requestDraw();
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => developTo(activeIdx - 1, true), { signal });
  nextBtn.addEventListener('click', () => developTo(activeIdx + 1, true), { signal });
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => developTo(idx, true), { signal });
  });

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
  developTo(0, false);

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
      shell.replaceWith(ssrTrays);
    },
    { once: true },
  );
}
