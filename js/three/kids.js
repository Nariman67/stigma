/* Детская оправа Nano: потяни дужку — гнётся и пружинит обратно. */
import * as THREE from '../vendor/three.module.min.js';
import { createStage, reduced, clamp, damp, TIER } from './stage.js';
import { buildGlasses, makeMaterials, contactShadow } from './glasses.js';
import { MODELS } from '../config.js';

export async function initKids(root, cb = {}) {
  const canvas = root.querySelector('.kids-gl');
  const BG = '#ffcf33';
  const stage = createStage(canvas, { fov: 24, background: BG, env: { room: '#d9c37e', floor: '#b8962c', warm: '#ffffff', boost: 0.85 }, exposure: 1.0 });
  const { scene, camera } = stage;
  const mats = makeMaterials(TIER >= 2 ? 2 : 1);
  const m = MODELS.find((x) => x.id === 'nano');
  const G = buildGlasses({ ...m.spec, code: m.code, size: m.size }, mats);
  const pivot = new THREE.Group();
  G.root.position.set(0, 0, 4.2);
  pivot.add(G.root); scene.add(pivot);
  const sh = contactShadow(15, 5, 0.32); sh.position.y = -3.4; scene.add(sh);

  stage.onResize((W, H) => {
    const a = W / H, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(17 / (2 * tan * a), 10 / (2 * tan));
    camera.position.set(0, d * 0.42, d * 0.92);
    camera.lookAt(0, -0.6, -0.5);
  });

  // пружина
  let x = 0, v = 0, drag = false, sx = 0, base = 0, lastPoke = performance.now() / 1000;
  canvas.addEventListener('pointerdown', (e) => { drag = true; sx = e.clientX; base = x; try { canvas.setPointerCapture(e.pointerId); } catch {} root.classList.add('is-touched'); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = canvas.getBoundingClientRect();
    x = clamp(base + ((e.clientX - sx) / r.width) * 2.4, -0.35, 1.25);
    v = 0;
  });
  const up = () => { if (drag) { drag = false; lastPoke = performance.now() / 1000; cb.onRelease && cb.onRelease(); } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  stage.onFrame((dt, t) => {
    const now = performance.now() / 1000;
    if (!drag) {
      const k = 70, c = 4.2;
      v += (-k * x - c * v) * dt; x += v * dt;
      if (!reduced && now - lastPoke > 5.5) { v += 6.5; lastPoke = now; }
    }
    const amt = x * 0.85;
    G.flex(0, amt); G.flex(1, amt);
    pivot.rotation.set(0, -0.35 + Math.sin(t * 0.4) * 0.12, Math.sin(t * 0.9) * 0.02 * (1 - Math.abs(x)));
    pivot.position.y = Math.sin(t * 1.1) * 0.1;
    cb.onFlex && cb.onFlex(Math.round(Math.abs(amt) * 57.3));
    return true;
  });

  await stage.warm();
  return { stage };
}
