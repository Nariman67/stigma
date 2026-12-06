/* =====================================================================
   Генератор 3D-очков. Всё строится кодом, без моделей и картинок:
   форма линзы → ободок (ацетат или металл) → мост → носоупоры →
   шарниры с винтами → дужки, которые складываются.
   Единицы: 1 = 10 мм. Перед очками +Z, дужки уходят в −Z.
   ===================================================================== */
import * as THREE from '../vendor/three.module.min.js';

const MM = 0.1;
const TAU = Math.PI * 2;
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/* ---------- маленькие помощники ---------- */
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const sgn = (v) => (v < 0 ? -1 : 1);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

/* ---------- 2D контуры линз (мм, центр в 0, +x к виску, против часовой) ---------- */
function catmull(ctrl, per = 24) {
  const out = [], n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
function superellipse(n, trap = 0, lift = 0, N = 240) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU, c = Math.cos(t), s = Math.sin(t);
    let x = sgn(c) * Math.pow(Math.abs(c), 2 / n);
    let y = sgn(s) * Math.pow(Math.abs(s), 2 / n);
    x *= 1 - trap * (1 - y) * 0.5;            // низ уже верха
    y += lift * Math.max(0, x) * Math.max(0, y); // приподнятый внешний угол
    out.push([x, y]);
  }
  return out;
}
/* сверху «квадратнее», снизу круглее (пантос, Erika) */
function twoSuper(nTop, nBot, trap = 0, N = 240) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * TAU, c = Math.cos(t), s = Math.sin(t);
    const n = s >= 0 ? nTop : nBot;
    let x = sgn(c) * Math.pow(Math.abs(c), 2 / n);
    const y = sgn(s) * Math.pow(Math.abs(s), 2 / n);
    x *= 1 - trap * (1 - y) * 0.5;
    out.push([x, y]);
  }
  return out;
}
function roundedPoly(verts, r, per = 12) {
  const out = [], n = verts.length;
  for (let i = 0; i < n; i++) {
    const v = verts[i], a = verts[(i - 1 + n) % n], b = verts[(i + 1) % n];
    const d1 = norm2([a[0] - v[0], a[1] - v[1]]), d2 = norm2([b[0] - v[0], b[1] - v[1]]);
    const ang = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    const td = r / Math.tan(ang / 2);
    const p1 = [v[0] + d1[0] * td, v[1] + d1[1] * td], p2 = [v[0] + d2[0] * td, v[1] + d2[1] * td];
    for (let j = 0; j <= per; j++) {
      const t = j / per, u = 1 - t;
      out.push([u * u * p1[0] + 2 * u * t * v[0] + t * t * p2[0], u * u * p1[1] + 2 * u * t * v[1] + t * t * p2[1]]);
    }
  }
  return out;
}
function norm2(v) { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; }
function area(pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
function fitBox(pts, A, B) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, sx = A / (x1 - x0), sy = B / (y1 - y0);
  return pts.map(([x, y]) => [(x - cx) * sx, (y - cy) * sy]);
}
function resample(pts, N = 160) {
  const L = [0];
  for (let i = 1; i <= pts.length; i++) { const p = pts[i - 1], q = pts[i % pts.length]; L.push(L[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])); }
  const total = L[L.length - 1], out = [];
  let k = 0;
  for (let i = 0; i < N; i++) {
    const d = (i / N) * total;
    while (L[k + 1] < d) k++;
    const p = pts[k % pts.length], q = pts[(k + 1) % pts.length], t = (d - L[k]) / (L[k + 1] - L[k] || 1);
    out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
  }
  return out;
}
function offset(pts, wFn) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const nn = norm2([b[1] - a[1], -(b[0] - a[0])]);
    const w = typeof wFn === 'number' ? wFn : wFn(nn, pts[i], i);
    out.push([pts[i][0] + nn[0] * w, pts[i][1] + nn[1] * w]);
  }
  return out;
}

const SHAPES = {
  round: () => superellipse(2),
  aviator: () => catmull([[1.0, 0.5], [0.9, 0.9], [0.45, 1.0], [-0.2, 0.98], [-0.7, 0.9], [-0.95, 0.66], [-1.0, 0.25], [-0.9, -0.3], [-0.62, -0.78], [-0.2, -1.0], [0.3, -0.95], [0.72, -0.68], [0.95, -0.2]]),
  hex: () => roundedPoly([[1, 0.02], [0.52, 0.98], [-0.52, 0.98], [-1, 0.02], [-0.55, -0.98], [0.55, -0.98]], 0.1),
  erika: () => twoSuper(3.2, 2.05, 0.05),
  chris: () => twoSuper(4.2, 3.0, 0.14),
  rect: () => superellipse(5.2, 0.07, 0.04),
  cateye: () => catmull([[1.0, 0.64], [0.9, 0.99], [0.4, 0.97], [-0.3, 0.86], [-0.84, 0.64], [-1.0, 0.08], [-0.85, -0.56], [-0.35, -0.97], [0.3, -1.0], [0.78, -0.66], [0.99, -0.04]]),
  axrect: () => superellipse(7, 0.05),
  kids: () => superellipse(2.7, 0.1, 0.05),
  panto: () => catmull([[1.0, 0.45], [0.85, 0.92], [0.25, 1.0], [-0.45, 0.97], [-0.92, 0.72], [-1.0, 0.05], [-0.8, -0.62], [-0.25, -1.0], [0.4, -0.94], [0.86, -0.55]]),
};

