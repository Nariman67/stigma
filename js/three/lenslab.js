/* Линза в разрезе: толщина по рецепту и индексу, покрытия. Оптика посчитана по формулам. */
import * as THREE from '../vendor/three.module.min.js';
import { createStage, reduced, ease, clamp, damp, TIER } from './stage.js';

const H = 32.5;            // радиус заготовки, мм (Ø65)
const TC = { 1.5: 1.9, 1.6: 1.5, 1.67: 1.3, 1.74: 1.2 };
const sag = (R, r) => (Math.abs(R) > 1e6 ? 0 : R - Math.sign(R) * Math.sqrt(Math.max(0, R * R - Math.min(r * r, R * R * 0.999))));

/* профиль линзы: точки (r, z) в мм; передняя вершина в z=0 */
export function lensProfile(P, n, N = 48) {
  const F1 = P > 0 ? P + 4 : Math.max(1.25, 4 + P / 3);
  const R1 = (1000 * (n - 1)) / F1;
  const F2 = P - F1;
  const R2 = Math.abs(F2) < 1e-4 ? 1e9 : (1000 * (1 - n)) / F2;
  const minEdge = 1.0;
  let tc = P > 0 ? minEdge - sag(R2, H) + sag(R1, H) : TC[n] ?? 1.5;
  tc = Math.max(tc, P > 0 ? 1.2 : 1.0);
  const front = [], backPts = [];
  for (let i = 0; i <= N; i++) { const r = (i / N) * H; front.push([r, -sag(R1, r)]); }
  for (let i = N; i >= 0; i--) { const r = (i / N) * H; backPts.push([r, -tc - sag(R2, r)]); }
  const edge = front[N][1] - backPts[0][1];
  return { pts: [...front, ...backPts], tc, edge, R1, R2 };
}

