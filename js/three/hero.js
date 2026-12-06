/* Первый экран: размытая таблица Сивцева, а сквозь линзы очков — чётко. */
import * as THREE from '../vendor/three.module.min.js';
import { createStage, coarse, reduced, ease, clamp, damp, TIER } from './stage.js';
import { buildGlasses, makeMaterials } from './glasses.js';

const HERO_SPEC = {
  shape: 'panto', A: 52, B: 44, bridge: 19, len: 145, rim: 'acetate', rimW: 4.4, depth: 4.8,
  bridgeStyle: 'keyhole', frame: 'havana', temple: 'gold', templeKind: 'wire', tip: 'havanaTip', studs: true,
  lens: { kind: 'clear' },
};

const ROWS = [
  ['ШБ', '50,0', '0,1'], ['МНК', '25,0', '0,2'], ['ЫМБШ', '16,7', '0,3'], ['БЫНКМ', '12,5', '0,4'],
  ['ИНШМК', '10,0', '0,5'], ['НШЫИКБ', '8,33', '0,6'], ['ШИНБКЫ', '7,14', '0,7'], ['КНШМЫБИ', '6,25', '0,8'],
  ['БКШМИЫН', '5,55', '0,9'], ['НКИБМШЫК', '5,0', '1,0'],
];
const DV = [50, 25, 16.7, 12.5, 10, 8.33, 7.14, 6.25, 5.55, 5.0];
const PAPER = '#f2efe8';

/* где на экране таблица (в CSS-пикселях) — совпадает с раскладкой в CSS */
export function chartRegion(W, H) {
  if (W >= 900) return { x: W * 0.47, y: H * 0.13, w: W * 0.5, h: H * 0.8 };
  return { x: W * 0.05, y: H * 0.11, w: W * 0.9, h: H * 0.42 };
}

const BLUR = /* glsl */`
  vec3 blurChart(vec2 uv){
    vec3 acc = vec3(0.0);
    vec2 px = uBlur / uRes;
    for(int i = 0; i < 14; i++){
      float fi = float(i);
      float a = fi * 2.39996323;
      float r = sqrt((fi + 0.5) / 14.0);
      acc += texture2D(uChart, uv + vec2(cos(a), sin(a)) * r * px, 3.0).rgb;
    }
    return acc / 14.0;
  }`;

const BG_FRAG = /* glsl */`
  uniform sampler2D uChart; uniform vec2 uRes; uniform float uBlur; uniform float uTime;
  uniform vec4 uShadow; uniform float uShadowAmt;
  ${BLUR}
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    vec2 uv = gl_FragCoord.xy / uRes;
    vec3 col = blurChart(uv);
    vec2 d = (uv - uShadow.xy) / uShadow.zw;
    float sh = exp(-dot(d, d) * 1.4) * uShadowAmt;
    col *= 1.0 - sh * 0.17;
    col += (hash(gl_FragCoord.xy + fract(uTime * 7.0) * 91.0) - 0.5) * 0.016;
    gl_FragColor = vec4(col, 1.0);
  }`;

const LENS_VERT = /* glsl */`
  varying vec3 vN; varying vec3 vV;
  void main(){
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz; vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mv;
  }`;
const LENS_FRAG = /* glsl */`
  uniform sampler2D uChart; uniform vec2 uRes; uniform float uBlur; uniform float uFocus; uniform float uTime;
  varying vec3 vN; varying vec3 vV;
  ${BLUR}
  void main(){
    vec3 n = normalize(vN); vec3 v = normalize(vV);
    if (!gl_FrontFacing) n = -n;
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    vec2 suv = gl_FragCoord.xy / uRes;
    vec2 refr = n.xy * vec2(uRes.y / uRes.x, 1.0) * 0.03;
    vec3 sharp = texture2D(uChart, suv - refr).rgb;
    vec3 soft = blurChart(suv);
    float f = smoothstep(0.0, 1.0, uFocus);
    vec3 col = mix(soft, sharp, f);
    float fres = pow(1.0 - ndv, 3.0);
    vec3 r = reflect(-v, n);
    float box = smoothstep(0.42, 0.75, r.y) * (1.0 - smoothstep(0.35, 0.9, abs(r.x)));
    float strip = smoothstep(0.86, 0.98, -r.x) * 0.6;
    vec3 ar = mix(vec3(0.42, 0.95, 0.62), vec3(0.72, 0.52, 1.0), clamp(r.x * 0.5 + 0.5, 0.0, 1.0));
    col = col * (1.0 - 0.05 * fres) + ar * fres * 0.28 + vec3(1.0) * (box * 0.05 + strip * 0.06);
    gl_FragColor = vec4(col, 1.0);
  }`;

