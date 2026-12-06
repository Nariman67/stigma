/* Мастерская: при прокрутке очки разбираются на детали с ценами и собираются обратно. */
import * as THREE from '../vendor/three.module.min.js';
import { createStage, reduced, ease, clamp, damp, TIER } from './stage.js';
import { buildGlasses, makeMaterials, contactShadow } from './glasses.js';
import { MODELS } from '../config.js';

export async function initWorkshop(root, cb = {}) {
  const canvas = root.querySelector('.ws-gl');
  const BG = '#ebe7df';
  const stage = createStage(canvas, { fov: 24, background: BG, env: { room: '#cbc6bc', floor: '#9e978b', boost: 0.85 }, exposure: 1.02 });
  const { scene, camera } = stage;
  const mats = makeMaterials(TIER >= 2 ? 2 : 1);
  const m = MODELS.find((x) => x.id === 'ax1017');
  const G = buildGlasses({ ...m.spec, code: m.code, size: m.size }, mats);
  G.setLens('clear');
  const pivot = new THREE.Group();
  G.root.position.set(0, 0, 4.4);
  pivot.add(G.root); scene.add(pivot);
  const sh = contactShadow(16, 4.6, 0.3); sh.position.y = -4.6; scene.add(sh);

  // запоминаем исходные положения деталей
  const P = G.parts;
  const keep = (o) => ({ o, p: o.position.clone(), r: o.rotation.clone() });
  const lenses = P.lenses.map(keep), pads = P.pads.map(keep), arms = P.padArms.map(keep), screws = P.screws.map(keep), temples = P.temples.map(keep);

  const labels = [...root.querySelectorAll('[data-part]')];
  const anchors = {
    screw: () => P.screws[0],
    pad: () => P.pads[0],
    lens: () => P.lenses[0],
    temple: () => P.temples[1],
    bridge: () => P.bridges[0],
  };
  const tmp = new THREE.Vector3();
  const box = new THREE.Box3();
  const anchorPoint = (name) => {
    const o = anchors[name]();
    if (!o) return null;
    if (o.isMesh) { o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); box.getCenter(tmp); }
    else { o.getWorldPosition(tmp); if (name === 'temple') { tmp.add(new THREE.Vector3(0, 0, -5).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()))); } }
    return tmp;
  };

  stage.onResize((W, H) => {
    const a = W / H, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const wide = a > 1.15;   // на широком экране текст слева, очки правее центра
    const d = Math.max((wide ? 29 : 18) / (2 * tan * a), (wide ? 15 : 17) / (2 * tan));
    camera.position.set(0, d * 0.16, d);
    camera.lookAt(0, -0.2, 0);
    const visW = 2 * d * tan * a;
    pivot.position.set(wide ? visW * 0.15 : 0, wide ? -0.9 : 1.3, 0);
    sh.position.x = pivot.position.x; sh.position.y = -4.6 + pivot.position.y;
  });

  let e = 0, prog = 0, lastStage = '';
  stage.onFrame((dt, t) => {
    const r = root.getBoundingClientRect();
    const span = Math.max(1, r.height - innerHeight);
    prog = clamp(-r.top / span);
    const target = prog < 0.1 ? 0 : prog < 0.42 ? ease.inOut((prog - 0.1) / 0.32) : prog < 0.74 ? 1 : prog < 0.9 ? 1 - ease.inOut((prog - 0.74) / 0.16) : 0;
    e = reduced ? target : damp(e, target, 9, dt);

    lenses.forEach(({ o, p }, i) => { const s = i === 0 ? 1 : -1; o.position.set(p.x + s * 12 * e, p.y + 4 * e, p.z + 22 * e); });
    pads.forEach(({ o, p, r: rr }, i) => { const s = i === 0 ? 1 : -1; o.position.set(p.x - s * 4 * e, p.y - 12 * e, p.z + 18 * e); o.rotation.copy(rr); o.rotateZ(s * e * 0.6); });
    arms.forEach(({ o, p }) => { o.position.set(p.x, p.y - 5 * e, p.z + 8 * e); });
    screws.forEach(({ o, p }, i) => { const s = i === 0 ? 1 : -1; o.position.set(p.x + s * 3 * e, p.y + 16 * e, p.z + 3 * e); o.rotation.y = e * 9; });
    temples.forEach(({ o, p }, i) => {
      const s = i === 0 ? 1 : -1;
      o.position.set(p.x + s * 11 * e, p.y - 1 * e, p.z - 6 * e);
      o.rotation.y = -s * (0.07 + e * 0.2);
    });

    pivot.rotation.set(0.2 + e * 0.12, -0.55 + prog * 0.7 + (reduced ? 0 : Math.sin(t * 0.5) * 0.04), 0);
    pivot.updateMatrixWorld(true);

    // подписи с ценами
    const W = stage.W, H = stage.H;
    labels.forEach((el) => {
      const pnt = anchorPoint(el.dataset.part);
      if (!pnt) return;
      pnt.project(camera);
      const x = (pnt.x * 0.5 + 0.5) * W, y = (-pnt.y * 0.5 + 0.5) * H;
      const show = clamp((e - 0.55) / 0.35);
      const flip = x > W * 0.58;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)${flip ? ' translateX(-100%)' : ''}`;
      el.classList.toggle('flip', flip);
      el.style.opacity = show.toFixed(3);
      el.classList.toggle('on', show > 0.5);
    });
    const st = prog > 0.9 ? 'done' : e > 0.6 ? 'open' : 'closed';
    if (st !== lastStage) { lastStage = st; cb.onStage && cb.onStage(st); }
    return true;
  });

  await stage.warm();
  return { stage };
}