export function lensOutline(shape, A, B, N = 168) {
  let pts = fitBox(SHAPES[shape](), A, B);
  if (area(pts) < 0) pts.reverse();
  return resample(pts, N);
}

/* точка контура на нужной высоте на внутренней (носовой) или внешней стороне */
function findAt(pts, y, side, cx = 0) {
  let best = 0, bd = 1e9;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (side < 0 ? p[0] > cx : p[0] < cx) continue;
    const d = Math.abs(p[1] - y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/* ---------- изгиб фронта по лицу (z −= k·x²) с точными нормалями ---------- */
function bend(geo, k) {
  if (!k) return geo;
  const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setZ(i, p.getZ(i) - k * x * x);
    if (n) {
      const nx = n.getX(i) + 2 * k * x * n.getZ(i), ny = n.getY(i), nz = n.getZ(i);
      const l = Math.hypot(nx, ny, nz) || 1;
      n.setXYZ(i, nx / l, ny / l, nz / l);
    }
  }
  p.needsUpdate = true; if (n) n.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}
const bendZ = (x, z, k) => z - k * x * x;

/* ---------- протяжка профиля вдоль линии (ободки, дужки) ---------- */
/* rings: [{p:Vector3, t:Vector3, n:Vector3, b:Vector3, ra, rb, s}] ; ra — вдоль n, rb — вдоль b */
function sweep(rings, { closed = false, seg = 14, e = 2, capStart = false, capEnd = false, colorFn = null } = {}) {
  const R = rings.slice();
  const addCap = (end) => {
    const base = end ? R[R.length - 1] : R[0];
    const dir = end ? base.t.clone() : base.t.clone().negate();
    const cap = [], K = 5, len = Math.min(base.ra, base.rb) * 1.0;
    for (let j = 1; j <= K; j++) {
      const ph = (j / K) * (Math.PI / 2) * 0.985;
      cap.push({ ...base, p: base.p.clone().addScaledVector(dir, Math.sin(ph) * len), ra: base.ra * Math.cos(ph), rb: base.rb * Math.cos(ph), capPh: ph, capDir: dir });
    }
    return end ? R.push(...cap) : R.unshift(...cap.reverse());
  };
  if (!closed && capStart) addCap(false);
  if (!closed && capEnd) addCap(true);
  const cols = seg + 1, rows = R.length;
  const pos = new Float32Array(rows * cols * 3), nor = new Float32Array(rows * cols * 3), uv = new Float32Array(rows * cols * 2);
  const col = colorFn ? new Float32Array(rows * cols * 3) : null;
  const ex = 2 / e, en = (2 * (e - 1)) / e;
  let s = 0;
  const tmp = V3();
  for (let r = 0; r < rows; r++) {
    const g = R[r];
    if (r > 0) s += g.p.distanceTo(R[r - 1].p);
    for (let c = 0; c < cols; c++) {
      const th = (c / seg) * TAU, cs = Math.cos(th), sn = Math.sin(th);
      const u = sgn(cs) * Math.pow(Math.abs(cs), ex), v = sgn(sn) * Math.pow(Math.abs(sn), ex);
      const i = r * cols + c;
      tmp.copy(g.p).addScaledVector(g.n, u * g.ra).addScaledVector(g.b, v * g.rb);
      pos.set([tmp.x, tmp.y, tmp.z], i * 3);
      const nu = sgn(cs) * Math.pow(Math.abs(cs), en) / Math.max(g.ra, 1e-4);
      const nv = sgn(sn) * Math.pow(Math.abs(sn), en) / Math.max(g.rb, 1e-4);
      tmp.copy(g.n).multiplyScalar(nu).addScaledVector(g.b, nv).normalize();
      if (g.capPh) tmp.multiplyScalar(Math.cos(g.capPh)).addScaledVector(g.capDir, Math.sin(g.capPh)).normalize();
      nor.set([tmp.x, tmp.y, tmp.z], i * 3);
      uv.set([s, (c / seg) * 20], i * 2);
      if (col) col.set(colorFn(u, v, g), i * 3);
    }
  }
  const idx = [];
  const rr = closed ? rows : rows - 1;
  for (let r = 0; r < rr; r++) {
    const r2 = (r + 1) % rows;
    for (let c = 0; c < seg; c++) {
      const a = r * cols + c, b = r2 * cols + c, d = r * cols + c + 1, f = r2 * cols + c + 1;
      idx.push(a, b, d, d, b, f);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  return geo;
}

/* кольца для замкнутого плоского контура (ободок-проволока) */
function ringsFromOutline(pts2d, z, ra, rb) {
  const n = pts2d.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts2d[(i - 1 + n) % n], b = pts2d[(i + 1) % n];
    const t = V3(b[0] - a[0], b[1] - a[1], 0).normalize();
    out.push({ p: V3(pts2d[i][0], pts2d[i][1], z), t, n: V3(t.y, -t.x, 0), b: V3(0, 0, 1), ra, rb });
  }
  return out;
}
/* кольца вдоль кривой; side — вектор «вбок» (для дужек это ось X) */
function ringsFromCurve(curve, u0, u1, steps, side, radii) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const u = lerp(u0, u1, i / steps);
    const p = curve.getPointAt(u), t = curve.getTangentAt(u).normalize();
    const n = V3().crossVectors(t, side).normalize();
    const b = V3().crossVectors(n, t).normalize();
    const [ra, rb] = radii(u);
    out.push({ p, t, n, b, ra, rb, u }); // ra — высота (вдоль n, вертикаль), rb — толщина (вбок)
  }
  return out;
}