function drawChart(cv, W, H, dpr) {
  const scale = Math.min(dpr, 2560 / W, 1600 / H);
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const g = cv.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
  const R = chartRegion(W, H);
  const total = DV.reduce((a, d) => a + d * 1.5, 0);
  let k = R.h / total;
  k = Math.min(k, (R.w * 0.62) / (50 * 2.7));
  const usedH = total * k;
  let y = R.y + (R.h - usedH) / 2;
  const cxm = R.x + R.w / 2;
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  ROWS.forEach(([letters, d, v], i) => {
    const s = DV[i] * k;
    y += s * 1.08;
    g.fillStyle = '#121212';
    g.font = `500 ${s}px Unbounded, Geologica, sans-serif`;
    const step = s * 1.32;
    const n = letters.length;
    for (let j = 0; j < n; j++) g.fillText(letters[j], cxm + (j - (n - 1) / 2) * step, y);
    const ls = Math.max(9, Math.min(15, s * 0.32));
    g.font = `500 ${ls}px Geologica, sans-serif`;
    g.fillStyle = '#5b5852';
    g.textAlign = 'left'; g.fillText(`D=${d}`, R.x, y);
    g.textAlign = 'right'; g.fillText(`V=${v}`, R.x + R.w, y);
    g.textAlign = 'center';
    y += s * 0.42;
  });
}