/* «световой стол»: бумага с таблицей букв, края уходят в темноту. Линза лежит на ней — буквы видны сквозь стекло */
function tableTex() {
  const S = 1024, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const g = cv.getContext('2d');
  const grd = g.createRadialGradient(S / 2, S / 2, S * 0.04, S / 2, S / 2, S * 0.5);
  grd.addColorStop(0, '#f1ede5'); grd.addColorStop(0.55, '#dcd7cd'); grd.addColorStop(0.82, '#4a4843'); grd.addColorStop(1, '#111114');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(20,20,22,.09)'; g.lineWidth = 1.5;
  for (let i = 0; i <= S; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke(); }
  g.fillStyle = '#18181a'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const rows = ['ШБ', 'МНК', 'ЫМБШ', 'БЫНКМ', 'ИНШМК', 'ШИЫНБК'];
  let y = 300;
  rows.forEach((r, i) => { const s = 74 * Math.pow(0.8, i); g.font = `500 ${s}px Unbounded, sans-serif`; g.fillText(r.split('').join(' '), S / 2, y); y += s * 1.55; });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export async function initLensLab(root, cb = {}) {
  const canvas = root.querySelector('.lab-gl');
  const BG = '#111114';
  const stage = createStage(canvas, { fov: 26, background: BG, exposure: 1.0 });
  const { scene, camera } = stage;
  camera.position.set(0, 0.4, 19);

  if (document.fonts) await document.fonts.load('500 60px Unbounded').catch(() => {});


  const lensMat = new THREE.MeshPhysicalMaterial({
    transmission: TIER >= 1.5 ? 1 : 0, transparent: TIER < 1.5, opacity: 0.35,
    thickness: 0.5, roughness: 0.035, ior: 1.5, color: '#ffffff',
    attenuationColor: '#eaf6ff', attenuationDistance: 4, specularIntensity: 1, envMapIntensity: 1.6,
    iridescence: 0.5, iridescenceIOR: 1.3, iridescenceThicknessMinimum: 240, iridescenceThicknessMaximum: 320,
  });
  const capMat = new THREE.MeshStandardMaterial({ color: '#8fd0ff', emissive: '#16405f', roughness: 0.35, metalness: 0, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
  const lineMat = new THREE.LineBasicMaterial({ color: '#0e0e10', transparent: true, opacity: 0.85 });
  const ghostMat = new THREE.LineDashedMaterial({ color: '#ffb800', dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.95 });

  const group = new THREE.Group(); scene.add(group);
  const spin = new THREE.Group(); group.add(spin);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(15, 15), new THREE.MeshBasicMaterial({ map: tableTex(), toneMapped: false }));
  table.rotation.x = -Math.PI / 2; group.add(table);
  let lens = null, caps = [], lines = [], ghost = [];
  const PHI0 = Math.PI * 0.25, PHIL = Math.PI * 1.5;

  function profilePoints(pr, sc = 0.1) {
    const zc = pr.tc / 2;
    return pr.pts.map(([r, z]) => new THREE.Vector2(Math.max(r, 0.0001) * sc, (z + zc) * sc));
  }
  function capFor(pts2, phi) {
    const shape = new THREE.Shape(pts2.map((p) => new THREE.Vector2(p.x, p.y)));
    const g = new THREE.ShapeGeometry(shape);
    const m = new THREE.Mesh(g, capMat); m.rotation.y = phi - Math.PI / 2;
    const lg = new THREE.BufferGeometry().setFromPoints(pts2.map((p) => new THREE.Vector3(p.x, p.y, 0.002)));
    const l = new THREE.LineLoop(lg, lineMat); l.rotation.y = phi - Math.PI / 2;
    return [m, l];
  }
  function rebuild(P, n) {
    const pr = lensProfile(P, n);
    const pts2 = profilePoints(pr);
    if (lens) { spin.remove(lens); lens.geometry.dispose(); }
    caps.forEach((c) => { spin.remove(c); c.geometry.dispose(); }); caps = [];
    lines.forEach((c) => { spin.remove(c); c.geometry.dispose(); }); lines = [];
    ghost.forEach((c) => { spin.remove(c); c.geometry.dispose(); }); ghost = [];
    lens = new THREE.Mesh(new THREE.LatheGeometry(pts2, 96, PHI0, PHIL), lensMat);
    table.position.y = Math.min(...pts2.map((p) => p.y)) - 0.03;
    spin.add(lens);
    for (const phi of [PHI0, PHI0 + PHIL]) { const [m, l] = capFor(pts2, phi); caps.push(m); lines.push(l); spin.add(m, l); }
    if (n > 1.505) {
      const pg = lensProfile(P, 1.5), g2 = profilePoints(pg);
      for (const phi of [PHI0 + PHIL]) {
        const lg = new THREE.BufferGeometry().setFromPoints(g2.map((p) => new THREE.Vector3(p.x, p.y, 0.004)));
        const l = new THREE.LineLoop(lg, ghostMat); l.computeLineDistances(); l.rotation.y = phi - Math.PI / 2;
        ghost.push(l); spin.add(l);
      }
    }
    lensMat.ior = n;
    const base = lensProfile(P, 1.5);
    const key = P > 0 ? 'tc' : 'edge';
    cb.onData && cb.onData({ P, n, edge: pr.edge, center: pr.tc, thinner: 1 - pr[key] / base[key], plus: P > 0 });
  }

  let P = -4, Pt = -4, n = 1.5, nt = 1.5, built = [null, null];
  const coat = { ar: true, blue: false, photo: false };
  let photoV = 0;
  rebuild(P, n);

  // ориентация: линза лежит выпуклой стороной вверх, вырезанная четверть смотрит на зрителя — видны оба среза
  const tilt = new THREE.Group();
  scene.remove(group); tilt.add(group); scene.add(tilt);

  let drag = false, lx = 0, yawU = 0, vy = 0;
  canvas.addEventListener('pointerdown', (e) => { drag = true; lx = e.clientX; try { canvas.setPointerCapture(e.pointerId); } catch {} });
  canvas.addEventListener('pointermove', (e) => { if (!drag) return; const d = e.clientX - lx; lx = e.clientX; yawU += d * 0.008; vy = d * 0.5; });
  const up = () => { drag = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);

  stage.onResize((W, H2) => {
    const a = W / H2, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(8.6 / (2 * tan * a), 6.4 / (2 * tan));
    camera.position.set(0, 0.2, d);
    camera.lookAt(0, -0.15, 0);
  });

  stage.onFrame((dt, t) => {
    P = damp(P, Pt, 7, dt); n = damp(n, nt, 7, dt);
    if (Math.abs(P - Pt) < 0.002) P = Pt;
    if (Math.abs(n - nt) < 0.0005) n = nt;
    if (built[0] !== P || built[1] !== n) { rebuild(P, n); built = [P, n]; }
    if (!drag) { yawU += vy * dt * 0.02; vy *= Math.exp(-3 * dt); }
    const sway = reduced ? 0 : Math.sin(t * 0.35) * 0.28;
    tilt.rotation.set(0.66, 0, 0);
    spin.rotation.y = yawU + sway;
    // покрытия
    const glare = coat.ar ? 0.38 : 1.25;
    lensMat.specularIntensity = damp(lensMat.specularIntensity, glare, 6, dt);
    lensMat.envMapIntensity = damp(lensMat.envMapIntensity, coat.ar ? 1.1 : 2.6, 6, dt);
    lensMat.iridescence = damp(lensMat.iridescence, coat.blue ? 1 : coat.ar ? 0.55 : 0, 6, dt);
    lensMat.iridescenceThicknessMinimum = coat.blue ? 110 : 250; lensMat.iridescenceThicknessMaximum = coat.blue ? 190 : 320;
    photoV = coat.photo ? 0.5 - 0.5 * Math.cos(t * 1.2) : damp(photoV, 0, 4, dt);
    const a = new THREE.Color(coat.blue ? '#fff2c2' : '#eaf6ff').lerp(new THREE.Color('#3d3a36'), photoV * 0.92);
    lensMat.attenuationColor.copy(a);
    lensMat.attenuationDistance = THREE.MathUtils.lerp(coat.blue ? 2.2 : 4, 0.35, photoV);
    cb.onPhoto && cb.onPhoto(coat.photo ? photoV : -1);
    return true;
  });

  await stage.warm();
  return {
    stage,
    setPower(v) { Pt = v; },
    setIndex(v) { nt = v; },
    setCoat(k, on) { coat[k] = on; },
  };
}