/* ---------- текстуры ---------- */
const texCache = new Map();
export function tortoiseTexture(kind = 'havana') {
  if (texCache.has(kind)) return texCache.get(kind);
  const P = {
    havana:     { base: '#7a3f12', mid: '#a55d1d', dark: '#1d0b03', light: '#d9a04e', seed: 7 },
    havanaDark: { base: '#3a1a08', mid: '#5c2c0e', dark: '#0d0502', light: '#9c5a22', seed: 11 },
    blueHavana: { base: '#1f4f9c', mid: '#3a78d0', dark: '#0b1d42', light: '#a9cdf5', accent: '#14306a', seed: 19 },
  }[kind];
  const W = 1024, H = 512, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), r = rng(P.seed);
  g.fillStyle = P.base; g.fillRect(0, 0, W, H);
  const blob = (x, y, rx, ry, color, alpha, rot) => {
    for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
      const cx = x + ox, cy = y + oy;
      if (cx + rx < 0 || cx - rx > W || cy + ry < 0 || cy - ry > H) continue;
      g.save(); g.translate(cx, cy); g.rotate(rot); g.scale(rx, ry);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, color); gr.addColorStop(0.55, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = alpha; g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, TAU); g.fill(); g.restore();
    }
  };
  for (let i = 0; i < 90; i++) blob(r() * W, r() * H, 60 + r() * 160, 18 + r() * 50, P.mid, 0.55, (r() - 0.5) * 0.5);
  for (let i = 0; i < 70; i++) blob(r() * W, r() * H, 30 + r() * 90, 10 + r() * 26, P.light, 0.32, (r() - 0.5) * 0.6);
  if (P.accent) for (let i = 0; i < 50; i++) blob(r() * W, r() * H, 20 + r() * 60, 8 + r() * 20, P.accent, 0.5, (r() - 0.5) * 0.6);
  for (let i = 0; i < 260; i++) blob(r() * W, r() * H, 8 + r() * 70, 5 + r() * 24, P.dark, 0.5 + r() * 0.45, (r() - 0.5) * 0.7);
  for (let i = 0; i < 160; i++) blob(r() * W, r() * H, 3 + r() * 12, 2 + r() * 6, P.dark, 0.85, r() * 3);
  const img = g.getImageData(0, 0, W, H), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const k = (r() - 0.5) * 10; d[i] += k; d[i + 1] += k; d[i + 2] += k; }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 70, 1 / 36);
  tex.anisotropy = 8;
  texCache.set(kind, tex);
  return tex;
}

function engravingTexture(text) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 64;
  const g = cv.getContext('2d');
  g.fillStyle = 'rgba(235,232,225,0.9)';
  g.font = '500 34px Geologica, Arial, sans-serif';
  g.textBaseline = 'middle';
  g.fillText(text, 8, 34);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* ---------- материалы ---------- */