export async function initHero(section) {
  const canvas = section.querySelector('.hero-gl');
  const stage = createStage(canvas, { fov: 24, env: { room: '#d3cec4', floor: '#a8a296', warm: '#ffcf33', boost: 0.8 }, exposure: 1.05 });
  const { scene, camera } = stage;
  camera.position.set(0, 0, 60);

  const makeTex = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
    return t;
  };
  let chartCv = document.createElement('canvas');
  chartCv.width = chartCv.height = 4;
  { const g = chartCv.getContext('2d'); g.fillStyle = PAPER; g.fillRect(0, 0, 4, 4); }
  let chartTex = makeTex(chartCv);
  let chartReady = false;
  const U = {
    uChart: { value: chartTex }, uRes: { value: new THREE.Vector2(1, 1) }, uBlur: { value: 18 },
    uTime: { value: 0 }, uFocus: { value: 0 }, uShadow: { value: new THREE.Vector4(0.7, 0.4, 0.2, 0.04) }, uShadowAmt: { value: 0 },
  };
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: U, depthWrite: false, depthTest: false,
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.999, 1.0); }', fragmentShader: BG_FRAG,
  }));
  bg.frustumCulled = false; bg.renderOrder = -10; scene.add(bg);

  const mats = makeMaterials(1);
  const G = buildGlasses(HERO_SPEC, mats);
  const focusMat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: LENS_VERT, fragmentShader: LENS_FRAG, side: THREE.DoubleSide });
  G.parts.lenses.forEach((l) => { l.material = focusMat; l.renderOrder = 1; });
  G.setLens = () => {};
  const rig = new THREE.Group();
  G.root.position.set(0, 0.2, 1.6);
  rig.add(G.root);
  scene.add(rig);

  /* раскладка */
  let W = 1, H = 1, wpp = 0.05, region = chartRegion(1, 1), baseScale = 1;
  let chartTimer = 0;
  const fontsReady = document.fonts ? Promise.all([document.fonts.load('500 80px Unbounded'), document.fonts.load('500 14px Geologica')]).catch(() => {}) : Promise.resolve();
  const redraw = () => fontsReady.then(() => {
    const cv = document.createElement('canvas');
    drawChart(cv, W, H, stage.dpr);
    const old = chartTex;
    chartCv = cv; chartTex = makeTex(cv); U.uChart.value = chartTex;
    old.dispose();
    chartReady = true;
    if (!stage.visible) stage.draw();
  });
  stage.onResize((w, h) => {
    W = w; H = h;
    const visH = 2 * camera.position.z * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    wpp = visH / H;
    region = chartRegion(W, H);
    const targetPx = W >= 900 ? clamp(W * 0.27, 340, 560) : Math.min(W * 0.78, 460);
    baseScale = (targetPx * wpp) / G.width;
    const s = new THREE.Vector2(); stage.renderer.getDrawingBufferSize(s); U.uRes.value.copy(s);
    U.uBlur.value = (W >= 900 ? 20 : 14) * stage.dpr;
    clearTimeout(chartTimer); chartTimer = setTimeout(redraw, chartReady ? 140 : 0);
  });

  const toWorld = (px, py) => new THREE.Vector2((px - W / 2) * wpp, -(py - H / 2) * wpp);
  const regionCenter = () => toWorld(region.x + region.w / 2, region.y + region.h * 0.42);

  /* управление */
  const target = new THREE.Vector2(), pos = new THREE.Vector2(), vel = new THREE.Vector2();
  let lastMove = -10, pointerIn = false, tapUntil = 0;
  let mouse = null;
  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    const r = canvas.getBoundingClientRect();
    mouse = [e.clientX - r.left, e.clientY - r.top];
    lastMove = performance.now() / 1000;
    if (!pointerIn) { pointerIn = true; section.classList.add('is-playing'); }
  };
  addEventListener('pointermove', onMove, { passive: true });
  section.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const r = canvas.getBoundingClientRect();
    mouse = [e.clientX - r.left, e.clientY - r.top];
    tapUntil = performance.now() / 1000 + 4;
    section.classList.add('is-playing');
  }, { passive: true });

  const clampToRegion = (x, y) => [clamp(x, region.x + 20, region.x + region.w - 20), clamp(y, region.y + 10, region.y + region.h - 10)];

  /* вступление */
  let t0 = null;
  const INTRO = reduced ? 0.01 : 2.1;
  let focused = false;
  G.setFold(1);
  const startC = regionCenter();
  pos.set(startC.x + 4, startC.y - 26);

  const proj = new THREE.Vector3();
  stage.onFrame((dt, t) => {
    if (!chartReady) { rig.visible = false; return true; }
    rig.visible = true;
    if (t0 === null) t0 = t;
    const it = clamp((t - t0) / INTRO);
    U.uTime.value = t;
    const now = performance.now() / 1000;
    const rc = regionCenter();

    // куда смотрят очки
    let tx, ty;
    const idle = now - lastMove > 3.2 && now > tapUntil;
    if (it < 1) { tx = rc.x; ty = rc.y; }
    else if (!idle && mouse) { const [mx, my] = clampToRegion(mouse[0], mouse[1]); const w = toWorld(mx, my); tx = w.x; ty = w.y; }
    else {
      const rw = region.w * wpp * 0.16, rh = region.h * wpp * 0.13;
      tx = rc.x + Math.sin(t * 0.33) * rw; ty = rc.y - region.h * wpp * 0.04 + Math.sin(t * 0.47 + 1.2) * rh;
    }
    target.set(tx, ty);

    let rx = 0.16, ry = 0.34, rz = 0, sc = baseScale;
    if (it < 1) {
      const e = ease.out5(it);
      pos.set(THREE.MathUtils.lerp(rc.x + 4, rc.x, e), THREE.MathUtils.lerp(rc.y - 26, rc.y, e));
      rx = THREE.MathUtils.lerp(1.1, 0.16, ease.out3(it));
      ry = THREE.MathUtils.lerp(-2.4, 0.34, ease.out3(it));
      rz = THREE.MathUtils.lerp(0.5, 0, ease.out3(it));
      G.setFold(1 - ease.inOut(clamp((it - 0.28) / 0.5)));
      U.uFocus.value = ease.outBack(clamp((it - 0.55) / 0.4));
      if (!focused && it > 0.6) { focused = true; section.dispatchEvent(new CustomEvent('hero-focus')); }
      vel.set(0, 0);
    } else {
      const px = pos.x, py = pos.y;
      pos.x = damp(pos.x, target.x, idle ? 1.4 : 4.6, dt);
      pos.y = damp(pos.y, target.y, idle ? 1.4 : 4.6, dt);
      vel.x = damp(vel.x, (pos.x - px) / Math.max(dt, 1e-3), 8, dt);
      vel.y = damp(vel.y, (pos.y - py) / Math.max(dt, 1e-3), 8, dt);
      rz = clamp(-vel.x * 0.018, -0.35, 0.35);
      rx = 0.16 + clamp(-vel.y * 0.012, -0.3, 0.3) + Math.sin(t * 0.9) * 0.02;
      ry = 0.34 + clamp((pos.x - rc.x) * 0.025, -0.3, 0.3) + clamp(vel.x * 0.01, -0.25, 0.25);
      U.uFocus.value = 1;
    }

    // уход при прокрутке
    const r = section.getBoundingClientRect();
    const p = clamp(-r.top / (r.height * 0.85));
    if (it >= 1) G.setFold(ease.inOut(clamp((p - 0.25) / 0.6)));
    rig.position.set(pos.x, pos.y + p * 10, Math.sin(t * 0.7) * 0.4);
    rig.rotation.set(rx + p * 0.6, ry + p * 1.5, rz);
    rig.scale.setScalar(sc * (1 - p * 0.25));

    // тень на «бумаге»
    proj.copy(rig.position).project(camera);
    U.uShadow.value.set(proj.x * 0.5 + 0.5 + 0.012, proj.y * 0.5 + 0.5 - 0.1 * (W >= 900 ? 1 : 0.7), (G.width * sc / wpp / W) * 0.42, 0.04);
    U.uShadowAmt.value = clamp((it - 0.3) * 2) * (1 - p);
    return true;
  });

  await stage.warm();
  canvas.classList.add('is-ready');
  return stage;
}
