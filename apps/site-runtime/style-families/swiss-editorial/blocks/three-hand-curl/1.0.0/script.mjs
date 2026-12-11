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

function linRgb(rgb) {
  return [Math.pow(rgb[0], 2.2), Math.pow(rgb[1], 2.2), Math.pow(rgb[2], 2.2)];
}

function getLinearPalette() {
  const isLight = document.body?.dataset?.psbLight === 'true';
  return isLight
    ? {
        emptyRgb: linRgb([0.89, 0.87, 0.82]),
        matRgb: linRgb([0.96, 0.946, 0.915]),
        backRgb: linRgb([0.92, 0.895, 0.845]),
        bevelRgb: linRgb([1.0, 0.996, 0.98]),
        creaseRgb: linRgb([0.8, 0.77, 0.71]),
        shadowRgb: [0.09, 0.075, 0.05],
        shadowOpacity: 0.22,
      }
    : {
        emptyRgb: linRgb([0.09, 0.1, 0.12]),
        matRgb: linRgb([0.105, 0.108, 0.116]),
        backRgb: linRgb([0.145, 0.148, 0.158]),
        bevelRgb: linRgb([0.22, 0.225, 0.24]),
        creaseRgb: linRgb([0.045, 0.048, 0.055]),
        shadowRgb: [0.0, 0.0, 0.0],
        shadowOpacity: 0.56,
      };
}

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const THREE = globalThis.THREE;
  if (!THREE) return;

  const blockRoot = root.querySelector('.se-thc');
  const ssrFolios = root.querySelector('.se-thc-folios');
  if (!blockRoot || !ssrFolios) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = [...ssrFolios.querySelectorAll('.se-thc-spread')]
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
        ratio: Math.max(0.35, Math.min(3.2, w / Math.max(1, h))),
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
  const curlAxis = params?.curlStyle === 'edge' ? 'edge' : 'corner';
  let activeIdx = 0;

  const spreadEl = mk('div', 'se-3d-curl-spread');
  const stageEl = mk('div', 'se-3d-curl-stage');
  stageEl.tabIndex = 0;
  stageEl.setAttribute(
    'aria-label',
    tr(
      '跟手拖拽翻页舞台，按住画幅右侧向左拖拽即可实时卷折翻页',
      '跟手拖曳翻頁舞台，按住畫幅右側向左拖曳即可即時捲折翻頁',
      'Hand-tracked paper curl stage; drag right edge leftward to peel page',
      '手追従ページめくりステージ・右端を左へドラッグしてめくる',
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
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  } catch {
    return;
  }

  const editorialEl = mk('div', 'se-3d-curl-editorial');
  const copyEl = mk('div', 'se-3d-curl-copy');
  const counterEl = mk('span', 'se-counter');
  const captionEl = mk('p', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  const noteEl = mk('p', 'se-subtitle');
  noteEl.textContent = tr(
    '按住画幅右侧向左拖拉即可跟手卷起哑光纸背并投射实时阴影，未过中线松手即弹性回平。',
    '按住畫幅右側向左拖拉即可跟手捲起啞光紙背並投射即時陰影，未過中線放手即彈性回平。',
    'Drag the right side leftward to peel and reveal the matte reverse backing and cast shadow.',
    '右端を左へドラッグすると紙背と影が連動してめくれ、中央手前で離すと元に戻ります。',
  );
  copyEl.append(counterEl, captionEl, exifEl, noteEl);

  const navEl = mk('div', 'se-3d-folio-nav');
  const arrowsEl = mk('div', 'se-3d-folio-arrows');
  const prevBtn = mk('button', 'psb-mini-btn');
  prevBtn.type = 'button';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', tr('上一页', '上一頁', 'Previous', '前へ'));

  const pageCountEl = mk('span', 'se-counter');
  const nextBtn = mk('button', 'psb-mini-btn');
  nextBtn.type = 'button';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', tr('下一页', '下一頁', 'Next', '次へ'));
  arrowsEl.append(prevBtn, pageCountEl, nextBtn);

  const pillsEl = mk('div', 'se-3d-folio-pills');
  pillsEl.setAttribute('role', 'group');
  pillsEl.setAttribute(
    'aria-label',
    tr('切换画册页码', '切換畫冊頁碼', 'Select folio sheet', 'ページ番号を切替'),
  );
  const tabBtns = items.map((it, idx) => {
    const btn = mk('button', 'psb-mini-btn');
    btn.type = 'button';
    btn.textContent = String(idx + 1).padStart(2, '0');
    btn.setAttribute('aria-pressed', String(idx === 0));
    btn.classList.toggle('is-active', idx === 0);
    btn.setAttribute('aria-label', it.caption || `${tr('第', '第', 'Plate ', '作品 ')}${idx + 1}`);
    pillsEl.append(btn);
    return btn;
  });

  if (items.length > 1) {
    navEl.append(arrowsEl, pillsEl);
    editorialEl.append(copyEl, navEl);
  } else {
    editorialEl.append(copyEl);
  }
  spreadEl.append(stageEl, editorialEl);

  ssrFolios.replaceWith(spreadEl);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1.4, 0.1, 20);
  camera.position.set(0, 0, 2.3);

  const curlVert = `
    uniform vec2 uSheetSize;
    uniform float uCurl;
    uniform vec2 uDir;
    uniform float uRadius;
    uniform float uIsOverlay;
    varying vec2 vUv;
    varying vec3 vNormalDir;
    varying float vOnRoll;

    vec3 rollPoint(vec2 uv) {
      vec2 p0 = (uv - 0.5) * uSheetSize;
      if (uIsOverlay < 0.5 || uCurl <= 0.0004) {
        return vec3(p0, uIsOverlay > 0.5 ? 0.005 : 0.0);
      }
      vec2 d = normalize(uDir);
      vec2 hw = uSheetSize * 0.5;
      float sMax = abs(d.x) * hw.x + abs(d.y) * hw.y;
      float span = sMax * 2.0 + 3.14159265 * uRadius * 1.15;
      float foldS = sMax + 0.015 - uCurl * span;
      float s = dot(p0, d);
      vec2 perp = p0 - s * d;
      float dist = s - foldS;
      if (dist <= 0.0) return vec3(p0, 0.005);
      float halfCirc = 3.14159265 * uRadius;
      if (dist < halfCirc) {
        float ang = dist / max(0.01, uRadius);
        float ns = foldS + sin(ang) * uRadius;
        float nz = 0.005 + (1.0 - cos(ang)) * uRadius;
        return vec3(perp + ns * d, nz);
      }
      float backDist = dist - halfCirc;
      float ns = foldS - backDist;
      return vec3(perp + ns * d, 0.005 + 2.0 * uRadius);
    }

    void main() {
      vUv = uv;
      vec3 p0 = rollPoint(uv);
      float e = 0.012;
      vec3 px = rollPoint(uv + vec2(e, 0.0));
      vec3 py = rollPoint(uv + vec2(0.0, e));
      vNormalDir = normalize(cross(px - p0, py - p0));
      if (uIsOverlay > 0.5 && uCurl > 0.0004) {
        vec2 raw0 = (uv - 0.5) * uSheetSize;
        vec2 d = normalize(uDir);
        vec2 hw = uSheetSize * 0.5;
        float sMax = abs(d.x) * hw.x + abs(d.y) * hw.y;
        float span = sMax * 2.0 + 3.14159265 * uRadius * 1.15;
        float foldS = sMax + 0.015 - uCurl * span;
        float dist = dot(raw0, d) - foldS;
        float halfCirc = 3.14159265 * uRadius;
        vOnRoll = (dist > 0.0 && dist < halfCirc) ? sin(dist / max(0.01, uRadius)) : 0.0;
      } else {
        vOnRoll = 0.0;
      }
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
    }
  `;

  const curlFrag = `
    precision highp float;
    uniform sampler2D uMap;
    uniform float uHasTex;
    uniform vec4 uInnerRect;
    uniform vec2 uSheetSize;
    uniform vec3 uMatColor;
    uniform vec3 uBackPaperColor;
    uniform vec3 uBevelColor;
    uniform vec3 uCreaseColor;
    uniform vec3 uEmptyColor;
    uniform vec3 uShadowColor;
    uniform float uShadowOpacity;
    uniform float uCurl;
    uniform vec2 uDir;
    uniform float uRadius;
    uniform float uIsOverlay;
    varying vec2 vUv;
    varying vec3 vNormalDir;
    varying float vOnRoll;

    vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
    vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

    void main() {
      bool insidePhoto = vUv.x >= uInnerRect.x && vUv.x <= uInnerRect.z && vUv.y >= uInnerRect.y && vUv.y <= uInnerRect.w;
      vec3 colLin = uMatColor;
      if (gl_FrontFacing) {
        if (insidePhoto) {
          if (uHasTex > 0.5) {
            vec2 pUv = (vUv - uInnerRect.xy) / max(vec2(0.0001), uInnerRect.zw - uInnerRect.xy);
            colLin = toLinear(texture2D(uMap, clamp(pUv, 0.001, 0.999)).rgb);
          } else {
            colLin = uEmptyColor;
          }
        } else {
          float dEdge = min(
            min(abs(vUv.x - uInnerRect.x) * uSheetSize.x, abs(vUv.x - uInnerRect.z) * uSheetSize.x),
            min(abs(vUv.y - uInnerRect.y) * uSheetSize.y, abs(vUv.y - uInnerRect.w) * uSheetSize.y)
          );
          bool nearBand = vUv.x >= uInnerRect.x - 0.008 && vUv.x <= uInnerRect.z + 0.008 && vUv.y >= uInnerRect.y - 0.008 && vUv.y <= uInnerRect.w + 0.008;
          if (nearBand) colLin = mix(colLin, uCreaseColor, (1.0 - smoothstep(0.0, 0.0026, dEdge)) * 0.72);
          float oTop = 1.0 - smoothstep(0.0, 0.0022, (1.0 - vUv.y) * uSheetSize.y);
          float oLeft = 1.0 - smoothstep(0.0, 0.0022, vUv.x * uSheetSize.x);
          colLin = mix(colLin, uBevelColor, clamp(oTop + oLeft, 0.0, 1.0) * 0.34);
        }
      } else {
        colLin = uBackPaperColor;
        if (insidePhoto && uHasTex > 0.5) {
          vec2 pUv = (vUv - uInnerRect.xy) / max(vec2(0.0001), uInnerRect.zw - uInnerRect.xy);
          vec3 faintImg = toLinear(texture2D(uMap, clamp(pUv, 0.001, 0.999)).rgb);
          float lum = dot(faintImg, vec3(0.3, 0.59, 0.11));
          colLin = mix(colLin, vec3(lum) * uBackPaperColor * 1.4, 0.04);
        }
      }

      if (uIsOverlay < 0.5 && uCurl > 0.002) {
        vec2 d = normalize(uDir);
        vec2 hw = uSheetSize * 0.5;
        float sMax = abs(d.x) * hw.x + abs(d.y) * hw.y;
        float span = sMax * 2.0 + 3.14159265 * uRadius * 1.15;
        float foldS = sMax + 0.015 - uCurl * span;
        float baseDist = dot((vUv - 0.5) * uSheetSize, d) - foldS;
        if (baseDist > -0.025 && baseDist < 0.24) {
          float sMask = (1.0 - smoothstep(0.0, 0.22, abs(baseDist))) * smoothstep(0.0, 0.08, uCurl) * (1.0 - smoothstep(0.75, 1.0, uCurl));
          colLin *= mix(1.0, 0.42, clamp(sMask * (0.45 + uShadowOpacity * 0.65), 0.0, 0.72));
        }
      }

      vec3 N = normalize(vNormalDir);
      if (!gl_FrontFacing) N = -N;
      vec3 L = normalize(vec3(-0.24, 0.52, 1.12));
      float ndotl = max(0.0, dot(N, L));
      vec3 finalLin;
      if (gl_FrontFacing) {
        float rollAmt = clamp(vOnRoll, 0.0, 1.0);
        finalLin = colLin * mix(1.0, mix(0.78, 1.08, ndotl), rollAmt);
      } else {
        finalLin = colLin * mix(0.68, 1.08, ndotl);
      }
      float aaX = min(smoothstep(0.0, 0.003, vUv.x), smoothstep(0.0, 0.003, 1.0 - vUv.x));
      float aaY = min(smoothstep(0.0, 0.003, vUv.y), smoothstep(0.0, 0.003, 1.0 - vUv.y));
      float alpha = min(aaX, aaY);
      if (uIsOverlay > 0.5 && uCurl > 0.76) alpha *= (1.0 - smoothstep(0.76, 1.0, uCurl));
      gl_FragColor = vec4(toSrgb(finalLin) * alpha, alpha);
    }
  `;

  const hcShadowVert = `
    uniform vec2 uShadowSize;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4((uv - 0.5) * uShadowSize, -0.025, 1.0);
    }
  `;

  const hcShadowFrag = `
    precision highp float;
    uniform vec2 uShadowSize;
    uniform vec2 uSheetSize;
    uniform vec3 uShadowColor;
    uniform float uShadowOpacity;
    uniform float uCurl;
    varying vec2 vUv;

    float rBox(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    void main() {
      vec2 wp = (vUv - 0.5) * uShadowSize;
      float d = rBox(wp + vec2(-0.014, 0.015), uSheetSize * 0.492, 0.006);
      float blur = mix(0.024, 0.068, uCurl);
      float mask = 1.0 - smoothstep(-0.005, blur, d);
      float alpha = clamp(mask * uShadowOpacity, 0.0, 0.8);
      gl_FragColor = vec4(uShadowColor * alpha, alpha);
    }
  `;

  const geoPlane = new THREE.PlaneGeometry(1, 1, 56, 40);
  const geoShadow = new THREE.PlaneGeometry(1, 1, 1, 1);

  const makeUniforms = (isOverlay) => ({
    uMap: { value: null },
    uHasTex: { value: 0 },
    uInnerRect: { value: new THREE.Vector4(0.04, 0.04, 0.96, 0.96) },
    uSheetSize: { value: new THREE.Vector2(1.0, 0.68) },
    uMatColor: { value: new THREE.Color() },
    uBackPaperColor: { value: new THREE.Color() },
    uBevelColor: { value: new THREE.Color() },
    uCreaseColor: { value: new THREE.Color() },
    uEmptyColor: { value: new THREE.Color() },
    uShadowColor: { value: new THREE.Color() },
    uShadowOpacity: { value: 0.5 },
    uCurl: { value: 0 },
    uDir: {
      value: new THREE.Vector2(curlAxis === 'edge' ? 1.0 : 0.91, curlAxis === 'edge' ? 0.0 : -0.41),
    },
    uRadius: { value: 0.075 },
    uIsOverlay: { value: isOverlay ? 1.0 : 0.0 },
  });

  const baseUniforms = makeUniforms(false);
  const topUniforms = makeUniforms(true);
  const shadowUniforms = {
    uShadowSize: { value: new THREE.Vector2(1.25, 0.9) },
    uSheetSize: { value: new THREE.Vector2(1.0, 0.68) },
    uShadowColor: { value: new THREE.Color() },
    uShadowOpacity: { value: 0.5 },
    uCurl: { value: 0 },
  };

  const baseMat = new THREE.ShaderMaterial({
    uniforms: baseUniforms,
    vertexShader: curlVert,
    fragmentShader: curlFrag,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const topMat = new THREE.ShaderMaterial({
    uniforms: topUniforms,
    vertexShader: curlVert,
    fragmentShader: curlFrag,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    alphaTest: 0.15,
    toneMapped: false,
  });
  const shadowMat = new THREE.ShaderMaterial({
    uniforms: shadowUniforms,
    vertexShader: hcShadowVert,
    fragmentShader: hcShadowFrag,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  const shadowMesh = new THREE.Mesh(geoShadow, shadowMat);
  const baseMesh = new THREE.Mesh(geoPlane, baseMat);
  const topMesh = new THREE.Mesh(geoPlane, topMat);
  shadowMesh.frustumCulled = false;
  baseMesh.frustumCulled = false;
  topMesh.frustumCulled = false;
  shadowMesh.renderOrder = 0;
  baseMesh.renderOrder = 1;
  topMesh.renderOrder = 2;
  baseMesh.visible = false;
  scene.add(shadowMesh, baseMesh, topMesh);

  const syncPalette = () => {
    const pal = getLinearPalette();
    [baseUniforms, topUniforms].forEach((u) => {
      u.uMatColor.value.setRGB(...pal.matRgb);
      u.uBackPaperColor.value.setRGB(...pal.backRgb);
      u.uBevelColor.value.setRGB(...pal.bevelRgb);
      u.uCreaseColor.value.setRGB(...pal.creaseRgb);
      u.uEmptyColor.value.setRGB(...pal.emptyRgb);
      u.uShadowColor.value.setRGB(...pal.shadowRgb);
      u.uShadowOpacity.value = pal.shadowOpacity;
    });
    shadowUniforms.uShadowColor.value.setRGB(...pal.shadowRgb);
    shadowUniforms.uShadowOpacity.value = pal.shadowOpacity;
  };
  syncPalette();

  const computeSheetDims = (ratio) => {
    const w = Math.max(240, stageEl.clientWidth || 600);
    const h = Math.max(180, stageEl.clientHeight || 420);
    const aspect = w / h;
    const halfH = camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const halfW = halfH * aspect;
    const availW = halfW * 2 * 0.78;
    const availH = halfH * 2 * 0.78;
    const border = Math.min(availW, availH) * 0.044;
    const maxImgW = Math.max(0.1, availW - border * 2);
    const maxImgH = Math.max(0.1, availH - border * 2);
    const r = Math.max(0.35, Math.min(3.2, ratio || 1.5));
    let imgW, imgH;
    if (maxImgW / maxImgH > r) {
      imgH = maxImgH;
      imgW = imgH * r;
    } else {
      imgW = maxImgW;
      imgH = imgW / r;
    }
    const sheetW = imgW + border * 2;
    const sheetH = imgH + border * 2;
    const mx = border / sheetW;
    const my = border / sheetH;
    return { sheetW, sheetH, innerRect: [mx, my, 1 - mx, 1 - my] };
  };

  const applyDims = (u, item) => {
    const dims = computeSheetDims(item?.ratio || 1.5);
    u.uSheetSize.value.set(dims.sheetW, dims.sheetH);
    u.uInnerRect.value.set(...dims.innerRect);
    return dims;
  };

  const texCache = new Map();
  let pendingIdx = 0;
  let curCurl = 0;
  let targetCurl = 0;
  let autoCompleteCommit = false;
  let drag = null;
  let foldDirX = curlAxis === 'edge' ? 1.0 : 0.91;
  let foldDirY = curlAxis === 'edge' ? 0.0 : -0.41;
  let rafId = 0;
  let lastMs = performance.now();
  let isVisible = true;
  let disposed = false;

  const requestDraw = () => {
    if (disposed || rafId || !isVisible) return;
    rafId = requestAnimationFrame(tick);
  };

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
      item.ratio = Math.max(
        0.35,
        Math.min(3.2, (img.naturalWidth || item.w) / Math.max(1, img.naturalHeight || item.h)),
      );
      texCache.set(item.highSrc, tex);
      cb(tex);
    };
    img.src = item.highSrc;
  };

  const syncMeta = (idx) => {
    activeIdx = ((idx % items.length) + items.length) % items.length;
    const it = items[activeIdx];
    counterEl.textContent = it.counter;
    captionEl.textContent = it.caption;
    exifEl.textContent = it.exifLine;
    pageCountEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    tabBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === activeIdx));
      b.classList.toggle('is-active', i === activeIdx);
    });
    return it;
  };

  const loadTopPhoto = (idx) => {
    const it = syncMeta(idx);
    const dims = applyDims(topUniforms, it);
    shadowUniforms.uSheetSize.value.set(dims.sheetW, dims.sheetH);
    shadowUniforms.uShadowSize.value.set(dims.sheetW + 0.34, dims.sheetH + 0.34);
    topUniforms.uHasTex.value = 0;
    loadTex(it, (tex) => {
      if (disposed || items[activeIdx]?.highSrc !== it.highSrc) return;
      const d = applyDims(topUniforms, it);
      shadowUniforms.uSheetSize.value.set(d.sheetW, d.sheetH);
      shadowUniforms.uShadowSize.value.set(d.sheetW + 0.34, d.sheetH + 0.34);
      topUniforms.uMap.value = tex;
      topUniforms.uHasTex.value = 1;
      requestDraw();
    });
  };

  const prepareNextSheet = (nextIdx) => {
    const safe = ((nextIdx % items.length) + items.length) % items.length;
    pendingIdx = safe;
    const itNext = items[safe];
    applyDims(baseUniforms, itNext);
    baseUniforms.uHasTex.value = 0;
    baseMesh.visible = true;
    loadTex(itNext, (tex) => {
      if (disposed || items[pendingIdx]?.highSrc !== itNext.highSrc) return;
      applyDims(baseUniforms, itNext);
      baseUniforms.uMap.value = tex;
      baseUniforms.uHasTex.value = 1;
      requestDraw();
    });
  };

  const triggerStepTurn = (nextIdx) => {
    if (items.length < 2) return;
    const safe = ((nextIdx % items.length) + items.length) % items.length;
    prepareNextSheet(safe);
    foldDirX = curlAxis === 'edge' ? 1.0 : 0.9;
    foldDirY = curlAxis === 'edge' ? 0.0 : -0.43;
    autoCompleteCommit = true;
    targetCurl = 1.0;
    if (curCurl < 0.02) curCurl = 0.02;
    requestDraw();
  };

  function tick(now) {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastMs) / 1000));
    lastMs = now;
    let moving = false;

    if (!drag) {
      if (autoCompleteCommit) {
        curCurl = Math.min(1.0, curCurl + dt * 1.75);
        moving = true;
      } else {
        const diff = targetCurl - curCurl;
        if (Math.abs(diff) > 0.002) {
          curCurl += diff * Math.min(1.0, dt * 11.5);
          moving = true;
        } else {
          curCurl = targetCurl;
        }
      }

      if (autoCompleteCommit && curCurl >= 0.998) {
        autoCompleteCommit = false;
        curCurl = 0;
        targetCurl = 0;
        baseMesh.visible = false;
        loadTopPhoto(pendingIdx);
      } else if (!autoCompleteCommit && curCurl <= 0.002 && targetCurl === 0 && baseMesh.visible) {
        curCurl = 0;
        baseMesh.visible = false;
      }
    }

    const r = 0.058 + Math.sin(Math.min(1.0, curCurl) * Math.PI) * 0.052;
    [baseUniforms, topUniforms].forEach((u) => {
      u.uCurl.value = curCurl;
      u.uDir.value.set(foldDirX, foldDirY);
      u.uRadius.value = r;
    });
    shadowUniforms.uCurl.value = curCurl;

    renderer.render(scene, camera);
    if (moving) requestDraw();
  }

  const resize = () => {
    if (disposed) return;
    const w = Math.max(240, stageEl.clientWidth || 600);
    const h = Math.max(180, stageEl.clientHeight || 420);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    const d = applyDims(topUniforms, items[activeIdx]);
    shadowUniforms.uSheetSize.value.set(d.sheetW, d.sheetH);
    shadowUniforms.uShadowSize.value.set(d.sheetW + 0.34, d.sheetH + 0.34);
    if (baseMesh.visible) applyDims(baseUniforms, items[pendingIdx]);
    requestDraw();
  };

  stageEl.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const rect = stageEl.getBoundingClientRect();
      const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
      if (curlAxis === 'edge') {
        foldDirX = 1.0;
        foldDirY = 0.0;
      } else {
        const theta = Math.max(-0.48, Math.min(0.48, (ny - 0.42) * 0.72));
        foldDirX = Math.cos(theta);
        foldDirY = -Math.sin(theta);
      }
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastT: performance.now(),
        vx: 0,
        rect,
        moved: false,
      };
      autoCompleteCommit = false;
      stageEl.classList.add('is-dragging');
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
      if (!drag || e.pointerId !== drag.id) return;
      const dxTotal = e.clientX - drag.startX;
      const dyTotal = e.clientY - drag.startY;
      if (Math.hypot(dxTotal, dyTotal) > 6) {
        if (!drag.moved) {
          drag.moved = true;
          if (items.length > 1) prepareNextSheet(activeIdx + 1);
        }
      }
      if (!drag.moved) return;
      const now = performance.now();
      const dt = Math.max(0.008, (now - drag.lastT) / 1000);
      const spanPx = Math.max(180, drag.rect.width * 0.62);
      const stepCurl = -(e.clientX - drag.lastX) / spanPx;
      drag.vx = drag.vx * 0.55 + (stepCurl / dt) * 0.45;
      drag.lastX = e.clientX;
      drag.lastT = now;
      const ny = (e.clientY - drag.rect.top) / Math.max(1, drag.rect.height);
      if (curlAxis !== 'edge') {
        const theta = Math.max(-0.48, Math.min(0.48, (ny - 0.42) * 0.72));
        foldDirX = Math.cos(theta);
        foldDirY = -Math.sin(theta);
      }
      curCurl = Math.max(0, Math.min(items.length > 1 ? 0.95 : 0.28, -dxTotal / spanPx));
      targetCurl = curCurl;
      requestDraw();
    },
    { signal },
  );

  const finishDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dInfo = drag;
    drag = null;
    stageEl.classList.remove('is-dragging');
    if (!dInfo.moved) return;
    if (items.length > 1 && (curCurl > 0.34 || dInfo.vx > 0.65)) {
      autoCompleteCommit = true;
      targetCurl = 1.0;
    } else {
      autoCompleteCommit = false;
      targetCurl = 0.0;
    }
    requestDraw();
  };
  stageEl.addEventListener('pointerup', finishDrag, { signal });
  stageEl.addEventListener('pointercancel', finishDrag, { signal });

  stageEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerStepTurn(activeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerStepTurn(activeIdx - 1);
      }
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => triggerStepTurn(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => triggerStepTurn(activeIdx + 1), { signal });
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener(
      'click',
      () => {
        if (idx !== activeIdx) triggerStepTurn(idx);
      },
      { signal },
    );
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
      syncPalette();
      requestDraw();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-psb-light'] });
  }

  resize();
  loadTopPhoto(0);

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
      geoPlane.dispose();
      geoShadow.dispose();
      baseMat.dispose();
      topMat.dispose();
      shadowMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      spreadEl.replaceWith(ssrFolios);
    },
    { once: true },
  );
}