export function makeMaterials(tier = 2) {
  const phys = (o) => new THREE.MeshPhysicalMaterial(o);
  const metal = (color, roughness) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.15 });
  const m = {
    gunmetal: metal('#6a6d73', 0.26),
    blackMetal: new THREE.MeshStandardMaterial({ color: '#1f1f22', metalness: 0.85, roughness: 0.3, envMapIntensity: 1.2 }),
    gold: metal('#e2bd77', 0.18),
    silver: metal('#d5d8dd', 0.14),
    screw: metal('#c9ccd1', 0.22),
    glossBlack: phys({ color: '#0b0b0c', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 }),
    matteBlack: phys({ color: '#141416', roughness: 0.62, sheen: 0.3, sheenColor: '#2a2a2e', sheenRoughness: 0.8 }),
    blackAcetate: phys({ color: '#0e0e0f', roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.1 }),
    havana: phys({ map: tortoiseTexture('havana'), roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.05 }),
    havanaTip: phys({ map: tortoiseTexture('havanaDark'), roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.06 }),
    blueHavana: phys({ map: tortoiseTexture('blueHavana'), roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.06 }),
    blackBlue: phys({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 }),
    pad: phys({ color: '#f4f1ea', roughness: 0.22, transparent: true, opacity: 0.55, clearcoat: 1, depthWrite: false }),
    engraving: new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    lensClear: tier >= 2
      ? phys({ transmission: 1, thickness: 0.12, roughness: 0.02, ior: 1.5, specularColor: '#c9ffdc', specularIntensity: 0.65, envMapIntensity: 0.9, side: THREE.DoubleSide })
      : phys({ color: '#ffffff', transparent: true, opacity: 0.08, roughness: 0.03, specularColor: '#c9ffdc', specularIntensity: 0.65, envMapIntensity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    lensBlue: tier >= 2
      ? phys({ transmission: 1, thickness: 0.12, roughness: 0.02, ior: 1.6, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 90, iridescenceThicknessMaximum: 190, color: '#f2f6ff', envMapIntensity: 1.6, side: THREE.DoubleSide })
      : phys({ color: '#eef3ff', transparent: true, opacity: 0.2, roughness: 0.03, iridescence: 1, iridescenceIOR: 1.6, iridescenceThicknessMinimum: 90, iridescenceThicknessMaximum: 190, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false }),
  };
  return m;
}
function tintMaterial(mirror = 0) {
  return new THREE.MeshPhysicalMaterial({
    vertexColors: true, transparent: true, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02,
    envMapIntensity: 1.5, iridescence: mirror, iridescenceIOR: 1.8, iridescenceThicknessMinimum: 250, iridescenceThicknessMaximum: 600,
    side: THREE.DoubleSide, depthWrite: false,
  });
}

/* ---------- линза: полярная сетка, центр выпуклый, край в пазу ---------- */
function lensGeometry(outline, toGlobal, zEdge, bulge, k, tint) {
  const N = outline.length, RINGS = 12;
  const pos = [], col = [];
  let y0 = 1e9, y1 = -1e9;
  for (const p of outline) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const cTop = new THREE.Color(tint?.top || '#ffffff'), cBot = new THREE.Color(tint?.bottom || '#ffffff');
  const push = (lx, ly, rho) => {
    const [X, Y] = toGlobal([lx, ly]);
    pos.push(X, Y, zEdge + bulge * (1 - rho * rho));
    const t = smooth(Math.min(1, Math.max(0, (ly - y0) / (y1 - y0) * 1.15 - 0.08)));
    const c = cBot.clone().lerp(cTop, t);
    col.push(c.r, c.g, c.b, lerp(tint?.a2 ?? 0.2, tint?.a1 ?? 0.2, t));
  };
  push(0, 0, 0);
  for (let r = 1; r <= RINGS; r++) {
    const rho = r / RINGS;
    for (let i = 0; i < N; i++) push(outline[i][0] * rho, outline[i][1] * rho, rho);
  }
  const idx = [];
  for (let i = 0; i < N; i++) idx.push(0, 1 + i, 1 + ((i + 1) % N));
  for (let r = 1; r < RINGS; r++) {
    const a0 = 1 + (r - 1) * N, b0 = 1 + r * N;
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      idx.push(a0 + i, b0 + i, a0 + i2, a0 + i2, b0 + i, b0 + i2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  // зеркальная половина меняет обход — выравниваем, чтобы нормали смотрели вперёд
  const a = toGlobal([1, 0])[0] - toGlobal([0, 0])[0];
  if (a < 0) { const ix = geo.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } }
  geo.computeVertexNormals();
  bend(geo, k);
  return geo;
}

function tube(points, r, segs = 40, rad = 12) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(curve, segs, r, rad, false);
}
function roundedBlock(w, h, d, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 1, bevelEnabled: true, bevelThickness: 0.5, bevelSize: 0.45, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(d - 1) / 2);
  return g;
}

