/* 3D-витрина: вращение с инерцией, дужки, крупный план шарнира, линзы. */
import * as THREE from '../vendor/three.module.min.js';
import { createStage, coarse, reduced, ease, clamp, damp, TIER } from './stage.js';
import { buildGlasses, makeMaterials, contactShadow } from './glasses.js';
import { MODELS } from '../config.js';

function radialTex(inner, outer) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = outer; g.fillRect(0, 0, 512, 256);
  const gr = g.createRadialGradient(256, 118, 0, 256, 118, 260);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.save(); g.scale(1, 0.62); g.fillStyle = gr; g.fillRect(0, 0, 512, 420); g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export async function initShowroom(root, cb = {}) {
  const canvas = root.querySelector('.vit-gl');
  const BG = '#0d0d0f';
  const stage = createStage(canvas, { fov: 24, background: BG, exposure: 1.02 });
  const { scene, camera, renderer } = stage;

  const back = new THREE.Mesh(new THREE.PlaneGeometry(150, 84), new THREE.MeshBasicMaterial({ map: radialTex('#2b2a2f', BG), toneMapped: false }));
  back.position.set(0, 3, -46); scene.add(back);
  const shadow = contactShadow(17, 4.6, 0.6); shadow.position.set(0, -3.7, 0); scene.add(shadow);

  const mats = makeMaterials(TIER >= 2 ? 2 : 1);
  const turn = new THREE.Group(); scene.add(turn);

  let cur = null;           // текущая модель
  const leaving = [];       // уходящие модели
  let lensMode = 'orig';
  let photoT = 0;

  const make = (id) => {
    const m = MODELS.find((x) => x.id === id) || MODELS[0];
    const G = buildGlasses({ ...m.spec, code: m.code.replace(/\s+/g, ' '), size: m.size }, mats);
    const holder = new THREE.Group();
    G.root.position.set(0, 0.3, (m.spec.len || 140) * 0.024);
    holder.add(G.root);
    return { id, m, G, holder, t: 0 };
  };

  /* --------- камера --------- */
  let fitDist = 40, macro = 0, macroT = 0;
  const camTarget = new THREE.Vector3(), camWant = new THREE.Vector3();
  stage.onResize((W, H) => {
    const a = W / H, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const gw = 15.5, gh = 7.5;
    fitDist = Math.max(gw / (2 * tan * a), gh / (2 * tan)) * (a < 1 ? 1.2 : 1.34);
  });

  /* --------- управление --------- */
  let yaw = -0.6, pitch = 0.12, vYaw = 0, vPitch = 0;
  let dragging = false, lastX = 0, lastY = 0, lastT = 0, lastInteract = -99;
  let auto = !reduced, viewTo = null, foldTo = 0, fold = 0;
  const ptrs = new Map(); let pinch0 = 0, zoom = 1, zoomTo = 1;
  const now = () => performance.now() / 1000;

  canvas.addEventListener('pointerdown', (e) => {
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]) / zoomTo; dragging = false; return; }
    dragging = true; lastX = e.clientX; lastY = e.clientY; lastT = now(); vYaw = vPitch = 0; viewTo = null;
    lastInteract = now(); root.classList.add('is-touched');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      zoomTo = clamp(Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch0, 0.8, 2.4);
      return;
    }
    if (!dragging) return;
    const t = now(), dt = Math.max(1 / 240, t - lastT);
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    yaw += dx * 0.0085; pitch = clamp(pitch + dy * 0.006, -0.7, 1.0);
    vYaw = damp(vYaw, (dx * 0.0085) / dt, 18, dt); vPitch = damp(vPitch, (dy * 0.006) / dt, 18, dt);
    lastX = e.clientX; lastY = e.clientY; lastT = t; lastInteract = t;
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (ptrs.size === 0) { dragging = false; lastInteract = now(); if (now() - lastT > 0.08) vYaw = vPitch = 0; } };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', () => api.macro(!macro));

  /* --------- кадр --------- */
  const hingeWorld = new THREE.Vector3();
  stage.onFrame((dt, t) => {
    const tn = now();
    // вход новой модели
    if (cur) {
      cur.t = Math.min(1, cur.t + dt / (reduced ? 0.01 : 0.95));
      const e = ease.out5(cur.t);
      cur.holder.position.y = (1 - e) * 4.5;
      cur.holder.rotation.y = (1 - e) * -1.6;
      cur.holder.scale.setScalar(0.7 + 0.3 * e);
      if (cur.t < 1) cur.G.setFold(1 - ease.inOut(clamp((cur.t - 0.2) / 0.7)) * (1 - foldTo));
    }
    for (let i = leaving.length - 1; i >= 0; i--) {
      const L = leaving[i];
      L.t += dt / 0.5;
      const e = ease.inOut(Math.min(1, L.t));
      L.holder.position.y = -e * 5; L.holder.rotation.y = e * 1.4; L.holder.scale.setScalar(1 - e * 0.35);
      L.G.setFold(Math.max(L.G.getFold(), e));
      if (L.t >= 1) { turn.remove(L.holder); L.G.dispose(); leaving.splice(i, 1); }
    }
    // складывание по кнопке
    if (cur && cur.t >= 1) { fold = damp(fold, foldTo, 6, dt); cur.G.setFold(fold); }

    // вращение
    if (viewTo) {
      yaw = damp(yaw, viewTo[0], 5, dt); pitch = damp(pitch, viewTo[1], 5, dt);
      if (Math.abs(yaw - viewTo[0]) < 0.003 && Math.abs(pitch - viewTo[1]) < 0.003) { viewTo = null; lastInteract = tn; }
    } else if (!dragging) {
      yaw += vYaw * dt; pitch = clamp(pitch + vPitch * dt, -0.7, 1.0);
      vYaw *= Math.exp(-2.6 * dt); vPitch *= Math.exp(-4 * dt);
      const idle = tn - lastInteract > 2.6;
      if (idle && auto && !macro) { vYaw = damp(vYaw, 0.32, 1.2, dt); pitch = damp(pitch, 0.14, 1.5, dt); }
    }
    turn.rotation.set(pitch, yaw, 0, 'YXZ');
    turn.position.y = Math.sin(t * 0.8) * 0.12;

    // хамелеон: темнеет и светлеет
    if (cur && lensMode === 'photo') {
      photoT += dt;
      const v = 0.06 + 0.86 * (0.5 - 0.5 * Math.cos(photoT * 1.1));
      cur.G.setLensOpacity(v); cb.onPhoto && cb.onPhoto(v);
    }

    // камера: обычный план или макро шарнира
    macroT = damp(macroT, macro, 3.2, dt);
    zoom = damp(zoom, zoomTo, 8, dt);
    if (cur) { cur.G.root.updateWorldMatrix(true, false); hingeWorld.set(cur.G.hinge.x, cur.G.hinge.y, cur.G.hinge.z - 1).applyMatrix4(cur.G.root.matrixWorld); }
    camWant.set(0, 0.1, 0).lerp(hingeWorld, macroT);
    camTarget.lerp(camWant, 1 - Math.exp(-10 * dt));
    const dist = THREE.MathUtils.lerp(fitDist / zoom, 7.5, ease.inOut(macroT));
    camera.position.set(camTarget.x, camTarget.y + dist * 0.05, camTarget.z + dist);
    camera.lookAt(camTarget);
    shadow.material.opacity = 0.6 * (1 - macroT) * (cur ? cur.holder.scale.x : 1);
    return true;
  });

  /* --------- миниатюры (рендер в этот же холст и сразу копия) --------- */
  const thumbCam = new THREE.PerspectiveCamera(22, 16 / 10, 0.1, 400);
  function thumb(id, w = 320, h = 200) {
    const T = make(id);
    T.holder.rotation.set(0.12, -0.62, 0, 'YXZ');
    const was = cur ? cur.holder.visible : false;
    if (cur) cur.holder.visible = false;
    leaving.forEach((L) => (L.holder.visible = false));
    scene.add(T.holder);
    const keep = turn.rotation.clone();
    const W = stage.W, H = stage.H;
    thumbCam.aspect = W / H; thumbCam.updateProjectionMatrix();
    const tan = Math.tan(THREE.MathUtils.degToRad(thumbCam.fov / 2));
    // кадр под миниатюру 16:10: очки целиком и с воздухом по краям
    const d = Math.max(17.5 / (2 * tan * (w / h)), 9 / (2 * tan)) * 1.1;
    thumbCam.position.set(0, 0.9, d); thumbCam.lookAt(0, 0.1, 0);
    shadow.visible = false;
    renderer.render(scene, thumbCam);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    const sa = W / H, ta = w / h;
    let sw = canvas.width, sh = canvas.height, sx = 0, sy = 0;
    if (sa > ta) { sw = sh * ta; sx = (canvas.width - sw) / 2; } else { sh = sw / ta; sy = (canvas.height - sh) / 2; }
    g.drawImage(canvas, sx, sy, sw, sh, 0, 0, w, h);
    scene.remove(T.holder); T.G.dispose();
    shadow.visible = true;
    if (cur) cur.holder.visible = was;
    leaving.forEach((L) => (L.holder.visible = true));
    turn.rotation.copy(keep);
    renderer.render(scene, camera);
    return cv.toDataURL('image/webp', 0.86);
  }

  const api = {
    stage,
    show(id) {
      if (cur && cur.id === id) return;
      if (cur) { cur.t = 1; leaving.push(cur); }
      cur = make(id);
      cur.G.setLens(lensMode);
      cur.G.setFold(1);
      turn.add(cur.holder);
      photoT = 0;
      macro = 0; cb.onMacro && cb.onMacro(false);
      if (!dragging) { viewTo = null; vYaw = 0.9; }
    },
    setLens(mode) { lensMode = mode; photoT = 0; if (cur) cur.G.setLens(mode); if (mode !== 'photo') cb.onPhoto && cb.onPhoto(-1); },
    toggleFold() { foldTo = foldTo ? 0 : 1; lastInteract = now(); return !!foldTo; },
    view(name) {
      macro = 0; cb.onMacro && cb.onMacro(false);
      const base = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2;
      const v = { front: [0, 0.04], three: [-0.62, 0.14], side: [-Math.PI / 2, 0.02], top: [-0.3, 0.95] }[name];
      if (v) { viewTo = [base + v[0], v[1]]; vYaw = vPitch = 0; lastInteract = now(); }
    },
    macro(on) {
      macro = on ? 1 : 0; cb.onMacro && cb.onMacro(!!on);
      if (on) { const base = Math.round(yaw / (Math.PI * 2)) * Math.PI * 2; viewTo = [base - 0.95, 0.18]; vYaw = 0; foldTo = 0; }
      lastInteract = now();
    },
    setAuto(v) { auto = v; lastInteract = now() - 3; },
    thumb,
  };
  api.show(cb.first || MODELS[0].id);
  await stage.warm();
  return api;
}
