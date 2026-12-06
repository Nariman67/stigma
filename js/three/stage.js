/* Общий «движок» для всех 3D-блоков:
   свой рендерер на каждый блок, студийный свет, рисует только когда блок на экране,
   сам снижает чёткость, если устройство не тянет. */
import * as THREE from '../vendor/three.module.min.js';

export const coarse = matchMedia('(pointer: coarse)').matches;
export const small = () => innerWidth < 760;
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const TIER = (() => {
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  if (coarse && (mem <= 4 || cores <= 4)) return 1;
  return coarse ? 1.5 : 2;
})();

/* студия: софтбоксы светятся в темной комнате → красивые полосы бликов на металле и линзах */
export function studioEnv(renderer, { room = '#0f0f11', floor = '#0a0a0b', warm = '#ffcf33', boost = 1 } = {}) {
  const scene = new THREE.Scene();
  const geos = [];
  const box = new THREE.BoxGeometry(1, 1, 1); geos.push(box);
  const walls = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: room, side: THREE.BackSide }));
  walls.scale.set(18, 11, 18); scene.add(walls);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.MeshBasicMaterial({ color: floor }));
  fl.rotation.x = -Math.PI / 2; fl.position.y = -5.4; scene.add(fl); geos.push(fl.geometry);
  const panel = (w, h, color, k, pos) => {
    const g = new THREE.PlaneGeometry(w, h); geos.push(g);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k * boost), side: THREE.DoubleSide }));
    m.position.set(...pos); m.lookAt(0, 0, 0); scene.add(m);
  };
  panel(9, 2.2, '#ffffff', 7, [0, 5.2, 0.5]);
  panel(0.8, 7, '#ffffff', 10, [-7, 0.6, 1.5]);
  panel(0.8, 7, '#fff4e2', 6.5, [7, 0.6, 1.2]);
  panel(7, 2.4, '#ffffff', 0.45, [0, 0.8, 8]);
  panel(4, 0.8, warm, 0.9, [0, 2.5, -8]);
  panel(1.3, 1.3, '#ffffff', 11, [-3.5, 3.6, 6]);
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(scene, 0.035);
  pm.dispose();
  geos.forEach((g) => g.dispose());
  scene.traverse((o) => o.material && o.material.dispose());
  return rt.texture;
}

export function createStage(canvas, opts = {}) {
  const { alpha = false, fov = 28, dprMax = TIER >= 2 ? 2 : 1.5, env = {}, exposure = 1, background = null, antialias = true } = opts;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias, alpha, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = exposure;
  if (background) renderer.setClearColor(background, 1);
  const scene = new THREE.Scene();
  if (background) scene.background = new THREE.Color(background);
  scene.environment = studioEnv(renderer, env);
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 400);

  let dpr = Math.min(devicePixelRatio || 1, dprMax);
  let W = 1, H = 1, running = false, visible = false, last = 0, t = 0;
  let frameFn = null, resizeFn = null;
  let slow = 0;

  function resize() {
    const r = canvas.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    resizeFn && resizeFn(W, H);
  }
  const ro = new ResizeObserver(() => { resize(); if (!running) draw(); });
  ro.observe(canvas);
  resize();

  function draw() { renderer.render(scene, camera); }
  function tick(now) {
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now; t += dt;
    const need = frameFn ? frameFn(dt, t) : true;
    if (need !== false) draw();
    // если кадры долгие — снижаем чёткость (ступенями)
    if (dt > 1 / 38) slow++; else slow = Math.max(0, slow - 2);
    if (slow > 70 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); slow = 0; resize(); }
  }
  function update() {
    const want = visible && !document.hidden;
    if (want && !running) { running = true; last = 0; renderer.setAnimationLoop(tick); }
    if (!want && running) { running = false; renderer.setAnimationLoop(null); }
  }
  const io = new IntersectionObserver((e) => { visible = e[0].isIntersecting; update(); }, { rootMargin: '60px' });
  io.observe(canvas);
  const onVis = () => update();
  document.addEventListener('visibilitychange', onVis);

  return {
    THREE, renderer, scene, camera, canvas,
    get W() { return W; }, get H() { return H; }, get dpr() { return dpr; },
    get visible() { return visible; },
    onFrame(fn) { frameFn = fn; },
    onResize(fn) { resizeFn = fn; resize(); },
    draw, resize,
    async warm() { try { await renderer.compileAsync(scene, camera); } catch (e) { /* старые браузеры */ } },
    dispose() {
      renderer.setAnimationLoop(null); io.disconnect(); ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      scene.environment && scene.environment.dispose();
      renderer.dispose();
    },
  };
}

export const ease = {
  out3: (t) => 1 - Math.pow(1 - t, 3),
  out5: (t) => 1 - Math.pow(1 - t, 5),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