/* =====================================================================
   buildGlasses(spec, mats) → { root, front, temples, lenses, setFold, setLens, flex, ... }
   ===================================================================== */
export function buildGlasses(spec, mats) {
  const S = { hingeY: 0.45, wrap: 0.0016, splay: 0.07, ...spec };
  const { A, B } = S;
  const inner = lensOutline(S.shape, A, B);
  const cx = S.bridge / 2 + A / 2;
  const k = S.wrap;
  const isMetal = S.rim === 'metal';
  const yH = (B / 2) * (S.shape === 'aviator' ? 0.66 : S.hingeY);

  const root = new THREE.Group();
  const front = new THREE.Group();
  root.add(front);
  const parts = { rims: [], bridges: [], pads: [], padArms: [], screws: [], hinges: [], studs: [], lenses: [], temples: [] };
  const disposables = [];
  const mesh = (geo, mat, parent = front) => { const m = new THREE.Mesh(geo, mat); disposables.push(geo); parent.add(m); return m; };
  const gR = (p) => [cx + p[0], p[1]];
  const gL = (p) => [-(cx + p[0]), p[1]];

  let hinge = { x: 0, y: yH, z: 0 }, frontFaceZ = 0, backZ = 0, lensZ = 0, bulge = 2.6;
  let rimPath = null;

  if (!isMetal) {
    /* ---------- цельный ацетатный фронт с двумя проёмами ---------- */
    const w = S.rimW, depth = S.depth, bt = 0.65, bs = 0.42;
    const brow = S.brow ?? 0.16, corner = S.corner ?? 0.22;
    const outer = offset(inner, (n) => w * (1 + brow * Math.max(0, n[1]) + corner * Math.exp(-Math.pow((Math.atan2(n[1], n[0]) - 0.6) / 0.4, 2))));
    const R = outer.map(gR);
    const L = outer.map(gL).reverse();
    const top = (B / 2) * 0.62 + w * 0.5;
    const style = S.bridgeStyle;
    const low = style === 'keyhole' ? (B / 2) * 0.02 : (B / 2) * 0.14;
    const rise = style === 'keyhole' ? 11 : 4.2;
    const iRt = findAt(R, top, -1, cx), iRb = findAt(R, low, -1, cx);
    const iLt = findAt(L, top, 1, -cx), iLb = findAt(L, low, 1, -cx);
    const path = [];
    for (let i = iRb; ; i = (i + 1) % R.length) { path.push(R[i]); if (i === iRt) break; }
    const Rt = R[iRt], Lt = L[iLt], Lb = L[iLb], Rb = R[iRb];
    for (let j = 1; j < 16; j++) { const t = j / 16; path.push([lerp(Rt[0], Lt[0], t), lerp(Rt[1], Lt[1], t) - Math.sin(t * Math.PI) * 0.6]); }
    for (let i = iLt; ; i = (i + 1) % L.length) { path.push(L[i]); if (i === iLb) break; }
    const P1 = [Lb[0] * 0.52, Lb[1] + rise * 1.12], P2 = [Rb[0] * 0.52, Rb[1] + rise * 1.12];
    for (let j = 1; j < 24; j++) {
      const t = j / 24, u = 1 - t;
      path.push([u * u * u * Lb[0] + 3 * u * u * t * P1[0] + 3 * u * t * t * P2[0] + t * t * t * Rb[0],
                 u * u * u * Lb[1] + 3 * u * u * t * P1[1] + 3 * u * t * t * P2[1] + t * t * t * Rb[1]]);
    }
    const shape = new THREE.Shape(path.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes.push(new THREE.Path(inner.map(gR).map(([x, y]) => new THREE.Vector2(x, y))));
    shape.holes.push(new THREE.Path(inner.map(gL).map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: 4, curveSegments: 4, steps: 1 });
    geo.translate(0, 0, -depth / 2);
    geo.computeVertexNormals();
    bend(geo, k);
    parts.rims.push(mesh(geo, mats[S.frame]));
    frontFaceZ = depth / 2 + bt; backZ = -depth / 2 - bt;
    lensZ = 0.5; bulge = Math.min(2.2, depth * 0.45);
    // шарнир: точка внешнего края на высоте петли
    const iE = findAt(outer, yH, 1, 0);
    hinge = { x: cx + outer[iE][0] - 2.0, y: yH, z: backZ - 1.1 };
    // «ушки» под шарнир сзади фронта
    for (const sd of [1, -1]) {
      const g2 = roundedBlock(5.2, 6.4, 4.2, 1.2);
      g2.translate(sd * (hinge.x + 0.2), yH, backZ - 1.2);
      bend(g2, k);
      mesh(g2, mats[S.frame]);
    }
    // металлические «точки» (как у Vogue)
    if (S.studs) {
      for (const sd of [1, -1]) for (const ang of [0.5, 0.82]) {
        let bi = 0, bd = 9;
        for (let i = 0; i < inner.length; i++) { const a = Math.atan2(inner[i][1], inner[i][0]); if (Math.abs(a - ang) < bd) { bd = Math.abs(a - ang); bi = i; } }
        const mx = (inner[bi][0] + outer[bi][0]) / 2, my = (inner[bi][1] + outer[bi][1]) / 2;
        const X = sd * (cx + mx);
        const g3 = new THREE.SphereGeometry(0.72, 18, 10); g3.scale(1, 1, 0.55);
        const st = mesh(g3, mats.silver);
        st.position.set(X, my, bendZ(X, frontFaceZ - 0.05, k));
        parts.studs.push(st);
      }
    }
  } else {
    /* ---------- металл: ободок-проволока + мост + носоупоры ---------- */
    const wr = S.wire;
    rimPath = offset(inner, wr * 0.45);
    for (const toG of [gR, gL]) {
      const pts = rimPath.map(toG);
      if (toG === gL) pts.reverse();
      const geo = sweep(ringsFromOutline(pts, 0, wr * 0.82, wr * 1.45), { closed: true, seg: 12 });
      bend(geo, k);
      parts.rims.push(mesh(geo, mats[S.frame]));
    }
    frontFaceZ = wr * 1.45; backZ = -wr * 1.45; lensZ = -0.2; bulge = 2.4;
    const R = rimPath.map(gR), L = rimPath.map(gL);
    const at = (arr, y, side, c) => { const p = arr[findAt(arr, y, side, c)]; return V3(p[0], p[1], 0); };
    const bz = (v) => { v.z = bendZ(v.x, v.z, k); return v; };
    if (S.bridgeStyle === 'double') {
      const yT = (B / 2) * 0.86, yB = (B / 2) * 0.3;
      const r1 = at(R, yT, -1, cx), l1 = at(L, yT, 1, -cx);
      const topBar = tube([r1, V3(r1.x * 0.4, yT + 1.2, 0.3), V3(0, yT + 1.5, 0.4), V3(l1.x * 0.4, yT + 1.2, 0.3), l1].map(bz), wr * 0.95, 48);
      parts.bridges.push(mesh(topBar, mats[S.frame]));
      const r2 = at(R, yB, -1, cx), l2 = at(L, yB, 1, -cx);
      const low = tube([r2, V3(r2.x * 0.5, yB + 2.4, 0.5), V3(0, yB + 3.1, 0.7), V3(l2.x * 0.5, yB + 2.4, 0.5), l2].map(bz), wr * 0.9, 48);
      parts.bridges.push(mesh(low, mats[S.frame]));
    } else if (S.bridgeStyle === 'arch') {
      const y0 = (B / 2) * 0.42;
      const r1 = at(R, y0, -1, cx), l1 = at(L, y0, 1, -cx);
      const br = tube([r1, V3(r1.x * 0.55, y0 + 3.6, 0.5), V3(0, y0 + 4.6, 0.7), V3(l1.x * 0.55, y0 + 3.6, 0.5), l1].map(bz), wr * 0.95, 48);
      parts.bridges.push(mesh(br, mats[S.frame]));
    } else {
      const y0 = (B / 2) * 0.55;
      const r1 = at(R, y0, -1, cx), l1 = at(L, y0, 1, -cx);
      const br = tube([r1, V3(r1.x * 0.5, y0 + 0.9, 0.4), V3(0, y0 + 1.1, 0.5), V3(l1.x * 0.5, y0 + 0.9, 0.4), l1].map(bz), wr * 1.05, 40);
      parts.bridges.push(mesh(br, mats[S.frame]));
    }
    // концевики к шарнирам
    for (const sd of [1, -1]) {
      const arr = sd > 0 ? R : L;
      const p0 = at(arr, yH, sd, sd * cx);
      const pts = [p0, V3(p0.x + sd * 1.6, yH + 0.2, -0.6), V3(p0.x + sd * 2.6, yH, -2.2), V3(p0.x + sd * 2.9, yH, -3.6)].map(bz);
      mesh(tube(pts, wr * 1.05, 24, 10), mats[S.frame]);
      if (sd > 0) hinge = { x: p0.x + 2.9, y: yH, z: bendZ(p0.x + 2.9, -4.2, 0) };
    }
    hinge.z = -4.2;
    // носоупоры на держателях
    if (S.pads) {
      for (const sd of [1, -1]) {
        const arr = sd > 0 ? R : L;
        const p0 = at(arr, -(B / 2) * 0.02, -sd, sd * cx);
        const a1 = V3(p0.x - sd * 1.0, p0.y - 0.6, -1.8), a2 = V3(p0.x - sd * 1.7, p0.y - 2.6, -4.4);
        const arm = tube([p0, a1, a2].map(bz), 0.38, 20, 8);
        parts.padArms.push(mesh(arm, mats[S.frame]));
        const pg = new THREE.SphereGeometry(1, 22, 14); pg.scale(2.3, 4.4, 0.85);
        const pad = mesh(pg, mats.pad);
        const c = V3(a2.x - sd * 0.9, a2.y - 2.4, bendZ(a2.x, a2.z - 0.9, k));
        pad.position.copy(c);
        pad.lookAt(c.clone().add(V3(-sd * 1, 0, -0.38)));
        pad.rotateZ(sd * 0.28);
        parts.pads.push(pad);
      }
    }
  }

  /* ---------- линзы ---------- */
  const lensFrom = (toG) => lensGeometry(inner.map(([x, y]) => [x * 1.004, y * 1.004]), toG, lensZ, bulge, k, S.lens);
  const lensGeoR = lensFrom((p) => gR(p)), lensGeoL = lensFrom((p) => gL(p));
  disposables.push(lensGeoR, lensGeoL);
  const tintMat = tintMaterial(S.lens?.mirror || 0);
  const photoMat = tintMaterial(0.2);
  disposables.push(tintMat, photoMat);
  const lensR = new THREE.Mesh(lensGeoR, tintMat), lensL = new THREE.Mesh(lensGeoL, tintMat);
  lensR.renderOrder = lensL.renderOrder = 2;
  front.add(lensR, lensL);
  parts.lenses.push(lensR, lensL);
  // для «хамелеона» — свой цвет, одинаковый по всей линзе
  const photoColor = (geo) => {
    const g2 = geo.clone(); const c = g2.attributes.color;
    for (let i = 0; i < c.count; i++) c.setXYZW(i, 0.24, 0.22, 0.2, 0.92);
    disposables.push(g2); return g2;
  };
  const photoGeoR = photoColor(lensGeoR), photoGeoL = photoColor(lensGeoL);

  let lensMode = 'orig';
  function setLens(mode) {
    lensMode = mode;
    const orig = S.lens?.kind === 'tint' ? 'tint' : 'clear';
    const m = mode === 'orig' ? orig : mode;
    if (m === 'tint') { lensR.material = lensL.material = tintMat; lensR.geometry = lensGeoR; lensL.geometry = lensGeoL; }
    else if (m === 'clear') { lensR.material = lensL.material = mats.lensClear; lensR.geometry = lensGeoR; lensL.geometry = lensGeoL; }
    else if (m === 'blue') { lensR.material = lensL.material = mats.lensBlue; lensR.geometry = lensGeoR; lensL.geometry = lensGeoL; }
    else if (m === 'photo') { lensR.material = lensL.material = photoMat; lensR.geometry = photoGeoR; lensL.geometry = photoGeoL; photoMat.opacity = 0.08; }
    lensR.renderOrder = lensL.renderOrder = m === 'tint' || m === 'photo' ? 3 : 1;
  }
  setLens('orig');

  /* ---------- шарниры и винты ---------- */
  for (const sd of [1, -1]) {
    const X = sd * hinge.x, Z = bendZ(X, hinge.z, k);
    const bar = new THREE.CylinderGeometry(1.0, 1.0, 5.4, 18);
    const b = mesh(bar, isMetal ? mats[S.frame] : mats.silver);
    b.position.set(X, hinge.y, Z);
    parts.hinges.push(b);
    const sg = new THREE.CylinderGeometry(0.82, 0.82, 0.5, 16);
    const s = mesh(sg, mats.screw);
    s.position.set(X, hinge.y + 2.95, Z);
    const slot = new THREE.BoxGeometry(1.5, 0.22, 0.24);
    const sl = mesh(slot, mats.blackMetal, s); sl.position.y = 0.2; sl.rotation.y = 0.6 * sd;
    parts.screws.push(s);
  }

  /* ---------- дужки ---------- */
  const Lt = S.len || 140;
  const tc = new THREE.CatmullRomCurve3([
    V3(0, 0, -0.5), V3(0, -0.6, -Lt * 0.3), V3(0, -1.8, -Lt * 0.62), V3(0, -3.6, -Lt * 0.74),
    V3(0, -10, -Lt * 0.86), V3(0, -20, -Lt * 0.93), V3(0, -28, -Lt * 0.965),
  ], false, 'centripetal');
  const kind = S.templeKind || (isMetal ? 'wire' : 'acetate');
  const temples = [];
  for (const sd of [1, -1]) {
    const pivot = new THREE.Group();
    const X = sd * hinge.x;
    pivot.position.set(X, hinge.y, bendZ(X, hinge.z, k));
    root.add(pivot);
    const holder = new THREE.Group(); pivot.add(holder);
    const side = V3(1, 0, 0);
    const meshes = [];
    if (kind === 'acetate') {
      const colorFn = S.temple === 'blackBlue' ? (u, v) => (v * sd < -0.2 ? [0.05, 0.16, 0.55] : [0.025, 0.025, 0.03]) : null;
      const rings = ringsFromCurve(tc, 0, 1, 90, side, (u) => [u < 0.65 ? lerp(3.1, 2.1, u / 0.65) : lerp(2.1, 1.75, (u - 0.65) / 0.35), lerp(1.3, 1.55, u)]);
      const geo = sweep(rings, { seg: 16, e: 3.2, capEnd: true, capStart: true, colorFn });
      meshes.push(mesh(geo, mats[S.temple], holder));
      if (sd < 0 && !S.flexible) {
        const tex = engravingTexture(`${S.code || ''}   ${S.size || ''}`.trim());
        const pg = new THREE.PlaneGeometry(52, 3.25);
        const mat = mats.engraving.clone(); mat.map = tex; disposables.push(mat, tex);
        const en = mesh(pg, mat, holder);
        const p = tc.getPointAt(0.28), t = tc.getTangentAt(0.28);
        en.position.set(1.36, p.y, p.z);
        en.rotation.set(Math.atan2(t.y, -t.z), Math.PI / 2, 0);
      }
    } else {
      const wireMat = mats[S.temple] || mats.gunmetal;
      const r1 = ringsFromCurve(tc, 0, 0.7, 70, side, () => [0.95, 0.55]);
      meshes.push(mesh(sweep(r1, { seg: 12, capStart: true }), wireMat, holder));
      const r2 = ringsFromCurve(tc, 0.62, 1, 50, side, (u) => { const q = (u - 0.62) / 0.38; return [lerp(1.6, 2.0, Math.min(1, q * 2)) - q * 0.3, lerp(1.3, 1.6, Math.min(1, q * 2))]; });
      meshes.push(mesh(sweep(r2, { seg: 14, e: 2.2, capStart: true, capEnd: true }), mats[S.tip] || mats.blackAcetate, holder));
    }
    temples.push({ pivot, holder, sd, meshes });
    parts.temples.push(pivot);
  }

  /* складывание: 0 — открыты, 1 — сложены */
  let fold = 0;
  function setFold(t) {
    fold = t;
    for (const T of temples) {
      const q = T.sd > 0 ? smooth(Math.min(1, t * 1.25)) : smooth(Math.max(0, t * 1.25 - 0.25));
      const open = -T.sd * S.splay, shut = T.sd * (Math.PI / 2 - (T.sd > 0 ? 0.03 : -0.02));
      T.pivot.rotation.y = lerp(open, shut, q);
      T.pivot.position.z = bendZ(T.sd * hinge.x, hinge.z, k) - (T.sd < 0 ? 3.4 * q : 0);
    }
  }
  setFold(0);

  /* изгиб дужки наружу (для гибкой детской оправы): amount в радианах */
  const flexState = temples.map((T) => ({ base: T.meshes.map((m) => m.geometry.attributes.position.array.slice()), amt: 0 }));
  function flex(sideIndex, amt) {
    const T = temples[sideIndex], st = flexState[sideIndex];
    if (Math.abs(st.amt - amt) < 1e-4) return;
    st.amt = amt;
    T.meshes.forEach((m, mi) => {
      const p = m.geometry.attributes.position, base = st.base[mi];
      for (let i = 0; i < p.count; i++) {
        const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
        const s = Math.min(1, Math.max(0, -z / Lt));
        const a = amt * T.sd * s * s * (1.5 - 0.5 * s);
        const c = Math.cos(a), sn = Math.sin(a);
        p.setXYZ(i, x * c - z * sn, y, x * sn + z * c);
      }
      p.needsUpdate = true;
      m.geometry.computeBoundingSphere();
    });
  }

  root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
  const width = (hinge.x + 2) * 2 * MM;
  root.scale.setScalar(MM);

  return {
    root, front, parts, temples, spec: S, width, hinge, inner, cx,
    setFold, getFold: () => fold, setLens, getLens: () => lensMode, flex,
    setLensOpacity(v) { photoMat.opacity = v; },
    dispose() { disposables.forEach((d) => d.dispose && d.dispose()); },
  };
}

/* мягкая тень под очками */
let shadowTex = null;
export function contactShadow(w = 18, h = 5, opacity = 0.35) {
  if (!shadowTex) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(cv);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  return m;
}
