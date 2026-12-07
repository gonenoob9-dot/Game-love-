import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { createGlbRig } from './glbrig.js';
import { createCharacter, boxBagAngle, matRep, teachPath } from './npc.js';
import bannerData from './banner-data.js';
import { AVATARS } from './avatars.js';
import cryData from './cry-data.js';
import photoData from './photo-data.js';
import photo2Data from './photo2-data.js';
import photo3Data from './photo3-data.js';
import photo4Data from './photo4-data.js';
import photo5Data from './photo5-data.js';
import photo6Data from './photo6-data.js';
import photo7Data from './photo7-data.js';
import photo8Data from './photo8-data.js';
import raptorImg from './truck-img.js';
import plateImg from './plate-img.js';
import motoPlateImg from './plate-moto-img.js';
import { createDogRig } from './dogrig.js';
import dreamImg from './honda-img.js';
import bmwImg from './bmw-img.js';
/* ---- Ford F-150 Raptor: a real 3D body + one wheel model (4 copies). Loaded first because the showroom builds its truck at start-up. If it can't load, the old box-built truck is used. ---- */
const TRUCK = await (async () => {
  try {
    const L = new GLTFLoader(), ld = u => new Promise((ok, no) => L.load(u, ok, undefined, no));
    const [b, w] = await Promise.all([ld('models/ford_body.glb'), ld('models/ford_wheel.glb')]);
    let bodyMat = null;
    for (const s of [b.scene, w.scene]) s.traverse(o => { if (o.isMesh) { o.material.metalness = 0.15; o.material.roughness = 0.55; if (s === b.scene) bodyMat = o.material; } });
    return { body: b.scene, wheel: w.scene, bodyMat };
  } catch (e) { console.warn('Ford Raptor model not loaded, using the simple truck:', e); return null; }
})();
/* ---- Honda Dream 2027: one 3D body + one wheel model (2 copies). The body is split once, at load, into the part that turns with the handlebar and the rest. ---- */
const HONDA = await (async () => {
  try {
    const L = new GLTFLoader(), ld = u => new Promise((ok, no) => L.load(u, ok, undefined, no));
    const [b, w] = await Promise.all([ld('models/honda_body.glb'), ld('models/honda_wheel.glb')]);
    for (const s of [b.scene, w.scene]) s.traverse(o => { if (o.isMesh) { o.material.metalness = 0.2; o.material.roughness = 0.5; } });
    let mesh = null; b.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
    const gm = mesh.geometry, pos = gm.attributes.position, idx = gm.index.array, rest = [], front = [];
    for (let i = 0; i < idx.length; i += 3) {                                    // sort every triangle by where its centre is: fork, front wheel arch, handlebar and lamp turn with the steering
      const a = idx[i], c1 = idx[i + 1], c2 = idx[i + 2];
      const cy = (pos.getY(a) + pos.getY(c1) + pos.getY(c2)) / 3, cz = (pos.getZ(a) + pos.getZ(c1) + pos.getZ(c2)) / 3;
      const isFront = cy > 0.43 ? cz > 0.12 : cy > 0.22 ? cz > 0.318 : cz > 0.36 - 0.45 * (cy - 0.05);
      (isFront ? front : rest).push(a, c1, c2);
    }
    const mk = list => { const g2 = gm.clone(); g2.setIndex(list); return new THREE.Mesh(g2, mesh.material); };
    return { rest: mk(rest), front: mk(front), wheel: w.scene };
  } catch (e) { console.warn('Honda Dream model not loaded, using the simple motorbike:', e); return null; }
})();
/* ---- BMW sport bike: same idea as the Honda (body + one wheel model, the body is split into the fixed part and the part that turns with the handlebar) ---- */
const BMW = await (async () => {
  try {
    const L = new GLTFLoader(), ld = u => new Promise((ok, no) => L.load(u, ok, undefined, no));
    const [b, w] = await Promise.all([ld('models/bmw_body.glb'), ld('models/bmw_wheel.glb')]);
    for (const s of [b.scene, w.scene]) s.traverse(o => { if (o.isMesh) { o.material.metalness = 0.25; o.material.roughness = 0.45; } });
    let mesh = null; b.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
    const gm = mesh.geometry; gm.rotateY(-Math.PI / 2);   // this scan faces +x: turn it to face +z like the other vehicles
    const pos = gm.attributes.position, idx = gm.index.array, rest = [], front = [];
    for (let i = 0; i < idx.length; i += 3) {                                    // fork legs, front mudguard, clip-on bars and mirrors turn with the steering, everything else stays
      const a = idx[i], c1 = idx[i + 1], c2 = idx[i + 2];
      const cx = Math.abs(pos.getX(a) + pos.getX(c1) + pos.getX(c2)) / 3, cy = (pos.getY(a) + pos.getY(c1) + pos.getY(c2)) / 3, cz = (pos.getZ(a) + pos.getZ(c1) + pos.getZ(c2)) / 3;
      const isFront = (cz > 0.3 && cy < 0.235 && cx < 0.2) || (cx > 0.1 && cy > 0.31 && cz > 0.15);
      (isFront ? front : rest).push(a, c1, c2);
    }
    const mk = list => { const g2 = gm.clone(); g2.setIndex(list); return new THREE.Mesh(g2, mesh.material); };
    return { rest: mk(rest), front: mk(front), wheel: w.scene };
  } catch (e) { console.warn('BMW model not loaded:', e); return null; }
})();
const avatarOf = n => n === 'Ny Ny' ? AVATARS.nyny : n === 'G1 G1' ? AVATARS.g1 : null;
const avImg = (n, c = '') => { const a = avatarOf(n); return a ? `<img class="pav ${c}" src="${a}" alt="">` : '<i>🧑</i>'; };

const $ = id => document.getElementById(id);
const mobile = matchMedia('(pointer:coarse)').matches;
if (mobile) document.body.classList.add('mobile');

/* ================= RENDERER / SCENE ================= */
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !mobile });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = mobile ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd0ff);
scene.fog = new THREE.Fog(0x9fd0ff, 70, 230);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 420);
camera.rotation.order = 'YXZ';

scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x6b8f4a, 0.8));
const sun = new THREE.DirectionalLight(0xfff0d0, 2.4);
sun.position.set(-18, 30, 22);
sun.castShadow = true;
const SM = mobile ? 1024 : 2048;
sun.shadow.mapSize.set(SM, SM);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 100 });
sun.shadow.bias = -0.0004;
scene.add(sun); scene.add(sun.target);
const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 16), new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false }));
sunDisc.position.copy(sun.position).multiplyScalar(4);
scene.add(sunDisc);
[[-5, 2.6, 3.5], [-5, 2.6, -3.5], [5, 2.6, 3.5], [-5, 5.8, 3], [5, 5.8, 2]].forEach(p => {
  const l = new THREE.PointLight(0xffe2b8, 14, 13); l.position.set(...p); scene.add(l);
});

/* ================= MATERIALS / TEXTURES ================= */
const mkTex = draw => {
  const c = document.createElement('canvas'); c.width = c.height = 256; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
const woodTex = mkTex(g => { for (let i = 0; i < 8; i++) { g.fillStyle = `hsl(30,45%,${36 + Math.random() * 12}%)`; g.fillRect(0, i * 32, 256, 30); } });
const tileTex = mkTex(g => { g.fillStyle = '#e9eef0'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#b8c2c8'; g.lineWidth = 4; g.strokeRect(0, 0, 256, 256); g.strokeRect(0, 0, 128, 128); g.strokeRect(128, 128, 128, 128); });
const grassTex = mkTex(g => { g.fillStyle = '#5f9a3d'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2000; i++) { g.fillStyle = `hsl(${90 + Math.random() * 25},45%,${28 + Math.random() * 18}%)`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 3); } });
const repMat = (t, x, y, r = 0.5) => { const c = t.clone(); c.needsUpdate = true; c.repeat.set(x, y); return new THREE.MeshStandardMaterial({ map: c, roughness: r }); };

const mc = {};
const M = (c, r = 0.7, m = 0) => mc[`${c}_${r}_${m}`] ||= new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const mt = m => typeof m === 'number' ? M(m) : m;
const WM = M(0xf2eee6, 0.9), WOOD = M(0x7a5233, 0.5), WHITE = M(0xffffff, 0.8), DARK = M(0x25272b, 0.4), METAL = M(0xcfd4d8, 0.25, 0.9);
const GLASS = new THREE.MeshPhysicalMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.22, roughness: 0.05 });

/* ================= BUILDING HELPERS ================= */
const G = new THREE.BoxGeometry(1, 1, 1);
const cols = []; // collision boxes {x0,x1,z0,z1,y0,y1,on}
const staticAvoid = [];   // circles [x, z, r] around display vehicles (NPCs walk around them)
const blk = (x, z, w, d, y0, y1) => cols.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, y0, y1, on: true });
function box(x, y, z, w, h, d, mat, col = true, cast = true) {
  const m = new THREE.Mesh(G, mt(mat)); m.scale.set(w, h, d); m.position.set(x, y + h / 2, z);
  m.castShadow = cast; m.receiveShadow = true; scene.add(m);
  if (col) blk(x, z, w, d, y, y + h);
  return m;
}
const FL = 3.2, H = 3.0;

/* ---- Doors ---- */
const doors = [];
function door(axis, fix, o, by) {
  const w = o.w, along = axis === 'x';
  const pivot = new THREE.Group();
  pivot.position.set(along ? o.c - w / 2 : fix, by, along ? fix : o.c - w / 2);
  const base = along ? 0 : -Math.PI / 2; pivot.rotation.y = base; scene.add(pivot);
  const leaf = new THREE.Mesh(G, M(0x6b4a2f, 0.5)); leaf.scale.set(w - 0.04, 2.15, 0.06); leaf.position.set(w / 2, 1.075, 0);
  leaf.castShadow = leaf.receiveShadow = true; pivot.add(leaf);
  for (const s of [-1, 1]) {
    const plate = new THREE.Mesh(G, METAL); plate.scale.set(0.05, 0.2, 0.01); plate.position.set(w - 0.12, 1.0, s * 0.035); pivot.add(plate);
    const h = new THREE.Mesh(G, METAL); h.scale.set(0.14, 0.03, 0.03); h.position.set(w - 0.17, 1.0, s * 0.07); pivot.add(h);
  }
  const col = along ? { x0: o.c - w / 2, x1: o.c + w / 2, z0: fix - 0.06, z1: fix + 0.06 } : { x0: fix - 0.06, x1: fix + 0.06, z0: o.c - w / 2, z1: o.c + w / 2 };
  Object.assign(col, { y0: by, y1: by + 2.2, on: true }); cols.push(col);
  doors.push({ pivot, base, ang: 0, open: false, col, sign: o.s || 1, pos: new THREE.Vector3(along ? o.c : fix, by + 1, along ? fix : o.c) });
}

/* ---- Walls with door / window openings ---- */
function wall(axis, fix, a, b, ops, by, wm = WM) {
  const A = axis === 'x';
  const seg = (s, e, y0, y1) => {
    if (e - s < 0.01 || y1 - y0 < 0.01) return; const c = (s + e) / 2, l = e - s;
    A ? box(c, by + y0, fix, l, y1 - y0, 0.2, wm) : box(fix, by + y0, c, 0.2, y1 - y0, l, wm);
  };
  let cur = a;
  for (const o of [...ops].sort((p, q) => p.c - q.c)) {
    const s = o.c - o.w / 2, e = o.c + o.w / 2;
    seg(cur, s, 0, H);
    const y0 = o.door ? 0 : (o.y0 ?? 0.9), y1 = o.door ? 2.2 : (o.y1 ?? 2.3);
    seg(s, e, 0, y0); seg(s, e, y1, H);
    if (o.door) door(axis, fix, o, by);
    else A ? box(o.c, by + y0, fix, o.w, y1 - y0, 0.05, GLASS, true, false) : box(fix, by + y0, o.c, 0.05, y1 - y0, o.w, GLASS, true, false);
    cur = e;
  }
  seg(cur, b, 0, H);
}

/* ================= HOUSE SHELL ================= */
const floorMatTop = (w, d) => [WM, WM, repMat(woodTex, w / 2, d / 2), WM, WM, WM];
box(0, -0.2, 0, 20, 0.2, 14, floorMatTop(20, 14), false);
const slabs = [[-10, 7.9, -7, 7], [7.9, 9.7, -7, 2.2], [9.7, 10, -7, 7], [7.9, 9.7, 6.7, 7]];
slabs.forEach(([a, b, c, d]) => box((a + b) / 2, 3.0, (c + d) / 2, b - a, 0.2, d - c, floorMatTop(b - a, d - c), false));
box(0, 6.2, 0, 21, 0.3, 15, M(0x2f3236, 0.6), false);

const win = (c, w, y0 = 0.9, y1 = 2.3) => ({ c, w, y0, y1 });
const dr = (c, w = 1.1, s = 1) => ({ c, w, door: 1, s });
for (const fl of [0, 1]) {
  const by = fl * FL, up = fl === 1;
  wall('x', 7, -10, 10, up ? [win(-6, 4.5, .3, 2.5), win(3, 3, .3, 2.5), win(8.8, 1.4)] : [win(-6, 4.5, .3, 2.5), dr(3, 1.4), win(6.2, 1.4)], by);
  wall('x', -7, -10, 10, up ? [win(-6, 3), win(2.5, 2), win(7.5, 1.2, 1.3)] : [win(-4, 3), win(2.5, 2), win(7.5, 1.2, 1.3)], by);
  wall('z', -10, -7, 7, up ? [win(5.3, 1.6), win(-3.5, 2.4, 1.0)] : [win(3.5, 3, .3, 2.5)], by);
  wall('z', 10, -7, 7, [win(4, 3, .3, 2.5), win(-3, 2, 1.3)], by);
  wall('z', 0, -7, 7, up ? [dr(3), dr(-3)] : [dr(3)], by);
  wall('x', 0, -10, 0, up ? [] : [dr(-2)], by);
  wall('x', 1, 0, 10, [dr(2.5), dr(7.5)], by);
  wall('z', 5, -7, 1, [], by);
}

/* ---- Staircase (x 7.9-9.7, z 6.7 -> 2.2, 15 steps) ---- */
const STEP = FL / 15;
for (let i = 0; i < 15; i++) {
  const zc = 6.7 - 0.3 * (i + 0.5);
  box(8.8, 0, zc, 1.8, (i + 1) * STEP, 0.3, M(0xb08a62, 0.5));
}
box(7.9, FL, 4.45, 0.05, 1.0, 4.5, GLASS, false, false); // upper balustrade (visual)
blk(7.9, 4.45, 0.1, 4.5, 2.0, 4.4);                      // rail collider (keeps player on stairs)
blk(8.8, 6.7, 1.8, 0.1, FL, 4.4);
box(8.8, FL, 6.7, 1.8, 1.0, 0.05, GLASS, false, false);

/* ================= FURNITURE ================= */
function plant(x, z, by = 0) {
  box(x, by, z, 0.4, 0.4, 0.4, 0xb5653a);
  const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 1), M(0x2f7d32, 0.9)); l.position.set(x, by + 0.9, z); l.castShadow = true; scene.add(l);
}
function table(x, z, w, d, by = 0, h = 0.75) {
  box(x, by + h - 0.06, z, w, 0.06, d, WOOD, false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(x + sx * (w / 2 - 0.08), by, z + sz * (d / 2 - 0.08), 0.06, h - 0.06, 0.06, DARK, false);
  blk(x, z, w, d, by, by + h);
}
function chair(x, z, dir, by = 0) { box(x, by, z, 0.45, 0.45, 0.45, WOOD); box(x, by + 0.45, z + dir * 0.2, 0.45, 0.5, 0.06, WOOD, false); }
function bed(cx, cz, by, hd, color = 0x3b6a8f) {
  box(cx, by, cz, 2.1, 0.4, 1.8, WOOD); box(cx, by + 0.4, cz, 2.0, 0.25, 1.7, WHITE, false);
  box(cx - hd * 0.3, by + 0.65, cz, 1.3, 0.04, 1.72, color, false);
  box(cx + hd * 1.1, by, cz, 0.1, 0.95, 1.9, WOOD);
  for (const s of [-1, 1]) { box(cx + hd * 0.78, by + 0.65, cz + s * 0.45, 0.4, 0.15, 0.6, WHITE, false); box(cx + hd * 0.95, by, cz + s * 1.2, 0.45, 0.5, 0.45, WOOD); }
}
const WARDROBES = [];
const wardrobe = (x, z, w, d, by) => { WARDROBES.push({ x, z, w, d, by }); box(x, by, z, w, 2.2, d, 0xd8d0c2); box(x + (w > d ? 0 : (w / 2 + 0.01)), by + 0.9, z + (w > d ? d / 2 + 0.01 : 0), w > d ? 0.04 : 0.02, 0.3, w > d ? 0.02 : 0.04, METAL, false); };
const painting = (x, y, z, ax, c) => box(x, y, z, ax ? 1.4 : 0.05, 1.0, ax ? 0.05 : 1.4, c, false);
function photoFrame(x, y, z, data = photoData, face = 'x', w = 1.4, h = 1.0) {     // wall photo in a wooden frame; face = the direction the picture looks: 'x' (+x), 'nx' (-x), 'z' (+z), 'nz' (-z); y = bottom of the picture
  const alongX = face === 'x' || face === 'nx', sg = face[0] === 'n' ? -1 : 1;
  box(x, y - 0.05, z, alongX ? 0.06 : w + 0.1, h + 0.1, alongX ? w + 0.1 : 0.06, 0x5a3a1e, false);
  const tex = new THREE.TextureLoader().load(data); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.3 }));
  m.position.set(x + (alongX ? 0.032 * sg : 0), y + h / 2, z + (alongX ? 0 : 0.032 * sg));
  m.rotation.y = alongX ? sg * Math.PI / 2 : (sg > 0 ? 0 : Math.PI); scene.add(m);
}
let _mirTex = null;
function vanity(cx, cz, by) {      // wash basin + tap + framed mirror (white vessel basin on a counter, chrome gooseneck tap)
  const CH = new THREE.MeshStandardMaterial({ color: 0xe9edf1, metalness: 0.55, roughness: 0.18 }), PORC = new THREE.MeshStandardMaterial({ color: 0xfbfbfa, roughness: 0.25 });
  const top = by + 0.89;
  box(cx, by, cz, 1.2, 0.85, 0.5, 0xe8e4dc); box(cx, by + 0.85, cz, 1.3, 0.04, 0.55, 0xf4f3ef, false);                     // cabinet + white counter
  box(cx - 0.3, by + 0.5, cz + 0.255, 0.02, 0.02, 0.02, 0xb0a99c, false); box(cx + 0.3, by + 0.5, cz + 0.255, 0.02, 0.02, 0.02, 0xb0a99c, false);   // door knobs
  const bz = cz + 0.02, BW = 0.62, BD = 0.42, BH = 0.14, T = 0.04;                                                        // basin (floor + 4 walls so it is hollow)
  box(cx, top, bz, BW, 0.03, BD, PORC, false);
  box(cx, top, bz - BD / 2 + T / 2, BW, BH, T, PORC, false); box(cx, top, bz + BD / 2 - T / 2, BW, BH, T, PORC, false);
  box(cx - BW / 2 + T / 2, top, bz, T, BH, BD, PORC, false); box(cx + BW / 2 - T / 2, top, bz, T, BH, BD, PORC, false);
  box(cx, top + 0.031, bz, BW - 0.1, 0.004, BD - 0.1, 0xe6e8ea, false, false);                                           // soft shaded bowl floor
  const dr = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 16), CH); dr.position.set(cx, top + 0.035, bz + 0.02); scene.add(dr);   // chrome drain
  const fz = bz - BD / 2 - 0.03, fx = cx + 0.04, R = 0.075, H = 0.2;                                                      // tap: column + gooseneck arc + spout
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, H, 14), CH); col.position.set(fx, top + H / 2, fz); col.castShadow = true; scene.add(col);
  const arc = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0135, 10, 20, Math.PI), CH); arc.rotation.y = Math.PI / 2; arc.position.set(fx, top + H, fz + R); arc.castShadow = true; scene.add(arc);
  const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.0135, 0.05, 10), CH); sp.position.set(fx, top + H - 0.025, fz + 2 * R); scene.add(sp);
  const lv = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 8), CH); lv.rotation.z = Math.PI / 2; lv.position.set(fx + 0.045, top + 0.1, fz); scene.add(lv);   // side lever
  const tw = box(cx + 0.5, top, cz + 0.02, 0.26, 0.035, 0.18, 0xe9e2d6, false); box(cx + 0.5, top + 0.035, cz + 0.02, 0.26, 0.03, 0.18, 0xf2ede4, false);   // folded towel
  if (!_mirTex) { const c = document.createElement('canvas'); c.width = 128; c.height = 128; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 128, 128); g.addColorStop(0, '#f2f6f8'); g.addColorStop(0.5, '#aebcc4'); g.addColorStop(1, '#6f7f89'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.moveTo(10, 128); x.lineTo(40, 128); x.lineTo(118, 0); x.lineTo(88, 0); x.fill(); _mirTex = new THREE.CanvasTexture(c); _mirTex.colorSpace = THREE.SRGBColorSpace; }
  const mz = cz - 0.28, my = by + 1.62;
  box(cx, by + 1.2, mz, 1.0, 0.84, 0.03, 0xcfe8e0, false, false);                                                          // frosted-glass frame
  box(cx, by + 1.24, mz + 0.0155, 0.88, 0.76, 0.004, new THREE.MeshStandardMaterial({ map: _mirTex, metalness: 0.3, roughness: 0.08 }), false, false);   // mirror
  box(cx, by + 2.12, mz + 0.03, 0.9, 0.02, 0.14, 0xdcefe9, false, false);                                                   // little glass shelf above
}
function bath(by) {
  box(7.5, by, -3, 5, 0.015, 8, repMat(tileTex, 8, 13, .3), false, false);
  box(9.5, by, -5.8, 0.4, 0.4, 0.65, WHITE); box(9.75, by + 0.4, -5.8, 0.15, 0.4, 0.5, WHITE);
  vanity(6, -6.6, by);
  box(9.2, by, -2.2, 1.6, 0.08, 1.6, WHITE, false);
  box(8.4, by, -2.2, 0.04, 2, 1.6, GLASS, true, false); box(8.9, by, -1.4, 1.0, 2, 0.04, GLASS, true, false);
  box(9.8, by + 2.0, -2.6, 0.3, 0.04, 0.3, METAL, false);
}
const cribs = [];     // baby cots: placement spots for the baby (one per guest room)
let _cribTex = null;
function crib(cx, cz, by) {       // white wooden cot with a lavender mattress, slatted sides and solid rounded ends (on little wheels)
  if (!_cribTex) { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#e6d6f2'; x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 26; i++) { x.fillStyle = `hsla(${255 + Math.random() * 50},55%,${68 + Math.random() * 14}%,.35)`; x.fillRect(0, Math.random() * 128, 256, 4 + Math.random() * 16); }
    _cribTex = new THREE.CanvasTexture(c); _cribTex.colorSpace = THREE.SRGBColorSpace; }
  const WT = 0xf6f5f1, L = 1.3, W = 0.7;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(cx + sx * (L / 2 - 0.05), by, cz + sz * (W / 2 - 0.05), 0.07, 0.07, 0.07, 0x9a9a96, false);   // wheels
  box(cx, by + 0.3, cz, L - 0.1, 0.04, W - 0.1, WT, false);                                                                     // base (mattress board, half way up the cot)
  box(cx, by + 0.34, cz, L - 0.16, 0.14, W - 0.14, new THREE.MeshStandardMaterial({ map: _cribTex, roughness: 0.95 }), false);   // mattress
  for (const sx of [-1, 1]) { box(cx + sx * (L / 2 - 0.025), by + 0.06, cz, 0.05, 0.84, W, WT, false); box(cx + sx * (L / 2 - 0.025), by + 0.9, cz, 0.05, 0.04, W - 0.1, WT, false); }   // solid ends
  for (const sz of [-1, 1]) {
    box(cx, by + 0.74, cz + sz * (W / 2 - 0.02), L - 0.1, 0.04, 0.04, WT, false); box(cx, by + 0.2, cz + sz * (W / 2 - 0.02), L - 0.1, 0.04, 0.04, WT, false);   // top + bottom rails
    for (let i = 0; i < 15; i++) box(cx - (L - 0.2) / 2 + i * ((L - 0.2) / 14), by + 0.24, cz + sz * (W / 2 - 0.02), 0.025, 0.5, 0.025, WT, false);               // slats
  }
  blk(cx, cz, L, W, by, by + 0.9);
  cribs.push({ type: 'crib', px: cx, pz: cz, by, hd: 1, top: 0.49, r: 2.0 });
}
function guestRoom(by, sx = 0) {
  bed(3.3, -3.5, by, 1); crib(3.3, -5.4, by); wardrobe(0.55, -5.5, 0.8, 1.6, by); table(1.9, -5.45, 0.55, 0.55, by, 0.55);   // wooden bedside table (the teddy bear sits on it)
  box(3.3, by, -1.2, 1.6, .01, .8, 0xc9b79c, false, false);
}

/* ---- Ground floor ---- */
// Living room
box(-6, 0, 3.4, 4, 0.02, 3, 0xb8a58a, false, false);
box(-6, 0, 5.3, 3, 0.45, 1, 0x3b4a5a); box(-6, 0.45, 5.7, 3, 0.5, 0.25, 0x3b4a5a); box(-7.6, 0, 5.3, 0.2, 0.65, 1, 0x2e3a47); box(-4.4, 0, 5.3, 0.2, 0.65, 1, 0x2e3a47);
table(-6, 3, 1.4, 0.8, 0, 0.4);
box(-6, 0, 0.35, 2.4, 0.5, 0.5, DARK);
box(-6, 0.9, 0.14, 1.8, 1.0, 0.08, 0x050505, false); box(-6, 0.95, 0.19, 1.7, 0.9, 0.01, new THREE.MeshStandardMaterial({ color: 0x0a2a44, emissive: 0x153f66, emissiveIntensity: .8 }), false, false);
plant(-9.3, 6.3); plant(-0.9, 6.3); plant(-9.3, 0.7);
painting(-9.88, 1.7, 5.5, false, 0xc0583a);
// Kitchen
box(-9.5, 0, -3.5, 0.8, 0.9, 5, 0xe8e4dc); box(-9.5, 0.9, -3.5, 0.85, 0.05, 5.05, 0x222222, false); box(-9.75, 1.5, -3.5, 0.4, 0.8, 5, 0xe8e4dc);
box(-6, 0, -3.2, 2.4, 0.9, 1, 0xe8e4dc); box(-6, 0.9, -3.2, 2.5, 0.05, 1.1, 0x222222, false);
box(-9.3, 0, -6.2, 0.9, 2.0, 0.8, METAL);
// refrigerator: hinged front door + shelves with drinks inside (visible when open)
const fridge = { open: false, ang: 0, pivot: new THREE.Group(), inner: [], byMe: true };   // byMe: we opened it (so it closes when WE walk away)
const fridgeNet = open => { if (window.VillaGame && window.VillaGame.fridgeChanged) window.VillaGame.fridgeChanged(open); };
const potNet = (pot, act) => { if (window.VillaGame && window.VillaGame.potChanged) window.VillaGame.potChanged(pot, act); };
{
  fridge.pivot.position.set(-8.84, 0.05, -5.82); scene.add(fridge.pivot);
  const dm = new THREE.Mesh(G, M(0xb8c0c8, 0.35, 0.6)); dm.scale.set(0.04, 1.9, 0.78); dm.position.set(0, 0.95, -0.39); dm.castShadow = true; fridge.pivot.add(dm);
  const hd = new THREE.Mesh(G, DARK); hd.scale.set(0.04, 0.6, 0.04); hd.position.set(0.04, 1.0, -0.68); fridge.pivot.add(hd);
  const add = (m) => { m.visible = false; fridge.inner.push(m); return m; };
  add(box(-8.84, 0.06, -6.2, 0.02, 1.88, 0.76, 0xdfe6ea, false, false));
  const cols = [0xd62828, 0x2563eb, 0x16a34a, 0xf59e0b, 0x9333ea];
  [0.55, 0.95, 1.35, 1.75].forEach((y, r) => {
    add(box(-8.8, y, -6.2, 0.1, 0.02, 0.76, 0xbfc9cf, false, false));
    for (let k = 0; k < 6; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 10), new THREE.MeshStandardMaterial({ color: cols[(k + r) % 5], roughness: 0.35, metalness: 0.3 })); c.position.set(-8.79, y + 0.07, -6.5 + k * 0.12); scene.add(add(c)); }
  });
}
const nearFridge = () => !driving && !seat && !hug && !swimming && Math.abs(P.y) < 1 && Math.hypot(P.x + 8.4, P.z + 6.2) < 1.5;
function fridgeStep(dt) {
  if (fridge.open && fridge.byMe && Math.hypot(P.x + 8.4, P.z + 6.2) > 3.2) { fridge.open = false; fridgeNet(false); }       // walk away -> it closes
  fridge.ang += ((fridge.open ? 1.9 : 0) - fridge.ang) * (1 - Math.exp(-dt * 6));
  fridge.pivot.rotation.y = -fridge.ang; const vis = fridge.ang > 0.08; fridge.inner.forEach(m => { m.visible = vis; });
  if (drinkAnim) {
    drinkAnim.t += dt; const k = Math.sin(Math.PI * Math.min(1, drinkAnim.t / 3));
    heldFP.position.set(0.24 - 0.2 * k, -0.3 + 0.2 * k, -0.55 + 0.15 * k); heldFP.rotation.x = -1.0 * k;
    if (drinkAnim.t >= 3) { drink = null; drinkAnim = null; refreshHeld(); toast('😋 ផឹករួចហើយ'); }
  }
}
table(-3.5, -4.2, 2.2, 1.1);
photoFrame(-6, 1.3, -0.13, photo7Data, 'nz', 1.2, 0.9);   // family-with-baby photo on the kitchen's far wall
[-4.2, -2.8].forEach(x => { chair(x, -5.1, -1); chair(x, -3.3, 1); });
// Hall
box(5.2, 0, 1.5, 1.6, 0.8, 0.4, WOOD); plant(0.7, 6.4); plant(6.8, 1.6); photoFrame(0.12, 1.8, 5); photoFrame(5.2, 1.25, 1.1, photo2Data, 'z', 1.2, 0.853);   // wall photos   // family photo (replaces the blue painting)
// Guest room + bath
guestRoom(0); bath(0);
photoFrame(4.87, 1.3, -3.5, photo4Data, 'nx', 1.2, 0.853);   // park-bench couple photo on the wall above the ground-floor guest bed

/* ---- Upper floor ---- */
const U = FL;
box(-6, U, 3.5, 4, 0.02, 3.5, 0xb8a58a, false, false);
bed(-8.7, 2.5, U, -1, 0x8a3b3b); wardrobe(-4.5, 0.55, 3, 0.6, U);
box(-3, U, 5.3, 1.6, 0.8, 0.5, WOOD); plant(-0.9, 6.3, U); photoFrame(-8.0, U + 1.4, 0.13, photo6Data, 'z', 1.4, 0.933);   // park-walk photo, centred on the free wall left of the wardrobe (replaces the green painting)
photoFrame(-5, U + 1.3, -0.13, photo8Data, 'nz', 1.2, 0.9);   // street-café couple photo on the green-bed room's north wall
bed(-7.8, -3.5, U, -1, 0x6a8f3b); table(-2.5, -6.4, 1.6, 0.7, U); chair(-2.5, -5.5, 1, U); wardrobe(-9.4, -6.2, 0.6, 1.4, U);
guestRoom(U); bath(U);
photoFrame(4.87, U + 1.3, -3.5, photo5Data, 'nx', 1.3, 0.833);   // Khmer wedding photo on the wall above the upstairs guest bed
box(5, U, 1.5, 1.6, 0.8, 0.4, WOOD); plant(0.7, 6.3, U); photoFrame(0.12, U + 1.8, 5, photo3Data);   // sunset couple photo (replaces the orange painting)

/* ================= OUTDOORS ================= */
const gShape = new THREE.Shape();                                  // grass ground with a hole where the pool is (shape y = -world z)
gShape.moveTo(-330, -310); gShape.lineTo(180, -310); gShape.lineTo(180, 290); gShape.lineTo(-330, 290); gShape.closePath();
const gHole = new THREE.Path(); gHole.moveTo(-5, 10.5); gHole.lineTo(-5, 16.5); gHole.lineTo(5, 16.5); gHole.lineTo(5, 10.5); gHole.closePath(); gShape.holes.push(gHole);
const ground = new THREE.Mesh(new THREE.ShapeGeometry(gShape), repMat(grassTex, 0.25, 0.25, 1));
ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.01, 0); ground.receiveShadow = true; scene.add(ground);
box(0, 0, 8.8, 21, 0.03, 3.6, 0xcfc8bb, false, false);                 // terrace
box(3, 0, 13, 2, 0.03, 7, 0xbdb8ae, false, false);                     // path
box(18, 0, 8, 10, 0.03, 14, 0x3a3d42, false, false);                   // parking
for (let i = 0; i < 3; i++) box(13.2 + i * 4.8, 0.035, 8, 0.1, 0.01, 8, WHITE, false, false);
// (the drivable car is built in the CAR section below)

// (deck around the pool is built in the pool section below)                // deck
// ---- deep swimming pool: a real pit (2 m deep) with water, steps and walls ----
const WATER_Y = -0.3;
const inPool = (x, z) => x > -5 && x < 5 && z > -16.5 && z < -10.5;
const poolH = (x, z) => !inPool(x, z) ? 0 : (x > 3 && z > -11.5 ? -0.6 : x > 3 && z > -12.5 ? -1.2 : -2.0);   // 2 shallow steps, then the 2 m floor
const poolDepth = (x, z, y) => inPool(x, z) ? Math.max(0, WATER_Y - y) : 0;
let swimming = false, wasUW = false;
const carOnly = [{ x0: -5.3, x1: 5.3, z0: -16.8, z1: -10.2, y0: 0, y1: 1, on: true }];                  // cars can't drive into the pool
[[-6.5, -13.5, 3, 11], [6.5, -13.5, 3, 11], [0, -17.75, 10, 2.5], [0, -9.25, 10, 2.5]].forEach(([x, z, w, d]) => box(x, 0, z, w, 0.03, d, 0xd9cbb0, false, false)); // deck around the opening
const poolWater = new THREE.Mesh(new THREE.PlaneGeometry(10, 6), new THREE.MeshStandardMaterial({ color: 0x2aa4d6, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
poolWater.rotation.x = -Math.PI / 2; poolWater.position.set(0, WATER_Y, -13.5); scene.add(poolWater);
const pm = repMat(tileTex, 10, 6, 0.3); pm.color.set(0x8fd3f0);
box(0, -2.1, -13.5, 10.2, 0.1, 6.2, pm, false, false);                                                  // floor (top at -2.0)
box(-5.1, -2.1, -13.5, 0.2, 2.1, 6.4, pm, false, false); box(5.1, -2.1, -13.5, 0.2, 2.1, 6.4, pm, false, false);
box(0, -2.1, -16.6, 10.4, 2.1, 0.2, pm, false, false); box(0, -2.1, -10.4, 10.4, 2.1, 0.2, pm, false, false);
box(4, -2.0, -11.0, 2, 1.4, 1.0, pm, false, false); box(4, -2.0, -12.0, 2, 0.8, 1.0, pm, false, false);   // steps
blk(-5.2, -13.5, 0.4, 6.6, -2.5, -0.1); blk(5.2, -13.5, 0.4, 6.6, -2.5, -0.1);                          // walls (only felt from inside the water)
blk(0, -16.7, 10.8, 0.4, -2.5, -0.1); blk(0, -10.3, 10.8, 0.4, -2.5, -0.1);
[[0, -16.6, 10.4, .3], [0, -10.4, 10.4, .3]].forEach(([x, z, w, d]) => box(x, 0, z, w, 0.1, d, WHITE, false));
[[-5.1, -13.5, .3, 6.2], [5.1, -13.5, .3, 6.2]].forEach(([x, z, w, d]) => box(x, 0, z, w, 0.1, d, WHITE, false));
for (const x of [-6.8, 6.8]) { box(x, 0, -13.5, 0.7, 0.35, 1.9, 0xf4f1ea); box(x, 0.35, -12.7, 0.7, 0.4, 0.05, 0xf4f1ea, false); }
function tree(x, z, s = 1) {
  box(x, 0, z, 0.35 * s, 2.4 * s, 0.35 * s, 0x6b4a2f);
  const l = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4 * s, 1), M(0x2e7d32, 0.9)); l.position.set(x, 3.3 * s, z); l.castShadow = true; scene.add(l);
  const l2 = l.clone(); l2.scale.setScalar(.7); l2.position.set(x, 4.4 * s, z); scene.add(l2);
}
[[-14, 10], [-16, 0], [-14, -8], [14, -6], [16, -14], [-12, -22], [10, -22], [0, -25], [-18, 15], [22, -4], [26, 18], [8, 16], [-10, 16], [-22, -14]].forEach(([x, z], i) => tree(x, z, 1 + (i % 3) * 0.15));
[[-6, 12.5, 6], [-14, 6, 0.8]].forEach(([x, z, w]) => box(x, 0, z, w, 0.8, 0.8, M(0x2d6a2f, 0.95)));
/* ---- wooden dog house in the front yard + a yellow Labrador that sleeps in it and wanders off on patrol now and then ---- */
const DH = { x: -11.5, z: 13.0 };                                    // doghouse centre, its arched door faces +z (toward the yard)
(function dogHouse() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#c9822f'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 8; i++) { x.fillStyle = `hsla(28,60%,${38 + Math.random() * 14}%,.35)`; x.fillRect(0, i * 16, 128, 16); x.fillStyle = 'rgba(70,35,8,.65)'; x.fillRect(0, i * 16, 128, 2); }
  for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(90,45,10,.18)'; x.fillRect(Math.random() * 128, Math.random() * 128, 14 + Math.random() * 30, 1); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const WD = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, side: THREE.DoubleSide }), TR = M(0xd9822b, 0.7), RF = M(0x4b4e54, 0.95);
  const hx = DH.x, hz = DH.z, W = 1.0, D = 1.3, WH = 0.7, T = 0.04;
  box(hx, 0.02, hz, W, 0.04, D, 0x3a2a1c, false, false);                                                              // floor
  box(hx - W / 2 + T / 2, 0, hz, T, WH, D, WD, false); box(hx + W / 2 - T / 2, 0, hz, T, WH, D, WD, false);          // side walls
  box(hx, 0, hz - D / 2 + T / 2, W, WH, T, WD, false);                                                                // back wall
  box(hx - 0.385, 0, hz + D / 2 - T / 2, 0.23, WH, T, WD, false); box(hx + 0.385, 0, hz + D / 2 - T / 2, 0.23, WH, T, WD, false);   // front, either side of the door
  box(hx, 0.6, hz + D / 2 - T / 2, 0.54, 0.1, T, WD, false);                                                          // lintel over the door
  for (const sx of [-1, 1]) box(hx + sx * 0.28, 0, hz + D / 2 + 0.005, 0.04, 0.62, 0.05, TR, false);                  // door frame
  box(hx, 0.6, hz + D / 2 + 0.005, 0.6, 0.04, 0.05, TR, false);
  const gs = new THREE.Shape(); gs.moveTo(-W / 2, 0); gs.lineTo(W / 2, 0); gs.lineTo(0, 0.42); gs.closePath();         // gable ends
  for (const sz of [-1, 1]) { const g = new THREE.Mesh(new THREE.ShapeGeometry(gs), WD); g.position.set(hx, WH, hz + sz * (D / 2 - T / 2)); scene.add(g); }
  const ang = Math.atan2(0.42 + 0.04, 0.5), L = Math.hypot(0.62, 0.46);                                                 // roof: two dark-shingle slopes with orange edges
  for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(L, 0.045, D + 0.16), RF); r.position.set(hx + sx * 0.3, WH + 0.23, hz); r.rotation.z = -sx * ang; r.castShadow = true; scene.add(r);
    for (const sz of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(L, 0.06, 0.04), TR); e.position.set(hx + sx * 0.3, WH + 0.23, hz + sz * (D / 2 + 0.08)); e.rotation.z = -sx * ang; scene.add(e); }
  }
  box(hx, WH + 0.4, hz, 0.05, 0.05, D + 0.16, TR, false);                                                              // ridge cap
  blk(hx, hz, W + 0.1, D + 0.1, 0, 1.1);
})();
function makeDog() {               // yellow Labrador, faces +z, origin on the ground between the paws, ~0.7 m tall at the head
  const g = new THREE.Group(), FUR = M(0xdfb673, 0.95), LT = M(0xf0dbab, 0.95), EAR = M(0xc4944f, 0.95), BK = new THREE.MeshStandardMaterial({ color: 0x1a1412, roughness: 0.3 }), PK = M(0xd9707f, 0.6);
  const add = (par, geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; par.add(m); return m; };
  const body = new THREE.Group(); body.position.y = 0.47; g.add(body);
  const tr = add(body, new THREE.CapsuleGeometry(0.14, 0.42, 6, 12), FUR, 0, 0, 0); tr.rotation.x = Math.PI / 2;
  add(body, new THREE.SphereGeometry(0.15, 12, 10), FUR, 0, 0.01, 0.27, 1, 1.05, 1.05);                                // chest
  add(body, new THREE.SphereGeometry(0.1, 10, 8), LT, 0, -0.07, 0.18, 1, 0.8, 1.4);                                    // pale belly
  const neck = add(body, new THREE.CylinderGeometry(0.075, 0.1, 0.22, 10), FUR, 0, 0.12, 0.38); neck.rotation.x = 0.7;
  const head = new THREE.Group(); head.position.set(0, 0.24, 0.5); body.add(head);
  add(head, new THREE.SphereGeometry(0.105, 14, 10), FUR, 0, 0, 0, 1, 0.95, 1.05);
  add(head, new THREE.BoxGeometry(0.115, 0.085, 0.16), LT, 0, -0.045, 0.115);                                           // muzzle
  add(head, new THREE.SphereGeometry(0.03, 8, 6), BK, 0, -0.02, 0.2, 1.2, 0.9, 1);                                     // nose
  const tongue = add(head, new THREE.BoxGeometry(0.04, 0.008, 0.07), PK, 0, -0.088, 0.14);
  const ears = [];
  for (const sx of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.022, 8, 6), BK, sx * 0.045, 0.035, 0.085);                                     // eyes
    const e = add(head, new THREE.SphereGeometry(0.06, 10, 8), EAR, sx * 0.105, 0.02, -0.01, 0.35, 1.2, 0.8); e.rotation.z = sx * 0.25; ears.push(e);   // floppy ears
  }
  const tailG = new THREE.Group(); tailG.position.set(0, 0.07, -0.34); body.add(tailG);
  const tl = add(tailG, new THREE.CylinderGeometry(0.018, 0.045, 0.42, 8), FUR, 0, 0, -0.17); tl.rotation.x = -1.15;      // thick otter tail
  const legs = [];
  for (const [lx, lz, front] of [[-0.09, 0.26, 1], [0.09, 0.26, 1], [-0.09, -0.28, 0], [0.09, -0.28, 0]]) {
    const l = new THREE.Group(); l.position.set(lx, 0.4, lz); g.add(l);
    add(l, new THREE.CylinderGeometry(0.04, 0.032, 0.38, 8), FUR, 0, -0.19, 0); add(l, new THREE.SphereGeometry(0.05, 8, 6), LT, 0, -0.39, 0.02, 1, 0.7, 1.4);
    l.userData = { front, lx }; legs.push(l);
  }
  return { g, body, head, tail: tailG, legs, tongue, ears, tr, rig: null };
}
const dog = Object.assign(makeDog(), { x: DH.x, z: DH.z - 0.1, yaw: 0, state: 'sleep', t: 30, lie: 1, phase: 0, sp: 0, wps: [], tgt: null, pause: 0, tailT: 0, sniff: 0 });
dog.g.position.set(dog.x, 0, dog.z); scene.add(dog.g);
const dogZ = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.font = '44px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('💤', 32, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false })); sp.scale.set(0.5, 0.5, 1); sp.position.set(DH.x, 1.75, DH.z + 0.3); sp.renderOrder = 5; sp.visible = false; scene.add(sp); return sp; })();
const DOG_OBS = [[-10, 16, 1.1], [8, 16, 1.1], [-18, 15, 1.1], [-14, 10, 1.1], [-8, 12.5, 0.8], [-6, 12.5, 0.8], [-4, 12.5, 0.8], [-12.5, 6, 0.8], [-3.0, 16.6, 2.0]];   // trees + hedges the dog walks around
const dogDoor = { x: DH.x, z: DH.z + 1.35 }, dogBed = { x: DH.x, z: DH.z - 0.12 };
function dogPickWps() {
  const n = 2 + Math.floor(Math.random() * 3), out = [];
  for (let k = 0; k < 40 && out.length < n; k++) {
    const x = -22 + Math.random() * 36, z = 11.5 + Math.random() * 10;
    if (DOG_OBS.every(o => Math.hypot(x - o[0], z - o[1]) > o[2] + 1.0) && Math.hypot(x - DH.x, z - DH.z) > 2.2) out.push({ x, z });
  }
  return out;
}
function dogWalk(dt, tx, tz, spd) {          // steer toward (tx,tz) walking around trees/hedges; returns the remaining distance
  let dx = tx - dog.x, dz = tz - dog.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  for (const o of DOG_OBS) { const ox = dog.x - o[0], oz = dog.z - o[1], od = Math.hypot(ox, oz), R = o[2] + 0.7; if (od < R && od > 0.01) { const k = (R - od) / R * 2.2; dx += ox / od * k; dz += oz / od * k; } }
  const want = Math.atan2(dx, dz); let df = want - dog.yaw; while (df > Math.PI) df -= 2 * Math.PI; while (df < -Math.PI) df += 2 * Math.PI;
  dog.yaw += Math.sign(df) * Math.min(Math.abs(df), 2.6 * dt);
  const go = Math.min(spd, d * 2 + 0.3) * Math.max(0.15, 1 - Math.abs(df) / 1.1);; dog.sp += (go - dog.sp) * Math.min(1, dt * 6);   // slow down into a turn instead of sliding sideways
  dog.x += Math.sin(dog.yaw) * dog.sp * dt; dog.z += Math.cos(dog.yaw) * dog.sp * dt; dog.phase += dog.sp * dt * 5.2;
  return d;
}
const dogNet = { follow: false, t: null, at: 0 };   // multiplayer: non-hosts copy the host's dog
function dogRemoteTick(dt) {
  if (!dogNet.follow || !dogNet.t || performance.now() - dogNet.at > 3000) return false;   // no fresh data from the host: run our own dog
  const D = dog, t = dogNet.t, k = 1 - Math.exp(-dt * 8);
  if (Math.hypot(t.x - D.x, t.z - D.z) > 25) { D.x = t.x; D.z = t.z; }
  D.x += (t.x - D.x) * k; D.z += (t.z - D.z) * k;
  let df = t.yaw - D.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); D.yaw += df * Math.min(1, dt * 8);
  D.sp += (t.sp - D.sp) * Math.min(1, dt * 6); D.phase += D.sp * dt * 5.2;
  D.state = t.sl ? 'sleep' : (D.sp > 0.05 ? 'patrol' : 'home'); D.sniff = t.sn ? 1 : 0; D.t = 30;
  return true;
}
function dogStep(dt) {
  const D = dog, pd = Math.hypot(P.x - D.x, P.z - D.z), remoteDog = dogRemoteTick(dt);
  const lieT = D.state === 'sleep' ? 1 : 0; D.lie += Math.sign(lieT - D.lie) * Math.min(Math.abs(lieT - D.lie), dt * 1.0);
  const moving = D.state === 'leave' || D.state === 'patrol' || D.state === 'home' || D.state === 'enter';
  if (remoteDog) { /* follows the host */ }
  else if (D.state === 'sleep') { D.sp = 0; D.t -= dt; if (D.t <= 0) D.state = 'wake'; }
  else if (D.state === 'wake') { D.sp = 0; if (D.lie <= 0.02) D.state = 'leave'; }
  else if (D.state === 'leave') { if (dogWalk(dt, dogDoor.x, dogDoor.z, 1.2) < 0.4) { D.wps = dogPickWps(); D.state = D.wps.length ? 'patrol' : 'home'; } }
  else if (D.state === 'patrol') {
    const w = D.wps[0];
    if (!w) D.state = 'home';
    else if (D.pause > 0) { D.pause -= dt; D.sp += (0 - D.sp) * Math.min(1, dt * 6); if (D.pause <= 0) D.wps.shift(); }
    else if (dogWalk(dt, w.x, w.z, 1.5) < 0.5) { D.pause = 2 + Math.random() * 3; D.sniff = D.pause; }
  }
  else if (D.state === 'home') { if (dogWalk(dt, dogDoor.x, dogDoor.z, 1.4) < 0.5) D.state = 'enter'; }
  else if (D.state === 'enter') { if (dogWalk(dt, dogBed.x, dogBed.z, 0.8) < 0.12) { D.state = 'sleep'; D.t = 25 + Math.random() * 50; D.yaw = 0; D.x = dogBed.x; D.z = dogBed.z; D.sp = 0; } }
  if (D.sniff > 0) D.sniff -= dt;
  { let rel = Math.atan2(P.x - D.x, P.z - D.z) - D.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel)); const want = pd < 7 && D.state !== 'sleep' && Math.abs(rel) < 2.2 ? Math.max(-0.9, Math.min(0.9, rel)) : 0; D.hy = (D.hy || 0) + (want - (D.hy || 0)) * Math.min(1, dt * 3); }   // looks at you when you are near
  D.tailT += dt * (pd < 6 && D.state !== 'sleep' ? 14 : D.state === 'sleep' ? 0 : 6);
  // ---- pose ----
  const lie = D.lie, sw = Math.sin(D.phase) * 0.5 * Math.min(1, D.sp / 0.3), br = Math.sin(performance.now() / 1000 * 1.8) * 0.012;
  D.g.position.set(D.x, 0, D.z); D.g.rotation.y = D.yaw;
  D.body.position.y = 0.47 - 0.3 * lie + Math.abs(Math.sin(D.phase)) * 0.015 * Math.min(1, D.sp); D.body.scale.set(1 + br * 2, 1 + br * 3, 1);
  D.legs.forEach((l, i) => {
    const front = l.userData.front, a = (i === 0 || i === 3 ? 1 : -1) * sw;
    l.position.y = 0.4 - 0.23 * lie; l.rotation.x = a * (1 - lie) + lie * (front ? -1.45 : 0.9); l.rotation.z = lie * (front ? 0 : l.userData.lx * -4);
  });
  const sn = D.sniff > 0 ? Math.min(1, D.sniff) : 0;
  D.head.position.set(0, 0.24 - 0.14 * lie - 0.17 * sn, 0.5 + 0.04 * lie + 0.05 * sn); D.head.rotation.x = 0.1 + lie * 0.55 + sn * 0.9 + Math.sin(D.phase) * 0.03 * D.sp;
  if (D.rig) D.rig.apply({ lie, sw, phase: D.phase, t: performance.now() / 1000, speed: Math.min(1, D.sp / 0.4), headYaw: D.hy, head: Math.max(0, D.head.rotation.x - 0.1), tailY: D.tail.rotation.y, tailX: D.tail.rotation.x, bob: 0.24 * lie });
  D.tongue.visible = D.state !== 'sleep' && (D.sp > 0.5 || pd < 6);
  D.tail.rotation.y = Math.sin(D.tailT) * (D.state === 'sleep' ? 0 : 0.55); D.tail.rotation.x = -0.15 * lie;
  dogZ.visible = D.state === 'sleep' && pd < 16; if (dogZ.visible) { dogZ.position.y = 1.75 + Math.sin(performance.now() / 700) * 0.06; dogZ.material.opacity = 0.65 + Math.sin(performance.now() / 700) * 0.3; }
}
/* ---- banana trees near the house: some without fruit (only a purple flower), some with young green bananas, some ripe yellow ---- */
const bananaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
let bunchHeld = false;                                                      // carrying a chopped banana bunch
const bananaTrees = [];                                                     // ripe trees whose bunch can be chopped: {bp:Vector3, mesh}
const BN_GEO = new THREE.CapsuleGeometry(0.032, 0.15, 2, 6);
function makeBunch() {                                                      // a cut bunch of ripe bananas
  const g = new THREE.Group(), m = M(0xf1c40f, 0.6), m2 = M(0xe0a800, 0.6);
  const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.2, 6), M(0x6e8a3a, 0.8)); st.position.y = 0.12; g.add(st);
  for (let h = 0; h < 3; h++) for (let i = 0; i < 5; i++) { const phi = i * Math.PI * 2 / 5 + h * 0.5, b = new THREE.Mesh(BN_GEO, i % 2 ? m : m2); b.position.set(Math.cos(phi) * 0.07, -h * 0.1, Math.sin(phi) * 0.07); b.rotation.set(Math.sin(phi) * 0.3, 0, -Math.cos(phi) * 0.3); b.scale.set(1.3, 1.3, 1.3); g.add(b); }
  return g;
}
function bananaTree(x, z, stage, sc = 1, ry = 0) {       // stage: 'none' | 'green' | 'ripe'; built as ONE mesh (vertex colours) so it stays cheap
  const Pp = [], Nn = [], Cc = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sv = new THREE.Vector3(1, 1, 1), col = new THREE.Color();
  const part = (geo, hex, px, py, pz, rx = 0, rY = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    e.set(rx, rY, rz, 'YXZ'); q.setFromEuler(e); m4.compose(v.set(px, py, pz), q, sv.set(sx, sy, sz));
    let g = geo.clone(); if (g.index) g = g.toNonIndexed(); g.applyMatrix4(m4); col.set(hex);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { Pp.push(p[i]); Nn.push(n[i]); } for (let i = 0; i < p.length / 3; i++) Cc.push(col.r, col.g, col.b);
  };
  const TRUNK = new THREE.CylinderGeometry(0.14, 0.2, 3.0, 8), RING = new THREE.CylinderGeometry(0.205, 0.205, 0.05, 8);
  const LF1 = new THREE.BoxGeometry(0.75, 0.03, 1.3).translate(0, 0, 0.65), LF2 = new THREE.BoxGeometry(0.7, 0.03, 1.2).translate(0, 0, 0.6);
  part(TRUNK, 0x8aa54e, 0, 1.5, 0); for (const y of [0.5, 1.2, 1.9, 2.6]) part(RING, 0x6b8a3a, 0, y, 0, 0, 0, 0, 1.0, 1, 1.0);
  const nl = 8;
  for (let k = 0; k < nl; k++) {
    const yaw = k * Math.PI * 2 / nl + ry, dry = stage === 'ripe' && k === 3, c1 = dry ? 0x9a8a3c : k % 2 ? 0x3a9433 : 0x4fae3c, c2 = dry ? 0x7a6a2c : 0x2f8a2e;
    part(LF1, c1, 0, 3.0, 0, -0.5, yaw, 0);
    part(LF2, c2, Math.sin(yaw) * 1.14, 3.0 + 0.62, Math.cos(yaw) * 1.14, 0.55 + (k % 3) * 0.12, yaw, 0);
  }
  const mk = () => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(Pp, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(Nn, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    const m = new THREE.Mesh(geo, bananaMat); m.position.set(x, 0, z); m.scale.setScalar(sc); m.castShadow = true; scene.add(m); return m; };
  mk();                                                                       // trunk + leaves (never change)
  const ba = ry * 1.7 + 1.1, bx = Math.cos(ba) * 0.26, bz = Math.sin(ba) * 0.26;
  const STEM = new THREE.CylinderGeometry(0.022, 0.026, 1, 6), BUD = new THREE.SphereGeometry(0.1, 8, 6), BN = new THREE.CapsuleGeometry(0.032, 0.15, 2, 6);
  const meshes = {};
  for (const st of ['none', 'green', 'ripe']) {                               // one small mesh per growth stage; only the current one is visible
    Pp.length = Nn.length = Cc.length = 0;
    if (st === 'none') { part(STEM, 0x6e8a3a, bx, 2.15, bz, 0, 0, 0, 1, 1.1, 1); part(BUD, 0x7a2054, bx, 1.6, bz, 0, 0, 0, 1.0, 1.8, 1.0); part(BUD, 0x9a3a70, bx, 1.78, bz, 0, 0, 0, 0.8, 1.2, 0.8); }
    else {
      part(STEM, 0x6e8a3a, bx, 2.45, bz, 0, 0, 0, 1, 0.95, 1);
      const bc = st === 'ripe' ? 0xf1c40f : 0x7cb342, bc2 = st === 'ripe' ? 0xe0a800 : 0x5e9a2c;
      for (let h = 0; h < 4; h++) for (let i = 0; i < 6; i++) {
        const phi = i * Math.PI / 3 + h * 0.5, y = 2.8 - h * 0.2;
        part(BN, i % 2 ? bc : bc2, bx + Math.cos(phi) * 0.08, y - 0.1, bz + Math.sin(phi) * 0.08, 0, -phi, 0.32, st === 'ripe' ? 1.15 : 0.9, 1, st === 'ripe' ? 1.15 : 0.9);
      }
      part(BUD, 0x7a2054, bx, 1.78, bz, 0, 0, 0, 0.7, 1.5, 0.7);
    }
    meshes[st] = mk(); meshes[st].visible = st === stage;
  }
  const tr = { meshes, stage, t: 0, wait: 30 + Math.random() * 50, bp: new THREE.Vector3(x + bx * sc, 2.5 * sc, z + bz * sc) };
  bananaTrees.push(tr);
  blk(x, z, 0.4 * sc, 0.4 * sc, 0, 3);
}
[[-12.3, -4.0, 'green', 1.05], [-12.9, -2.5, 'ripe', 1.15], [-12.1, -1.1, 'none', 0.95], [-12.8, 2.3, 'ripe', 1.1], [-12.2, 4.0, 'green', 1.0],
 [11.8, -3.0, 'ripe', 1.1], [12.7, -4.5, 'none', 1.0], [11.6, -6.0, 'green', 1.15], [12.5, -1.3, 'green', 0.95], [-1.0, 14.5, 'ripe', 1.05], [7.0, 12.8, 'green', 1.0]].forEach(([x, z, st, sc], i) => bananaTree(x, z, st, sc, i * 0.9));
/* ---- hand cart (រទេះអូសដៃ): blue steel frame, wooden planks, two big spoked wheels, long silver handles; parked in the front yard by the banana tree ---- */
const CART = { x: -3.6, z: 16.6 };
const cartObj = (function handCart() {
  const wheels = [];
  const g = new THREE.Group(); g.position.set(CART.x, 0, CART.z); g.rotation.y = 0.35; scene.add(g);
  const add = (w, h, d, col, x, y, z, cast = true) => { const m = new THREE.Mesh(G, M(col, 0.6, 0.2)); m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const BL = 0x1e6fd0, WD = 0xb98a5a, SV = 0xc9ced4;
  for (const sz of [-1, 1]) add(1.7, 0.07, 0.06, BL, 0, 0.44, sz * 0.5);                                    // long frame rails
  for (const x of [-0.8, -0.3, 0.2, 0.7]) add(0.06, 0.06, 1.06, BL, x, 0.44, 0);                              // cross bars
  for (const z of [-0.31, 0, 0.31]) add(1.7, 0.04, 0.28, WD, 0, 0.5, z);                                      // wooden planks
  for (const sz of [-1, 1]) {
    for (const x of [-0.82, 0, 0.82]) add(0.05, 0.5, 0.05, BL, x, 0.78, sz * 0.5);                             // railing posts
    for (const y of [0.68, 0.88]) add(1.7, 0.035, 0.035, BL, 0, y, sz * 0.5);                                  // railing bars
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.0, 8), M(SV, 0.25, 0.8)); pipe.rotation.z = Math.PI / 2; pipe.position.set(0.7, 1.04, sz * 0.5); pipe.castShadow = true; g.add(pipe);   // long silver handle pipe
    add(0.05, 0.46, 0.05, BL, 0.82, 0.22, sz * 0.5);                                                          // front leg
    const br = add(Math.hypot(0.9, 0.55), 0.045, 0.045, BL, 1.3, 0.725, sz * 0.5, false); br.rotation.z = Math.atan2(0.55, 0.9);   // one straight brace from the frame's front corner up to the handle pipe
    const w = new THREE.Group(); w.position.set(-0.15, 0.38, sz * 0.66); g.add(w); wheels.push(w);                             // wheel
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.07, 10, 28), M(0x151515, 0.9)); tire.castShadow = true; w.add(tire);                  // fat knobbly tyre
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.022, 8, 28), M(0x08080a, 0.2, 0.8)); w.add(rim);                                       // glossy black rim ring (open, so you see through the spokes)
    for (let k = 0; k < 10; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 0.012), M(k % 2 ? 0xb8bcc2 : 0x1a1a1c, 0.3, 0.8)); sp.rotation.z = k * Math.PI / 10; w.add(sp); }   // 20 thin spokes
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.13, 12), M(0x15151a, 0.3, 0.7)); hub.rotation.x = Math.PI / 2; w.add(hub);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 10), M(SV, 0.3, 0.8)); cap.rotation.x = Math.PI / 2; w.add(cap);
  }
  for (const y of [0.62, 0.76, 0.9]) add(0.04, 0.04, 1.0, BL, 0.84, y, 0);                                      // front end guard: 3 cross bars + a centre strap
  add(0.04, 0.46, 0.04, BL, 0.84, 0.72, 0);
  add(0.05, 0.05, 1.0, SV, 2.1, 1.04, 0, false);                                                                // handle cross-grip
  blk(CART.x, CART.z, 1.9, 1.5, 0, 0.9);
  return { g, wheels, col: cols[cols.length - 1], pulling: false };
})();
/* pull the cart: button near it -> it trails behind the player on a 2.1 m handle; press again to park it */
const cartBtn = document.createElement('button'); cartBtn.id = 'cartBtn'; document.body.appendChild(cartBtn);
const cartFree = () => !driving && !seat && !hug && !swimming && Math.abs(P.y) < 1.2;
const cartNear = () => Math.hypot(P.x - cartObj.g.position.x, P.z - cartObj.g.position.z) < 3.2 || Math.hypot(P.x - (cartObj.g.position.x + Math.cos(cartObj.g.rotation.y) * 2.1), P.z - (cartObj.g.position.z - Math.sin(cartObj.g.rotation.y) * 2.1)) < 1.8;
const cartLoad = []; cartLoad.tgt = 'cart';                                                        // bunches lying on the cart planks
const CART_SLOTS = [[-0.55, -0.2], [-0.55, 0.2], [-0.05, -0.2], [-0.05, 0.2], [0.45, -0.2], [0.45, 0.2]];
const farmHook = (name, arg) => { const f = window.VillaGame && window.VillaGame[name]; if (f) { try { f(arg); } catch (e) { /* offline */ } } };   // tells the room (set by multiplayer/remoteSync.js)
const farmNet = { room: false, host: true, chop: null };   // in a room only the host grows the banana trees; everybody else follows what the server says
const STAGE_NAME = { n: 'none', g: 'green', r: 'ripe' };
const cartNet = { owner: null, tx: 0, tz: 0, tr: 0, has: false, sendAt: 0 };   // owner = another player who is pulling / hitching the cart
function setBananaStage(t, st) { t.stage = st; t.t = 0; t.wait = (st === 'none' ? 35 : 45) + Math.random() * 40; for (const k in t.meshes) t.meshes[k].visible = k === st; }
function bananaStep(dt) {                                                   // bud -> green bananas -> ripe over time (ripe stays until chopped)
  if (farmNet.room && !farmNet.host) return;
  bananaTrees.forEach((t, i) => { if (t.stage === 'ripe') return; t.t += dt; if (t.t >= t.wait) { const ns = t.stage === 'none' ? 'green' : 'ripe'; setBananaStage(t, ns); if (farmNet.room) farmHook('bananaChanged', { act: 'grow', i, st: ns === 'green' ? 'g' : 'r' }); } });
}
function aimBunch() {                                                       // the uncut ripe bunch under the crosshair (white dot)
  if (!cartFree() || !handsFree() || bunchHeld) return null;
  const o = camera.getWorldPosition(new THREE.Vector3()), d = camera.getWorldDirection(new THREE.Vector3());
  let best = null, bt = 1e9;
  for (const t of bananaTrees) {
    if (t.stage !== 'ripe') continue;
    const v = t.bp.clone().sub(o), L = v.length(); if (L < 0.3 || L > 7) continue;
    const cosA = v.dot(d) / L;                                                 // how close the crosshair is to the bunch (about 17 degrees)
    if ((cosA > 0.955 || (L < 2 && cosA > 0.8)) && L < bt) { bt = L; best = t; }
  }
  return best;
}
const BED_SLOTS = TRUCK ? [[-0.5, -2.6], [0.5, -2.6], [-0.5, -2.05], [0.5, -2.05], [-0.5, -1.5], [0.5, -1.5]] : [[-0.5, -2.35], [0.5, -2.35], [-0.5, -1.78], [0.5, -1.78], [-0.5, -1.2], [0.5, -1.2]], BED_Y = TRUCK ? 1.2 : 1.5, BED_D = TRUCK ? 2.1 : 1.78;   // truck bed (local x, z); two layers = 12 bunches
const bedPt = v => ({ x: v.x - Math.sin(v.h) * BED_D, z: v.z - Math.cos(v.h) * BED_D });
const trucks = () => fleet.filter(v => v.truck);
const nearBed = () => !driving ? trucks().find(v => { const b = bedPt(v); return Math.hypot(P.x - b.x, P.z - b.z) < 3.4 && Math.abs(P.y) < 1; }) : null;
const canPutTruck = () => bunchHeld && cartFree() && !!nearBed();
function addTruckBunch(v) {
  const n = v.load.length, sl = BED_SLOTS[n % BED_SLOTS.length], b = makeBunch();
  b.rotation.set(0, n * 1.3, Math.PI / 2 * 0.92); b.position.set(sl[0], BED_Y + (n >= BED_SLOTS.length ? 0.3 : 0), sl[1]); v.group.add(b); v.load.push(b);
}
function addCartBunch() { const b = makeBunch(), sl = CART_SLOTS[cartLoad.length]; b.rotation.set(0, cartLoad.length * 1.3, Math.PI / 2 * 0.92); b.position.set(sl[0], 0.62, sl[1]); cartObj.g.add(b); cartLoad.push(b); }
function putTruck() {
  const v = nearBed(); if (!v) return false;
  if (v.load.length >= BED_SLOTS.length * 2) { toast('ក្រោយឡានពេញហើយ'); return true; }
  addTruckBunch(v); if (v.load.tgt) farmHook('loadChanged', { tgt: v.load.tgt, act: 'add' });
  bunchHeld = false; refreshHeld(); toast('🍌 ដាក់ចេកក្នុងឡាន (' + v.load.length + ')'); return true;
}
const canPutBunch = () => bunchHeld && cartFree() && cartNear();
function bananaUse() {                                                      // returns true if it handled the Use press
  if (fruitSell()) return true;
  if (!canPutBunch() && canPutTruck()) return putTruck();
  if (canPutBunch()) {
    if (cartLoad.length >= CART_SLOTS.length) { toast('រទេះពេញហើយ'); return true; }
    addCartBunch(); farmHook('loadChanged', { tgt: 'cart', act: 'add' });
    bunchHeld = false; refreshHeld(); toast('🍌 ដាក់ចេកក្នុងរទេះ (' + cartLoad.length + ')'); return true;
  }
  const t = aimBunch();
  if (t) { setBananaStage(t, 'none'); bunchHeld = true; refreshHeld(); if (farmNet.room) { const i = bananaTrees.indexOf(t); farmNet.chop = { i, at: performance.now() }; farmHook('bananaChanged', { act: 'chop', i }); } toast('🔪 កាប់ចេកបានមួយស្និត → យកទៅដាក់រទេះ'); return true; }
  return false;
}
const cartSend = act => { const g = cartObj.g; farmHook('cartChanged', { act, x: g.position.x, z: g.position.z, r: g.rotation.y }); };
function cartPark(silent) {
  const c = cartObj, g = c.g, ca = Math.abs(Math.cos(g.rotation.y)), sa = Math.abs(Math.sin(g.rotation.y)), w = 1.9 * ca + 1.5 * sa, d = 1.9 * sa + 1.5 * ca;
  Object.assign(c.col, { x0: g.position.x - w / 2, x1: g.position.x + w / 2, z0: g.position.z - d / 2, z1: g.position.z + d / 2, on: true });
  c.pulling = false; c.hitched = false; c.veh = null;
  if (!silent && farmNet.room) cartSend('park');
}
/* hitch the cart behind a motorbike: reverse the bike up to the handle end (auto) or press the button */
const hitchPt = v => ({ x: v.x - Math.sin(v.h) * 0.95, z: v.z - Math.cos(v.h) * 0.95 });
const cartEnd = () => { const g = cartObj.g, a = g.rotation.y; return { x: g.position.x + Math.cos(a) * 2.1, z: g.position.z - Math.sin(a) * 2.1 }; };
const hitchDist = () => { const h = hitchPt(dv), e = cartEnd(); return Math.hypot(h.x - e.x, h.z - e.z); };
const canHitch = () => driving && dv.bike && !cartNet.owner && !cartObj.hitched && !cartObj.pulling && hitchDist() < 1.7;
function cartHitch() { const c = cartObj; c.hitched = true; c.veh = dv; c.col.on = false; if (farmNet.room) cartSend('hitch'); toast('🔗 ភ្ជាប់រទេះជាមួយម៉ូតូហើយ'); }
function cartToggle() {
  const c = cartObj;
  if (c.hitched) { cartPark(); toast('🔓 ដោះរទេះហើយ'); return; }
  if (canHitch()) { cartHitch(); return; }
  if (c.pulling) { cartPark(); toast('🛒 ដាក់រទេះហើយ'); return; }
  if (!cartFree() || !cartNear()) return;
  if (cartNet.owner) { toast('មានអ្នកដទៃកំពុងអូសរទេះ'); return; }
  c.pulling = true; c.col.on = false; if (farmNet.room) cartSend('take'); toast('🛒 កំពុងអូសរទេះ');
}
cartBtn.onclick = e => { cartToggle(); e.currentTarget.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyN' && running) cartToggle(); });
function cartFollow(T, L, rigid, dt) {                                    // the cart trails behind point T on a handle of length L
  const g = cartObj.g, c = cartObj, ox = g.position.x, oz = g.position.z;
  const dx = ox - T.x, dz = oz - T.z, d = Math.hypot(dx, dz) || 1;
  if (rigid || d > L) { g.position.x = T.x + dx / d * L; g.position.z = T.z + dz / d * L; }
  const th = g.rotation.y, roll = (g.position.x - ox) * Math.cos(th) - (g.position.z - oz) * Math.sin(th);
  c.wheels.forEach(w => w.rotation.z -= roll / 0.34);
  let a = Math.atan2(-(T.z - g.position.z), T.x - g.position.x) - th; a = Math.atan2(Math.sin(a), Math.cos(a)); g.rotation.y += a * (1 - Math.exp(-dt * 9));
}
function cartStep(dt) {
  const c = cartObj;
  if (c.hitched && !(driving && dv === c.veh)) { cartPark(); toast('🔓 ដោះរទេះហើយ'); }
  if (c.pulling && !cartFree()) { cartPark(); toast('🛒 ដាក់រទេះហើយ'); }
  if (!c.hitched && canHitch() && dv.v < -0.3 && hitchDist() < 1.1) cartHitch();     // backing up to the cart hooks it on
  if (c.hitched) cartFollow(hitchPt(c.veh), 2.35, true, dt);
  else if (c.pulling) cartFollow(P, 2.1, false, dt);
  else if (cartNet.owner && cartNet.has) {   // another player pulls it: glide to where they say it is
    const g = c.g, ox = g.position.x, oz = g.position.z, far = Math.hypot(cartNet.tx - ox, cartNet.tz - oz) > 8, k = far ? 1 : 1 - Math.exp(-dt * 12);
    g.position.x += (cartNet.tx - ox) * k; g.position.z += (cartNet.tz - oz) * k;
    const th = g.rotation.y, roll = (g.position.x - ox) * Math.cos(th) - (g.position.z - oz) * Math.sin(th); c.wheels.forEach(w => w.rotation.z -= roll / 0.34);
    g.rotation.y += Math.atan2(Math.sin(cartNet.tr - th), Math.cos(cartNet.tr - th)) * (far ? 1 : 1 - Math.exp(-dt * 9));
  }
  if ((c.pulling || c.hitched) && farmNet.room) { const now = performance.now(); if (now - cartNet.sendAt > 100) { cartNet.sendAt = now; cartSend('pose'); } }
  const show = !cartNet.owner && (c.hitched || canHitch() || (cartFree() && (c.pulling || cartNear())));
  cartBtn.classList.toggle('show', show);
  if (show) cartBtn.textContent = (c.hitched ? '🔓 ដោះរទេះ' : canHitch() ? '🔗 ភ្ជាប់រទេះ' : c.pulling ? '↩ ដាក់រទេះ' : '🛒 អូសរទេះ') + (mobile ? '' : ' [N]');
}
/* ================= ROAD + COFFEE SHOP (far from the house) ================= */
const ASPH = M(0x3a3d42, 0.95);
box(3, 0, 56.25, 6, 0.03, 79.5, ASPH, false, false);                                   // main road x 0..6, z 16.5..96
const JUNC = [60, 84];                                      // z of the two side roads (6 m wide) crossing the main road
const inJunc = (z, m = 3) => JUNC.some(j => Math.abs(z - j) < m);
for (let z = 20; z < 95; z += 4) if (!inJunc(z, 4.2)) box(3, 0.035, z, 0.15, 0.01, 1.8, WHITE, false, false);   // dashed centre line
[[16.5, 57], [63, 81], [87, 96]].forEach(([a, b]) => {       // main-road sidewalks (with gaps at the junctions)
  box(-0.7, 0, (a + b) / 2, 1.4, 0.06, b - a, 0xbdb8ae, false, false); box(6.7, 0, (a + b) / 2, 1.4, 0.06, b - a, 0xbdb8ae, false, false);
});
JUNC.forEach(j => {                                          // side roads going left and right
  box(3, 0, j, 106, 0.03, 6, ASPH, false, false);            // x -50 .. 56
  for (let x = -48; x < 56; x += 4) if (x < -2 || x > 7) box(x, 0.035, j, 1.8, 0.01, 0.15, WHITE, false, false);
  for (const s of [-1, 1]) { box(-25.7, 0, j + s * 3.7, 48.6, 0.06, 1.4, 0xbdb8ae, false, false); box(31.7, 0, j + s * 3.7, 48.6, 0.06, 1.4, 0xbdb8ae, false, false); }
  if (j !== 84) { box(-50.5, 0, j, 0.3, 0.9, 6.4, 0xc0392b); if (j !== 60) box(56.5, 0, j, 0.3, 0.9, 6.4, 0xc0392b); }   // the z = 60 road now continues east to the fruit shop        // barriers at the dead ends (the z = 84 road continues east to the gas station)
  if (j !== 84) { box(-50.5, 0.9, j, 0.3, 0.15, 6.4, WHITE, false); if (j !== 60) box(56.5, 0.9, j, 0.3, 0.15, 6.4, WHITE, false); }
});
box(18, 0, 17.5, 10, 0.03, 5, ASPH, false, false); box(9.5, 0, 18.5, 7.4, 0.03, 4, ASPH, false, false);                  // parking lot -> driveway -> road
const labelTex = (lines, w, h, bg, fg) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
  lines.forEach(([t, size, y]) => { x.font = `bold ${size}px system-ui, sans-serif`; x.fillText(t, w / 2, y); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
};
const board = (x, y, z, w, h, tx) => box(x, y, z, w, h, 0.12, [DARK, DARK, DARK, DARK, DARK, new THREE.MeshBasicMaterial({ map: tx })], false); // text on the -z face
box(8, 0, 24, 0.12, 2.2, 0.12, DARK);
board(8, 2.2, 24, 3.4, 1.0, labelTex([['▲ COFFEE SHOP', 46, 40], ['☕ កាហ្វេ · 80 m', 34, 88]], 512, 128, '#14532d', '#ffffff'));
for (let z = 28; z < 96; z += 14) {
  if (inJunc(z, 4.5)) continue;                                                     // street lamps
  const sx = ((z / 14) | 0) % 2 ? -1.2 : 7.2, dir = sx < 0 ? 1 : -1;
  box(sx, 0, z, 0.12, 4.2, 0.12, DARK); box(sx + dir * 0.5, 4.1, z, 1.1, 0.1, 0.12, DARK, false);
  box(sx + dir * 0.9, 4.0, z, 0.35, 0.12, 0.25, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);
}
for (let z = 30; z <= 90; z += 12) { if (!inJunc(z, 5)) tree(-6, z, 1); if (!inJunc(z + 6, 5)) tree(13, z + 6, 1.05); }

// plaza + coffee shop at the end of the road
box(3, 0, 103, 36, 0.03, 14, 0xcfc8bb, false, false);
box(3, 0, 107, 14, 0.04, 7, repMat(woodTex, 7, 3.5), false, false);                       // interior floor
wall('x', 103.5, -4, 10, [win(-1.2, 3.4, 0.4, 2.4), dr(3, 1.3), win(7.2, 3.8, 0.4, 2.4)], 0); // front wall (interactive door)
wall('x', 110.5, -4, 10, [win(3, 3, 0.9, 2.3)], 0);
wall('z', -4, 103.5, 110.5, [win(107, 2.4, 0.9, 2.3)], 0); wall('z', 10, 103.5, 110.5, [win(107, 2.4, 0.9, 2.3)], 0);
box(3, 3.0, 107, 15, 0.3, 8, M(0x4a3426, 0.7), false);                                  // roof
const shopSign = board(3, 3.35, 103.2, 9, 1.2, labelTex([['☕ កាហ្វេ COFFEE', 60, 66]], 576, 128, '#3b2415', '#f3e2c6'));   // placeholder until the banner image loads
new THREE.TextureLoader().load(bannerData, tx => {                                          // the uploaded banner becomes the sign above the shop
  tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4;
  const w = 8.4, h = w * tx.image.height / tx.image.width;
  shopSign.scale.set(w, h, 0.14); shopSign.position.y = 3.35 + h / 2;
  const m = shopSign.material[5]; m.map = tx; m.toneMapped = false; m.needsUpdate = true;
});
const signClosed = labelTex([['CLOSED', 50, 42], ['បិទ', 34, 94]], 256, 128, '#7f1d1d', '#ffffff');
const signOpen = labelTex([['OPEN', 56, 42], ['បើក', 34, 94]], 256, 128, '#14532d', '#ffffff');
const openSign = board(4.5, 1.5, 103.3, 1.1, 0.55, signClosed);                          // OPEN / CLOSED sign next to the door
const stripeTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 16; const x = c.getContext('2d');
  x.fillStyle = '#c0392b'; x.fillRect(0, 0, 32, 16); x.fillStyle = '#f4ede0'; x.fillRect(32, 0, 32, 16);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(9, 1); return t; })();
box(3, 2.55, 102.3, 14.4, 0.08, 2.2, new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.8 }), false).rotation.x = -0.15; // striped awning
box(-3.6, 0, 101.4, 0.1, 2.5, 0.1, WOOD); box(9.6, 0, 101.4, 0.1, 2.5, 0.1, WOOD);
plant(-2.8, 102.6); plant(8.8, 102.6);
// inside: counter, espresso machine, menu board, tables
box(3, 0, 108.7, 7, 1.05, 0.8, 0x5b3a26); box(3, 1.05, 108.7, 7.2, 0.06, 0.9, 0xe8e1d4, false);
box(1.2, 1.11, 108.7, 0.9, 0.5, 0.5, METAL, false); box(2.4, 1.11, 108.7, 0.35, 0.4, 0.35, DARK, false); box(4.6, 1.11, 108.6, 0.4, 0.15, 0.4, WHITE, false);
for (let i = 0; i < 6; i++) box(0 + i * 0.5, 1.11, 108.3, 0.18, 0.14, 0.18, WHITE, false);
board(3, 1.6, 110.3, 4.6, 1.0, labelTex([['MENU', 40, 26], ['Latte · Cappuccino · Espresso', 28, 64], ['Iced Coffee · Tea · Cake', 28, 98]], 512, 128, '#1f2a24', '#f2f2f2'));
box(3, 2.85, 106, 1.4, 0.08, 0.6, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);
[-1.5, 7.2].forEach(x => { table(x, 105.6, 0.9, 0.9); chair(x, 104.8, -1); chair(x, 106.4, 1); });
// outdoor patio sets with umbrellas
[[-9, 99.5, 0xc0392b], [-3.5, 98.5, 0x2e86c1], [10, 98.5, 0xf1c40f], [16, 99.5, 0x27ae60]].forEach(([x, z, c]) => {
  table(x, z, 0.9, 0.9); chair(x, z - 0.8, -1); chair(x, z + 0.8, 1);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), DARK); pole.position.set(x, 1.15, z); scene.add(pole);
  const top = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.55, 10), M(c, 0.8)); top.position.set(x, 2.5, z); top.castShadow = true; scene.add(top);
});
tree(-12, 108, 1.1); tree(18, 108, 1.1); tree(-13, 97, 1); tree(19, 96.5, 1);

// ---- pool ball / table materials (shared by every table and the roof balls) ----
const FELT = new THREE.MeshStandardMaterial({ color: 0x0f7a45, roughness: 0.95 }), FELTD = new THREE.MeshStandardMaterial({ color: 0x0b5c34, roughness: 0.95 });
const RAILM = M(0x5a3420, 0.45), POCK = new THREE.MeshBasicMaterial({ color: 0x050505 });
const BALL_COL = [0xf8f8f4, 0xf4c20d, 0x1d4ed8, 0xdc2626, 0x6d28d9, 0xf97316, 0x15803d, 0x7f1d1d, 0x111111];
function ballTex(n) {          // n 0 = cue ball, 1-7 solids, 8 = black, 9-15 stripes (the number faces +x at the middle of the map)
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  const stripe = n > 8, base = n === 0 ? BALL_COL[0] : BALL_COL[stripe ? n - 8 : n], css = '#' + base.toString(16).padStart(6, '0');
  x.fillStyle = stripe || n === 0 ? '#f8f8f4' : css; x.fillRect(0, 0, 256, 128);
  if (stripe) { x.fillStyle = css; x.fillRect(0, 32, 256, 64); }
  if (n === 0) { x.fillStyle = '#d33'; x.beginPath(); x.arc(128, 64, 5, 0, 7); x.fill(); }
  else for (const u of [0, 64, 128, 192, 256]) {
    x.fillStyle = '#fff'; x.beginPath(); x.arc(u, 64, 20, 0, 7); x.fill();
    x.fillStyle = '#111'; x.font = 'bold 26px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(n), u, 66);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const ballMats = Array.from({ length: 16 }, (_, n) => new THREE.MeshStandardMaterial({ map: ballTex(n), roughness: 0.2 }));
const ballGeo = new THREE.SphereGeometry(0.03, 12, 8), ballGeoBig = new THREE.SphereGeometry(0.03, 24, 16);

/* ================= 8 BALL POOL HALL (end of the west side road, far from the house) ================= */
// the z = 84 side road continues straight west (the old dead-end barrier was removed) to a plaza and the pool hall
box(-100, 0, 84, 100, 0.03, 6, ASPH, false, false);                                         // road x -150 .. -50
for (let x = -52; x > -149; x -= 4) if (Math.abs(x + 136) > 5.5) box(x, 0.04, 84, 1.8, 0.01, 0.15, WHITE, false, false);  // dashed centre line
for (const s of [-1, 1]) box(-100, 0, 84 + s * 3.7, 100, 0.06, 1.4, 0xbdb8ae, false, false);  // sidewalks
box(-162, 0, 84, 28, 0.015, 32, 0xcfc8bb, false, false);                                     // plaza (lower than the road so the overlap at x -150..-148 never z-fights) x -176 .. -148
for (let z = 72; z <= 96; z += 4) box(-155, 0.02, z, 6, 0.01, 0.1, WHITE, false, false);     // parking lines
for (let x = -64, i = 0; x > -148; x -= 16, i++) {                                            // street lamps along the new road
  const sz = i % 2 ? 79.2 : 88.8, dir = sz > 84 ? -1 : 1;
  box(x, 0, sz, 0.12, 4.2, 0.12, DARK); box(x, 4.1, sz + dir * 0.5, 0.12, 0.1, 1.1, DARK, false);
  box(x, 4.0, sz + dir * 0.9, 0.25, 0.12, 0.35, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);
}
for (let x = -58; x > -146; x -= 12) { if (Math.abs(x + 136) > 6) tree(x, 74, 1); if (Math.abs(x - 6 + 136) > 6) tree(x - 6, 94, 1.05); }
// ---- cross road in front of the hall (north-south, x -139 .. -133), a junction with the pool road ----
box(-136, 0, 11.5, 6, 0.05, 223, ASPH, false, false);                                          // z -100 .. 123
box(-136, 0, 84, 6, 0.09, 8.4, ASPH, false, false);                                            // junction patch (covers the sidewalks)
for (let z = -98; z < 122; z += 4) if (Math.abs(z - 84) > 5) box(-136, 0.06, z, 0.15, 0.01, 1.8, WHITE, false, false);
for (const [a, b] of [[-100, 79.8], [88.2, 123]]) for (const sx of [-1, 1]) box(-136 + sx * 3.7, 0, (a + b) / 2, 1.4, 0.07, b - a, 0xbdb8ae, false, false);
// (the old dead-end barrier at z 122.7 is gone: the road now continues north to the fitness club)
for (let z = -94, i = 0; z < 122; z += 14, i++) {
  if (z > -80 && z < -44) continue;                                                            // keep the dealership front clear                                              // street lamps + trees along the cross road
  const sx = i % 2 ? -139.2 : -132.8, dir = sx < -136 ? 1 : -1;
  if (Math.abs(z - 84) > 6) { box(sx, 0, z, 0.12, 4.2, 0.12, DARK); box(sx + dir * 0.5, 4.1, z, 1.1, 0.1, 0.12, DARK, false); box(sx + dir * 0.9, 4.0, z, 0.35, 0.12, 0.25, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false); }
  if (Math.abs(z - 84) > 8) tree(i % 2 ? -142.5 : -129.5, z + 7, 1);
}
// ---- CAR & MOTO SHOP: far down the cross road (south), x -160..-144, z -72..-52, door in the east wall ----
{
  const SW = M(0xe9e6df, 0.8), FLOOR = M(0xcfd2d6, 0.35);
  wall('x', -72, -160, -144, [win(-152, 6, 0.9, 2.3)], 0, SW);
  wall('x', -52, -160, -144, [win(-152, 6, 0.9, 2.3)], 0, SW);
  wall('z', -160, -72, -52, [], 0, SW);
  wall('z', -144, -72, -52, [win(-56.5, 4, 0.1, 2.7), dr(-62, 1.4), win(-67.5, 4, 0.1, 2.7)], 0, SW);   // glass front + door
  box(-152, 3.0, -62, 17, 0.3, 21, M(0x1d3557, 0.6), false);                                      // roof
  box(-152, 0, -62, 15.6, 0.04, 19.6, FLOOR, false, false);                                       // showroom floor
  box(-142.2, 0, -62, 3.6, 0.03, 28, 0xcfc8bb, false, false);                                     // forecourt
  board(-143.9, 3.4, -62, 10, 1.6, labelTex([['CAR & MOTO SHOP', 74, 56], ['ហាងលក់ឡាន និងម៉ូតូ', 40, 112]], 768, 160, '#101820', '#ffd43b')).rotation.y = -Math.PI / 2;
  const lamp = new THREE.PointLight(0xfff0d8, 22, 20, 1.6); lamp.position.set(-152, 2.7, -62); scene.add(lamp);
  const showCar = (x, z, h, col, pad = true) => { const m = buildCarModel(col); m.group.position.set(x, pad ? 0.12 : 0, z); m.group.rotation.y = h; for (const o of [-1.4, 0, 1.4]) staticAvoid.push([x + Math.sin(h) * o, z + Math.cos(h) * o, 1.05]); if (pad) box(x, 0, z, 4.9, 0.12, 2.8, M(0xf4f4f4, 0.3), false); blk(x, z, Math.abs(Math.cos(h)) > .5 ? 2.2 : 4.4, Math.abs(Math.cos(h)) > .5 ? 4.4 : 2.2, 0, 1.5); };
  const showBike = (x, z, h, col, model) => { const m = buildBikeModel(col, model); m.group.position.set(x, 0, z); m.group.rotation.y = h; for (const o of [-0.6, 0.6]) staticAvoid.push([x + Math.sin(h) * o, z + Math.cos(h) * o, 0.45]); m.lean.rotation.z = 0.12; blk(x, z, Math.abs(Math.cos(h)) > .5 ? 0.7 : 2.0, Math.abs(Math.cos(h)) > .5 ? 2.0 : 0.7, 0, 1.2); };
  showCar(-156, -56, Math.PI / 2, 0x1d6fb8); showCar(-156, -62, Math.PI / 2, 0xe9c46a); showCar(-156, -68, Math.PI / 2, 0x2a9d8f);   // indoor cars
  showBike(-149, -70, Math.PI / 2, 0xc0392b); showBike(-149, -68.2, Math.PI / 2, 0x2563eb); showBike(-149, -66.4, Math.PI / 2, 0x2f9e44);                         // indoor bikes
  { const m = buildTruckModel(0x0d0d10), tx = -150.3, tz = -62.5; m.group.position.set(tx, 0.12, tz); box(tx, 0, tz, 2.9, 0.12, 6.0, M(0xf4f4f4, 0.3), false);   // Ford Raptor F-150 on a display pad (not owned yet)
    for (const o of [-2.0, 0, 2.0]) staticAvoid.push([tx, tz + o, 1.15]); blk(tx, tz, 2.3, 5.6, 0, 2.2); }
  showBike(-146, -66, Math.PI / 2, 0x15161a, 'dream'); showBike(-146, -68.6, Math.PI / 2, 0x15161a, 'bmw');                                                                                         // Honda Dream 2027 on show
  showCar(-142.2, -50.2, 0, 0xb02a2a, false); showBike(-142.2, -75, 0, 0xf08c00);                                                              // outside on the forecourt
  box(-148, 0, -55.2, 0.6, 1.1, 2.4, 0x6b4f3a); box(-148, 1.1, -55.2, 0.75, 0.05, 2.55, 0xe8e1d4, false);                          // sales desk
  box(-147.9, 1.15, -55.7, 0.3, 0.02, 0.4, 0x222222, false, false);
  board(-159.9, 2.0, -62, 8, 1.0, labelTex([['CARS · MOTORBIKES', 54, 48], ['ឡាន · ម៉ូតូ', 40, 100]], 512, 128, '#101820', '#ffffff')).rotation.y = Math.PI / 2;
  plant(-145.2, -53.2); plant(-145.2, -70.8);
}
box(-12, 0, 78.6, 0.12, 2.4, 0.12, DARK);                                                    // direction sign near the junction
board(-12, 2.4, 78.6, 3.8, 1.0, labelTex([['▲ 8 BALL POOL', 46, 40], ['🎱 ប៊ីយ៉ា · 170 m', 32, 88]], 512, 128, '#111827', '#ffd43b')).rotation.y = -Math.PI / 2;

// ---- the hall: x -192..-176, z 76..92, door in the east wall facing the road ----
const PWM = M(0x24303f, 0.85);
wall('x', 76, -192, -176, [win(-184, 6, 0.9, 2.3)], 0, PWM);
wall('x', 92, -192, -176, [win(-184, 6, 0.9, 2.3)], 0, PWM);
wall('z', -192, 76, 92, [], 0, PWM);
wall('z', -176, 76, 92, [win(79.5, 3, 0.4, 2.4), dr(84, 1.4), win(88.5, 3, 0.4, 2.4)], 0, PWM);   // interactive front door
box(-184, 3.0, 84, 17, 0.3, 17, M(0x1b4332, 0.7), false);                                         // roof
box(-184, 0, 84, 15.6, 0.04, 15.6, repMat(woodTex, 8, 8, 0.45), false, false);                    // floor
board(-175.9, 3.3, 84, 10, 1.6, labelTex([['8 BALL POOL', 92, 56], ['ហាងប៊ីយ៉ា · POOL HALL', 40, 112]], 768, 160, '#0b0b10', '#39ff88')).rotation.y = -Math.PI / 2;   // roof sign facing the road
for (const [z, n] of [[77.5, 8], [90.5, 9]]) {                                                    // giant balls on the roof
  const b = new THREE.Mesh(ballGeoBig, ballMats[n]); b.scale.setScalar(26); b.position.set(-177.2, 4.15, z); b.castShadow = true; scene.add(b);
}
plant(-174.5, 81.8); plant(-174.5, 86.2);
board(-191.8, 1.9, 84, 6, 0.9, labelTex([['8 BALL POOL', 70, 64]], 512, 128, '#0b0b10', '#39ff88')).rotation.y = -Math.PI / 2;      // neon sign inside (west wall)

// bar: counter, stools, shelf with bottles, menu
box(-181, 0, 77.4, 6, 1.05, 0.8, 0x3a2416); box(-181, 1.05, 77.4, 6.2, 0.06, 0.95, 0xe8e1d4, false);
for (let x = -183.5; x <= -178.9; x += 1.5) { box(x, 0, 78.7, 0.4, 0.62, 0.4, 0x1f2937); box(x, 0.62, 78.7, 0.46, 0.08, 0.46, 0xb91c1c, false); }
box(-181, 1.6, 76.25, 6, 0.05, 0.3, WOOD, false);
for (let i = 0; i < 12; i++) { const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.3, 8), M([0x2d6a4f, 0x9d4edd, 0xe9c46a, 0x4cc9f0][i % 4], 0.3)); bt.position.set(-183.6 + i * 0.5, 1.78, 76.3); scene.add(bt); }
board(-181, 2.2, 76.2, 3.6, 0.8, labelTex([['BAR · DRINKS', 44, 36], ['កាហ្វេ · តែ · ភេសជ្ជៈ', 30, 84]], 512, 128, '#1f2a24', '#f2f2f2')).rotation.y = Math.PI;

// cue racks on the west wall, dartboard on the south wall
for (const z of [78.5, 89.5]) {
  box(-191.8, 0.7, z, 0.06, 1.3, 2.4, WOOD, false);
  for (let k = 0; k < 5; k++) { const q = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 1.45, 6), M(0xd9b382, 0.4)); q.position.set(-191.7, 1.5, z - 0.9 + k * 0.45); q.rotation.z = 0.03; scene.add(q); }
}
{
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  [['#111', 128], ['#e8dfc6', 108], ['#c0392b', 80], ['#e8dfc6', 62], ['#1e8449', 36], ['#c0392b', 14]].forEach(([col, r]) => { x.fillStyle = col; x.beginPath(); x.arc(128, 128, r, 0, 7); x.fill(); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const dart = new THREE.Mesh(new THREE.CircleGeometry(0.32, 28), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }));
  dart.position.set(-180, 1.7, 91.88); dart.rotation.y = Math.PI; scene.add(dart);
}

// pool tables
function poolTable(cx, cz, mode) {
  box(cx, 0, cz, 2.1, 0.7, 0.9, RAILM, false);                                       // cabinet
  box(cx, 0.7, cz, 2.3, 0.06, 1.1, FELT, false, false);                              // felt (top at y .76)
  for (const s of [-1, 1]) {
    box(cx, 0.7, cz + s * 0.65, 2.7, 0.12, 0.2, RAILM, false);                       // long rails
    box(cx + s * 1.25, 0.7, cz, 0.2, 0.12, 1.1, RAILM, false);                       // short rails
    box(cx, 0.76, cz + s * 0.57, 2.3, 0.05, 0.06, FELTD, false, false);              // cushions
    box(cx + s * 1.17, 0.76, cz, 0.06, 0.05, 1.1, FELTD, false, false);
  }
  [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6], [0, -0.65], [0, 0.65]].forEach(([px, pz]) => {   // pockets
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.004, 12), POCK); p.position.set(cx + px, 0.826, cz + pz); scene.add(p);
  });
  const T = { cx, cz, balls: [], spots: [{ x: cx + 0.4, z: cz - 1.1, face: 0, taken: false }, { x: cx - 0.4, z: cz + 1.1, face: Math.PI, taken: false }], bots: [], shooter: null, last: null, moving: false };
  const put = (n, x, z) => {
    const b = new THREE.Mesh(ballGeo, ballMats[n]); b.position.set(x, 0.79, z); b.castShadow = true;
    b.rotation.set(0, Math.random() * 6.28, Math.PI / 2 + (Math.random() - 0.5) * 0.5); scene.add(b);   // a number faces up
    T.balls.push({ n, m: b, x: x - cx, z: z - cz, vx: 0, vz: 0, alive: true });
  };
  if (mode === 'rack') {
    put(0, cx - 0.55, cz);
    [[1], [2, 9], [3, 8, 10], [11, 4, 12, 5], [6, 13, 14, 7, 15]].forEach((row, r) => row.forEach((n, i) => put(n, cx + 0.55 + r * 0.054, cz + (i - r / 2) * 0.061)));
  } else {                                                                            // a game in progress: scattered balls
    const pts = [];
    for (const n of [0, 1, 3, 5, 8, 9, 11, 13, 14]) {
      for (let tries = 0; tries < 30; tries++) {
        const x = (Math.random() - 0.5) * 1.9, z = (Math.random() - 0.5) * 0.8;
        if (pts.every(p => Math.hypot(p[0] - x, p[1] - z) > 0.08)) { pts.push([x, z]); put(n, cx + x, cz + z); break; }
      }
    }
    const q = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 1.45, 8), M(0xd9b382, 0.4)); q.rotation.z = Math.PI / 2; q.position.set(cx + 0.2, 0.845, cz + 0.68); scene.add(q);   // a cue on the rail
  }
  box(cx + 0.7, 0.82, cz - 0.68, 0.06, 0.03, 0.06, 0x2b6cb0, false, false);        // chalk
  blk(cx, cz, 2.7, 1.5, 0, 0.84);
  box(cx, 2.1, cz, 2.0, 0.1, 0.4, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);   // hanging lamp
  box(cx - 0.8, 2.2, cz, 0.02, 0.8, 0.02, DARK, false, false); box(cx + 0.8, 2.2, cz, 0.02, 0.8, 0.02, DARK, false, false);
  T.rack = () => {
    const place = (n, x, z) => { const b = T.balls.find(o => o.n === n) || (put(n, cx + x, cz + z), T.balls[T.balls.length - 1]); Object.assign(b, { x, z, vx: 0, vz: 0, alive: true }); b.m.visible = true; };
    place(0, -0.55, 0);
    [[1], [2, 9], [3, 8, 10], [11, 4, 12, 5], [6, 13, 14, 7, 15]].forEach((row, r) => row.forEach((n, i) => place(n, 0.55 + r * 0.054, (i - r / 2) * 0.061)));
  };
  const HX = 1.6, HZ = 0.95;                                                          // walkway ring around the table
  T.plan = () => {                                                                    // choose a shot + the spot to stand behind the cue ball
    const cue = T.balls.find(b => b.n === 0); if (!cue.alive) return null;
    const objs = T.balls.filter(b => b.n && b.alive); if (objs.length <= 3) { T.rack(); return null; }
    const o = pick(objs); const dx = o.x - cue.x, dz = o.z - cue.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const k = Math.min(Math.abs(ux) > 1e-3 ? (HX + Math.sign(-ux) * cue.x) / Math.abs(ux) : 1e9, Math.abs(uz) > 1e-3 ? (HZ + Math.sign(-uz) * cue.z) / Math.abs(uz) : 1e9);
    const sx = cue.x - ux * k, sz = cue.z - uz * k;                                  // on the ring, directly behind the cue ball
    T.shot = { a: Math.atan2(dz, dx) + (Math.random() - 0.5) * 0.2, sp: 1.6 + Math.random() * 2.2, sx, sz, face: Math.atan2(ux, uz) };
    return T.shot;
  };
  T.ringPath = (fx, fz, tx, tz) => {                                                  // walk around the table edge, never across it
    const edge = (x, z) => { const px = Math.max(-HX, Math.min(HX, x)), pz = Math.max(-HZ, Math.min(HZ, z)); let q = [px, pz];
      if (Math.abs(px) < HX && Math.abs(pz) < HZ) { const dxs = [HX - px, px + HX, HZ - pz, pz + HZ], m = dxs.indexOf(Math.min(...dxs)); q = m === 0 ? [HX, pz] : m === 1 ? [-HX, pz] : m === 2 ? [px, HZ] : [px, -HZ]; }
      const e = Math.abs(q[1] + HZ) < 1e-6 ? 0 : Math.abs(q[0] - HX) < 1e-6 ? 1 : Math.abs(q[1] - HZ) < 1e-6 ? 2 : 3; return { q, e }; };
    const A = edge(fx, fz), B = edge(tx, tz), C = [[HX, -HZ], [HX, HZ], [-HX, HZ], [-HX, -HZ]], out = [A.q];
    if (A.e !== B.e) { const fwd = (B.e - A.e + 4) % 4; if (fwd <= 2) for (let e = A.e; e !== B.e; e = (e + 1) % 4) out.push(C[e]); else for (let e = A.e; e !== B.e; e = (e + 3) % 4) out.push(C[(e + 3) % 4]); }
    out.push(B.q); return out;
  };
  T.shoot = () => {                                                                   // hit the cue ball along the planned line
    const cue = T.balls.find(b => b.n === 0), sh = T.shot; if (!cue.alive || !sh) return;
    cue.vx = Math.cos(sh.a) * sh.sp; cue.vz = Math.sin(sh.a) * sh.sp; T.moving = true;
  };
  T.step = dt => {
    if (!T.moving) return;
    const R = 0.028, n = Math.ceil(dt / 0.008), h = dt / n; let any = false;
    for (let k = 0; k < n; k++) {
      const al = T.balls.filter(b => b.alive);
      for (const b of al) {
        if (Math.abs(b.vx) + Math.abs(b.vz) < 0.02) { b.vx = b.vz = 0; continue; }
        any = true; const f = Math.exp(-1.1 * h); b.vx *= f; b.vz *= f;
        const px = b.x, pz = b.z; b.x += b.vx * h; b.z += b.vz * h;
        for (const [qx, qz] of [[-1.2, -0.6], [1.2, -0.6], [-1.2, 0.6], [1.2, 0.6], [0, -0.65], [0, 0.65]]) {
          if (Math.hypot(b.x - qx, b.z - qz) < 0.15) { b.alive = false; b.m.visible = false; b.vx = b.vz = 0; break; }
        }
        if (!b.alive) { if (b.n === 0) setTimeout(() => { b.x = -0.55; b.z = 0; b.alive = true; b.m.visible = true; }, 900); continue; }
        if (Math.abs(b.x) > 1.12) { b.x = Math.sign(b.x) * 1.12; b.vx *= -0.8; }
        if (Math.abs(b.z) > 0.52) { b.z = Math.sign(b.z) * 0.52; b.vz *= -0.8; }
        const dist = Math.hypot(b.x - px, b.z - pz);
        if (dist > 0) { b.m.rotateOnWorldAxis(new THREE.Vector3((b.z - pz), 0, -(b.x - px)).normalize(), dist / R); }
      }
      for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) {
        const a = al[i], b = al[j]; if (!a.alive || !b.alive) continue;
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d < 2 * R && d > 1e-5) {
          const nx = dx / d, nz = dz / d, rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz, ov = (2 * R - d) / 2;
          a.x -= nx * ov; a.z -= nz * ov; b.x += nx * ov; b.z += nz * ov;
          if (rel > 0) { a.vx -= rel * nx; a.vz -= rel * nz; b.vx += rel * nx; b.vz += rel * nz; }
        }
      }
    }
    T.balls.forEach(b => b.m.position.set(cx + b.x, 0.79, cz + b.z));
    if (!any) T.moving = false;
  };
  POOLS.push(T); return T;
}
const POOLS = [];
poolTable(-187.5, 80, 'rack'); poolTable(-187.5, 84, 'scatter'); poolTable(-187.5, 88, 'rack');
[[-180, 88.4], [-178, 88.4]].forEach(([x, z]) => { table(x, z, 0.9, 0.9); chair(x, z - 0.8, -1); chair(x, z + 0.8, 1); });   // lounge tables by the window

const cloudM = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
for (let i = 0; i < 8; i++) { const c = new THREE.Mesh(new THREE.SphereGeometry(8, 8, 6), cloudM); c.scale.set(2.2, .5, 1.2); c.position.set(-90 + i * 26, 60 + (i % 3) * 8, -70 + (i % 4) * 18); scene.add(c); }

/* ================= PLAYER / PHYSICS ================= */
const P = { x: 3, z: 14, y: 0, vy: 0, on: true }, R = 0.35, EYE = 1.65;
let eyeY = EYE, vx = 0, vz = 0, bob = 0;
camera.rotation.y = 0;

function surfaceH(x, z, fy) {
  const t = fy + 0.55; let h = poolH(x, z);
  if (FL <= t && slabs.some(([a, b, c, d]) => x >= a && x <= b && z >= c && z <= d)) h = FL;
  if (x >= 7.9 && x <= 9.7 && z > 2.2 && z < 6.7) { const s = (Math.min(14, Math.floor((6.7 - z) / 0.3)) + 1) * STEP; if (s <= t) h = Math.max(h, s); }
  return h;
}
function resolve() {
  for (let k = 0; k < 3; k++) for (const c of cols) {
    if (!c.on || P.y + 0.55 >= c.y1 || P.y + 1.7 <= c.y0) continue;
    const nx = Math.max(c.x0, Math.min(P.x, c.x1)), nz = Math.max(c.z0, Math.min(P.z, c.z1));
    const dx = P.x - nx, dz = P.z - nz, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) continue;
    if (d2 > 1e-6) { const d = Math.sqrt(d2), p = R - d; P.x += dx / d * p; P.z += dz / d * p; }
    else { const l = P.x - c.x0, r = c.x1 - P.x, t = P.z - c.z0, b = c.z1 - P.z, m = Math.min(l, r, t, b);
      if (m === l) P.x = c.x0 - R; else if (m === r) P.x = c.x1 + R; else if (m === t) P.z = c.z0 - R; else P.z = c.z1 + R; }
  }
}

/* ================= AI NPC ================= */
/* ================= SEATS & BEDS ================= */
const spots = []; // shared by the player and the AI characters
const sitSpot = (x, z, by, yaw, ex, ez, node) => spots.push({ type: 'sit', px: x, pz: z, x, z, y: by + .45, by, eye: .72, yaw, ex, ez, r: 1.5, node, taken: null });
const bedSpot = (cx, cz, by, hd, node) => spots.push({ type: 'sleep', px: cx, pz: cz, x: cx + hd * .65, z: cz, y: by + .65, by, eye: .28, yaw: hd * Math.PI / 2, hd, ex: cx - hd * 1.7, ez: cz, r: 2.1, node, taken: null });
[-7, -6, -5].forEach(x => sitSpot(x, 5.1, 0, 0, x, 4.0, 'SOFA'));          // living-room sofa
sitSpot(-4.2, -3.3, 0, 0, -4.2, -2.4, 'DINA'); sitSpot(-2.8, -3.3, 0, 0, -2.8, -2.4, 'DINB'); // dining chairs
sitSpot(-4.2, -5.1, 0, Math.PI, -4.2, -6.0, null); sitSpot(-2.8, -5.1, 0, Math.PI, -2.8, -6.0, null);
sitSpot(-2.5, -5.5, U, 0, -2.5, -4.6, 'DESKA');                              // desk chair (upstairs)
const deskSpot = spots[spots.length - 1]; deskSpot.pc = true;                  // sitting here = working on the computer
/* ---- computer on the upstairs desk (desk top y = U + .75, chair side = +z) ---- */
const pcCv = document.createElement('canvas'); pcCv.width = 256; pcCv.height = 160;
const pcTex = new THREE.CanvasTexture(pcCv); pcTex.colorSpace = THREE.SRGBColorSpace;
function drawPC(on, t) {
  const c = pcCv.getContext('2d'), w = 256, h = 160;
  const gr = c.createLinearGradient(0, 0, w, h); gr.addColorStop(0, on ? '#0f2a52' : '#16324f'); gr.addColorStop(1, on ? '#1b6aa5' : '#24527a'); c.fillStyle = gr; c.fillRect(0, 0, w, h);
  c.fillStyle = '#10151c'; c.fillRect(0, h - 14, w, 14); c.fillStyle = '#3ddc84'; c.fillRect(4, h - 11, 18, 8);               // taskbar
  if (on) {                                                                                                                  // an open window with scrolling code lines
    c.fillStyle = '#f4f6f8'; c.fillRect(24, 14, 208, 118); c.fillStyle = '#2d3b4e'; c.fillRect(24, 14, 208, 14);
    c.fillStyle = '#ff5f57'; c.beginPath(); c.arc(32, 21, 3, 0, 7); c.fill();
    const off = Math.floor(t * 3) % 6;
    for (let i = 0; i < 8; i++) { const ln = 40 + ((i + off) * 37) % 120; c.fillStyle = ['#2563eb', '#16a34a', '#475569'][(i + off) % 3]; c.fillRect(34 + (i % 3) * 8, 36 + i * 11, ln, 5); }
    if (Math.floor(t * 2) % 2) { c.fillStyle = '#111'; c.fillRect(34 + 40, 36 + 7 * 11, 3, 8); }
  } else { c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(24, 22, 60, 50); c.fillRect(100, 22, 60, 50); c.fillStyle = '#fff'; c.font = '14px sans-serif'; c.fillText('Home', 30, 90); }
  pcTex.needsUpdate = true;
}
drawPC(false, 0);
box(-2.5, U + 0.75, -6.58, 0.24, 0.02, 0.18, DARK, false, false);                                           // monitor base
box(-2.5, U + 0.77, -6.6, 0.05, 0.14, 0.05, DARK, false, false);                                            // neck
box(-2.5, U + 0.9, -6.62, 0.6, 0.36, 0.04, [DARK, DARK, DARK, DARK, new THREE.MeshBasicMaterial({ map: pcTex }), DARK], false, false);   // screen (faces +z)
box(-2.5, U + 0.75, -6.3, 0.42, 0.02, 0.14, 0x20242b, false, false);                                         // keyboard
box(-2.5, U + 0.77, -6.3, 0.38, 0.005, 0.1, 0x4b5563, false, false);
box(-2.08, U + 0.75, -6.3, 0.06, 0.025, 0.09, 0x20242b, false, false);                                       // mouse
box(-3.12, U + 0.75, -6.5, 0.2, 0.42, 0.38, 0x15171c, false);                                                // tower
box(-3.019, U + 1.05, -6.4, 0.01, 0.02, 0.02, new THREE.MeshBasicMaterial({ color: 0x39ff88 }), false, false);
let pcT = 0, pcOn = false;
function pcStep(dt) {
  const on = seat === deskSpot || !!deskSpot.taken; pcT += dt;
  if (on !== pcOn || (on && Math.floor(pcT * 3) !== Math.floor((pcT - dt) * 3))) { pcOn = on; drawPC(on, pcT); }
}
bedSpot(3.3, -3.5, 0, 1, 'GBED'); bedSpot(3.3, -3.5, U, 1, 'B3'); bedSpot(-8.7, 2.5, U, -1, 'MB'); bedSpot(-7.8, -3.5, U, -1, 'B2');

let seat = null;
const nearSpot = () => {
  let best = null, bd = 1e9;
  for (const s of spots) { if (s.taken || Math.abs(P.y - s.by) > (s.vy || .8)) continue; const d = Math.hypot(P.x - s.px, P.z - s.pz); if (d < s.r && d < bd) { best = s; bd = d; } }
  return best;
};
function sitDown(s) {
  seat = s; s.taken = 'player'; vx = vz = 0; P.vy = 0;
  camera.rotation.set(s.type === 'sleep' ? 1.0 : 0, s.yaw, 0);
  $('sleepFade').classList.toggle('show', s.type === 'sleep');
  if (s.type === 'sit') startEating(s);                              // food on the table? start eating
  if (s.type === 'gym') toast(({ run: '🏃 កំពុងរត់លើម៉ាស៊ីន', bike: '🚴 កំពុងជិះកង់ហាត់', curl: '💪 លើកដុំដែក', press: '🏋️ លើកបារដែក', punch: '🥊 វាយបាវខ្សាច់', pull: '🧗 ទាញខ្លួនលើរបារ', teach: '👩‍🏫 កំពុងបង្រៀន ២ នាទី ទទួលបាន $20',pushup: '💪 Push-up លើកម្រាល', situp: '🔥 Sit-up លើកម្រាល', squat: '🦵 Squat លើកម្រាល' })[s.gk] + ' — រុញ joystick ឬលោត ដើម្បីឈប់');
}
function standUp() {
  const s = seat; seat = null; s.taken = null;
  const gy = (s.swing || s.wheel) ? 0 : s.by;   // a swing's seat is off the ground: stand on the grass in front of it
  Object.assign(P, { x: s.ex, z: s.ez, y: gy, vy: 0, on: true }); eyeY = gy + EYE; vx = vz = 0;
  camera.rotation.x = 0; camera.position.set(P.x, eyeY, P.z); $('sleepFade').classList.remove('show');
}
let riding = null;   // passenger on a vehicle another player drives: { v, h }
const rideSeatFor = v => { const sn = Math.sin(v.h), cs = Math.cos(v.h), sz = (v.seatZ ?? 0.3) + 0.5; return { type: 'sit', bike: true, x: v.x - sn * sz, z: v.z - cs * sz, by: v.seatBy ?? 0.28, yaw: v.h - Math.PI, dream: !!v.dream, sport: !!v.sport }; };
const nearRide = () => { if (driving || seat || riding || hug || Math.abs(P.y) > 1) return null; for (const v of [...fleet, ...ghosts.values()]) if (v.remoteDrv && !v.rider && Math.hypot(P.x - v.x, P.z - v.z) < v.near) return v; return null; };
function startRide(v) { riding = { v, h: v.h }; v.rider = 'me'; vx = vz = 0; P.vy = 0; camera.rotation.set(0, v.h + Math.PI, 0); toast('🚗 អ្នកជិះជាមួយ — ចុចប៊ូតុងដើម្បីចុះ'); }
function exitRide() {
  const v = riding.v; if (v.rider === 'me') v.rider = null; riding = null;
  Object.assign(P, { x: v.x - Math.cos(v.h) * (v.bike ? 1.2 : 2.1), z: v.z + Math.sin(v.h) * (v.bike ? 1.2 : 2.1), y: 0, vy: 0, on: true });
  eyeY = EYE; vx = vz = 0; camera.rotation.x = 0; camera.position.set(P.x, eyeY, P.z);
}
function rideStep() {
  const v = riding.v; if (!v.remoteDrv) { exitRide(); return; }   // the driver got out
  camera.rotation.y += v.h - riding.h; riding.h = v.h; jumpReq = false; vx = vz = 0; P.y = 0; P.vy = 0;
  const sn = Math.sin(v.h), cs = Math.cos(v.h), tps = camMode === 'tps';
  if (v.bike) { const s = rideSeatFor(v); P.x = s.x; P.z = s.z; camera.position.set(s.x - (tps ? 0 : sn * 0.3), 1.5 + (v.seatBy ? v.seatBy - 0.28 : 0) - (v.sport ? 0.15 : 0), s.z - (tps ? 0 : cs * 0.3)); }
  else { P.x = v.x - cs * 0.4 + sn * 0.1; P.z = v.z + sn * 0.4 + cs * 0.1; camera.position.set(P.x, tps ? 1.6 + (v.eyeH ? 0.6 : 0) : (v.eyeH || 1.15), P.z); }
}
const toggleSeat = () => { if (hug) return; if (riding) exitRide(); else if (driving) exitCar(); else if (!nearVeh() && nearRide()) startRide(nearRide()); else if (seat) { if (seat.gk === 'teach' || canStand(seat)) standUp(); else wheelHint(); } else if (nearVeh()) enterCar(nearVeh()); else { const s = nearSpot(); if (s) sitDown(s); } };
const canStand = s => s.gk === 'teach' ? false : (!s.wheel || s.by < 1.5);   // a teacher keeps teaching until the Use button is pressed (joystick does not stop the lesson)   // ferris wheel: only get off when the cabin is near the ground
let teachHintT = 0; const teachHint = () => { const n = performance.now(); if (n - teachHintT > 2500) { teachHintT = n; toast('👩‍🏫 កំពុងបង្រៀន — ចុចប៊ូតុង បញ្ឈប់បង្រៀន ដើម្បីឈប់ (គ្មានប្រាក់)'); } };
let wheelHintT = 0; const wheelHint = () => { const n = performance.now(); if (n - wheelHintT > 2500) { wheelHintT = n; toast('🎡 រង់ចាំកាប៊ីនចុះមកជិតដី សឹមចុះបាន'); } };
function seatStep(dt) {
  if (keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD || jumpReq || Math.hypot(joy.x, joy.y) > .5) { jumpReq = false; if (canStand(seat)) { standUp(); return; } if (seat.gk === 'teach') teachHint(); else wheelHint(); }
  P.x = seat.x; P.z = seat.z; P.y = seat.by;
  eyeY += (seat.y + seat.eye - eyeY) * (1 - Math.exp(-dt * 6));
  camera.position.set(P.x, eyeY + (seat.type === 'sleep' ? Math.sin(performance.now() / 1500) * .012 : 0), P.z);
}

const avoidList = () => { const l = staticAvoid.slice(); for (const v of fleet) for (const [x, z] of carCircles(v)) l.push([x, z, v.r]); return l; };
const common = { THREE, scene, doors, cols, player: P, FL, STEP, spots, avoid: avoidList };
/* ---- 3D bodies for the two main characters (Mixamo-rigged .glb in /models). Guests and bots keep the built-in bodies.
   If a model can't be loaded, that character simply keeps the built-in body. ---- */
const MODELS = { dog: null, girl7: null, boy6: null, girl6: null, boy5: null, girl5: null, boy4: null, girl4: null, boy3: null, girl3: null, girl2: null, boy2: null, girl: null, boy: null, baby: null, babyCry: null };
{
  const playB = document.getElementById('play');
  const loader = new GLTFLoader(), load = u => new Promise((ok, no) => loader.load(u, ok, undefined, no));
  const [a, b, c, d, e2, f2, h3, i3, dg, h4, i4, h5, i5, h6, i6, h7] = await Promise.allSettled([load('models/ny_ny.glb'), load('models/g1_g1.glb'), load('models/baby.glb'), load('models/baby_cry.glb'), load('models/ny_ny2.glb'), load('models/g1_g1_2.glb'), load('models/ny_ny3.glb'), load('models/g1_g1_3.glb'), load('models/dog.glb'), load('models/ny_ny4.glb'), load('models/g1_g1_4.glb'), load('models/ny_ny5.glb'), load('models/g1_g1_5.glb'), load('models/ny_ny6.glb'), load('models/g1_g1_6.glb'), load('models/ny_ny7.glb')]);
  if (a.status === 'fulfilled') MODELS.girl = { scene: a.value.scene, height: 1.66 }; else console.warn('Ny Ny model not loaded:', a.reason);
  if (b.status === 'fulfilled') MODELS.boy = { scene: b.value.scene, height: 1.78 }; else console.warn('G1 G1 model not loaded:', b.reason);
  if (c.status === 'fulfilled') MODELS.baby = { scene: c.value.scene }; else console.warn('Baby model not loaded:', c.reason);
  if (d.status === 'fulfilled') MODELS.babyCry = { scene: d.value.scene }; else console.warn('Crying baby model not loaded:', d.reason);
  if (e2.status === 'fulfilled') MODELS.girl2 = { scene: e2.value.scene, height: 1.66 }; else console.warn('Ny Ny outfit 2 not loaded:', e2.reason);
  if (h3.status === 'fulfilled') MODELS.girl3 = { scene: h3.value.scene, height: 1.66 }; else console.warn('Ny Ny outfit 3 not loaded:', h3.reason);
  if (i3.status === 'fulfilled') MODELS.boy3 = { scene: i3.value.scene, height: 1.78 }; else console.warn('G1 G1 outfit 3 not loaded:', i3.reason);
  if (h4.status === 'fulfilled') MODELS.girl4 = { scene: h4.value.scene, height: 1.66 }; else console.warn('Ny Ny outfit 4 not loaded:', h4.reason);
  if (h5.status === 'fulfilled') MODELS.girl5 = { scene: h5.value.scene, height: 1.66 }; else console.warn('Ny Ny outfit 5 not loaded:', h5.reason);
  if (i5.status === 'fulfilled') MODELS.boy5 = { scene: i5.value.scene, height: 1.78 }; else console.warn('G1 G1 outfit 5 not loaded:', i5.reason);
  if (h6.status === 'fulfilled') MODELS.girl6 = { scene: h6.value.scene, height: 1.66 }; else console.warn('Ny Ny outfit 6 not loaded:', h6.reason);
  if (i6.status === 'fulfilled') MODELS.boy6 = { scene: i6.value.scene, height: 1.78 }; else console.warn('G1 G1 outfit 6 not loaded:', i6.reason);
  if (h7.status === 'fulfilled') MODELS.girl7 = { scene: h7.value.scene, height: 1.66 }; else console.warn('Ny Ny outfit 7 not loaded:', h7.reason);
  if (i4.status === 'fulfilled') MODELS.boy4 = { scene: i4.value.scene, height: 1.78 }; else console.warn('G1 G1 outfit 4 not loaded:', i4.reason);
  if (dg.status === 'fulfilled') MODELS.dog = { scene: dg.value.scene }; else console.warn('3D dog not loaded:', dg.reason);
  if (f2.status === 'fulfilled') MODELS.boy2 = { scene: f2.value.scene, height: 1.78 }; else console.warn('G1 G1 outfit 2 not loaded:', f2.reason);
  if (playB) { playB.disabled = false; playB.textContent = 'Start Game'; }
}
function attachDogModel(d) {   // the real rigged dog replaces the box-built one (that one stays as an invisible puppet: dogStep keeps animating it and the rig reads the numbers)
  if (!MODELS.dog) return;
  try {
    const S = 1.2, wrap = new THREE.Group(), model = SkeletonUtils.clone(MODELS.dog.scene);
    wrap.scale.setScalar(S); wrap.rotation.y = Math.PI / 2; wrap.position.set(0, 0, 0);   // the model faces -x and is centred on its origin: turn it to +z
    model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; if (o.material) { o.material.roughness = Math.max(o.material.roughness ?? 0.9, 0.9); o.material.metalness = 0; if (o.material.map) o.material.map.anisotropy = 4; } } });
    wrap.add(model); d.g.add(wrap);
    d.rig = createDogRig(THREE, model, { scale: S });
    d.body.visible = false; d.legs.forEach(l => { l.visible = false; });
  } catch (e) { console.warn('3D dog not usable, keeping the built-in one', e); d.rig = null; }
}
attachDogModel(dog);
const girl = createCharacter({ ...common, kind: 'girl', name: 'Ny Ny', start: 'HC', glb: MODELS.girl && { ...MODELS.girl, scene: SkeletonUtils.clone(MODELS.girl.scene) } });
const boy = createCharacter({ ...common, kind: 'boy', name: 'G1 G1', start: 'OUT2', glb: MODELS.boy && { ...MODELS.boy, scene: SkeletonUtils.clone(MODELS.boy.scene) } });
const AI_COMPANION = false;   // the second character no longer exists as an AI helper: the player picks Ny Ny or G1 G1 in the menu
let me = boy, other = girl;   // "me" = character the human controls, "other" = AI
boy.control();
const switchLabel = () => { $('switchBtn').textContent = `🔁 Switch → ${other.name}`; };
switchLabel();
function switchChar() {
  if (typeof closePhone === 'function') closePhone();
  hug = null; if (aiMeal) finishAIMeal(false);
  if (driving) exitCar();
  if (seat) standUp();
  const workHere = shop.open && canShop();   // shop is open and we stand at the sales spot
  const s = other.getPose();                                   // where the AI character stands now
  me.release(P.x, P.z, P.y, camera.rotation.y + Math.PI);      // my old character becomes AI right here
  other.control();                                             // I take over the other one
  Object.assign(P, { x: s.x, z: s.z, y: s.y, vy: 0, on: true });
  camera.rotation.set(0, s.ang + Math.PI, 0); eyeY = s.y + EYE; vx = vz = 0;
  camera.position.set(P.x, eyeY, P.z); eyePos.copy(camera.position);
  [me, other] = [other, me]; switchLabel(); refreshHeld();   // the carried bowl goes with you
  if (shop.barista === me) shop.barista = null;                                    // we took control of the barista again
  if (workHere) { other.work(); shop.barista = other; toast(other.name + ' ឈរលក់ហាង ☕'); }   // the character we left keeps selling
}

/* ---- Drivable car ---- */
function buildCarModel(bodyCol = 0xb02a2a) {
  const group = new THREE.Group(); scene.add(group);
  const add = (w, h, d, m, x, y, z, cast = true) => { const o = new THREE.Mesh(G, mt(m)); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; group.add(o); return o; };
  const bodyMat = M(bodyCol, 0.35, 0.4);
  add(2, 0.6, 4.2, bodyMat, 0, 0.65, 0);
  add(1.7, 0.75, 2.2, new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.85 }), 0, 1.325, -0.2);
  add(1.5, 0.12, 0.5, DARK, 0, 0.98, 0.75, false);                       // dashboard
  add(0.5, 0.5, 0.5, 0x2a2a2a, 0.4, 0.7, -0.35, false); add(0.5, 0.5, 0.5, 0x2a2a2a, -0.4, 0.7, -0.35, false); // seats
  add(2.05, 0.2, 0.15, DARK, 0, 0.45, 2.12); add(2.05, 0.2, 0.15, DARK, 0, 0.45, -2.12);
  for (const sx of [-1, 1]) {
    add(0.4, 0.16, 0.08, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), sx * 0.7, 0.78, 2.12, false);
    add(0.4, 0.16, 0.08, new THREE.MeshBasicMaterial({ color: 0xff2a2a }), sx * 0.7, 0.78, -2.12, false);
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20), DARK); wheel.position.set(0.4, 1.08, 0.45); wheel.rotation.x = -1.0; group.add(wheel);
  const wheels = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(sx * 1.0, 0.35, sz * 1.4); pivot.add(spin); group.add(pivot);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 14), DARK); w.rotation.z = Math.PI / 2; w.castShadow = true; spin.add(w);
    wheels.push({ pivot, spin, front: sz > 0 });
  }
  return { group, wheels, wheel, bodyMat };
}
const CAR_CFG = { cap: 900, burn: 1 / 6500, offs: [-1.4, 0, 1.4], r: 1.05, maxF: 15, maxB: 24, acc: 8, accB: 12, wb: 2.6, maxS: 0.5, wr: 0.35, near: 3.4, ph: 1.0 };
let _plateMat = null, _motoPlateMat = null;
function buildTruckModel(bodyCol = 0x0d0d10, plate = false) {      // the real 3D Raptor (body + 4 spinning / steering wheels); falls back to the box-built one
  if (!TRUCK) return buildTruckBasic(bodyCol, plate);
  const S = 6.02, group = new THREE.Group(); scene.add(group);
  const body = TRUCK.body.clone(true); body.scale.setScalar(S); body.position.set(0, 0.111, -0.129); group.add(body);   // wheelbase centred on the group; lifted so the tyres touch the ground
  body.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const wheels = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group(), holder = new THREE.Group(), inner = TRUCK.wheel.clone(true);
    pivot.position.set(sx * 1.108, 0.46, sz * 1.851); holder.scale.setScalar(0.939); holder.rotation.y = sx * Math.PI / 2;   // the model's axle points along z -> turn it to x, rim facing outwards
    inner.position.y = -0.49; inner.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
    holder.add(inner); spin.add(holder); pivot.add(spin); group.add(pivot);
    wheels.push({ pivot, spin, front: sz > 0 });
  }
  if (plate) {                                                                  // Cambodian licence plate on the rear bumper (only on a truck we bought)
    if (!_plateMat) { const t = new THREE.TextureLoader().load(plateImg); t.colorSpace = THREE.SRGBColorSpace; _plateMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }); }
    const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.27), _plateMat); pr.position.set(0, 0.74, -3.095); pr.rotation.y = Math.PI; group.add(pr);
  }
  return { group, wheels, wheel: new THREE.Object3D(), bodyMat: TRUCK.bodyMat };
}
function buildTruckBasic(bodyCol = 0x0d0d10, plate = false) {      // Ford F-150 Raptor style pickup: lifted, big off-road tyres, black grille with amber lights, flared arches, open bed
  const group = new THREE.Group(); scene.add(group);
  const add = (w, h, d, m, x, y, z, cast = true) => { const o = new THREE.Mesh(G, mt(m)); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; group.add(o); return o; };
  const bodyMat = M(bodyCol, 0.25, 0.55), GL = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.85 });
  const AMB = new THREE.MeshBasicMaterial({ color: 0xffa31a }), BLK = M(0x0a0a0c, 0.6, 0.2);
  add(2.1, 0.55, 5.5, bodyMat, 0, 0.95, 0);                                    // lower body
  add(2.05, 0.3, 1.8, bodyMat, 0, 1.38, 1.88);                                 // hood
  add(2.1, 0.42, 1.8, bodyMat, 0, 1.46, 0.1);                                  // cab (lower)
  add(2.04, 0.5, 1.6, GL, 0, 1.9, 0.1, false);                                 // cab windows
  add(1.96, 0.08, 1.7, bodyMat, 0, 2.19, 0.1);                                 // roof
  add(2.0, 0.06, 1.95, DARK, 0, 1.26, -1.78, false);                           // bed floor
  for (const sx of [-1, 1]) add(0.12, 0.5, 1.95, bodyMat, sx * 0.99, 1.5, -1.78);   // bed sides
  add(2.1, 0.5, 0.1, bodyMat, 0, 1.5, -2.72); add(2.0, 0.5, 0.1, bodyMat, 0, 1.5, -0.85);   // tailgate + bed front
  add(1.5, 0.42, 0.08, BLK, 0, 1.2, 2.78);                                     // big black grille
  for (let k = -1; k <= 1; k++) add(0.14, 0.06, 0.06, AMB, k * 0.35, 1.45, 2.8, false);   // amber marker lights on the grille
  for (const sx of [-1, 1]) {
    add(0.5, 0.2, 0.08, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), sx * 0.8, 1.2, 2.76, false);      // headlights
    add(0.5, 0.04, 0.09, AMB, sx * 0.8, 1.33, 2.78, false);                                                   // amber DRL strip
    add(0.12, 0.34, 0.06, new THREE.MeshBasicMaterial({ color: 0xff2a2a }), sx * 0.93, 1.5, -2.77, false);    // tail lights
    add(0.16, 0.08, 2.4, DARK, sx * 1.1, 0.8, 0.1);                            // side steps
    for (const fz of [1.75, -1.75]) add(0.2, 0.14, 1.15, BLK, sx * 1.09, 1.15, fz);   // fender flares
    add(0.5, 0.14, 0.08, BLK, sx * 0.55, 0.78, 2.78);                          // fog-light pods
    add(0.1, 0.26, 0.06, BLK, sx * 1.1, 1.62, 0.9, false);                     // mirrors
  }
  add(2.15, 0.28, 0.28, DARK, 0, 0.78, 2.72); add(2.15, 0.22, 0.2, DARK, 0, 0.78, -2.72);   // bumpers
  add(0.5, 0.5, 0.5, 0x2a2a2a, 0.45, 1.5, 0.1, false); add(0.5, 0.5, 0.5, 0x2a2a2a, -0.45, 1.5, 0.1, false);   // seats
  if (plate) {                                                                  // Cambodian licence plate "G1.X.NY.999" on the front and rear bumpers (only on a truck we bought)
    if (!_plateMat) { const t = new THREE.TextureLoader().load(plateImg); t.colorSpace = THREE.SRGBColorSpace; _plateMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }); }
    const pg = new THREE.PlaneGeometry(0.52, 0.27), pf = new THREE.Mesh(pg, _plateMat), pr = new THREE.Mesh(pg, _plateMat);
    pf.position.set(0, 0.78, 2.865); group.add(pf); pr.position.set(0, 0.78, -2.825); pr.rotation.y = Math.PI; group.add(pr);
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.022, 8, 20), DARK); wheel.position.set(0.45, 1.85, 0.75); wheel.rotation.x = -1.0; group.add(wheel);
  const wheels = [], RIM = M(0x15161a, 0.4, 0.6);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(sx * 1.05, 0.46, sz * 1.75); pivot.add(spin); group.add(pivot);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.36, 16), BLK); w.rotation.z = Math.PI / 2; w.castShadow = true; spin.add(w);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.38, 12), RIM); rim.rotation.z = Math.PI / 2; spin.add(rim);
    for (const r of [0, Math.PI / 2]) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.05), RIM); sp.rotation.x = r; spin.add(sp); }
    for (let k = 0; k < 8; k++) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.1, 0.12), BLK); const a = k * Math.PI / 4; t.position.set(0, Math.sin(a) * 0.47, Math.cos(a) * 0.47); t.rotation.x = a; spin.add(t); }   // chunky tread blocks
    wheels.push({ pivot, spin, front: sz > 0 });
  }
  return { group, wheels, wheel, bodyMat };
}
const TRUCK_CFG = { cap: 1200, burn: 1 / 6000, offs: [-2.0, 0, 2.0], r: 1.15, maxF: 17, maxB: 24, acc: 8.5, accB: 12, wb: 3.7, maxS: 0.45, wr: 0.46, near: 4.0, ph: 1.0, eyeH: 1.95 };
const car = { ...buildCarModel(), x: 18, z: 10, h: 0, v: 0, steer: 0, spin: 0, ...CAR_CFG, slot: [18, 10], active: true };

/* ---- Motorbike (black Dream-style underbone with a gold stripe) ---- */
function buildDreamModel(plate = false) {      // Honda Dream 2027: real 3D body (handlebar + front wheel turn together) and two spinning wheels
  const S = 1.9, group = new THREE.Group(), lean = new THREE.Group(); group.add(lean); scene.add(group);
  const place = o => { o.scale.setScalar(S); o.position.set(0, 0.149, -0.071); o.castShadow = true; o.receiveShadow = true; return o; };   // wheelbase centred, lifted so the tyres touch the ground
  lean.add(place(HONDA.rest.clone()));
  const mkWheel = (par, z, y = 0.278) => {
    const spin = new THREE.Group(), holder = new THREE.Group(), inner = HONDA.wheel.clone(true);
    holder.scale.setScalar(0.568); holder.rotation.y = Math.PI / 2; inner.position.y = -0.49; inner.traverse(o => { if (o.isMesh) o.castShadow = true; });
    holder.add(inner); spin.add(holder); spin.position.set(0, y, z); par.add(spin); return spin;
  };
  const wheels = [{ pivot: new THREE.Group(), spin: mkWheel(lean, -0.585, 0.325), front: false }];
  const RAKE = 0.318, hub = new THREE.Vector3(0, 0.278, 0.66);
  const tilt = new THREE.Group(); tilt.position.copy(hub); tilt.rotation.x = -RAKE; lean.add(tilt);           // steering axis leans back like a real fork
  const turn = new THREE.Group(); tilt.add(turn);
  const unrake = new THREE.Group(); unrake.rotation.x = RAKE; unrake.position.copy(hub).negate().applyAxisAngle(new THREE.Vector3(1, 0, 0), RAKE); turn.add(unrake);   // back to the model's own frame
  unrake.add(place(HONDA.front.clone()));
  wheels.push({ pivot: turn, spin: mkWheel(unrake, 0.66), front: true });
  if (plate) {   // Cambodian plate "G1.X.NY999" on the rear mudguard (only on a bike we bought)
    if (!_motoPlateMat) { const t = new THREE.TextureLoader().load(motoPlateImg); t.colorSpace = THREE.SRGBColorSpace; _motoPlateMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }); }
    const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.178), _motoPlateMat); pr.position.set(0, 0.58, -0.968); pr.rotation.set(0.4, Math.PI, 0); lean.add(pr);
  }
  return { group, lean, wheels, bodyMat: HONDA.rest.material };
}
function buildBmwModel(plate = false) {      // BMW sport bike: real 3D body (fork, bars and front wheel turn together) and two spinning wheels
  const S = 1.85, group = new THREE.Group(), lean = new THREE.Group(); group.add(lean); scene.add(group);
  const place = o => { o.scale.setScalar(S); o.position.set(0, 0.142, 0); o.castShadow = true; o.receiveShadow = true; return o; };   // lifted so the tyres touch the ground
  lean.add(place(BMW.rest.clone()));
  const mkWheel = (par, z, y = 0.3085) => {
    const spin = new THREE.Group(), holder = new THREE.Group(), inner = BMW.wheel.clone(true);
    holder.scale.setScalar(0.635); holder.rotation.y = Math.PI / 2; inner.position.y = -0.4885; inner.traverse(o => { if (o.isMesh) o.castShadow = true; });
    holder.add(inner); spin.add(holder); spin.position.set(0, y, z); par.add(spin); return spin;
  };
  const wheels = [{ pivot: new THREE.Group(), spin: mkWheel(lean, -0.72), front: false }];
  const RAKE = 0.42, hub = new THREE.Vector3(0, 0.3085, 0.74);
  const tilt = new THREE.Group(); tilt.position.copy(hub); tilt.rotation.x = -RAKE; lean.add(tilt);
  const turn = new THREE.Group(); tilt.add(turn);
  const unrake = new THREE.Group(); unrake.rotation.x = RAKE; unrake.position.copy(hub).negate().applyAxisAngle(new THREE.Vector3(1, 0, 0), RAKE); turn.add(unrake);
  unrake.add(place(BMW.front.clone()));
  wheels.push({ pivot: turn, spin: mkWheel(unrake, 0.74), front: true });
  if (plate) {   // Cambodian plate on the tail (only on a bike we bought)
    if (!_motoPlateMat) { const t = new THREE.TextureLoader().load(motoPlateImg); t.colorSpace = THREE.SRGBColorSpace; _motoPlateMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.4 }); }
    const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.157), _motoPlateMat); pr.position.set(0, 0.70, -0.92); pr.rotation.set(0.3, Math.PI, 0); lean.add(pr);
  }
  return { group, lean, wheels, bodyMat: BMW.rest.material };
}
function buildBikeModel(col = 0x15161a, model, plate = false) {
  if (model === 'dream' && HONDA) return buildDreamModel(plate);
  if (model === 'bmw' && BMW) return buildBmwModel(plate);
  const group = new THREE.Group(), lean = new THREE.Group(); group.add(lean); scene.add(group);
  const add = (par, w, h, d, m, x, y, z, cast = true) => { const o = new THREE.Mesh(G, mt(m)); o.scale.set(w, h, d); o.position.set(x, y, z); o.castShadow = cast; par.add(o); return o; };
  const BLK = M(0x15161a, 0.35, 0.4), BODY = M(col, 0.35, 0.4), GOLD = M(0xc9a227, 0.35, 0.6), CHR = M(0xcfd3d8, 0.25, 0.8);
  add(lean, 0.3, 0.07, 0.75, CHR, 0, 0.3, 0.0);                                         // floor board
  add(lean, 0.34, 0.3, 0.6, BODY, 0, 0.58, -0.55);                                        // rear body
  add(lean, 0.3, 0.1, 0.78, BLK, 0, 0.8, -0.42);                                         // seat
  add(lean, 0.2, 0.75, 0.1, BODY, 0, 0.62, 0.42).rotation.x = -0.25;                      // leg shield
  add(lean, 0.22, 0.4, 0.14, BODY, 0, 0.45, 0.2).rotation.x = 0.2;                        // spine tube
  add(lean, 0.36, 0.03, 0.3, CHR, 0, 0.7, 0.55, false);                                  // front carrier
  add(lean, 0.34, 0.03, 0.3, CHR, 0, 0.77, -0.95, false);                                // rear rack
  add(lean, 0.1, 0.1, 0.55, CHR, 0.2, 0.3, -0.4);                                        // muffler
  add(lean, 0.22, 0.16, 0.2, CHR, 0, 0.3, -0.25);                                        // engine
  for (const sx of [-1, 1]) {
    add(lean, 0.015, 0.1, 0.5, GOLD, sx * 0.175, 0.6, -0.55, false);                    // gold side stripes
    add(lean, 0.015, 0.08, 0.3, GOLD, sx * 0.105, 0.64, 0.4, false).rotation.x = -0.25;
  }
  add(lean, 0.14, 0.06, 0.05, new THREE.MeshBasicMaterial({ color: 0xff2a2a }), 0, 0.68, -0.98, false);   // tail light
  const wheels = [];
  const mkWheel = par => {
    const spin = new THREE.Group(); par.add(spin);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 8, 20), DARK); tire.rotation.y = Math.PI / 2; tire.castShadow = true; spin.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 10), CHR); hub.rotation.z = Math.PI / 2; spin.add(hub);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.02), CHR); spin.add(rim); const rim2 = rim.clone(); rim2.rotation.x = Math.PI / 2; spin.add(rim2);
    return spin;
  };
  const rear = new THREE.Group(); rear.position.set(0, 0.34, -0.8); lean.add(rear); wheels.push({ pivot: rear, spin: mkWheel(rear), front: false });
  const steer = new THREE.Group(); steer.position.set(0, 0, 0.6); lean.add(steer);
  const fw = new THREE.Group(); fw.position.set(0, 0.34, 0.2); steer.add(fw); wheels.push({ pivot: steer, spin: mkWheel(fw), front: true });
  for (const sx of [-1, 1]) add(steer, 0.03, 0.62, 0.04, CHR, sx * 0.09, 0.64, 0.12).rotation.x = -0.2;   // fork
  add(steer, 0.1, 0.04, 0.5, BODY, 0, 0.7, 0.25, false);                                  // front fender
  add(steer, 0.62, 0.04, 0.04, BLK, 0, 1.0, -0.02);                                       // handlebar
  for (const sx of [-1, 1]) { add(steer, 0.02, 0.18, 0.02, DARK, sx * 0.24, 1.1, -0.02); add(steer, 0.1, 0.07, 0.015, CHR, sx * 0.28, 1.2, -0.02, false); add(steer, 0.07, 0.04, 0.07, DARK, sx * 0.3, 1.0, -0.02, false); }  // mirrors + grips
  add(steer, 0.2, 0.15, 0.13, BODY, 0, 0.98, 0.06);                                        // headlamp housing
  add(steer, 0.16, 0.1, 0.02, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), 0, 0.98, 0.135, false);
  add(steer, 0.1, 0.12, 0.1, GOLD, 0, 0.9, -0.05, false);                                 // dashboard
  return { group, lean, wheels, bodyMat: BODY };
}
const BIKE_CFG = { cap: 450, burn: 1 / 4800, wheel: null, offs: [-0.6, 0.6], r: 0.45, maxF: 19, maxB: 28, acc: 9, accB: 13, wb: 1.35, maxS: 0.7, wr: 0.34, near: 2.4, ph: 1.0, bike: true };
const DREAM_CFG = { ...BIKE_CFG, wb: 1.32, wr: 0.278, dream: true, seatBy: 0.45, seatZ: 0.36 };   // the real seat is higher and longer: the rider sits on its rear part
const BMW_CFG = { ...BIKE_CFG, wb: 1.46, wr: 0.31, sport: true, seatBy: 0.26, seatZ: 0.33 };   // sport bike: high seat, rider tucked forward onto the clip-ons
const bike = { ...buildBikeModel(), x: 21.3, z: 9, h: 0, v: 0, steer: 0, spin: 0, ...BIKE_CFG, slot: [21.3, 9], active: true };
const fleet = [car, bike]; car.key = 0; bike.key = 1;
const allVeh = () => fleet;
let driving = false, dv = car;
const bikeSeat = { type: 'sit', bike: true, x: 0, z: 0, by: 0.28, yaw: 0 };
const carCircles = v => v.offs.map(o => [v.x + Math.sin(v.h) * o, v.z + Math.cos(v.h) * o]);
const nearVeh = () => { if (driving || seat || Math.abs(P.y) > 1) return null; let best = null, bd = 1e9; for (const v of allVeh()) { if (v.remoteDrv) continue; const d = Math.hypot(P.x - v.x, P.z - v.z); if (d < v.near && d < bd) { best = v; bd = d; } } return best; };
function poolExit() { // climb out of the pool when close to the edge
  const dl = P.x + 5, dr = 5 - P.x, dtp = P.z + 16.5, db = -10.5 - P.z, m = Math.min(dl, dr, dtp, db);
  if (m > 0.9) return false;
  if (m === dl) P.x = -5.7; else if (m === dr) P.x = 5.7; else if (m === dtp) P.z = -17.2; else P.z = -9.8;
  P.y = 0; P.vy = 3; P.on = false; return true;
}
function swimStep(dt, f) { // float at the surface; look down + swim forward = dive, look up = rise; Jump at the edge = climb out
  const surfaceY = WATER_Y - 1.35;                                   // feet level when floating (eyes ~0.3 m above the water)
  if (jumpReq) { jumpReq = false; if (poolExit()) return; }
  const vyS = f > 0.1 ? Math.sin(camera.rotation.x) * 2.2 : 0;
  P.y += vyS * dt;
  if (vyS >= 0) P.y += (surfaceY - P.y) * Math.min(1, dt * 1.2);     // buoyancy
  P.y = Math.min(surfaceY, Math.max(-2.0, P.y)); P.vy = 0; P.on = false;
}

function carResolve(v) { // push the vehicle out of walls / trees / furniture (circles along its body)
  let hit = 0; const r = v.r;
  const all = cols.concat(carOnly);
  for (let k = 0; k < 3; k++) for (const c of all) {
    if (!c.on || c.y1 <= 0.25 || c.y0 >= 1.5) continue;
    for (const o of v.offs) {
      const cx = v.x + Math.sin(v.h) * o, cz = v.z + Math.cos(v.h) * o;
      const nx = Math.max(c.x0, Math.min(cx, c.x1)), nz = Math.max(c.z0, Math.min(cz, c.z1));
      const dx = cx - nx, dz = cz - nz, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-6) { v.x += dx / d * (r - d); v.z += dz / d * (r - d); hit += r - d; }
      else { v.x += (cx < (c.x0 + c.x1) / 2 ? -1 : 1) * r; hit += r; }
    }
  }
  return hit;
}
function carPushPlayer() { // you can't walk through a vehicle
  if (driving || P.y > 1.2) return;
  for (const v of allVeh()) for (const [cx, cz] of carCircles(v)) {
    const dx = P.x - cx, dz = P.z - cz, d = Math.hypot(dx, dz), m = v.r + R;
    if (d < m) { if (d > 1e-4) { P.x += dx / d * (m - d); P.z += dz / d * (m - d); } else P.x += m; }
  }
}
let prevH = 0;
function enterCar(v) { if (v.remoteDrv) return; v.ai = null; if (aiTask && aiTask.v === v) cancelAiDrive(); dv = v; if (other.mode() === 'follow') other.board(v); driving = true; vx = vz = 0; P.vy = 0; camera.rotation.set(0, v.h + Math.PI, 0); $('speed').classList.add('show'); }
function exitCar() {
  saveGame();
  other.alight();
  const v = dv, side = v.bike ? 1.2 : 2.1;
  driving = false; $('speed').classList.remove('show');
  Object.assign(P, { x: v.x + Math.cos(v.h) * side, z: v.z - Math.sin(v.h) * side, y: 0, vy: 0, on: true });
  eyeY = EYE; vx = vz = 0; camera.rotation.x = 0; camera.position.set(P.x, eyeY, P.z);
}
function carStep(v, dt) {
  if (v.remoteDrv) {   // another player is driving this vehicle: follow what they send instead of simulating
    v.spin += v.v * dt / v.wr;
    v.group.position.set(v.x, 0, v.z); v.group.rotation.y = v.h;
    v.wheels.forEach(w => { w.spin.rotation.x = v.spin; if (w.front) w.pivot.rotation.y = -v.steer; });
    if (v.wheel) v.wheel.rotation.z = -v.steer * 3;
    if (v.lean) v.lean.rotation.z += (Math.max(-0.4, Math.min(0.4, v.steer * v.v * 0.06)) - v.lean.rotation.z) * Math.min(1, dt * 5);
    return;
  }
  const on = driving && dv === v;
  let f = 0, s = 0, boost = false, brake = false;
  if (on) {
    f = Math.max(-1, Math.min(1, (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y));
    s = Math.max(-1, Math.min(1, (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x));
    boost = !!keys.ShiftLeft; brake = !!keys.Space || jumpReq; jumpReq = false;
  } else if (v.ai) { f = v.ai.f; s = v.ai.s; brake = !!v.ai.brake; }
  if (v.fuel === undefined) v.fuel = 1;
  const maxF = v.fuel <= 0 ? 3 : (boost ? v.maxB : v.maxF);                       // empty tank: crawl only
  if (brake) v.v -= Math.sign(v.v) * Math.min(Math.abs(v.v), 22 * dt);
  else if (f > 0.05) v.v += (v.v < 0 ? 20 : (boost ? v.accB : v.acc)) * f * dt;
  else if (f < -0.05) v.v += (v.v > 0 ? 20 : 6) * f * dt;
  else v.v *= Math.exp(-dt * 0.9);
  v.v = Math.max(-5, Math.min(maxF, v.v)); if (!on && Math.abs(v.v) < 0.05) v.v = 0;
  v.steer += (s * v.maxS / (1 + Math.abs(v.v) / 8) - v.steer) * Math.min(1, dt * 6);
  const oh = v.h;
  v.h -= (v.v / v.wb) * Math.tan(v.steer) * dt;
  v.x += Math.sin(v.h) * v.v * dt; v.z += Math.cos(v.h) * v.v * dt;
  v.fuel = Math.max(0, v.fuel - Math.abs(v.v) * dt * v.burn * (boost ? 1.6 : 1));
  if (on && v.fuel < 0.15 && !v.warned) { v.warned = true; toast(v.fuel <= 0 ? '⛽ អស់សាំងហើយ! ទៅស្ថានីយ៍សាំងនៅចុងផ្លូវខាងកើត' : '⛽ សាំងជិតអស់ហើយ'); } else if (v.fuel > 0.3) v.warned = false;
  const hit = carResolve(v); if (hit > 0.001) v.v *= Math.max(0.2, 1 - hit * 5);
  v.x = Math.max(-230, Math.min(175, v.x)); v.z = Math.max(-258, Math.min(262, v.z));
  v.spin += v.v * dt / v.wr;
  v.group.position.set(v.x, 0, v.z); v.group.rotation.y = v.h;
  v.wheels.forEach(w => { w.spin.rotation.x = v.spin; if (w.front) w.pivot.rotation.y = -v.steer; });
  if (v.wheel) v.wheel.rotation.z = -v.steer * 3;
  if (v.lean) v.lean.rotation.z += (Math.max(-0.4, Math.min(0.4, v.steer * v.v * 0.06)) - v.lean.rotation.z) * Math.min(1, dt * 5);
  if (!on) return;
  camera.rotation.y += v.h - oh;                                   // the view turns with the vehicle
  P.x = v.x; P.z = v.z; P.y = 0; P.vy = 0; vx = vz = 0;
  const sn = Math.sin(v.h), cs = Math.cos(v.h), tps = camMode === 'tps';
  if (v.bike) {
    const sz = v.seatZ ?? 0.3; bikeSeat.x = v.x - sn * sz; bikeSeat.z = v.z - cs * sz; bikeSeat.yaw = v.h - Math.PI; bikeSeat.by = v.seatBy ?? 0.28; bikeSeat.dream = !!v.dream; bikeSeat.sport = !!v.sport;
    camera.position.set(v.x - (tps ? 0 : sn * 0.3), 1.5 + (v.seatBy ? v.seatBy - 0.28 : 0) - (v.sport ? 0.15 : 0), v.z - (tps ? 0 : cs * 0.3));
  } else camera.position.set(v.x + (tps ? 0 : cs * 0.4 + sn * 0.1), tps ? 1.6 + (v.eyeH ? 0.6 : 0) : (v.eyeH || 1.15), v.z + (tps ? 0 : -sn * 0.4 + cs * 0.1));
  $('speed').textContent = Math.round(Math.abs(v.v) * 3.6) + ' km/h · ⛽ ' + Math.round(v.fuel * 100) + '%';
}

/* ================= CAMERA VIEW (first / third person) ================= */
let camMode = 'tps', camDist = 3, lookSens = 1;
const eyePos = new THREE.Vector3(P.x, EYE, P.z);   // real eye position (first-person point)
function applyView() {
  me.group.visible = camMode === 'tps' && (!driving || dv.bike) && (!riding || riding.v.bike);
  heldFP.visible = (!!held || !!eating || !!drink || baby.state === 'held' || bottle.state === 'held') && camMode === 'fps' && !driving && !swimming;              // your own body is only shown in third person
  if (camMode !== 'tps') { camera.position.copy(eyePos); return; }
  const th = camera.rotation.y, ph = camera.rotation.x;
  const fx = -Math.sin(th) * Math.cos(ph), fy = Math.sin(ph), fz = -Math.cos(th) * Math.cos(ph);
  const cd = driving || riding ? ((riding ? riding.v : dv).bike ? camDist * 1.2 + 1.2 : camDist * 1.6 + 2) : camDist;
  let d = cd;
  for (let s = 0.3; s <= cd; s += 0.2) {        // pull the camera in when a wall / furniture is behind us
    const x = eyePos.x - fx * s, y = eyePos.y - fy * s, z = eyePos.z - fz * s;
    if (cols.some(c => c.on && y > c.y0 && y < c.y1 && x > c.x0 - .15 && x < c.x1 + .15 && z > c.z0 - .15 && z < c.z1 + .15)) { d = Math.max(.4, s - .3); break; }
  }
  const inside = Math.abs(eyePos.x) < 10 && Math.abs(eyePos.z) < 7, top = eyePos.y > 3.4 ? FL + 2.85 : 2.85;
  let cy = eyePos.y - fy * d; if (inside) cy = Math.min(cy, top);
  camera.position.set(eyePos.x - fx * d, Math.max(.15, cy), eyePos.z - fz * d);
}

/* ================= TALK / FOLLOW / HUG (click an AI character) ================= */
let hug = null; // active hug: { t, ang, camYaw }
const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2();
function clickAt(x, y) {
  if (!AI_COMPANION || driving || seat || hug) return;
  ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1);
  camera.updateMatrixWorld(); raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(other.group, true)[0];
  if (!hit || hit.distance > 14) return;
  const m = other.mode();
  if (m === 'ride') return;
  if (m === 'talk' || m === 'follow') other.resume();   // click again -> back to AI routine
  else other.talk();                                    // click -> stop and face the player
}
const canFollow = () => {
  if (other.mode() !== 'talk' || driving || seat || hug) return false;
  const p = other.getPose(); return Math.hypot(P.x - p.x, P.z - p.z) < 3.2 && Math.abs(P.y - p.y) < 1.2;
};
const followMe = () => { if (canFollow()) other.follow(); };
const mpHugState = () => (window.VillaGame && window.VillaGame.hugState ? window.VillaGame.hugState() : null);   // multiplayer: another player is close enough to hug (or asked us)
const canHug = () => AI_COMPANION
  ? !hug && (other.mode() === 'talk' || other.mode() === 'follow') && !driving && !seat && (p => Math.hypot(P.x - p.x, P.z - p.z) < 3.2 && Math.abs(P.y - p.y) < 1.2)(other.getPose())
  : !hug && !driving && !seat && !swimming && !!mpHugState();
function startHug() {
  if (!canHug()) return;
  if (!AI_COMPANION) { if (window.VillaGame && window.VillaGame.hugPressed) window.VillaGame.hugPressed(); return; }   // multiplayer: ask / accept (see multiplayer/remoteSync.js)
  const p = other.getPose(), dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz) || 1;
  hug = { t: 0, ang: Math.atan2(dx, dz), camYaw: Math.atan2(-dx, -dz) };
  other.hug(P.x + dx / d * 0.38, P.z + dz / d * 0.38, hug.ang + Math.PI, 5);   // the AI steps in close; both embrace for 5 s
  vx = vz = 0;
}
function hugStep(dt) { // player is frozen; the camera is left alone so the view never swings during the hug
  hug.t += dt; vx = vz = 0; jumpReq = false;
  camera.position.set(P.x, eyeY, P.z);
  if (hug.t >= 5) hug = null;
}

/* ================= COFFEE SHOP (open the shop -> customer bots come in one at a time) ================= */
// ---- saved progress (money + customers served), stored in the browser ----
const walletNet = { on: false, personal: 0, known: null, entry: null };   // entry = the room total when we joined: what we gain is the difference   // multiplayer: while in a room the money shown is the room's shared wallet
const SAVE_KEY = 'villaGame.save.v1', save = { money: 0, served: 0 };   // money in cents
try { Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { /* no saved data */ }
const FUEL_KEY = 'villaGame.fuel.v1';   // fuel levels also live under their own key so nothing else can overwrite them
const walletBanked = () => Math.max(0, Math.round(walletNet.personal + (walletNet.entry === null ? 0 : save.money - walletNet.entry)));   // our own money + what the room earned (or spent) since we joined
const saveGame = () => { try { save.fuel = fleet.map(v => Math.round((v.fuel === undefined ? 1 : v.fuel) * 1000) / 1000); localStorage.setItem(SAVE_KEY, JSON.stringify(walletNet.on ? { ...save, money: walletBanked() } : save)); localStorage.setItem(FUEL_KEY, JSON.stringify(save.fuel)); } catch (e) { /* storage unavailable */ } };
const fmt = c => '$' + (c / 100).toFixed(2);
function updateMoney(pop) {
  $('moneyAmt').textContent = (walletNet.on ? '🤝 ' : '') + fmt(save.money);   // 🤝 = the room's shared wallet
  if (pop) { const el = $('money'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
}
updateMoney();
const MENU = [['Latte', 300], ['Cappuccino', 350], ['Espresso', 250], ['Iced Coffee', 400], ['Tea', 200]];
const shop = { open: false, custs: [], next: 0, served: save.served || 0, busy: false, queue: [], barista: null };
const LOOKS = {
  girl: [{ hair: 0x14141a, skin: 0xf6cdb4, shirt: '#4a5f94' }, { hair: 0x5a3825, skin: 0xe8b997, shirt: '#b84a5e' }, { hair: 0x2b1d14, skin: 0xd9a77f, shirt: '#3f8f6b' }, { hair: 0x8a5a2b, skin: 0xf1c9a8, shirt: '#d9822b' }],
  boy: [{ hair: 0x4a3a2c, skin: 0xd9a77f, shirt: '#d9534f', shirt2: '#f3d9a4' }, { hair: 0x15151a, skin: 0xe8b997, shirt: '#3b82f6', shirt2: '#c7d8f5' }, { hair: 0x6b4a2b, skin: 0xf1c9a8, shirt: '#f59e0b', shirt2: '#5b3a1a' }, { hair: 0x222222, skin: 0xc68e63, shirt: '#8b5cf6', shirt2: '#e5dcfb' }],
};
const NAMES = { girl: ['Srey', 'Bopha', 'Maly', 'Sophea', 'Vanna', 'Nary'], boy: ['Sok', 'Mony', 'Rith', 'Kosal', 'Chan', 'Veasna'] };
const pick = a => a[Math.floor(Math.random() * a.length)];
const toast = msg => { const el = $('toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); };
const canShop = () => !driving && !seat && !hug && Math.abs(P.y) < 1 && P.x > 0.2 && P.x < 6.3 && P.z > 108.9 && P.z < 110.6;  // behind the counter
const shopNet = { owner: null, custs: new Map(), at: 0 };   // multiplayer: somebody else runs the coffee shop; their customers are mirrored here
function toggleShop() {
  if (!canShop()) return;
  if (shopNet.owner && !shop.open) { toast('មានអ្នកលេងផ្សេងកំពុងបើកហាងរួចហើយ'); return; }
  shop.open = !shop.open; shop.next = 3;                       // first customer arrives after a few seconds
  const m = openSign.material[5]; m.map = shop.open ? signOpen : signClosed; m.needsUpdate = true;
  if (!shop.open && shop.barista) { shop.barista.resume(); shop.barista = null; }   // shop closed: the barista goes back to normal
  toast(shop.open ? 'ហាងបើកហើយ ☕ អតិថិជននឹងមកដល់ឆាប់ៗ' : 'ហាងបិទហើយ');
}
// chairs of the coffee shop become sittable spots (customers - and you - can use them)
const cafeIn = [], cafeOut = [];
const addCafeSet = (x, z, list) => [[z - 0.8, Math.PI], [z + 0.8, 0]].forEach(([cz, yaw]) => {
  sitSpot(x, cz, 0, yaw, x < 3 ? x + 1.0 : x - 1.0, cz, null); list.push(spots[spots.length - 1]);   // exit toward the middle of the shop
});
[[-1.5, 105.6], [7.2, 105.6]].forEach(([x, z]) => addCafeSet(x, z, cafeIn));
[[-9, 99.5], [-3.5, 98.5], [10, 98.5], [16, 99.5]].forEach(([x, z]) => addCafeSet(x, z, cafeOut));

let shopNid = 0;
function spawnCustomer() {
  const kind = Math.random() < 0.5 ? 'girl' : 'boy', look = pick(LOOKS[kind]), name = pick(NAMES[kind]);
  const [sx, sz] = pick([[3, 90], [-12, 97], [18, 97]]);
  const c = createCharacter({ ...common, kind, name, look, at: [sx, sz] });
  c.nid = ++shopNid; c.kindName = kind;
  const door = doors.find(d => Math.abs(d.pos.x - 3) < 0.3 && Math.abs(d.pos.z - 103.5) < 0.3);
  // pick a free chair (inside or outside, random) and reserve it
  const inside = Math.random() < 0.5, free = l => l.filter(s => !s.taken);
  let pool = free(inside ? cafeIn : cafeOut); if (!pool.length) pool = free(inside ? cafeOut : cafeIn);
  const seat = pool.length ? pick(pool) : null; if (seat) seat.taken = name;
  // pick a waiting spot that isn't too close to the other customers
  let wp = null, best = -1;
  for (let i = 0; i < 6; i++) {
    const cand = [0.8 + Math.random() * 4.8, 105.4 + Math.random() * 1.2];
    const d = Math.min(9, ...shop.custs.map(o => o.wp ? Math.hypot(o.wp[0] - cand[0], o.wp[1] - cand[1]) : 9));
    if (d > best) { best = d; wp = cand; }
  }
  c.wp = wp; c.seatSpot = seat; shop.custs.push(c);
  const ox = 2.6 + Math.random() * 1.6, stay = 10 + Math.random() * 10, tag = 'Enjoying coffee ☕';
  const pts = [
    { x: 3, z: 101.7 },
    { x: 3, z: 105.2, door },                                                           // through the front door
    { x: wp[0], z: wp[1], face: 0, tag: 'Waiting in line', arrive: () => shop.queue.push(c),
      until: () => shop.queue[0] === c && !shop.busy, after: () => { shop.queue.shift(); shop.busy = true; } },
    { x: ox, z: 107.4, face: 0, wait: 3.5, tag: 'Ordering ☕',
      after: () => { shop.busy = false; c.setCup(true); c.hasCup = true; const item = pick(MENU); save.money += item[1]; save.served = ++shop.served; saveGame(); updateMoney(true); toast(name + ' ទិញ ' + item[0] + ' +' + fmt(item[1]) + ' 💰'); } },
  ];
  if (seat && cafeIn.includes(seat)) pts.push({ x: seat.ex, z: seat.ez, sit: seat, dur: stay, tag }, { x: 3, z: 105.2 }, { x: 3, z: 102.3, door });  // sit inside, then leave
  else if (seat) pts.push({ x: 3, z: 105.2 }, { x: 3, z: 102.3, door }, { x: seat.ex, z: seat.ez, sit: seat, dur: stay, tag });                      // sit outside
  else { const st = pick([[3, 100.4], [-6.5, 101.5], [12.5, 101.5]]); pts.push({ x: 3, z: 105.2 }, { x: 3, z: 102.3, door }, { x: st[0], z: st[1], face: Math.PI, wait: 6, tag, drink: true }); } // no free chair: drink standing
  pts.push({ x: 3, z: 92 }, { x: 3, z: 74 });                                                                                                          // walk away down the road
  c.script(pts, () => { c.dispose(); shop.custs.splice(shop.custs.indexOf(c), 1); });
}
function shopRemoteStep(dt) {   // mirror the customers of the player who runs the shop (picture only: no money, no AI)
  const k = 1 - Math.exp(-dt * 10);
  for (const [id, e] of shopNet.custs) {
    const t = e.t; if (!e.av) continue;
    const ox = e.x, oz = e.z;
    if (Math.hypot(t.x - e.x, t.z - e.z) > 12) { e.x = t.x; e.z = t.z; } else { e.x += (t.x - e.x) * k; e.z += (t.z - e.z) * k; }
    let df = t.yaw - e.yaw; df = Math.atan2(Math.sin(df), Math.cos(df)); e.yaw += df * Math.min(1, dt * 8);
    const seatObj = t.s >= 0 ? spots[t.s] || null : null;
    const vx = dt > 0 && !seatObj ? (e.x - ox) / dt : 0, vz = dt > 0 && !seatObj ? (e.z - oz) / dt : 0;
    if (e.av.setCup) e.av.setCup(!!t.cup);
    e.av.drive(dt, { x: e.x, y: seatObj ? seatObj.by : 0, z: e.z, vx: Math.abs(vx) < 12 ? vx : 0, vz: Math.abs(vz) < 12 ? vz : 0, yaw: e.yaw - Math.PI, seat: seatObj, swim: false, swimY: 0, eating: false, hug: null });
  }
  if (shopNet.custs.size && performance.now() - shopNet.at > 3000) shopNetClear();   // the owner went quiet: remove the pictures
}
function shopNetClear() { for (const e of shopNet.custs.values()) if (e.av) disposeRemote(e.av); shopNet.custs.clear(); }
const disposeRemote = av => { try { window.VillaGame.disposeAvatar(av); } catch (e) { /* already gone */ } };
function shopStep(dt) {
  shopRemoteStep(dt);
  if (shop.barista) shop.barista.setBusy(shop.busy);
  [...shop.custs].forEach(c => c.update(dt));
  if (shop.open && shop.custs.length < 4) {                  // new customers keep arriving, even while others are still drinking
    shop.next -= dt;
    if (shop.next <= 0) { spawnCustomer(); shop.next = 5 + Math.random() * 9; }
  }
}

/* ================= EAST ROAD (the z = 84 side road continues straight east) + GAS STATION ================= */
{
  const X0 = 56, X1 = 170, CX = (X0 + X1) / 2, LEN = X1 - X0;
  box(CX, 0, 84, LEN, 0.03, 6, ASPH, false, false);                                                     // road x 56 .. 170
  for (let x = X0 + 2; x < X1 - 1; x += 4) box(x, 0.035, 84, 1.8, 0.01, 0.15, WHITE, false, false);     // dashed centre line
  for (const sg of [-1, 1]) box(CX, 0, 84 + sg * 3.7, LEN, 0.06, 1.4, 0xbdb8ae, false, false);          // sidewalks
  box(X1 + 0.5, 0, 84, 0.3, 0.9, 6.4, 0xc0392b); box(X1 + 0.5, 0.9, 84, 0.3, 0.15, 6.4, WHITE, false);   // dead end far away
  for (let x = 66, i = 0; x < X1 - 4; x += 16, i++) {                                                   // street lamps
    const sz = i % 2 ? 79.2 : 88.8, dir = sz > 84 ? -1 : 1;
    if (x > 84 && x < 124 && sz > 84) continue;                                                         // keep the station frontage clear
    box(x, 0, sz, 0.12, 4.2, 0.12, DARK); box(x, 4.1, sz + dir * 0.5, 0.12, 0.1, 1.1, DARK, false);
    box(x, 4.0, sz + dir * 0.9, 0.25, 0.12, 0.35, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);
  }
  for (let x = 64; x < X1 - 6; x += 12) { if (x < 84 || x > 124) tree(x, 74, 1); if (x < 80 || x > 126) tree(x + 6, 96, 1.05); }
  // station: forecourt x 84..124, z 88.4..110 (two driveways cross the north sidewalk)
  const CONC = 0xb8b8b2, RED = 0xd62828, WH = 0xf4f1ea;
  box(104, 0, 99.2, 40, 0.04, 21.6, CONC, false, false);
  for (const dx of [92, 116]) box(dx, 0, 87.7, 6, 0.07, 1.4, CONC, false, false);                      // driveways over the sidewalk
  for (const dx of [92, 116]) box(dx, 0, 86, 6, 0.035, 3.4, ASPH, false, false);                         // asphalt ramps from the road
  // canopy on four pillars
  box(103, 4.6, 96, 20, 0.35, 12, M(0xf4f1ea, 0.6), false); box(103, 4.35, 96, 20.2, 0.25, 12.2, M(RED, 0.5), false);
  for (const [px, pz] of [[94, 91], [112, 91], [94, 101], [112, 101]]) box(px, 0, pz, 0.45, 4.6, 0.45, M(WH, 0.5));
  board(103, 4.0, 89.8, 6, 0.8, labelTex([['⛽ GAS STATION', 56, 44], ['ស្ថានីយ៍ប្រេងសាំង', 36, 94]], 512, 128, '#b71c1c', '#ffffff'));
  // two pump islands (pumps on both sides) with a hose and a price display
  for (const ix of [98, 108]) {
    box(ix, 0, 96, 1.3, 0.18, 5.2, 0x8d8d86);
    for (const pz of [94.6, 97.4]) {
      box(ix, 0.18, pz, 0.6, 1.5, 0.45, M(RED, 0.4)); box(ix, 1.2, pz - 0.01, 0.5, 0.3, 0.46, M(0x1b1f24, 0.3), false); box(ix, 1.28, pz - 0.24, 0.34, 0.12, 0.02, new THREE.MeshBasicMaterial({ color: 0x66ff99 }), false, false);
      box(ix, 1.7, pz, 0.62, 0.08, 0.47, M(WH, 0.5), false); box(ix + 0.34, 0.9, pz, 0.06, 0.5, 0.1, DARK, false);
    }
  }
  // price pylon by the road (readable from both directions)
  box(88, 0, 90.2, 0.25, 6.2, 0.25, DARK);
  board(88, 6.2, 90.2, 3.8, 1.5, labelTex([['⛽ GAS', 66, 44], ['PETROL $1.20 · ប្រេង', 28, 100]], 512, 128, '#b71c1c', '#ffe08a'));
  // convenience store x 120..132, z 94..106, glass front towards the pumps (west)
  const SWM = M(0xe9e6df, 0.8);
  wall('z', 120, 94, 106, [win(96.8, 3, 0.9, 2.3), dr(100, 1.4), win(103.4, 3, 0.9, 2.3)], 0, SWM);
  wall('z', 132, 94, 106, [], 0, SWM);
  wall('x', 94, 120, 132, [win(126, 5, 0.9, 2.3)], 0, SWM); wall('x', 106, 120, 132, [], 0, SWM);
  box(126, 3.0, 100, 13.5, 0.3, 13.5, M(RED, 0.6), false);
  box(126, 0, 100, 11.6, 0.04, 11.6, 0xcfd2d6, false, false);
  board(119.9, 3.5, 100, 8, 1.2, labelTex([['MINI MART', 62, 44], ['ហាងទំនិញ · 24h', 34, 98]], 512, 128, '#14532d', '#ffffff')).rotation.y = Math.PI / 2;
  box(124, 0, 102.6, 0.8, 1.05, 4.2, 0x5b3a26); box(124, 1.05, 102.6, 1.0, 0.06, 4.4, 0xe8e1d4, false);   // checkout counter
  box(130.8, 0, 97, 0.7, 1.9, 3.6, 0x4b5563); box(130.8, 0, 103, 0.7, 1.9, 3.6, 0x4b5563);                 // shelves along the east wall
  box(128, 0, 100, 0.7, 1.4, 3.2, 0x4b5563);
  box(94, 0, 105, 1.4, 1.0, 1.4, 0x3a3d42); box(94, 1.0, 105, 1.5, 0.1, 1.5, 0xf4f1ea, false);          // air / water stand
  [[84.5, 108], [124, 109]].forEach(([x, z]) => tree(x, z, 1));
}
const gasClerk = createCharacter({ ...common, kind: 'girl', name: 'Cashier', look: pick(LOOKS.girl), at: [125.3, 102.6] });
gasClerk.script([{ x: 125.3, z: 102.6, face: -Math.PI / 2, tag: 'Cashier ⛽', until: () => false }], () => {});

/* ================= FRUIT ROAD (the z = 60 side road continues east) + FRUIT SHOP ================= */
const FRUIT = { x: 152, z: 41, price: 250 };      // the fruit BUYING point (left of the shop as seen from the road)
{
  const X0 = 56, X1 = 141, CX = (X0 + X1) / 2, LEN = X1 - X0, RED = 0xd62828, WH = 0xf4f1ea;
  box(CX, 0, 60, LEN, 0.03, 6, ASPH, false, false);                                                     // road x 56 .. 141
  for (let x = X0 + 2; x < X1 - 1; x += 4) box(x, 0.035, 60, 1.8, 0.01, 0.15, WHITE, false, false);
  for (const sg of [-1, 1]) box(CX, 0, 60 + sg * 3.7, LEN, 0.06, 1.4, 0xbdb8ae, false, false);
  for (let x = 68, i = 0; x < X1 - 6; x += 16, i++) {                                                   // street lamps
    const sz = i % 2 ? 55.2 : 64.8, dir = sz > 60 ? -1 : 1;
    box(x, 0, sz, 0.12, 4.2, 0.12, DARK); box(x, 4.1, sz + dir * 0.5, 0.12, 0.1, 1.1, DARK, false);
    box(x, 4.0, sz + dir * 0.9, 0.25, 0.12, 0.35, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);
  }
  for (let x = 62; x < X1 - 8; x += 12) { tree(x, 51.5, 1); tree(x + 6, 68.5, 1.05); }
  box(156, 0, 60, 36, 0.015, 28, 0xcfc8bb, false, false);                                               // plaza x 138 .. 174
  // ---- the shop: open front with a striped awning, back + side walls, display tables of fruit ----
  const SW = M(0xf3e6c8, 0.8);
  box(153, 0, 60, 14, 0.05, 18, repMat(woodTex, 7, 9), false, false);                                   // wooden floor x 146 .. 160
  wall('x', 51, 146, 160, [win(153, 3, 0.9, 2.2)], 0, SW); wall('x', 69, 146, 160, [win(153, 3, 0.9, 2.2)], 0, SW);
  wall('z', 160, 51, 69, [win(55, 3, 0.9, 2.2), win(65, 3, 0.9, 2.2)], 0, SW);
  box(152.5, 3.0, 60, 19, 0.3, 20, M(0x7a4a2b, 0.7), false);                                            // roof x 143 .. 162
  for (const pz of [51.3, 56, 60, 64, 68.7]) box(143.4, 0, pz, 0.14, 3.0, 0.14, DARK);                  // awning posts
  for (let i = 0; i < 10; i++) box(144.3, 2.62, 51.9 + i * 1.8, 2.8, 0.1, 1.8, i % 2 ? WH : RED, false, false);   // striped awning
  const tx = labelTex([['🍉 FRUIT SHOP', 58, 46], ['ហាងលក់ផ្លែឈើស្រស់ៗ', 40, 96]], 512, 128, '#14532d', '#ffffff');
  box(142.6, 3.05, 60, 0.14, 1.1, 9, [DARK, new THREE.MeshBasicMaterial({ map: tx }), DARK, DARK, DARK, DARK], false);   // sign facing the road (-x face)
  for (const tz of [54, 60, 66]) box(149, 0, tz, 1.3, 0.8, 4.6, M(0x9a6b3c, 0.8));                       // display tables
  box(156, 0, 60, 1.0, 1.0, 6, M(0x5b3b22, 0.7)); box(156, 1.0, 60, 1.1, 0.06, 6.2, M(0xd8c9a8, 0.6), false);   // counter
  box(156, 1.06, 58.6, 0.4, 0.25, 0.4, DARK, false);                                                     // cash register
  for (const cz of [54, 66]) for (let i = 0; i < 2; i++) box(159.2, i * 0.5, cz + (i ? 0.3 : 0), 1.0, 0.5, 2.2, M(0xb98a5a, 0.8));   // crates against the back wall
  // ---- fruit buying booth (ទទួលទិញផ្លែឈើ) on the left of the shop: x 146..160, z 34..46 ----
  box(156, 0, 39, 36, 0.015, 14, 0xcfc8bb, false, false);                                               // plaza extension z 32 .. 46
  box(153, 0, 40, 14, 0.05, 12, repMat(woodTex, 7, 6), false, false);
  wall('z', 160, 34, 46, [win(40, 3, 0.9, 2.2)], 0, SW); wall('x', 34, 146, 160, [win(153, 3, 0.9, 2.2)], 0, SW); wall('x', 46, 146, 160, [win(153, 3, 0.9, 2.2)], 0, SW);
  box(152.5, 3.0, 40, 19, 0.3, 14, M(0x1e4b7a, 0.7), false);                                              // blue roof
  for (const pz of [33.4, 37, 40, 43, 46.6]) box(143.4, 0, pz, 0.14, 3.0, 0.14, DARK);
  for (let i = 0; i < 7; i++) box(144.3, 2.62, 34.2 + i * 1.75, 2.8, 0.1, 1.75, i % 2 ? WH : 0x2563eb, false, false);   // blue/white awning
  const tb = labelTex([['⚖ ទទួលទិញផ្លែឈើ', 50, 44], ['BUYING FRUIT · ចេក $2.50/ស្និត', 34, 96]], 512, 128, '#1e3a8a', '#ffffff');
  box(142.6, 3.05, 40, 0.14, 1.1, 8, [DARK, new THREE.MeshBasicMaterial({ map: tb }), DARK, DARK, DARK, DARK], false);
  box(150, 0, 40, 1.0, 1.0, 6, M(0x5b3b22, 0.7)); box(150, 1.0, 40, 1.1, 0.06, 6.2, M(0xd8c9a8, 0.6), false);   // buying counter
  box(150, 1.06, 38.2, 0.7, 0.05, 0.7, 0x888d94, false); box(150, 1.11, 38.2, 0.12, 0.3, 0.12, 0x555a61, false); box(150, 1.4, 38.2, 0.6, 0.05, 0.4, 0xdddddd, false);   // scale
  for (let i = 0; i < 6; i++) box(158.8, (i % 2) * 0.5, 36 + (i >> 1) * 2.4, 1.0, 0.5, 2.0, M(0xb98a5a, 0.8));   // empty crates for the fruit bought
  // all the fruit as ONE vertex-coloured mesh (cheap on phones)
  const P = [], N = [], C = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), v = new THREE.Vector3(), sv = new THREE.Vector3(), cl = new THREE.Color();
  const SPH = new THREE.SphereGeometry(0.5, 8, 6), CAP = new THREE.CapsuleGeometry(0.03, 0.14, 2, 6);
  const add = (geo, hex, x, y, z, sx, sy, sz, rz = 0) => {
    eu.set(0, 0, rz); q.setFromEuler(eu); m4.compose(v.set(x, y, z), q, sv.set(sx, sy, sz));
    let g = geo.clone(); if (g.index) g = g.toNonIndexed(); g.applyMatrix4(m4); cl.set(hex);
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i++) { P.push(p[i]); N.push(n[i]); } for (let i = 0; i < p.length / 3; i++) C.push(cl.r, cl.g, cl.b);
  };
  const pile = (tz, kinds) => kinds.forEach(([hex, r, ox, oz, nx, nz, sy, y0]) => {                         // grid of round fruit
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) add(SPH, hex, 149 + ox + (a - (nx - 1) / 2) * r * 1.15, 0.8 + (y0 || 0) + r / 2, tz + oz + (b - (nz - 1) / 2) * r * 1.15, r, r * (sy || 1), r);
  });
  pile(54, [[0xff8c1a, 0.17, -0.3, -1.4, 3, 4], [0xd62828, 0.15, -0.3, 0, 3, 4], [0x8bc34a, 0.15, -0.3, 1.4, 3, 4]]);                // oranges / apples / limes
  pile(60, [[0x2e7d32, 0.5, 0, -1.4, 1, 3, 0.85], [0xf4d03f, 0.2, 0, 0.3, 2, 3, 1.2], [0xe91e63, 0.18, 0, 1.5, 2, 3, 1.1]]);            // watermelons / pineapples-ish / dragon fruit
  pile(66, [[0xffc107, 0.2, -0.3, -1.4, 3, 3, 1.15], [0x7b1fa2, 0.12, -0.3, 0, 3, 5], [0xff7043, 0.18, -0.3, 1.4, 3, 3, 1.1]]);       // mangoes / grapes / papayas
  for (let i = 0; i < 8; i++) add(CAP, 0xf1c40f, 156.1, 1.2 + (i % 2) * 0.02, 57.9 + i * 0.5, 1.8, 1.8, 1.8, Math.PI / 2 + ((i % 3) - 1) * 0.2);   // bananas on the counter
  for (const cz of [54, 66]) { pile0(cz); }
  function pile0(cz) { for (let a = 0; a < 2; a++) for (let b = 0; b < 4; b++) { add(SPH, 0xd62828, 159.2 + (a - 0.5) * 0.3, 0.55 + 0.2, cz - 0.8 + b * 0.5, 0.26, 0.26, 0.26); add(SPH, 0xff8c1a, 159.2 + (a - 0.5) * 0.3, 1.05 + 0.2, cz - 0.8 + b * 0.5 + 0.3, 0.26, 0.26, 0.26); } }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  scene.add(new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
}
const SELL_C = { x: 140.5, z: 41, r: 1.8 };                                 // red circle in front of the buying booth: park the loaded cart inside it
{ const red = new THREE.Mesh(new THREE.CylinderGeometry(SELL_C.r, SELL_C.r, 0.02, 32), new THREE.MeshBasicMaterial({ color: 0xd62828 })), inn = new THREE.Mesh(new THREE.CylinderGeometry(SELL_C.r - 0.22, SELL_C.r - 0.22, 0.02, 32), new THREE.MeshBasicMaterial({ color: 0xe8e2d4 }));
  red.position.set(SELL_C.x, 0.03, SELL_C.z); inn.position.set(SELL_C.x, 0.045, SELL_C.z); scene.add(red, inn); }
const cartInCircle = () => Math.hypot(cartObj.g.position.x - SELL_C.x, cartObj.g.position.z - SELL_C.z) < SELL_C.r;
const inCircle = (x, z, r) => Math.hypot(x - SELL_C.x, z - SELL_C.z) < r;
const sellLoads = () => { const L = []; if (cartLoad.length && cartInCircle()) L.push(cartLoad); trucks().forEach(v => { if (v.load.length && inCircle(v.x, v.z, SELL_C.r + 0.6)) L.push(v.load); }); return L; };
const totalLoad = () => cartLoad.length + trucks().reduce((a, v) => a + v.load.length, 0);
const nearFruitShop = () => Math.hypot(P.x - SELL_C.x, P.z - SELL_C.z) < 8 && sellLoads().length > 0;
const needCircle = () => totalLoad() > 0 && cartFree() && Math.hypot(P.x - SELL_C.x, P.z - SELL_C.z) < 9 && sellLoads().length === 0;
const canSellFruit = () => cartFree() && nearFruitShop();
const sellCount = () => sellLoads().reduce((a, l) => a + l.length, 0);
function fruitSell() {                                                   // sell every banana bunch on the cart / truck standing inside the red circle
  if (!canSellFruit()) return false;
  let n = 0; sellLoads().forEach(l => { n += l.length; l.forEach(b => b.removeFromParent()); l.length = 0; if (l.tgt) farmHook('loadChanged', { tgt: l.tgt, act: 'clear' }); });
  save.money += n * FRUIT.price; saveGame(); updateMoney(true); toast('🍌 លក់ចេក ' + n + ' ស្និត +' + fmt(n * FRUIT.price)); return true;
}

/* ---- fruit shop + buying booth: a seller behind each counter, customers walking in and out ---- */
const fr = { sellers: null, bots: [], nextShop: 3, nextBuy: 8 };
function frSpawn(kindShop) {
  const kind = Math.random() < 0.5 ? 'girl' : 'boy', c = createCharacter({ ...common, kind, name: pick(NAMES[kind]), look: pick(LOOKS[kind]), at: kindShop ? [136, 57] : [136, 56.8] });
  fr.bots.push(c); const pts = [];
  if (kindShop) {                                                          // browse the tables, pay at the counter, leave
    const tz = pick([54, 60, 66]), tz2 = pick([54, 60, 66]), via = z => z < 59 ? 57 : 63;
    pts.push({ x: 146, z: 57 });
    pts.push({ x: 147.3, z: via(tz) }, { x: 147.3, z: tz, face: Math.PI / 2, wait: 3 + Math.random() * 4, tag: 'ជ្រើសរើសផ្លែឈើ 🍊' });
    if (tz2 !== tz) pts.push({ x: 147.3, z: via(tz2) }, { x: 147.3, z: tz2, face: Math.PI / 2, wait: 2 + Math.random() * 3, tag: 'ជ្រើសរើសផ្លែឈើ 🍎' });
    pts.push({ x: 147.3, z: 57 }, { x: 154.3, z: 57 }, { x: 154.4, z: 60, face: Math.PI / 2, wait: 3, tag: 'ទិញផ្លែឈើ 🍉' }, { x: 154.3, z: 57 }, { x: 147.3, z: 57 }, { x: 138, z: 57 }, { x: 132, z: 57 });
  } else {                                                                 // walk up to the buying counter with a basket of fruit, sell it, leave
    pts.push({ x: 140, z: 48 }, { x: 146, z: 41.5 }, { x: 148.4, z: 41.5, face: Math.PI / 2, wait: 3.5 + Math.random() * 3, tag: 'លក់ផ្លែឈើ 🍌' }, { x: 146, z: 41.5 }, { x: 140, z: 48 }, { x: 134, z: 56.8 });
  }
  c.script(pts, () => { c.dispose(); fr.bots.splice(fr.bots.indexOf(c), 1); });
}
function fruitStep(dt) {
  fr.bots.forEach(c => c.update(dt));
  if (fr.sellers) fr.sellers.forEach(c => c.update(dt));
  if (Math.hypot(P.x - 150, P.z - 50) > 150) return;
  if (!fr.sellers) {
    const mk = (x, z, tag) => { const c = createCharacter({ ...common, kind: 'girl', name: 'Seller', look: pick(LOOKS.girl), at: [x, z] }); c.script([{ x, z, face: -Math.PI / 2, tag, until: () => false }], () => {}); return c; };
    fr.sellers = [mk(157.4, 60, 'អ្នកលក់ 🍉'), mk(151.4, 40, 'អ្នកទិញផ្លែឈើ ⚖')];
  }
  fr.nextShop -= dt; fr.nextBuy -= dt;
  const nb = fr.bots.length;
  if (fr.nextShop <= 0) { fr.nextShop = 9 + Math.random() * 9; if (nb < 5) frSpawn(true); }
  if (fr.nextBuy <= 0) { fr.nextBuy = 14 + Math.random() * 12; if (nb < 5) frSpawn(false); }
}
/* ================= POOL HALL BOTS ================= */
const hall = { seeded: false, next: 4, bots: [] };
const hallDoor = doors.find(d => Math.abs(d.pos.x + 176) < 0.3 && Math.abs(d.pos.z - 84) < 0.3);
function spawnPoolBot(T, spot, seed) {
  const kind = Math.random() < 0.5 ? 'girl' : 'boy', look = pick(LOOKS[kind]), name = pick(NAMES[kind]);
  spot.taken = true;
  const c = createCharacter({ ...common, kind, name, look, at: seed ? [spot.x, spot.z] : [-150, 84] });
  c.pool = true; hall.bots.push(c);
  let end = 0, st = 'wait', t = 0, hit = false;
  const me = c;
  let wps = [], me2 = null;
  const anim = dt => {
    t += dt;
    if (st === 'wait') {
      c.play(0.3, 0); c.setFace(null);
      if (performance.now() >= end && !T.shooter && !T.moving) {                      // time to leave: walk back to our spot around the table
        const pp = c.getPose(); wps = T.ringPath(pp.x - T.cx, pp.z - T.cz, spot.x - T.cx, spot.z - T.cz).slice(1); wps.push([spot.x - T.cx, spot.z - T.cz]); st = 'back'; return;
      }
      const turn = !T.shooter && !T.moving && performance.now() < end && (T.last !== me || T.bots.length < 2);
      if (turn) {
        const sh = T.plan();
        if (sh) {
          T.shooter = me; T.pending = true;
          const pp = c.getPose ? c.getPose() : null, px = (pp ? pp.x : spot.x) - T.cx, pz = (pp ? pp.z : spot.z) - T.cz;
          wps = T.ringPath(px, pz, sh.sx, sh.sz).slice(1); st = 'walk'; t = 0;
        }
      }
    } else if (st === 'walk') {
      c.play(0.3, 0);
      if (!c.walking()) { const w = wps.shift(); if (w) c.walkTo(T.cx + w[0], T.cz + w[1]); else { c.setFace(T.shot.face); st = 'turn'; t = 0; } }
    } else if (st === 'back') {
      c.play(0.3, 0); if (!c.walking()) { const w = wps.shift(); if (w) c.walkTo(T.cx + w[0], T.cz + w[1]); else { c.setFace(null); st = 'done'; } }
    } else if (st === 'turn') {
      c.play(0.3, 0); if (t > 0.5) { st = 'aim'; t = 0; hit = false; }
    } else if (st === 'aim') {
      const e = Math.min(1, t / 0.8); c.play(0.3 + 0.7 * e, Math.sin(t * 2.2) * 0.3 - 0.2);
      if (t > 2.2) { st = 'stroke'; t = 0; }
    } else if (st === 'stroke') {
      const k = Math.min(1, t / 0.3); c.play(1, -1 + 2 * k);
      if (k >= 1 && !hit) { hit = true; T.shoot(); }
      if (t > 0.7) { st = 'rest'; t = 0; }
    } else if (st === 'rest') {
      c.play(Math.max(0.3, 1 - t), 1);
      if (t > 0.8 && !T.moving) { T.shooter = null; T.last = me; st = 'wait'; t = 0; }
    }
  };
  const sz = spot.z, tz = T.cz;
  const pts = [];
  if (!seed) pts.push({ x: -166, z: 84 }, { x: -179, z: 84, door: hallDoor }, { x: -185, z: 84 });
  if (!seed) pts.push({ x: -185, z: sz });
  pts.push({ x: spot.x, z: spot.z, face: spot.face, tag: 'Playing pool 🎱',
    arrive: () => { c.setTool(true); T.bots.push(c); end = performance.now() + (30 + Math.random() * 25) * 1000; },
    anim, until: () => performance.now() > end && !T.moving && T.shooter !== me && st === 'done',
    after: () => { c.setFace(null); c.setTool(false); T.bots.splice(T.bots.indexOf(c), 1); if (T.shooter === me) T.shooter = null; if (T.last === me) T.last = null; spot.taken = false; } },
    { x: -185, z: sz }, { x: -185, z: 84 }, { x: -166, z: 84, door: hallDoor }, { x: -150, z: 84 });
  c.script(pts, () => { c.dispose(); hall.bots.splice(hall.bots.indexOf(c), 1); });
}
/* ---- hall guests (sit at the lounge tables / bar stools) + bartender ---- */
hall.crowd = []; hall.gnext = 3; hall.bartender = null;
const loungeSeats = [], barSeats = [];
[-180, -178].forEach(x => { sitSpot(x, 87.6, 0, Math.PI, x, 86.6, null); loungeSeats.push(spots[spots.length - 1]); sitSpot(x, 89.2, 0, 0, x, 90.2, null); loungeSeats.push(spots[spots.length - 1]); });
[-183.5, -182, -180.5, -179].forEach(x => { sitSpot(x, 78.7, 0.25, 0, x, 79.9, null); barSeats.push(spots[spots.length - 1]); });
function makePlate() {
  const p = new THREE.Group();
  const d = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.012, 14), new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.5 }));
  const f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 6), new THREE.MeshStandardMaterial({ color: pick([0xf2e9c9, 0xc97b3c, 0x8bbf5a]), roughness: 0.8 })); f.scale.y = 0.6; f.position.y = 0.015;
  p.add(d, f); return p;
}
function spawnHallGuest(seat, bar, seed) {
  const kind = Math.random() < 0.5 ? 'girl' : 'boy', look = pick(LOOKS[kind]), name = pick(NAMES[kind]);
  seat.taken = name;
  const c = createCharacter({ ...common, kind, name, look, at: seed ? [seat.ex, seat.ez] : [-150, 84] });
  hall.crowd.push(c);
  const stay = 25 + Math.random() * 30, tag = bar ? 'Eating 🍽' : 'Chilling 🥤';
  const pts = [];
  if (!seed) pts.push({ x: -166, z: 84 }, { x: -179, z: 84, door: hallDoor });
  pts.push({ x: seat.ex, z: seat.ez, sit: seat, dur: stay, tag, arrive: () => { if (bar) c.setHold(makePlate()); else c.setCup(true); } },
    { x: -179, z: 84 }, { x: -166, z: 84, door: hallDoor }, { x: -150, z: 84 });
  c.script(pts, () => { seat.taken = null; c.dispose(); hall.crowd.splice(hall.crowd.indexOf(c), 1); });
}
function spawnBartender() {
  const c = createCharacter({ ...common, kind: 'girl', name: 'Bar', look: pick(LOOKS.girl), at: [-181, 76.75] });
  hall.bartender = c; hall.crowd.push(c);
  let t = 0, nx = 4;
  c.script([{ x: -181, z: 76.75, face: 0, tag: 'Bartender 🍹', until: () => false, anim: dt => {
    t += dt; c.setFace(0);
    if (!c.walking() && t > nx) { t = 0; nx = 4 + Math.random() * 6; c.walkTo(-183 + Math.random() * 4, 76.75); }
  } }], () => {});
}
/* ================= SOUTH ROAD EXTENSION + FAMILY PARK (the cross road beside the car & moto shop continues south to a park) ================= */
// the cross road (x -139 .. -133) used to dead-end at z -100; it now runs on to the park gate at z -204
const parkAnims = []; let parkT = 0; function parkStep(dt) { parkT += dt; for (const f of parkAnims) f(dt, parkT); }                                                                         // small per-frame animations (fountain, ferris wheel)
{
  const RX = -136, Z0 = -100, Z1 = -204, PAV = 0xd8cfc0, PAV2 = 0xc9bfae, GRASS2 = 0x4f9a3b;
  const B = (x, y, z, w, h, d, mat, col = false, cast = true) => box(x, y, z, w, h, d, mat, col, cast);
  box(RX, 0, (Z0 + Z1) / 2, 6, 0.05, Math.abs(Z1 - Z0) + 0.4, ASPH, false, false);                  // the road
  for (let z = Z0 - 2; z > Z1 + 2; z -= 4) B(RX, 0.06, z, 0.15, 0.01, 1.8, WHITE);                  // dashed centre line
  for (const sx of [-1, 1]) B(RX + sx * 3.7, 0, (Z0 + Z1) / 2, 1.4, 0.07, Math.abs(Z1 - Z0) + 0.4, 0xbdb8ae);   // sidewalks
  for (let z = Z0 - 10, i = 1; z > Z1 + 6; z -= 14, i++) {                                            // street lamps + trees along the new stretch
    const sx = i % 2 ? -139.2 : -132.8, dir = sx < RX ? 1 : -1;
    box(sx, 0, z, 0.12, 4.2, 0.12, DARK); box(sx + dir * 0.5, 4.1, z, 1.1, 0.1, 0.12, DARK, false); box(sx + dir * 0.9, 4.0, z, 0.35, 0.12, 0.25, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false);
    tree(i % 2 ? -142.5 : -129.5, z - 7, 1 + (i % 3) * 0.1);
  }
  // direction sign at the old dead end
  box(-131.6, 0, -106, 0.12, 2.4, 0.12, DARK);
  board(-131.6, 2.4, -106, 4.2, 1.0, labelTex([['▼ PARK · 100 m', 46, 40], ['🌳 សួនកំសាន្ត', 34, 88]], 512, 128, '#14532d', '#ffffff')).rotation.y = Math.PI;
  // ---- park gate: bollards across the road (people pass, vehicles do not) + an arch with the sign ----
  for (let k = -2; k <= 2; k++) box(RX + k * 1.2, 0, Z1 + 0.4, 0.28, 0.9, 0.28, [0xc0392b, 0xc0392b, 0xffffff, 0xffffff, 0xc0392b, 0xc0392b]);
  for (const sx of [-1, 1]) { box(RX + sx * 4.2, 0, Z1, 0.7, 4.6, 0.7, 0xe9e6df); box(RX + sx * 4.2, 4.6, Z1, 0.9, 0.2, 0.9, 0x1d3557, false); }
  box(RX, 4.6, Z1, 9.6, 0.5, 0.6, 0x1d3557, false);
  board(RX, 5.2, Z1 + 0.2, 8.4, 1.5, labelTex([['FAMILY PARK', 76, 58], ['សួនច្បារកំសាន្ត', 44, 118]], 768, 160, '#14532d', '#ffd43b')).rotation.y = Math.PI;
  // ---- the park: x -184 .. -88, z -204 .. -252 (grass is already there; paths, hedge, features on top) ----
  const PX0 = -184, PX1 = -88, PZ0 = -204, PZ1 = -252, PCX = (PX0 + PX1) / 2, PCZ = (PZ0 + PZ1) / 2;
  box(PCX, 0, PCZ, PX1 - PX0, 0.012, PZ0 - PZ1, GRASS2, false, false);                                // a slightly different green marks the park
  box(RX, 0.014, -228, 5, 0.02, 48, PAV, false, false);                                                // main promenade
  box(PCX, 0.016, -226, PX1 - PX0 - 6, 0.02, 3.2, PAV, false, false);                                  // cross path
  box(-166, 0.016, -240, 3, 0.02, 20, PAV2, false, false); box(-106, 0.016, -240, 3, 0.02, 20, PAV2, false, false);   // side paths down to the far lawns
  // low hedge around the park (gaps at the gate)
  const hedge = 0x2f7d32;
  box((PX0 + RX - 4) / 2, 0, PZ0, RX - 4 - PX0, 0.9, 0.6, hedge, true); box((PX1 + RX + 4) / 2, 0, PZ0, PX1 - RX - 4, 0.9, 0.6, hedge, true);
  box(PCX, 0, PZ1, PX1 - PX0, 0.9, 0.6, hedge, true); box(PX0, 0, PCZ, 0.6, 0.9, PZ0 - PZ1, hedge, true); box(PX1, 0, PCZ, 0.6, 0.9, PZ0 - PZ1, hedge, true);
  // lamps along the promenade and the cross path
  const lamp = (x, z) => { box(x, 0, z, 0.12, 3.6, 0.12, DARK); box(x, 3.5, z, 0.4, 0.14, 0.4, DARK, false); box(x, 3.3, z, 0.28, 0.22, 0.28, new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), false, false); };
  for (const z of [-210, -218, -234, -242]) { lamp(RX - 3.2, z); lamp(RX + 3.2, z); }
  for (const x of [-176, -156, -116, -96]) lamp(x, -224.2);
  // flower beds
  const bed = (x, z, w, d, cols) => { box(x, 0, z, w, 0.25, d, 0x8d6e63, true); for (let i = 0; i < 9; i++) box(x - w / 2 + 0.35 + (i % 3) * (w - 0.7) / 2, 0.25, z - d / 2 + 0.35 + Math.floor(i / 3) * (d - 0.7) / 2, 0.3, 0.3, 0.3, cols[i % cols.length], false, false); };
  bed(-146, -212, 3.2, 2.2, [0xff4d6d, 0xffd43b, 0xff9f1c]); bed(-126, -212, 3.2, 2.2, [0xc77dff, 0xffffff, 0xff6b9d]);
  bed(-146, -240, 3.2, 2.2, [0xffd43b, 0xff4d6d]); bed(-126, -240, 3.2, 2.2, [0xffffff, 0xc77dff]);
  // benches (each seats two): along the promenade, facing it
  const bench = (x, z, face) => {
    const ns = face === 'N' || face === 'S', f = { N: [0, -1, 0], S: [0, 1, Math.PI], W: [-1, 0, Math.PI / 2], E: [1, 0, -Math.PI / 2] }[face];
    const w = ns ? 1.9 : 0.55, d = ns ? 0.55 : 1.9;
    box(x, 0.42, z, w, 0.08, d, 0x8a5a2b, false); box(x - f[0] * 0.22 * (ns ? 0 : 1), 0.5, z - f[1] * 0.22 * (ns ? 1 : 0), ns ? w : 0.1, 0.5, ns ? 0.1 : d, 0x8a5a2b, false);   // seat + back (behind the seat)
    for (const o of [-0.8, 0.8]) box(ns ? x + o : x, 0, ns ? z : z + o, ns ? 0.1 : 0.45, 0.42, ns ? 0.45 : 0.1, 0x37474f, false);
    blk(x, z, w + 0.1, d + 0.1, 0, 0.5);
    for (const o of [-0.45, 0.45]) { const sx = ns ? x + o : x, sz = ns ? z : z + o; sitSpot(sx, sz, 0, f[2], sx + f[0] * 1.1, sz + f[1] * 1.1, null); }
  };
  for (const z of [-212, -220, -236, -244]) { bench(RX - 4.4, z, 'E'); bench(RX + 4.4, z, 'W'); }
  bench(-170, -228.6, 'S'); bench(-100, -228.6, 'S'); bench(-170, -223.4, 'N'); bench(-100, -223.4, 'N');
  // ---- central fountain at (RX, -226) ----
  {
    const FX = RX, FZ = -226, stone = M(0xcfcac0, 0.8), water = new THREE.MeshStandardMaterial({ color: 0x3aa0d8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82 });
    const mk = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    mk(new THREE.CylinderGeometry(4.3, 4.5, 0.7, 40), stone, FX, 0.35, FZ); mk(new THREE.CylinderGeometry(3.8, 3.8, 0.05, 40), water, FX, 0.62, FZ);
    mk(new THREE.CylinderGeometry(0.55, 0.8, 1.8, 16), stone, FX, 1.4, FZ); mk(new THREE.CylinderGeometry(1.9, 0.9, 0.35, 28), stone, FX, 2.2, FZ);
    mk(new THREE.CylinderGeometry(1.6, 1.6, 0.05, 28), water, FX, 2.4, FZ);
    const spray = mk(new THREE.ConeGeometry(0.35, 2.2, 12), new THREE.MeshBasicMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.55 }), FX, 3.6, FZ);
    const jets = []; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, j = mk(new THREE.ConeGeometry(0.1, 1.5, 8), new THREE.MeshBasicMaterial({ color: 0xcfeeff, transparent: true, opacity: 0.5 }), FX + Math.cos(a) * 2.6, 1.4, FZ + Math.sin(a) * 2.6); j.rotation.z = Math.cos(a) * 0.35; j.rotation.x = -Math.sin(a) * 0.35; jets.push(j); }
    blk(FX, FZ, 8.8, 8.8, 0, 0.8);
    parkAnims.push((dt, t) => { spray.scale.y = 1 + Math.sin(t * 3) * 0.18; spray.position.y = 3.6 + Math.sin(t * 3) * 0.2; jets.forEach((j, i) => { j.scale.y = 1 + Math.sin(t * 4 + i) * 0.2; }); water.opacity = 0.78 + Math.sin(t * 1.5) * 0.05; });
  }
  // ---- pond (east) at (-106, -214): a stone ring around dark deep water, with a calm surface, lily pads and stones ----
  {
    const PXC = -106, PZC = -214, RXo = 10.8, RZo = 6.6, RXi = 9.9, RZi = 5.8;
    const ell = (rx, rz, n = 48) => { const sh = new THREE.Shape(); for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; (k ? sh.lineTo : sh.moveTo).call(sh, Math.cos(a) * rx, Math.sin(a) * rz); } return sh; };
    const ringShape = ell(RXo, RZo), hole = ell(RXi, RZi); ringShape.holes.push(hole);
    const ring = new THREE.Mesh(new THREE.ExtrudeGeometry(ringShape, { depth: 0.3, bevelEnabled: false, curveSegments: 48 }), M(0xa39d92, 0.9));
    ring.rotation.x = -Math.PI / 2; ring.position.set(PXC, 0, PZC); ring.castShadow = true; ring.receiveShadow = true; scene.add(ring);   // stone rim, top at y 0.3
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshBasicMaterial({ color: 0x14506f })); bottom.rotation.x = -Math.PI / 2; bottom.scale.set(RXi, RZi, 1); bottom.position.set(PXC, 0.03, PZC); scene.add(bottom);
    const water = new THREE.MeshStandardMaterial({ color: 0x3aa6d8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.72, depthWrite: false });
    const surf = new THREE.Mesh(new THREE.CircleGeometry(1, 48), water); surf.rotation.x = -Math.PI / 2; surf.scale.set(RXi + 0.05, RZi + 0.05, 1); surf.position.set(PXC, 0.2, PZC); surf.renderOrder = 1; scene.add(surf);   // surface sits below the rim top: no shared plane, no flicker
    blk(PXC, PZC, RXo * 2, RZo * 2, 0, 0.7);
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + 0.4, pad = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.02, 12), M(0x3f9e45, 0.9)); pad.position.set(PXC + Math.cos(a) * (2 + k * 0.85), 0.225, PZC + Math.sin(a) * (1.1 + (k % 3) * 0.7)); scene.add(pad); }
    for (let k = 0; k < 9; k++) { const a = k * 0.7 + 0.2, st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4 + (k % 3) * 0.12, 0), M(0x8d8a84, 0.95)); st.position.set(PXC + Math.cos(a) * (RXo + 0.9), 0.25, PZC + Math.sin(a) * (RZo + 0.9)); st.castShadow = true; scene.add(st); }
    parkAnims.push((dt, t) => { surf.position.y = 0.2 + Math.sin(t * 1.2) * 0.012; });
  }
  // ---- playground (west): swings, slide, seesaw, sandbox ----
  {
    const RED = 0xe63946, YEL = 0xffd43b, BLU = 0x2563eb, GRN = 0x2f9e44;
    // swing set: two A-frame ends joined by a top bar (along x at z -214), two swings hanging from it
    const SX = -168, SZ = -214, TOPY = 3.0, FRAME = 0x3b82f6, CAP = 0xffd43b;
    for (const sx of [-3, 3]) {
      for (const sz of [-1, 1]) { const leg = box(SX + sx, 0, SZ, 0.16, 3.2, 0.16, FRAME, false); leg.position.set(SX + sx, 1.5, SZ + sz * 0.62); leg.rotation.x = -sz * 0.4; }   // slanted legs (A shape)
      blk(SX + sx, SZ, 0.5, 2.6, 0, 2.2);
    }
    box(SX, TOPY, SZ, 6.4, 0.18, 0.18, FRAME, false);                                         // top bar
    for (const sx of [-3.2, 3.2]) box(SX + sx, TOPY, SZ, 0.22, 0.22, 0.22, CAP, false);       // yellow caps
    const swings = [];
    for (const sx of [-1.3, 1.3]) {
      const g = new THREE.Group(); g.position.set(SX + sx, TOPY, SZ); scene.add(g);
      for (const o of [-0.32, 0.32]) { const r = new THREE.Mesh(G, mt(0xb8bcc4)); r.scale.set(0.03, 2.1, 0.03); r.position.set(o, -1.05, 0); g.add(r); }   // chains
      const seat = new THREE.Mesh(G, mt(RED)); seat.scale.set(0.8, 0.07, 0.34); seat.position.set(0, -2.12, 0); seat.castShadow = true; g.add(seat); swings.push(g);
    }
    // rideable: each swing is a sit spot whose position follows the swing (the seat code and the remote avatars read spot.x / z / by every frame).
    // The motion is a function of the wall clock, so every player's screen swings in step; it builds up while somebody sits on it and dies away afterwards.
    const SWL = 2.12, swingSpots = [];
    swings.forEach((g, i) => { sitSpot(g.position.x, SZ, TOPY - SWL + 0.035 - 0.45, 0, g.position.x, SZ - 1.8, null); const sp = spots[spots.length - 1]; sp.swing = { g, amp: 0, ph: i * 0.9 }; swingSpots.push(sp); });
    parkAnims.push(dt => {
      const now = Date.now() / 1000;
      for (const sp of swingSpots) {
        const w = sp.swing, target = sp.taken ? 0.62 : 0; w.amp += (target - w.amp) * Math.min(1, dt * (target > w.amp ? 0.9 : 0.35));
        const a = w.amp * Math.sin(now * 1.75 + w.ph); w.g.rotation.x = a;
        sp.x = sp.px; sp.z = SZ - SWL * Math.sin(a); sp.by = TOPY - SWL * Math.cos(a) + 0.035 - 0.45; sp.y = sp.by + 0.45;
      }
    });
    // slide: ladder tower + slope
    box(-158, 0, -222, 1.6, 0.15, 1.6, YEL, false); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(-158 + sx * 0.7, 0, -222 + sz * 0.7, 0.12, 2.4, 0.12, RED, false);
    box(-158, 2.4, -222, 1.8, 0.12, 1.8, YEL, false); blk(-158, -222, 1.7, 1.7, 0, 2.4);
    const sl = box(-158, 1.2, -224.6, 0.9, 0.08, 3.6, RED, false); sl.rotation.x = -0.58; sl.position.set(-158, 1.25, -224.55);
    for (let i = 0; i < 5; i++) box(-158, 0.3 + i * 0.45, -220.95, 1.0, 0.07, 0.1, DARK, false);
    // seesaw
    box(-168, 0, -224, 0.3, 0.5, 0.3, DARK, false); const ss = box(-168, 0.5, -224, 0.45, 0.1, 4.2, GRN, false); ss.rotation.x = 0.14;
    // sandbox
    box(-176, 0, -213, 5, 0.3, 0.2, 0x8d6e63, true); box(-176, 0, -219, 5, 0.3, 0.2, 0x8d6e63, true); box(-178.4, 0, -216, 0.2, 0.3, 6, 0x8d6e63, true); box(-173.6, 0, -216, 0.2, 0.3, 6, 0x8d6e63, true);
    box(-176, 0, -216, 4.6, 0.12, 5.6, 0xe6cf9a, false, false);
  }
  // ---- gazebo (east lawn) at (-110, -240) with benches inside ----
  {
    const GX = -110, GZ = -240;
    box(GX, 0, GZ, 7.2, 0.2, 7.2, 0xe9e6df, false); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(GX + sx * 3.2, 0.2, GZ + sz * 3.2, 0.3, 3.2, 0.3, 0xf1ece2, true);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(6, 2.2, 4), M(0xb23a48, 0.7)); roof.rotation.y = Math.PI / 4; roof.position.set(GX, 4.5, GZ); roof.castShadow = true; scene.add(roof);
    box(GX, 3.4, GZ, 7.0, 0.2, 7.0, 0xf1ece2, false);
    box(GX - 2.4, 0.2, GZ, 0.5, 0.45, 3.2, 0x8a5a2b, true); box(GX + 2.4, 0.2, GZ, 0.5, 0.45, 3.2, 0x8a5a2b, true);
    for (const o of [-0.8, 0.8]) { sitSpot(GX - 2.4, GZ + o, 0.2, -Math.PI / 2, GX - 1.2, GZ + o, null); sitSpot(GX + 2.4, GZ + o, 0.2, Math.PI / 2, GX + 1.2, GZ + o, null); }
  }
  // ---- picnic tables (west lawn) ----
  for (const [tx, tz] of [[-174, -240], [-162, -244]]) {
    box(tx, 0.75, tz, 2.0, 0.1, 1.0, 0x9c6b3a, true); box(tx, 0, tz, 0.2, 0.75, 0.9, 0x6b4a2f, false);
    for (const sz of [-1, 1]) { box(tx, 0.42, tz + sz * 0.9, 2.0, 0.08, 0.35, 0x8a5a2b, false); for (const o of [-0.5, 0.5]) sitSpot(tx + o, tz + sz * 0.9, 0, sz > 0 ? 0 : Math.PI, tx + o, tz + sz * 1.9, null); }
  }
  // ---- ferris wheel (far east) at (-94, -240): 8 open cabins (2 seats each, low walls so the riders show), turning slowly.
  // The angle is a function of the wall clock, so every player sees the same wheel; each seat is a sit spot that follows its cabin (like the swings). ----
  {
    const WX = -94, WZ = -240, WY = 9.9, R = 7.2, OM = 0.09, CF = -2.4, root = new THREE.Group(); root.position.set(WX, WY, WZ); root.rotation.y = Math.PI / 2; scene.add(root);
    const wheel = new THREE.Group(); root.add(wheel);
    const add = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; m.castShadow = true; return m; };
    for (const zz of [-1.0, 1.0]) { const rim = add(new THREE.TorusGeometry(R, 0.13, 8, 48), M(0xf8f9fa, 0.5), 0, 0, zz); wheel.add(rim); }
    for (let k = 0; k < 6; k++) wheel.add(add(new THREE.BoxGeometry(R * 2, 0.1, 0.1), M(0xe9ecef, 0.6), 0, 0, 0, k * Math.PI / 6));
    wheel.add(add(new THREE.CylinderGeometry(0.5, 0.5, 2.4, 16), M(0xd62828, 0.6), 0, 0, 0)); wheel.children[wheel.children.length - 1].rotation.x = Math.PI / 2;
    const cabCols = [0xe63946, 0xffd43b, 0x2563eb, 0x2f9e44, 0xff8c42, 0xc77dff, 0x06b6d4, 0xff6b9d], cabs = [], seatsW = [];
    const part = (g, c, sx, sy, sz, x, y, z, shadow) => { const m = new THREE.Mesh(G, mt(c)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = !!shadow; g.add(m); return m; };
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, hang = new THREE.Group(); hang.position.set(Math.cos(a) * R, Math.sin(a) * R, 0); const col = cabCols[k];
      part(hang, 0x333b45, 0.1, 0.4, 0.1, 0, -0.15, 0);                                   // hanger
      part(hang, col, 2.9, 0.1, 1.7, 0, -0.3, 0, true); part(hang, 0xffffff, 2.5, 0.05, 1.3, 0, -0.23, 0);   // roof
      for (const px of [-1.3, 1.3]) for (const pz of [-0.78, 0.78]) part(hang, 0xdddddd, 0.05, 1.55, 0.05, px, CF + 0.55 + 0.775, pz);   // roof posts
      part(hang, 0x4a4f57, 2.6, 0.1, 1.6, 0, CF - 0.05, 0, true);                         // floor
      for (const pz of [-0.78, 0.78]) part(hang, col, 2.6, 0.55, 0.06, 0, CF + 0.275, pz);   // low side walls (riders show above them)
      for (const px of [-1.27, 1.27]) part(hang, col, 0.06, 0.55, 1.6, px, CF + 0.275, 0);
      part(hang, 0x2b2d33, 2.2, 0.44, 0.5, 0, CF + 0.22, 0.3); part(hang, 0x2b2d33, 2.2, 0.5, 0.1, 0, CF + 0.7, 0.62);   // bench + backrest
      wheel.add(hang); cabs.push(hang);
      for (const lx of [-0.55, 0.55]) { sitSpot(WX + 0.3, WZ, CF, Math.PI / 2, WX - 2.6, WZ, null); const sp = spots[spots.length - 1]; sp.wheel = { k, lx }; sp.r = 2.4; sp.vy = 1.3; seatsW.push(sp); }
    }
    for (const zz of [-1.3, 1.3]) for (const s of [-1, 1]) { const leg = add(new THREE.BoxGeometry(0.3, 10.3, 0.3), M(0x1d3557, 0.6), s * 2.4, -WY / 2 + 0.05, zz, -s * 0.27); root.add(leg); }
    for (const zz of [-1.3, 1.3]) for (const s of [-1, 1]) blk(WX + zz, WZ + s * 4.4, 0.7, 0.7, 0, 10);
    box(WX, 0, WZ, 5, 0.12, 12, 0xcfc8bb, false, false);
    parkAnims.push(() => {
      const rot = (Date.now() / 1000 * OM) % (Math.PI * 2);
      wheel.rotation.z = rot; for (const c of cabs) c.rotation.z = -rot;
      for (const sp of seatsW) {
        const th = sp.wheel.k * Math.PI / 4 + rot, cx = Math.cos(th) * R, cy = Math.sin(th) * R;
        sp.px = sp.x = WX + 0.3; sp.pz = sp.z = WZ - (cx + sp.wheel.lx);
        sp.by = WY + cy + CF + 0.03; sp.y = sp.by + 0.45; sp.ex = WX - 2.6; sp.ez = Math.max(WZ - 3, Math.min(WZ + 3, sp.z));
      }
    });
  }
  // ---- trees: ring around the lawns ----
  [[-178, -210], [-178, -232], [-178, -248], [-150, -248], [-122, -250], [-92, -250], [-92, -232], [-120, -206], [-150, -206], [-186, -222], [-170, -206], [-100, -206], [-130, -250], [-148, -232], [-124, -232], [-84, -222]].forEach(([x, z], i) => tree(x, z, 1 + (i % 4) * 0.12));
}

const schoolRooms = [];   // { cx, seats } per classroom: the student desks (spot objects), used by the teaching lesson
/* ================= SCHOOL ROAD (the z = 60 fruit road branches off to the left, runs straight on) + PRIMARY SCHOOL ================= */
// Branch at x = 104 (6 m road, x 101..107) leaving the fruit road to the left (toward -z) and running 169 m to the school gate at z = -112.
// School compound x 64..144, z -112 .. -196: 4 classrooms (desks you can sit at), verandah with benches, flag, football pitch and basketball court.
// Nothing here is created before anything that already existed: its doors / seats are appended at the end of the door and seat lists.
{
  const RX = 104, ZJ = 57, ZE = -112, CZ = (ZJ + ZE) / 2, LEN = ZJ - ZE;
  const GLOWM = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
  box(RX, 0, CZ, 6, 0.03, LEN, ASPH, false, false);                                                      // the road
  box(RX, 0, 56.3, 6, 0.065, 1.4, ASPH, false, false);                                                   // crosses the fruit road's sidewalk
  for (let z = 53; z > ZE + 3; z -= 4) box(RX, 0.035, z, 0.15, 0.01, 1.8, WHITE, false, false);           // dashed centre line
  for (const sg of [-1, 1]) box(RX + sg * 3.7, 0, (55.6 + ZE) / 2, 1.4, 0.06, 55.6 - ZE, 0xbdb8ae, false, false);   // sidewalks
  for (let i = 0; i < 6; i++) box(RX - 2.5 + i, 0.035, -106, 0.55, 0.01, 2.4, WHITE, false, false);       // zebra crossing in front of the gate
  let li = 0; for (let z = 44; z > ZE + 6; z -= 18, li++) {                                              // street lamps, alternating sides
    const sx = li % 2 ? RX + 3.7 : RX - 3.7, dir = li % 2 ? -1 : 1;
    box(sx, 0, z, 0.12, 4.2, 0.12, DARK); box(sx + dir * 0.5, 4.1, z, 1.1, 0.1, 0.12, DARK, false); box(sx + dir * 0.9, 4.0, z, 0.35, 0.12, 0.25, GLOWM, false, false);
  }
  for (let z = 40, i = 0; z > ZE + 8; z -= 20, i++) { tree(RX - 9.5, z - (i % 2) * 4, 1 + (i % 3) * 0.1); tree(RX + 9.5, z - 10 + (i % 2) * 3, 1.05 + (i % 2) * 0.1); }
  box(96, 0, 53.2, 0.12, 2.6, 0.12, DARK);                                                               // direction sign at the junction (seen when driving east on the fruit road)
  board(96, 2.6, 53.2, 3.8, 1.0, labelTex([['◀ SCHOOL · 170 m', 46, 40], ['🏫 សាលារៀន', 34, 88]], 512, 128, '#14532d', '#ffffff')).rotation.y = Math.PI / 2;

  // ---- compound: brick wall (gate in front), paving ----
  const SX0 = 64, SX1 = 144, SZ0 = -112, SZ1 = -196, BRK = 0xb9553a;
  box((SX0 + 99.2) / 2, 0, SZ0, 99.2 - SX0, 1.2, 0.3, BRK); box((108.8 + SX1) / 2, 0, SZ0, SX1 - 108.8, 1.2, 0.3, BRK);
  box(SX0, 0, (SZ0 + SZ1) / 2, 0.3, 1.2, SZ0 - SZ1, BRK); box(SX1, 0, (SZ0 + SZ1) / 2, 0.3, 1.2, SZ0 - SZ1, BRK); box((SX0 + SX1) / 2, 0, SZ1, SX1 - SX0, 1.2, 0.3, BRK);
  for (const gx of [99.6, 108.4]) box(gx, 0, SZ0, 0.8, 3.4, 0.8, 0xe8e1d4);                              // gate pillars
  box(RX, 3.1, SZ0, 9.6, 0.4, 0.5, 0xe8e1d4, false);
  board(RX, 3.5, SZ0 - 0.0, 8.6, 1.3, labelTex([['សាលាបឋមសិក្សា', 62, 52], ['PRIMARY SCHOOL', 40, 106]], 768, 160, '#1d4e89', '#ffffff')).rotation.y = Math.PI;   // faces the road
  box(RX, 0, -118, 80, 0.035, 12, 0xcfc8bb, false, false);                                                // paved forecourt

  // ---- classroom building x 80..128, z -135 .. -124, front (with doors) facing the gate ----
  const BX0 = 80, BX1 = 128, BZ0 = -135, BZ1 = -124, YW = M(0xf2d479, 0.8), ROOF = M(0x1d4e89, 0.6), cxs = [86, 98, 110, 122];
  const front = [], back = []; cxs.forEach(cx => { front.push(win(cx - 3.5, 2.4), win(cx, 2.4), dr(cx + 4, 1.3)); back.push(win(cx - 4.2, 1.8), win(cx + 4.2, 1.8)); });
  wall('x', BZ1, BX0, BX1, front, 0, YW); wall('x', BZ0, BX0, BX1, back, 0, YW);
  for (const px of [92, 104, 116]) wall('z', px, BZ0, BZ1, [], 0, YW);
  wall('z', BX0, BZ0, BZ1, [win(-129.5, 2.4)], 0, YW); wall('z', BX1, BZ0, BZ1, [win(-129.5, 2.4)], 0, YW);
  box(104, 3.0, -129.5, 50, 0.3, 14, ROOF, false, false);                                                // roof
  box(104, 2.85, -121.25, 50, 0.2, 3.6, ROOF, false, false);                                             // verandah roof
  box(104, 0, -121.8, 50.4, 0.12, 4.6, 0xcfc8bb, false, false);                                          // verandah floor
  for (let x = 80; x <= 128; x += 8) box(x, 0, -119.8, 0.35, 2.9, 0.35, 0xf4f1ea);                        // verandah columns
  board(104, 3.05, -119.5, 18, 1.6, labelTex([['សាលាបឋមសិក្សា', 64, 56], ['PRIMARY SCHOOL', 42, 112]], 768, 160, '#14315c', '#ffd43b')).rotation.y = Math.PI;
  const WD2 = 0x8a5a2b, boards = [['ក ខ គ ឃ ង', 'អក្សរខ្មែរ'], ['1 2 3 4 5', 'Math · គណិត'], ['A B C D E', 'English'], ['១ ២ ៣ ៤ ៥', 'លេខខ្មែរ']];
  cxs.forEach((cx, ri) => {
    const sp0 = spots.length;
    board(cx, 1.0, BZ0 + 0.12, 5, 1.4, labelTex([[boards[ri][0], 84, 62], [boards[ri][1], 40, 118]], 512, 160, '#1f3d2b', '#ffffff')).rotation.y = Math.PI;   // blackboard (faces the room)
    box(cx, 0, -133.3, 1.8, 0.75, 0.7, 0x6b4f3a);                                                        // teacher's desk
    for (let r = 0; r < 3; r++) for (const dx of [-2.2, 2.2]) {                                           // 6 student desks + chairs you can sit on
      const x = cx + dx, z = -131.4 + r * 2.7;
      box(x, 0.7, z, 1.5, 0.06, 0.6, WD2, false, false); box(x, 0, z, 1.3, 0.7, 0.4, WD2, true, false);
      box(x, 0, z + 0.85, 0.5, 0.42, 0.5, 0x2563eb, false, false); box(x, 0.42, z + 1.08, 0.5, 0.45, 0.06, 0x2563eb, false, false);
      sitSpot(x, z + 0.85, 0, 0, x + (dx > 0 ? 1.4 : -1.4), z + 0.85, null);
    }
    schoolRooms.push({ cx, seats: spots.slice(sp0) });
  });
  for (const bx of [96, 108, 120]) {                                                                      // benches on the verandah (seats face the yard)
    box(bx, 0.4, -122.8, 2.2, 0.08, 0.5, WD2, false, false); for (const s of [-0.9, 0.9]) box(bx + s, 0, -122.8, 0.1, 0.4, 0.4, DARK, false, false);
    for (const o of [-0.5, 0.5]) sitSpot(bx + o, -122.8, 0, Math.PI, bx + o, -121.4, null);
  }

  // ---- flag (blue - red - blue with a white temple), waves a little ----
  box(92, 0, -116, 0.14, 9, 0.14, 0xcccccc);
  const flag = new THREE.Group(); flag.position.set(92.07, 7.1, -116); scene.add(flag);
  const fp = (c, w, h, x, y, z = 0) => { const m = new THREE.Mesh(G, mt(c)); m.scale.set(w, h, 0.04); m.position.set(x, y, z); flag.add(m); };
  fp(0x032ea1, 2.7, 0.45, 1.35, 0.225); fp(0xe00025, 2.7, 0.9, 1.35, 0.9); fp(0x032ea1, 2.7, 0.45, 1.35, 1.575);
  fp(0xffffff, 0.8, 0.08, 1.35, 0.6, 0.03); for (const o of [-0.25, 0, 0.25]) fp(0xffffff, 0.1, o === 0 ? 0.42 : 0.3, 1.35 + o, o === 0 ? 0.85 : 0.8, 0.03);
  parkAnims.push((dt, t) => { flag.rotation.y = Math.sin(t * 2.2) * 0.1; });

  // ---- football pitch x 72..108, z -146..-192 ----
  box(90, 0, -169, 36, 0.02, 46, 0x3f9d3a, false, false);
  const ln = (x, z, w, d) => box(x, 0.025, z, w, 0.01, d, WHITE, false, false);
  ln(90, -146, 36, 0.2); ln(90, -192, 36, 0.2); ln(72, -169, 0.2, 46); ln(108, -169, 0.2, 46); ln(90, -169, 36, 0.2);
  for (const zz of [-146, -192]) { const s = zz > -169 ? -1 : 1; ln(90, zz + s * 5.5, 16, 0.2); ln(82, zz + s * 2.75, 0.2, 5.5); ln(98, zz + s * 2.75, 0.2, 5.5); }
  { const ring = new THREE.Mesh(new THREE.RingGeometry(4.4, 4.6, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(90, 0.03, -169); scene.add(ring); }
  for (const zz of [-146, -192]) { for (const s of [-1, 1]) box(90 + s * 3.66, 0, zz, 0.12, 2.4, 0.12, WHITE, false, false); box(90, 2.4, zz, 7.44, 0.12, 0.12, WHITE, false, false); }

  // ---- basketball court x 121..136, z -146..-174 ----
  box(128.5, 0, -160, 15, 0.03, 28, 0x2f6f9f, false, false);
  ln(128.5, -146, 15, 0.15); ln(128.5, -174, 15, 0.15); ln(121, -160, 0.15, 28); ln(136, -160, 0.15, 28); ln(128.5, -160, 15, 0.15);
  { const ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.85, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(128.5, 0.035, -160); scene.add(ring); }
  for (const [zE, dir] of [[-145.2, -1], [-174.8, 1]]) {
    box(128.5, 0, zE, 0.15, 3.2, 0.15, DARK); box(128.5, 2.2, zE + dir * 0.55, 1.8, 1.05, 0.06, 0xf4f4f4, false, false);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.025, 6, 16), new THREE.MeshBasicMaterial({ color: 0xff6a00 })); hoop.rotation.x = Math.PI / 2; hoop.position.set(128.5, 2.45, zE + dir * 0.85); scene.add(hoop);
  }
  [[68, -122], [68, -150], [68, -178], [68, -192], [140, -122], [140, -186], [112, -192], [126, -184], [112, -148], [76, -128]].forEach(([x, z], i) => tree(x, z, 1 + (i % 3) * 0.1));
}

/* ================= NORTH ROAD EXTENSION + FITNESS CLUB (the cross road beside the 8 Ball Pool hall, left of it, continues on to a gym) ================= */
// The cross road (x -139 .. -133) used to dead-end at z 123; it now runs on to a forecourt at z 209 and the FITNESS CLUB (x -158..-114, z 226..244).
// Its door and seats are appended after every existing door / seat, so existing indices do not move.
{
  const RX = -136, Z0 = 123, Z1 = 209, GLOWM = new THREE.MeshBasicMaterial({ color: 0xfff2c0 });
  box(RX, 0, (Z0 + Z1) / 2, 6, 0.05, Z1 - Z0 + 0.4, ASPH, false, false);                                 // the road
  for (let z = 125; z < Z1 - 2; z += 4) box(RX, 0.06, z, 0.15, 0.01, 1.8, WHITE, false, false);           // dashed centre line
  for (const sx of [-1, 1]) box(RX + sx * 3.7, 0, (Z0 + Z1) / 2, 1.4, 0.07, Z1 - Z0, 0xbdb8ae, false, false);   // sidewalks
  for (let z = 130, i = 16; z < Z1 - 4; z += 14, i++) {                                                   // street lamps + trees (same rhythm as the rest of the cross road)
    const sx = i % 2 ? -139.2 : -132.8, dir = sx < RX ? 1 : -1;
    box(sx, 0, z, 0.12, 4.2, 0.12, DARK); box(sx + dir * 0.5, 4.1, z, 1.1, 0.1, 0.12, DARK, false); box(sx + dir * 0.9, 4.0, z, 0.35, 0.12, 0.25, GLOWM, false, false);
    if (i % 2) tree(i % 4 === 1 ? -142.5 : -129.5, z + 7, 1);
  }
  box(-130.8, 0, 93, 0.12, 2.6, 0.12, DARK);                                                              // direction sign (seen when driving north on the cross road)
  board(-130.8, 2.6, 93, 3.8, 1.0, labelTex([['▲ FITNESS CLUB · 130 m', 40, 40], ['💪 ក្លឹបហាត់ប្រាណ', 34, 88]], 512, 128, '#111827', '#a3e635'));
  box(RX, 0, 217, 60, 0.02, 18, 0xcfc8bb, false, false);                                                  // forecourt x -166 .. -106, z 208 .. 226
  for (let x = -160; x <= -112; x += 6) if (Math.abs(x - RX) > 4) box(x, 0.03, 213, 0.1, 0.01, 4, WHITE, false, false);   // parking lines

  // ---- building: glass front + door on the road side (-z), mirrors on the back wall ----
  const BX0 = -158, BX1 = -114, BZ0 = 226, BZ1 = 244, GW = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.8, emissive: 0x7b8494, emissiveIntensity: 0.55 }), FLR = new THREE.MeshBasicMaterial({ color: 0x5b6270 });
  wall('x', BZ0, BX0, BX1, [win(-151, 8, 0.1, 2.7), win(-142, 8, 0.1, 2.7), dr(RX, 1.8), win(-130, 8, 0.1, 2.7), win(-121, 8, 0.1, 2.7)], 0, GW);
  wall('x', BZ1, BX0, BX1, [], 0, GW);
  wall('z', BX0, BZ0, BZ1, [win(235, 6, 0.9, 2.3)], 0, GW); wall('z', BX1, BZ0, BZ1, [win(235, 6, 0.9, 2.3)], 0, GW);
  box(RX, 3.0, 235, 46, 0.3, 20, M(0x1f2937, 0.6), false, false);                                         // roof
  box(RX, 2.96, 235, 43.6, 0.02, 17.6, new THREE.MeshBasicMaterial({ color: 0xe5e7eb }), false, false);   // bright ceiling (unlit, so the room is not dark)
  for (const lx of [-150, -136, -122]) for (const lz of [230, 240]) box(lx, 2.93, lz, 6, 0.03, 0.4, new THREE.MeshBasicMaterial({ color: 0xffffff }), false, false);   // light strips
  box(RX, 0, 235, 43.6, 0.04, 17.6, FLR, false, false);                                                   // rubber floor
  board(RX, 3.3, BZ0 - 0.12, 22, 2.2, labelTex([['FITNESS CLUB', 92, 62], ['ក្លឹបហាត់ប្រាណ', 56, 132]], 768, 192, '#111827', '#a3e635'));
  board(-157.8, 1.5, 235, 8, 1.6, labelTex([['NO PAIN', 70, 50], ['NO GAIN 💪', 70, 120]], 512, 160, '#7f1d1d', '#ffffff')).rotation.y = -Math.PI / 2;
  board(-114.2, 1.5, 236, 8, 1.6, labelTex([['ហាត់រាល់ថ្ងៃ', 66, 50], ['STAY STRONG', 52, 118]], 512, 160, '#14532d', '#ffffff')).rotation.y = Math.PI / 2;
  for (const mx of [-153.5, -144.5, -135.5, -126.5, -117.5]) box(mx, 0.4, 243.85, 8.4, 2.3, 0.05, new THREE.MeshBasicMaterial({ color: 0x9fd3e6 }), false, false);   // mirror wall

  // ---- reception (left of the door), yoga mats by the entrance ----
  box(-151, 0, 229.5, 5, 1.1, 1.0, 0x6b4f3a); box(-151, 1.1, 229.5, 5.2, 0.06, 1.2, 0xe8e1d4, false, false);
  [[-139.5, 0xe63946], [-136, 0x2563eb], [-132.5, 0x2f9e44]].forEach(([x, c]) => box(x, 0.04, 230.5, 1.0, 0.02, 2.0, c, false, false));

  // ---- gym stations: each is a seat-like spot { type:'gym', gk } so the normal seat sync shows who is using what ----
  const gymSpot = (gk, x, z, by, yaw, exX, exZ, sitting) => { spots.push({ type: 'gym', gk, px: x, pz: z, x, z, y: sitting ? by + 0.45 : by, by, eye: sitting ? 0.72 : EYE, yaw, ex: exX, ez: exZ, r: 1.3, node: null, taken: null }); return spots[spots.length - 1]; };
  // ---- spin bikes (the flywheels turn while somebody pedals) + treadmills (the belt moves while somebody runs) ----
  const cranks = [], flys = [], bikeSp = [];
  for (const x of [-155, -152, -149, -146]) {
    box(x, 0, 233.5, 0.5, 0.1, 1.2, 0x374151, true, false);                                                                              // base
    box(x, 0.1, 233.95, 0.1, 0.65, 0.1, 0xdc2626, false, false); box(x, 0.75, 233.95, 0.35, 0.08, 0.5, DARK, false, false);              // seat post + saddle
    box(x, 0.1, 233.4, 0.1, 0.98, 0.1, 0xdc2626, false, false); box(x, 1.08, 233.4, 0.55, 0.05, 0.07, METAL, false, false);               // handlebar column + bar (the hands hold this)
    box(x, 0.35, 233.28, 0.06, 0.06, 0.7, 0x374151, false, false);                                                                        // frame between saddle post and column
    const fw = new THREE.Group(); fw.position.set(x, 0.4, 233.2); scene.add(fw);                                                         // flywheel (turns faster than the pedals)
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.06, 16), M(0xff3b3b, 0.5)); w.rotation.z = Math.PI / 2; fw.add(w);
    const mk = new THREE.Mesh(G, mt(0xffffff)); mk.scale.set(0.08, 0.1, 0.1); mk.position.set(0.04, 0.2, 0); fw.add(mk); flys.push(fw);
    const cg = new THREE.Group(); cg.position.set(x, 0.3, 233.62); scene.add(cg);                                                        // crank: two pedals on opposite ends
    const arm = new THREE.Mesh(G, mt(0x9ca3af)); arm.scale.set(0.05, 0.4, 0.05); cg.add(arm);
    for (const sg of [-1, 1]) { const pd = new THREE.Mesh(G, mt(0x111114)); pd.scale.set(0.13, 0.04, 0.17); pd.position.set(sg * 0.1, sg * 0.2, 0); cg.add(pd); }
    cranks.push(cg);
    bikeSp.push(gymSpot('bike', x, 233.95, 0.38, 0, x, 235.3, true));
  }
  const belts = [];
  for (const x of [-155, -152, -149, -146]) {
    box(x, 0, 240, 0.85, 0.18, 1.9, 0x374151, true, false); box(x, 0.18, 240, 0.65, 0.02, 1.6, 0x1f2937, false, false);
    box(x, 0.18, 241.1, 0.7, 1.0, 0.1, 0x374151, false, false); box(x, 1.1, 241.0, 0.65, 0.3, 0.15, 0x3b82f6, false, false);
    for (const s of [-1, 1]) box(x + s * 0.42, 0.9, 240.4, 0.05, 0.05, 1.0, METAL, false, false);
    const st = []; for (let i = 0; i < 4; i++) st.push(box(x, 0.205, 240, 0.55, 0.005, 0.1, 0x9ca3af, false, false));   // belt stripes (they run while somebody is on it)
    belts.push({ st, sp: gymSpot('run', x, 239.7, 0.2, Math.PI, x, 238.0, false) });
  }
  parkAnims.push(dt => {
    const th = Date.now() / 1000 * 7;   // same clock as the rider's legs (npc.js), so pedals and feet stay together on every screen
    for (let i = 0; i < cranks.length; i++) if (bikeSp[i].taken) { cranks[i].rotation.x = -th; flys[i].rotation.x = -th * 2.2; }
    const now = Date.now() / 1000;
    for (const b of belts) { const on = !!b.sp.taken; b.st.forEach((m, i) => { m.visible = on; if (on) m.position.z = 240.8 - ((now * 2.4 + i * 0.4) % 1.6); }); }
  });

  // ---- weight benches (sit on them), barbells and racks ----
  for (const bx of [-141, -131]) {
    box(bx, 0.42, 236.5, 0.4, 0.12, 1.3, 0x1f2937, false, false); for (const s of [-0.5, 0.5]) box(bx, 0, 236.5 + s, 0.4, 0.42, 0.1, DARK, false, false);
    for (const s of [-0.4, 0.4]) box(bx + s, 0, 238.6, 0.08, 1.3, 0.08, 0xdc2626, false, false);                                       // squat rack posts
    box(bx, 1.3, 238.6, 1.9, 0.05, 0.05, METAL, false, false); for (const s of [-0.85, 0.85]) box(bx + s, 1.3, 238.6, 0.08, 0.4, 0.4, 0x111111, false, false);
    sitSpot(bx, 236.2, 0, 0, bx + 1.2, 236.2, null);
    box(bx, 0, 241.6, 2.2, 0.06, 2.2, 0x8a5a2b, false, false);                                                                        // lifting platform
    gymSpot('press', bx, 241.6, 0.06, Math.PI, bx, 239.9, false);
  }
  for (let i = 0; i < 8; i++) for (const r of [0, 1]) box(-115.7 + r * 0.0, 0.8 + r * 0.45, 238.2 + i * 0.6, 0.35, 0.18, 0.22, r ? 0xdc2626 : 0x2563eb, false, false);   // dumbbells on the rack
  for (const cz of [238.9, 240.9, 242.4]) gymSpot('curl', -116.9, cz, 0.04, -Math.PI / 2, -118.4, cz, false);
  box(-115.5, 0, 240.4, 0.8, 0.8, 5.4, 0x374151); box(-115.5, 0.8, 240.4, 0.8, 0.45, 5.4, 0x374151, false, false);

  // ---- boxing ring + punching bags ----
  box(-121, 0, 232.5, 7, 0.3, 7, 0x1d4ed8, false, false); blk(-121, 232.5, 7, 7, 0, 0.3);
  for (const cx of [-124.3, -117.7]) for (const cz of [229.2, 235.8]) box(cx, 0.3, cz, 0.14, 1.4, 0.14, 0xdc2626, false, false);
  for (let r = 0; r < 3; r++) { const y = 0.7 + r * 0.38, c = r === 1 ? 0xffffff : 0xdc2626; box(-121, y, 229.2, 6.6, 0.04, 0.04, c, false, false); box(-121, y, 235.8, 6.6, 0.04, 0.04, c, false, false); box(-124.3, y, 232.5, 0.04, 0.04, 6.6, c, false, false); box(-117.7, y, 232.5, 0.04, 0.04, 6.6, c, false, false); }
  const bags = [];
  for (const bx of [-126, -123, -120]) {
    box(bx, 1.95, 241.5, 0.03, 1.05, 0.03, METAL, false, false); box(bx, 2.95, 241.5, 0.4, 0.06, 0.4, DARK, false, false);          // chain up to the ceiling bracket
    const pv = new THREE.Group(); pv.position.set(bx, 1.95, 241.5); scene.add(pv);                                                    // the bag hangs from its top
    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.2, 14), M(0xb91c1c, 0.8)); bag.position.y = -0.65; bag.castShadow = true; pv.add(bag);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.25, 0.1, 14), M(0x111114, 0.6)); cap.position.y = -0.03; pv.add(cap);
    bags.push({ pv, sp: gymSpot('punch', bx, 240.55, 0.04, Math.PI, bx, 239.0, false), amp: 0 });
  }
  // the bag is knocked away by every punch: same wall-clock rhythm as the boxer's jabs (npc.js), so every screen shows hits and swing together
  parkAnims.push(dt => { const a = boxBagAngle(Date.now() / 1000); for (const b of bags) { b.amp += ((b.sp.taken ? 1 : 0) - b.amp) * Math.min(1, dt * 4); b.pv.rotation.x = -b.amp * a; } });

  // ---- outdoor workout corner on the forecourt: pull-up bars + two benches ----
  for (const px of [-163, -159]) { for (const s of [-1, 1]) box(px + s * 1.2, 0, 215, 0.12, 2.4, 0.12, 0x1d3557); box(px, 2.3, 215, 2.5, 0.07, 0.07, METAL, false, false); box(px, 1.6, 215, 2.5, 0.06, 0.06, METAL, false, false); gymSpot('pull', px, 215, 0.3, 0, px, 213.2, false); }
  for (const bx of [-128, -120]) {
    box(bx, 0.4, 212, 2.2, 0.08, 0.5, 0x8a5a2b, false, false); for (const s of [-0.9, 0.9]) box(bx + s, 0, 212, 0.1, 0.4, 0.4, DARK, false, false);
    for (const o of [-0.5, 0.5]) sitSpot(bx + o, 212, 0, 0, bx + o, 210.8, null);
  }
  [[-168, 222], [-104, 222], [-168, 240], [-104, 240], [-136, 250], [-150, 250], [-122, 250]].forEach(([x, z], i) => tree(x, z, 1 + (i % 3) * 0.1));
  // ---- the three mats by the entrance are stations too (added last, so no earlier seat index shifts): red = squat, blue = sit-up, green = push-up ----
  // The camera spot (x, z) is where the head is; the body is shifted from it in npc.js (gymPose), and 'eye' follows the repetition on the same wall clock.
  const mats = [
    { kind: 'squat', x: -139.5, z: 230.5, eye: u => EYE - 0.45 * u - 0.2 },
    { kind: 'situp', x: -136, z: 230.0, eye: u => 0.3 + 0.55 * u },
    { kind: 'pushup', x: -132.5, z: 230.75, eye: u => 0.75 - 0.4 * u },
  ].map(m => { const sp = gymSpot(m.kind, m.x, m.z, 0.06, Math.PI, m.x, 228.6, false); sp.px = m.x; sp.pz = 230.5; sp.r = 1.4; return { ...m, sp }; });
  parkAnims.push(dt => { const sec = Date.now() / 1000; for (const m of mats) if (m.sp.taken) m.sp.eye = m.eye(matRep(m.kind, sec)); });

  // ---- TEACHING (school): stand at the blackboard of a classroom and press "បើកបង្រៀន". 6 students walk in from the gate, sit at the desks, the lesson
  // lasts 2 minutes, they walk out and the teacher earns $20. The teacher's place is a seat-like spot (appended last, like the mats), so everybody sees who teaches;
  // every screen runs its own students from "the teacher spot is taken", which keeps all screens in step without any new network message. ----
  const LESSON_SEC = 120, LESSON_PAY = 2000;
  const lessons = schoolRooms.map(r => {
    const sp = gymSpot('teach', r.cx + 1.8, -133.4, 0, 0, r.cx + 1.8, -130.6, false); sp.r = 1.9;
    sp.bx = sp.x; sp.bz = sp.z; sp.tt = 0;
    return { r, sp, on: false, t: 0, kids: [], over: false };
  });
  function lessonStart(L) {
    L.on = true; L.t = 0; L.over = false; L.kids = [];
    const cx = L.r.cx, door = doors.find(d => Math.abs(d.pos.x - (cx + 4)) < 0.3 && Math.abs(d.pos.z + 124) < 0.3), free = L.r.seats.filter(s => !s.taken);
    free.slice(0, 6).forEach((seat, i) => {
      const kind = i % 2 ? 'boy' : 'girl', left = seat.ex < cx, look = LOOKS[kind][i % LOOKS[kind].length], nm = NAMES[kind][i % NAMES[kind].length];
      const c = createCharacter({ ...common, kind, name: nm, look, at: [104 + (i - 2.5) * 0.7, -112.5] });
      const inD = [{ x: cx + 4, z: -118 }, { x: cx + 4, z: -122.6, door }, { x: cx + 4, z: -124.7 }], outD = [{ x: cx + 4, z: -124.7 }, { x: cx + 4, z: -122.6, door }, { x: cx + 4, z: -118 }, { x: 104, z: -113 }];
      const pts = [{ x: 104 + (i - 2.5) * 0.7, z: -112.5, wait: 0.5 + i * 1.3 }, ...inD];
      if (left) pts.push({ x: seat.ex, z: -124.55 });
      pts.push({ x: seat.ex, z: seat.ez, sit: seat, dur: 1e9, tag: 'រៀន 📖' });
      if (left) pts.push({ x: seat.ex, z: -124.55 });
      pts.push(...outD);
      c.script(pts, () => { c.dispose(); const k = L.kids.indexOf(c); if (k >= 0) L.kids.splice(k, 1); });
      L.kids.push(c);
    });
  }
  function lessonStop(L) { L.over = true; L.on = false; L.kids.forEach(c => c.endSit()); }   // L.over stays set until every student has left
  parkAnims.push(dt => {
    for (const L of lessons) {
      const teaching = !!L.sp.taken;
      if (teaching && !L.on && !L.over) { lessonStart(L); if (L.sp.taken === 'player') toast('👩‍🏫 សិស្សកំពុងចូលថ្នាក់... បង្រៀន ២ នាទី'); }
      if (!teaching && L.over && !L.kids.length) L.over = false;
      if (L.on) {
        const before = L.t; L.t += dt;
        if (!teaching) lessonStop(L);                       // the teacher left early: the students go home
        else if (L.t >= LESSON_SEC) {
          lessonStop(L);
          if (L.sp.taken === 'player') { save.money += LESSON_PAY; saveGame(); updateMoney(true); toast('🎓 បង្រៀនចប់ហើយ +' + fmt(LESSON_PAY) + ' 💰'); if (seat === L.sp) standUp(); }
        } else if (L.sp.taken === 'player' && Math.floor(before / 30) !== Math.floor(L.t / 30)) toast('👩‍🏫 នៅសល់ ' + Math.round(LESSON_SEC - L.t) + ' វិនាទី');
      }
      if (L.over) L.kids.forEach(c => c.endSit());                  // anybody still walking in sits for a moment only, then leaves
      const q = L.on ? teachPath(L.t) : { dx: 0, dz: 0 }; L.sp.tt = L.on ? L.t : 0; L.sp.x = L.sp.bx + q.dx; L.sp.z = L.sp.bz + q.dz;   // the teacher's spot (body + camera) walks along the routine
      L.kids.slice().forEach(c => c.update(dt));
    }
  });
}

/* ---- car & moto shop: buy a vehicle (Buy -> Car/Moto -> pick -> confirm) ---- */
const CATALOG = {
  car: [{ name: 'ឡានខៀវ', col: 0x1d6fb8, price: 12000 }, { name: 'ឡានលឿង', col: 0xe9c46a, price: 15000 }, { name: 'ឡានបៃតង', col: 0x2a9d8f, price: 18000 }, { name: 'ឡានក្រហម', col: 0xb02a2a, price: 22000 }, { name: 'Ford Raptor F-150', col: 0x0d0d10, price: 45000, model: 'raptor', img: raptorImg }],
  bike: [{ name: 'ម៉ូតូក្រហម', col: 0xc0392b, price: 6000 }, { name: 'ម៉ូតូខៀវ', col: 0x2563eb, price: 7000 }, { name: 'ម៉ូតូបៃតង', col: 0x2f9e44, price: 8000 }, { name: 'ម៉ូតូទឹកក្រូច', col: 0xf08c00, price: 10000 }, { name: 'Honda Dream 2027', col: 0x15161a, price: 25000, model: 'dream', img: dreamImg }, { name: 'BMW S1000RR', col: 0x15161a, price: 100, model: 'bmw', img: bmwImg }],
};
const CAR_SLOTS = [[15.6, 4.6], [20.4, 4.6], [15.6, 9.8], [20.4, 9.8], [15.6, 17.6], [20.4, 17.6]];      // neat rows in the home parking lot (between the painted lines)
const BIKE_SLOTS = [[14.2, 13.2], [15.8, 13.2], [17.4, 13.2], [19.0, 13.2], [20.6, 13.2], [22.2, 13.2]];
function addVeh(kind, col, n, model, uid) {   // a bought vehicle (n = how many of this kind we already have -> its parking spot)
  const slots = kind === 'car' ? CAR_SLOTS : BIKE_SLOTS, s = slots[n % slots.length];
  const tk = kind === 'car' && model === 'raptor', dr = kind === 'bike' && model === 'dream' && !!HONDA, sp = kind === 'bike' && model === 'bmw' && !!BMW;
  const v = { ...(tk ? buildTruckModel(col, true) : kind === 'car' ? buildCarModel(col) : buildBikeModel(col, model, true)), x: s[0], z: s[1], h: 0, v: 0, steer: 0, spin: 0, ...(tk ? TRUCK_CFG : kind === 'car' ? CAR_CFG : dr ? DREAM_CFG : sp ? BMW_CFG : BIKE_CFG), slot: s, active: true, key: fleet.length, truck: tk, load: Object.assign([], { tgt: uid || '' }), vinfo: { k: kind, c: col, m: model || '', u: uid || '' } };
  fleet.push(v); return v;
}
const ghosts = new Map();   // vehicles other players drive that we do not own (built from their description, never part of our own fleet / save)
function ghostVeh(id, d) {
  const kind = d.kind === 'bike' ? 'bike' : 'car', model = d.model || '';
  let g = ghosts.get(id);
  if (g && (g.vinfo.k !== kind || g.vinfo.c !== d.col || g.vinfo.m !== model)) { dropGhost(id); g = null; }
  if (!g) {
    const tk = kind === 'car' && model === 'raptor', dr = kind === 'bike' && model === 'dream' && !!HONDA, sp = kind === 'bike' && model === 'bmw' && !!BMW;
    g = { ...(tk ? buildTruckModel(d.col, true) : kind === 'car' ? buildCarModel(d.col) : buildBikeModel(d.col, model, true)), x: d.x, z: d.z, h: d.h, v: 0, steer: 0, spin: 0, ...(tk ? TRUCK_CFG : kind === 'car' ? CAR_CFG : dr ? DREAM_CFG : sp ? BMW_CFG : BIKE_CFG), key: -1, truck: tk, load: [], vinfo: { k: kind, c: d.col, m: model }, ghost: true };
    ghosts.set(id, g);
  }
  return g;
}
function dropGhost(id) { const g = ghosts.get(id); if (!g) return; g.remoteDrv = null; scene.remove(g.group); ghosts.delete(id); }
if (!save.fleet) { save.fleet = []; if (save.carB != null) save.fleet.push({ kind: 'car', col: save.carB }); if (save.bikeB != null) save.fleet.push({ kind: 'bike', col: save.bikeB }); }
save.fleet.forEach(f => addVeh(f.kind, f.col, fleet.filter(v => !!v.bike === (f.kind === 'bike')).length, f.model, f.uid));     // vehicles bought earlier
// every time the game starts, ALL our vehicles (the originals and every one we bought) line up in the parking lot, wherever we left them
{ let ci = 0, bi = 0; fleet.forEach(v => { const s = v.bike ? BIKE_SLOTS[bi++ % BIKE_SLOTS.length] : CAR_SLOTS[ci++ % CAR_SLOTS.length]; v.slot = s; Object.assign(v, { x: s[0], z: s[1], h: 0, v: 0, steer: 0 }); }); }
{ let sf = null; try { sf = JSON.parse(localStorage.getItem(FUEL_KEY) || 'null'); } catch (e) {} if (!Array.isArray(sf)) sf = save.fuel;
  if (Array.isArray(sf)) fleet.forEach((v, i) => { if (typeof sf[i] === 'number') v.fuel = Math.max(0, Math.min(1, sf[i])); }); }   // saved fuel levels
function deliver(kind, col, model) {   // the new vehicle appears at the shop; the one we rode there goes back home
  const same = fleet.filter(v => !!v.bike === (kind === 'bike'));
  const oldV = same.reduce((b, v) => Math.hypot(P.x - v.x, P.z - v.z) < Math.hypot(P.x - b.x, P.z - b.z) ? v : b, same[0]);
  const uid = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-6);
  const newV = addVeh(kind, col, same.length, model, uid);
  save.fleet.push({ kind, col, model, uid });
  if (window.VillaGame && window.VillaGame.vehBought) { try { window.VillaGame.vehBought({ uid, kind, col, ...(model ? { model } : {}) }); } catch (e) { /* offline */ } }   // family play: everybody in the room owns it too
  Object.assign(newV, { x: -142.2, z: kind === 'car' ? -57 : -66.5, h: 0, v: 0, steer: 0 });
  Object.assign(oldV, { x: oldV.slot[0], z: oldV.slot[1], h: 0, v: 0, steer: 0 });
  return newV;
}
const canBuy = () => !driving && !seat && !hug && Math.abs(P.y) < 1 && P.x > -147.4 && P.x < -144.4 && Math.abs(P.z + 55.2) < 1.9;   // in front of the sales desk
let buyOpen = false;
const buyBtn = document.createElement('button'); buyBtn.id = 'buyBtn'; document.body.appendChild(buyBtn);
const buyPanel = document.createElement('div'); buyPanel.id = 'buyPanel'; document.body.appendChild(buyPanel);
const hex = c => '#' + c.toString(16).padStart(6, '0');
const svgCar = c => `<svg viewBox="0 0 120 56"><rect x="6" y="24" width="108" height="20" rx="7" fill="${hex(c)}"/><path d="M28 24 L40 8 H82 L96 24Z" fill="${hex(c)}"/><path d="M36 24 L44 12 H60 V24Z M64 24 V12 H80 L90 24Z" fill="#9fd0ff"/><circle cx="30" cy="44" r="9" fill="#222"/><circle cx="90" cy="44" r="9" fill="#222"/><circle cx="30" cy="44" r="3.5" fill="#ccc"/><circle cx="90" cy="44" r="3.5" fill="#ccc"/></svg>`;
const svgBike = c => `<svg viewBox="0 0 120 56"><circle cx="24" cy="40" r="12" fill="none" stroke="#222" stroke-width="5"/><circle cx="96" cy="40" r="12" fill="none" stroke="#222" stroke-width="5"/><path d="M24 40 L48 40 L60 22 L84 22 L96 40" fill="none" stroke="${hex(c)}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/><rect x="36" y="14" width="30" height="8" rx="4" fill="#111"/><path d="M88 22 L84 8 H98" fill="none" stroke="#222" stroke-width="4" stroke-linecap="round"/></svg>`;
const vpic = (kind, it) => it.img ? `<img src="${it.img}" style="width:100%;border-radius:8px;display:block">` : kind === 'car' ? svgCar(it.col) : svgBike(it.col);
function buyView(step, kind, item) {
  const x = '<button class="bx" data-a="close">✕</button>';
  if (step === 'type') buyPanel.innerHTML = `<div class="bcard">${x}<h2>🛒 ទិញ</h2><p>លុយរបស់អ្នក៖ ${fmt(save.money)}</p><div class="brow"><button class="bbig" data-a="kind" data-k="car">🚗<br>ឡាន</button><button class="bbig" data-a="kind" data-k="bike">🏍<br>ម៉ូតូ</button></div></div>`;
  else if (step === 'list') buyPanel.innerHTML = `<div class="bcard">${x}<h2>${kind === 'car' ? '🚗 ឡាន' : '🏍 ម៉ូតូ'}</h2><p>លុយរបស់អ្នក៖ ${fmt(save.money)}</p><div class="bgrid">${CATALOG[kind].map((it, i) => `<button class="bitem" data-a="pick" data-k="${kind}" data-i="${i}">${vpic(kind, it)}<b>${it.name}</b><span>${fmt(it.price)}</span></button>`).join('')}</div><button class="bback" data-a="type">← ត្រឡប់ក្រោយ</button></div>`;
  else if (step === 'confirm') buyPanel.innerHTML = `<div class="bcard">${x}<h2>បញ្ជាក់ការទិញ</h2><div class="bpre">${vpic(kind, item)}</div><p>ទិញ <b>${item.name}</b> ក្នុងតម្លៃ <b>${fmt(item.price)}</b> មែនទេ?</p><p class="bsmall">លុយនៅសល់ក្រោយទិញ៖ ${fmt(Math.max(0, save.money - item.price))}</p><div class="brow"><button class="byes" data-a="yes" data-k="${kind}" data-i="${CATALOG[kind].indexOf(item)}">✔ យល់ព្រម</button><button class="bno" data-a="list" data-k="${kind}">✖ បោះបង់</button></div></div>`;
}
/* ---- wardrobe: press Use near any wardrobe to open it, then change Ny Ny's / G1 G1's outfit (saved) ---- */
const nearWardrobe = () => {
  if (driving || seat || hug || swimming || buyOpen || phoneOpen) return null;
  for (const w of WARDROBES) { if (Math.abs(P.y - w.by) > 1.3) continue; const dx = Math.max(Math.abs(P.x - w.x) - w.w / 2, 0), dz = Math.max(Math.abs(P.z - w.z) - w.d / 2, 0); if (Math.hypot(dx, dz) < 1.3) return w; }
  return null;
};
const OUTFITS = { girl: { char: () => girl, label: '👧 Ny Ny', list: () => [MODELS.girl, MODELS.girl2, MODELS.girl3, MODELS.girl4, MODELS.girl5, MODELS.girl6, MODELS.girl7], h: 1.66 }, boy: { char: () => boy, label: '👦 G1 G1', list: () => [MODELS.boy, MODELS.boy2, MODELS.boy3, MODELS.boy4, MODELS.boy5, MODELS.boy6], h: 1.78 } };
const outfitNow = {};
function applyOutfit(k, n, silent) {
  const o = OUTFITS[k], m = o.list()[n]; if (!m) { if (!silent) toast('ឈុតនេះផ្ទុកមិនបាន'); return false; }
  const scene = SkeletonUtils.clone(m.scene);   // the loaded scenes stay untouched, so every swap starts from a clean rest pose
  if (!o.char().setOutfit({ scene, height: o.h })) return false;
  outfitNow[k] = n; save.outfit = { ...(save.outfit || {}), [k]: n }; if (!silent) saveGame(); return true;
}
function wardView() {
  const x = '<button class="bx" data-a="close">✕</button>', row = k => { const n = outfitNow[k] ?? (save.outfit?.[k] || 0); return `<button class="bbig" data-a="outfit" data-k="${k}">${OUTFITS[k].label}<br><span style="font-size:14px;font-weight:600">ឈុត ${n + 1} → ឈុត ${(n + 1) % OUTFITS[k].list().length + 1}</span></button>`; };
  buyPanel.innerHTML = `<div class="bcard">${x}<h2>👗 ទូខោអាវ</h2><p>ចុចដើម្បីប្តូរឈុតខោអាវ</p><div class="brow">${row('girl')}${row('boy')}</div></div>`;
}
function openWard() { if (buyOpen || !nearWardrobe()) return; buyOpen = true; running = false; if (!mobile) controls.unlock(); wardView(); buyPanel.classList.add('show'); }
for (const k of ['girl', 'boy']) if (save.outfit?.[k]) applyOutfit(k, save.outfit[k], true);   // restore the saved outfits
function openBuy() { if (buyOpen || !canBuy()) return; buyOpen = true; running = false; if (!mobile) controls.unlock(); buyView('type'); buyPanel.classList.add('show'); }
function closeBuy() { if (!buyOpen) return; buyOpen = false; buyPanel.classList.remove('show'); if (mobile) running = true; else controls.lock(); }
function doBuy(kind, i) {
  const it = CATALOG[kind][i];
  if (save.money < it.price) { toast('លុយមិនគ្រប់ទេ 💸'); buyView('list', kind); return; }
  save.money -= it.price; deliver(kind, it.col, it.model);
  saveGame(); updateMoney(true); closeBuy(); toast('ទិញ ' + it.name + ' បានជោគជ័យ 🎉 (នៅមុខហាង · យានចាស់ត្រឡប់ទៅផ្ទះ)');
}
buyPanel.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a, k = b.dataset.k, i = +b.dataset.i;
  if (a === 'outfit') { const cur = outfitNow[k] ?? (save.outfit?.[k] || 0); if (applyOutfit(k, (cur + 1) % OUTFITS[k].list().length)) toast('👗 ប្តូរឈុត ' + OUTFITS[k].label.slice(3) + ' រួចរាល់'); wardView(); return; }
  if (a === 'close') closeBuy(); else if (a === 'kind' || a === 'list') buyView('list', k);
  else if (a === 'type') buyView('type'); else if (a === 'pick') buyView('confirm', k, CATALOG[k][i]); else if (a === 'yes') doBuy(k, i);
});
buyBtn.onclick = e => { openBuy(); e.currentTarget.blur(); };
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; if (e.code === 'KeyB' && running) openBuy(); });
addEventListener('keydown', e => { if (e.target && e.target.tagName === 'INPUT') return; if (e.code === 'KeyP') { if (phoneOpen) closePhone(); else if (running) openPhone(); } });

/* ================= SMARTPHONE (Messenger + Camera) ================= */
const phoneBtn = document.createElement('button'); phoneBtn.id = 'phoneBtn'; phoneBtn.textContent = '📱'; document.body.appendChild(phoneBtn);
const phoneEl = document.createElement('div'); phoneEl.id = 'phone'; document.body.appendChild(phoneEl);
const flashEl = document.createElement('div'); flashEl.id = 'camFlash'; document.body.appendChild(flashEl);
let phoneOpen = false, phoneApp = 'home', phoneChar = null, chatWith = null, photoView = -1;
const photos = [], chats = {};
const REPLIES = {
  friend: ['សួស្តី! 😊', 'ខ្ញុំនៅផ្ទះ ចង់ទៅណាទេ?', 'ពេលនេះឃ្លានបាយហើយ 🍚', 'ទៅលេងកាហ្វេទេ? ☕', 'អូខេ! ខ្ញុំមកភ្លាម 👍', 'ហាហា ត្រូវហើយ 😂', 'ទៅលេងប៊ីយ៉ាទេ? 🎱'],
  coffee: ['សូមស្វាគមន៍មកកាន់ហាងកាហ្វេ! ☕', 'ហាងយើងបើកគ្រប់ថ្ងៃ មានកាហ្វេ តែ និងភេសជ្ជៈ', 'អរគុណសម្រាប់ការទំនាក់ទំនង 🙏'],
  pool: ['8 Ball Pool បើកទទួលភ្ញៀវ 🎱', 'មានតុ ៣ និងបារភេសជ្ជៈ', 'មកលេងជាមួយមិត្តភក្តិបានណា!'],
  car: ['ហាងលក់ឡាន និងម៉ូតូ 🚗🏍', 'មានឡាន ៤ពណ៌ និងម៉ូតូ ៤ពណ៌ ជួបអ្នកលក់នៅហាងបាន', 'សូមអរគុណ!'],
};
const isGirl = () => other.name === 'Ny Ny';                       // the AI contact is the girl -> player (boy) calls himself បង, her អូន; reversed otherwise
const SELF = () => isGirl() ? 'អូន' : 'បង', YOU = () => isGirl() ? 'បង' : 'អូន';
const quick = () => [{ t: 'ជិះយានជំនិះមកយក' + YOU() + 'ផង', act: 'ride' }, { t: 'ដាំបាយនិងស្លផង' + SELF(), act: 'cook' }];
const contacts = () => AI_COMPANION ? [{ id: 'friend', name: other.name, icon: '🧑', type: 'friend' }] : [];   // the only contact is the other character
const hhmm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function phoneView() {
  const bar = `<div class="pbar"><span>${hhmm()}</span><span>📶 🔋</span></div>`;
  let body = '';
  if (phoneApp === 'home') body = `<div class="phome">${bar}<div class="pclock">${hhmm()}</div><div class="papps"><button class="papp" data-a="app" data-k="msg"><i class="ic msg">💬</i><span>Messenger</span></button><button class="papp" data-a="app" data-k="cam"><i class="ic cam">📷</i><span>Camera</span></button></div><button class="pexit" data-a="close">⌂ បិទ</button></div>`;
  else if (phoneApp === 'msg' && !chatWith) body = `<div class="pscr">${bar}<div class="phead"><button data-a="home">‹</button><b>Messenger</b></div><div class="plist">${contacts().map(c => `<button class="pcon" data-a="chat" data-k="${c.id}">${avImg(c.name)}<div><b>${esc(c.name)}</b><small>${esc((chats[c.id] || []).slice(-1)[0]?.t || 'ចុចដើម្បីផ្ញើសារ')}</small></div></button>`).join('')}</div></div>`;
  else if (phoneApp === 'msg') { const c = contacts().find(x => x.id === chatWith); const log = chats[chatWith] || [];
    body = `<div class="pscr">${bar}<div class="phead"><button data-a="msg">‹</button><span class="pht">${avImg(c.name, "sm")}<b>${esc(c.name)}</b></span></div><div class="pchat" id="pchat">${log.map(m => `<div class="pmsg ${m.me ? 'me' : 'them'}">${esc(m.t)}</div>`).join('') || '<div class="pempty">ចាប់ផ្ដើមសន្ទនា 👋</div>'}</div>${chatWith === 'friend' ? `<div class="pquick">${quick().map((q, i) => `<button data-a="quick" data-i="${i}">${q.t}</button>`).join('')}</div>` : `<form class="pform" id="pform"><input id="pinput" autocomplete="off" placeholder="សរសេរសារ..." maxlength="80"><button type="submit">➤</button></form>`}</div>`; }
  else if (phoneApp === 'cam' && photoView < 0) body = `<div class="pcam">${bar.replace('class="pbar"', 'class="pbar dark"')}<div class="pgrid"></div><div class="pcbar"><button class="pthumb" data-a="gallery">${photos.length ? `<img src="${photos[photos.length - 1]}">` : '🖼'}</button><button class="pshut" data-a="shot"></button><button class="pflip" data-a="flip">🔄</button></div><button class="pback" data-a="home">‹</button></div>`;
  else if (phoneApp === 'cam') body = photoView >= 1000 ? `<div class="pscr">${bar}<div class="phead"><button data-a="cam">‹</button><b>រូបថត (${photos.length})</b></div><div class="pgal">${photos.map((p, i) => `<img data-a="photo" data-i="${i}" src="${p}">`).join('') || '<div class="pempty">មិនទាន់មានរូបទេ</div>'}</div></div>` : `<div class="pscr">${bar}<div class="phead"><button data-a="gallery">‹</button><b>រូបថត</b></div><img class="pbig" src="${photos[photoView]}"><div class="pacts"><a download="villa-photo-${photoView + 1}.jpg" href="${photos[photoView]}">⬇ រក្សាទុក</a><button data-a="del" data-i="${photoView}">🗑 លុប</button></div></div>`;
  phoneEl.className = 'show' + (phoneApp === 'cam' && photoView < 0 ? ' camMode' : ''); phoneEl.innerHTML = body;
  const ch = $('pchat'); if (ch) ch.scrollTop = ch.scrollHeight;
}
function openPhone() {
  if (phoneOpen) return; phoneOpen = true; phoneApp = 'home'; chatWith = null; photoView = -1; phoneChar = me; me.setPhone(true);
  if (!mobile && controls.isLocked) { phoneOpen = 'unlocked'; controls.unlock(); }
  phoneView(); phoneBtn.classList.add('on');
}
function closePhone() {
  if (!phoneOpen) return; const was = phoneOpen; phoneOpen = false; phoneEl.className = ''; phoneEl.innerHTML = ''; phoneBtn.classList.remove('on');
  if (phoneChar) phoneChar.setPhone(false); phoneChar = null;
  if (was === 'unlocked') controls.lock();
}
function takePhoto() {
  renderer.render(scene, camera);
  try { const u = renderer.domElement.toDataURL('image/jpeg', 0.85); photos.push(u); if (photos.length > 12) photos.shift(); } catch (e) { toast('ថតមិនបាន'); return; }
  flashEl.classList.add('go'); setTimeout(() => flashEl.classList.remove('go'), 220); toast('📸 បានថតរូប');
  const t = phoneEl.querySelector('.pthumb'); if (t) t.innerHTML = `<img src="${photos[photos.length - 1]}">`;
}
phoneEl.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'close') closePhone();
  else if (a === 'home') { phoneApp = 'home'; chatWith = null; photoView = -1; phoneView(); }
  else if (a === 'app') { phoneApp = b.dataset.k; chatWith = null; photoView = -1; phoneView(); }
  else if (a === 'msg') { phoneApp = 'msg'; chatWith = null; phoneView(); }
  else if (a === 'chat') { chatWith = b.dataset.k; phoneView(); const i = $('pinput'); if (i && !mobile) i.focus(); }
  else if (a === 'shot') takePhoto();
  else if (a === 'flip') setMode(camMode === 'fps' ? 'tps' : 'fps');
  else if (a === 'quick') { const q = quick()[+b.dataset.i]; const r = q.act === 'ride' ? nyRide() : nyCook(); sendChat(q.t, r); }
  else if (a === 'gallery') { photoView = 1000; phoneView(); }
  else if (a === 'cam') { photoView = -1; phoneView(); }
  else if (a === 'photo') { photoView = +b.dataset.i; phoneView(); }
  else if (a === 'del') { photos.splice(+b.dataset.i, 1); photoView = 1000; phoneView(); }
});
function sendChat(t, reply) {   // send a message; the contact answers a moment later (reply = fixed answer, otherwise a random canned one)
  const id = chatWith, c = contacts().find(x => x.id === id); if (!c) return; (chats[id] = chats[id] || []).push({ me: true, t }); phoneView();
  setTimeout(() => { (chats[id] = chats[id] || []).push({ me: false, t: reply || pick(REPLIES[c.type]) }); if (phoneOpen && phoneApp === 'msg' && chatWith === id) { phoneView(); const i = $('pinput'); if (i && !mobile) i.focus(); } }, 900 + Math.random() * 1200);
}
phoneEl.addEventListener('submit', e => {
  e.preventDefault(); const inp = $('pinput'), t = inp.value.trim(); if (!t || !chatWith) return;
  sendChat(t); const i2 = $('pinput'); if (i2 && !mobile) i2.focus();
});
/* ---- Ny Ny does what the quick messages ask ---- */
let aiTask = null;
function cancelAiDrive() { if (aiTask) { aiTask.v.ai = null; aiTask = null; } }
function nyCook() {   // cooks rice AND soup: walk to the stove, start whatever is idle
  const rice = pots.find(x => x.name === 'rice'), soup = pots.find(x => x.name === 'soup');
  if (other.mode() === 'ride' || other.mode() === 'work') return 'ខ្ញុំកំពុងជាប់រវល់ មិនទាន់បានទេ 😅';
  const idle = pots.filter(p => p.state === 'idle');
  if (!idle.length) return pots.some(p => p.state === 'cooking') ? 'បាយនិងស្លកំពុងឆ្អិនហើយ រង់ចាំបន្តិចណា 🍚🍲' : 'បាយនិងស្លឆ្អិនហើយ មកដួសបានហើយ' + YOU() + ' 🍚🍲';
  const start = p => { if (p.state === 'idle') { p.state = 'cooking'; p.t = p.secs; toast(p.emoji + ' ' + other.name + ' ចាប់ផ្ដើមដាំ' + (p.name === 'rice' ? 'បាយ' : 'ស្ល') + ' (' + p.secs + ' វិនាទី)'); } };
  const zMid = idle.reduce((t, p) => t + p.z, 0) / idle.length;   // stand between the pots and start every idle one at once
  const ok = other.goTo(-8.5, zMid, () => idle.forEach(start), 'Cooking 🍚🍲', -Math.PI / 2);
  if (!ok) return SELF() + 'មិនទាន់បានទេ 😅';
  return 'បាទ! ' + SELF() + 'ទៅដាំបាយនិងស្លឥឡូវនេះ 🍚🍲';
}
function nyRide() {
  if (driving) return YOU() + 'កំពុងជិះយានជំនិះនៅឡើយ មិនបាច់ទេ 😄';
  if (other.mode() === 'ride') return SELF() + 'ជិះជាមួយ' + YOU() + 'ហើយណា 🚗';
  if (other.mode() === 'work') return SELF() + 'កំពុងលក់ហាង មិនទាន់បានទេ 😅';
  if (aiTask) return SELF() + 'កំពុងមកហើយ ចាំបន្តិច 🚗';
  const op = other.getPose();
  const vs = fleet.filter(v => Math.hypot(v.x - op.x, v.z - op.z) < 45 && !(driving && dv === v));
  if (!vs.length) return 'យានជំនិះនៅឆ្ងាយពេក ' + SELF() + 'មកមិនបានទេ 😢';
  const v = vs.reduce((b, x) => Math.hypot(x.x - op.x, x.z - op.z) < Math.hypot(b.x - op.x, b.z - op.z) ? x : b);
  const ok = other.goTo(v.x - (v.bike ? 0.9 : 1.6), v.z, () => {
    if (!other.boardDrive(v)) return;
    aiTask = { v, t: 0, stuck: 0, rev: 0, best: 9999, bt: 0, way: (v.x > 5 && v.z < 21) ? [[18, 17.5], [9.5, 18.5], [3, 22]] : [] };
    toast('🚗 ' + other.name + ' កំពុងជិះមកយកអ្នក');
  }, 'Getting the ' + (v.bike ? 'motorbike 🏍' : 'car 🚗'), 0);
  return ok ? 'បាទ ចាំបន្តិចណា ' + SELF() + 'ជិះមកយក' + YOU() + 'ភ្លាម ' + (v.bike ? '🏍' : '🚗') : SELF() + 'មិនទាន់បានទេ 😅';
}
function aiDriveStep(dt) {
  if (!aiTask) return; const T = aiTask, v = T.v; T.t += dt;
  if (other.mode() !== 'ride' || driving || T.t > 150) { if (other.mode() === 'ride') other.alight(); cancelAiDrive(); return; }
  let tx = P.x, tz = P.z; const homeZone = P.z < 17 && P.x < 12;   // the goal is always where the player is standing right now
  if (T.way.length) { [tx, tz] = T.way[0]; if (Math.hypot(tx - v.x, tz - v.z) < 5.5) T.way.shift(); }
  else if (homeZone) { tx = 3; tz = 19; }
  const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz), final = !T.way.length;
  if (final && d < (homeZone ? 3 : 7)) { v.ai = { f: 0, s: 0, brake: true }; if (Math.abs(v.v) < 1) { other.alight(); toast('✅ ' + other.name + ' មកដល់ហើយ'); cancelAiDrive(); } return; }
  let diff = Math.atan2(dx, dz) - v.h; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  // speed follows distance and how well the nose points at the goal (no more wide circles around it)
  const vt = Math.min(v.maxF, d * 1.1 + 2) * (1 - 0.8 * Math.min(1, Math.abs(diff) / 1.1));
  let f = Math.max(-1, Math.min(1, (vt - v.v) * 0.8)), s = Math.max(-1, Math.min(1, -diff * 3));
  let brake = v.v - vt > 5;
  // not getting closer for a while (circling / blocked): back up and swing the nose round
  if (d < T.best - 2.5) { T.best = d; T.bt = 0; } else { T.bt = (T.bt || 0) + dt; }
  if (T.bt > 5 && T.rev <= 0) { T.rev = 1.6; T.bt = 0; T.best = d + 1; }
  if (T.rev > 0) { T.rev -= dt; f = -0.8; s = -s; brake = false; }                  // back out when stuck against something
  else if (Math.abs(v.v) < 0.35 && vt > 1) { T.stuck += dt; if (T.stuck > 1.2) { T.stuck = 0; T.rev = 1.3; } } else T.stuck = 0;
  v.ai = { f, s, brake };
}
phoneBtn.onclick = e => { phoneOpen ? closePhone() : openPhone(); e.currentTarget.blur(); };
setInterval(() => { if (phoneOpen && (phoneApp === 'home')) { const c = phoneEl.querySelector('.pclock'); if (c) c.textContent = hhmm(); } }, 5000);

/* ---- car & moto shop: salesperson + browsing customers ---- */
const shw = { bots: [], next: 4, sales: null, door: doors.find(d => Math.abs(d.pos.x + 144) < 0.3 && Math.abs(d.pos.z + 62) < 0.3) };
function spawnSales() {
  const c = createCharacter({ ...common, kind: 'boy', name: 'Seller', look: pick(LOOKS.boy), at: [-149.2, -55.2] });
  shw.sales = c; shw.bots.push(c);
  c.script([{ x: -149.2, z: -55.2, face: Math.PI / 2, tag: 'Salesperson 🚗', until: () => false }], () => {});
}
function spawnBuyer() {
  const kind = Math.random() < 0.5 ? 'girl' : 'boy', look = pick(LOOKS[kind]), name = pick(NAMES[kind]);
  const c = createCharacter({ ...common, kind, name, look, at: [-136, -38] });
  shw.bots.push(c);
  const spots = [[-151.5, -58.5, -Math.PI / 2, 'Looking at cars 🚗'], [-151.5, -65, -Math.PI / 2, 'Looking at cars 🚗'], [-146.5, -68.2, -Math.PI / 2, 'Looking at motorbikes 🏍'], [-146.5, -63.8, -Math.PI / 2, 'Looking at motorbikes 🏍']];
  const pts = [{ x: -139, z: -62 }, { x: -146, z: -62, door: shw.door }];
  const a = pick(spots), b = pick(spots);
  pts.push({ x: a[0], z: a[1], face: a[2], wait: 4 + Math.random() * 5, tag: a[3] });
  if (b !== a) pts.push({ x: b[0], z: b[1], face: b[2], wait: 4 + Math.random() * 5, tag: b[3] });
  pts.push({ x: -146, z: -62 }, { x: -141.5, z: -62, door: shw.door }, { x: -136, z: -62 }, { x: -136, z: -40 });
  c.script(pts, () => { c.dispose(); shw.bots.splice(shw.bots.indexOf(c), 1); });
}
function shopRoomStep(dt) {
  shw.bots.forEach(c => c.update(dt));
  if (Math.hypot(P.x + 150, P.z + 62) > 150) return;
  if (!shw.sales) spawnSales();
  shw.next -= dt;
  if (shw.next <= 0) { shw.next = 12 + Math.random() * 10; if (shw.bots.length < 4) spawnBuyer(); }
}
function poolStep(dt) {
  fruitStep(dt);
  shopRoomStep(dt);
  gasClerk.update(dt);
  POOLS.forEach(T => T.step(dt));
  hall.bots.forEach(c => c.update(dt)); hall.crowd.forEach(c => c.update(dt));
  if (Math.hypot(P.x + 185, P.z - 84) > 150) return;
  if (!hall.bartender) { spawnBartender(); const l = pick(loungeSeats), b = pick(barSeats); spawnHallGuest(l, false, true); spawnHallGuest(b, true, true); }
  hall.gnext -= dt;
  if (hall.gnext <= 0) {
    hall.gnext = 9 + Math.random() * 9;
    if (hall.crowd.length < 6) {
      const bar = Math.random() < 0.5, free = (bar ? barSeats : loungeSeats).filter(s => !s.taken), other = (bar ? loungeSeats : barSeats).filter(s => !s.taken), pl = free.length ? free : other;
      if (pl.length) { const s = pick(pl); spawnHallGuest(s, barSeats.includes(s), false); }
    }
  }
  if (!hall.seeded) { hall.seeded = true; const T = POOLS[1]; T.spots.forEach(sp => spawnPoolBot(T, sp, true)); }
  hall.next -= dt;
  if (hall.next <= 0 && hall.bots.length < 5) {
    hall.next = 6 + Math.random() * 7;
    const free = []; POOLS.forEach(T => T.spots.forEach(sp => { if (!sp.taken) free.push([T, sp]); }));
    if (free.length) { const [T, sp] = pick(free); spawnPoolBot(T, sp, false); }
  }
}

/* ================= COOKING (rice pot + soup pot on the kitchen stove) ================= */
box(-9.5, 0.95, -2.6, 0.7, 0.03, 2.0, M(0xb8bec4, 0.3, 0.8), false);                  // cooktop plate on the counter
function makePot(name, z, color, metal, emoji, secs, doneMsg) {
  const burner = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.015, 8, 24), new THREE.MeshStandardMaterial({ color: 0x331100, emissive: 0xff3300, emissiveIntensity: 0 }));
  burner.rotation.x = Math.PI / 2; burner.position.set(-9.5, 0.99, z); scene.add(burner);
  const g = new THREE.Group(); g.position.set(-9.5, 0.985, z); scene.add(g);
  const pm = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: metal });
  const add = (geo, m, x, y, zz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, zz); o.castShadow = true; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.2, 0.19, 0.22, 20), pm, 0, 0.11, 0);                  // pot
  const lid = add(new THREE.CylinderGeometry(0.205, 0.205, 0.02, 20), pm, 0, 0.23, 0);   // lid
  add(new THREE.SphereGeometry(0.03, 8, 6), DARK, 0, 0.26, 0);
  add(new THREE.BoxGeometry(0.1, 0.03, 0.05), DARK, 0.25, 0.16, 0); add(new THREE.BoxGeometry(0.1, 0.03, 0.05), DARK, -0.25, 0.16, 0);
  const steam = [];
  for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false })); m.visible = false; scene.add(m); steam.push(m); }
  const c = document.createElement('canvas'); c.width = 256; c.height = 80;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true })); label.scale.set(0.9, 0.28, 1); label.position.set(-9.15, 1.5, z); label.visible = false; scene.add(label);
  return { name, z, emoji, secs, doneMsg, state: 'idle', t: 0, lid, steam, burner, label, c, tex, shown: '' };
}
const pots = [makePot('rice', -3.2, 0xcfd3d8, 0.6, '🍚', 20, 'ដួសបាយរួចរាល់ 🍚'), makePot('soup', -2.0, 0xb03a2e, 0.1, '🍲', 30, 'ដួសស្លរួចរាល់ 🍲')];
const potWord = p => p.name === 'rice' ? 'បាយ' : 'ស្ល';
function drawLabel(p, text, bg) {
  if (p.shown === text) return; p.shown = text;
  const x = p.c.getContext('2d'); x.clearRect(0, 0, 256, 80); x.fillStyle = bg; x.beginPath(); x.roundRect(4, 4, 248, 72, 18); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 34px system-ui, sans-serif'; x.fillText(text, 128, 42); p.tex.needsUpdate = true;
}
let actx = null;
function beep() { // short "ding" when the food is ready
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(0.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.5); o.start(); o.stop(actx.currentTime + 0.5);
  } catch (e) { /* audio not available */ }
}
function cookStep(dt) {
  const now = performance.now();
  for (const p of pots) {
    if (p.state === 'cooking') {
      p.t -= dt;
      if (p.t <= 0) { p.state = 'done'; p.t = 0; p.left = 2; beep(); toast(p.emoji + ' ' + potWord(p) + 'ឆ្អិនហើយ!'); }
      else drawLabel(p, p.emoji + ' ' + Math.ceil(p.t) + ' វិនាទី', '#7a2e0e');
    }
    if (p.state === 'done') drawLabel(p, p.emoji + ' ឆ្អិនហើយ ✅ ×' + p.left, '#14532d');
    if (p.state === 'idle') p.shown = '';
    p.label.visible = p.state !== 'idle';
    const cook = p.state === 'cooking';
    p.burner.material.emissiveIntensity = cook ? 1.6 : 0;
    p.lid.position.y = 0.23 + (cook ? Math.abs(Math.sin(now / 90)) * 0.012 : 0);          // the lid rattles
    p.steam.forEach((m, i) => {
      m.visible = cook; if (!cook) return;
      const f = ((now / 1600) + i / 5) % 1;
      m.position.set(-9.5 + Math.sin(i * 2 + f * 3) * 0.05, 1.25 + f * 0.5, p.z + Math.cos(i * 3) * 0.05);
      m.material.opacity = 0.4 * (1 - f); m.scale.setScalar(0.6 + f * 1.2);
    });
  }
}
const nearPot = () => {
  if (driving || seat || hug || swimming || Math.abs(P.y) > 1) return null;
  let best = null, bd = 2.0;
  for (const p of pots) { const d = Math.hypot(P.x + 9.5, P.z - p.z); if (d < bd) { best = p; bd = d; } }
  return best;
};
function cookAction() {
  if (drink && !held) { if (!drinkAnim) { drinkAnim = { t: 0 }; toast('🥤 កំពុងផឹក...'); } return; }
  if (fridge.open && nearFridge() && !held && !eating) { drink = { col: pick(CAN_COLS) }; fridge.open = false; fridgeNet(false); refreshHeld(); toast('🥤 បានយកភេសជ្ជៈ'); return; }
  if (held && nearTable()) { placeHeld(); return; }                                   // carrying food + at the table -> put it down
  const p = nearPot();
  if (p) {
    if (p.state === 'idle') { p.state = 'cooking'; p.t = p.secs; potNet(pots.indexOf(p), 'start'); toast(p.emoji + ' ចាប់ផ្ដើមដាំ' + potWord(p) + ' (' + p.secs + ' វិនាទី)'); }
    else if (p.state === 'done') {
      if (held) { toast('កំពុងកាន់ម្ហូបមួយហើយ — យកទៅដាក់លើតុសិន'); return; }
      p.left--; if (p.left <= 0) p.state = 'idle'; potNet(pots.indexOf(p), 'serve'); held = { kind: p.name }; refreshHeld();
      toast(p.doneMsg + (p.left > 0 ? ' (នៅសល់ ' + p.left + ' ចាន)' : '') + ' — យកទៅដាក់លើតុ');   // serve: carry it in your hands
    }
    return;
  }
}

/* ---- carry served food and put it on the dining table ---- */
const rAct = { kind: null, t: 0, objs: [], milk: [] };   // multiplayer: somebody else is feeding / playing with the baby (picture only)
function rActStop() { rAct.objs.forEach(o => o.removeFromParent()); rAct.kind = null; rAct.objs = []; rAct.milk = []; }
let drink = null, drinkAnim = null;                                    // a can taken from the fridge / drinking animation
let held = null;                                                      // { kind: 'rice' | 'soup' } carried in the hands
const tableItems = [];
const CAN_COLS = [0xd62828, 0x2563eb, 0x16a34a, 0xf59e0b, 0x9333ea];   // the can colours (the index travels over the network)
const tableNet = a => { if (window.VillaGame && window.VillaGame.tableChanged) window.VillaGame.tableChanged(a.act, a.slot, a.kind); };
const TABLE_SLOTS = [[-3.5, -4.5], [-3.5, -3.9], [-4.4, -4.5], [-2.6, -4.5], [-4.4, -3.9], [-2.6, -3.9]];   // places on the table top (y = 0.75)
const heldFP = new THREE.Group(); heldFP.position.set(0.24, -0.3, -0.55); camera.add(heldFP); scene.add(camera);  // first-person view of the bowl
function makeBowl(kind) {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.06, 0.07, 18), new THREE.MeshStandardMaterial({ color: kind === 'rice' ? 0xf4f1ea : 0x5b8fb9, roughness: 0.4 }));
  bowl.position.y = 0.035; g.add(bowl);
  if (kind === 'rice') {
    const r = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: 0.9 }));
    r.position.y = 0.07; r.scale.y = 0.8; g.add(r);
  } else {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.006, 18), new THREE.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.5 }));
    s.position.y = 0.066; g.add(s);
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.012), new THREE.MeshStandardMaterial({ color: 0x3f9b3f })); b.position.set(Math.cos(i * 1.6) * 0.04, 0.072, Math.sin(i * 1.6) * 0.04); g.add(b); }
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function makeCan(col) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.3 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 12), m); b.position.y = 0.06; g.add(b);
  const t = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.03, 0.01, 12), new THREE.MeshStandardMaterial({ color: 0xcfd3d8, metalness: 0.8, roughness: 0.3 })); t.position.y = 0.125; g.add(t);
  const w = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 })); w.position.y = 0.06; g.add(w);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}
/* ================= NEWBORN BABY on the blue bed: tiny wiggling hands and feet, can be carried and put back on any bed ================= */
function makeBabyGLB() {   // rigged 3D newborn lying on its back; the invisible puppet below is animated by the same code as the built-in baby
  const group = new THREE.Group(), holder = new THREE.Group(), outer = new THREE.Group(), inner = new THREE.Group();
  holder.position.set(0, 0.085, -0.234); outer.rotation.y = Math.PI; inner.rotation.x = -Math.PI / 2;
  const rig = createGlbRig(THREE, SkeletonUtils.clone(MODELS.baby.scene), { height: 0.5 });
  let rig2 = null;   // same body with a crying face; shown instead of the calm one while the baby cries
  if (MODELS.babyCry) { try { rig2 = createGlbRig(THREE, SkeletonUtils.clone(MODELS.babyCry.scene), { height: 0.5 }); rig2.root.visible = false; inner.add(rig2.root); rig2.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } }); } catch (e) { console.warn('crying baby not usable', e); rig2 = null; } }
  inner.add(rig.root); outer.add(inner); holder.add(outer); group.add(holder);
  rig.root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  const mk = () => new THREE.Object3D();
  const mkArm = () => { const o = mk(); o.userData.el = mk(); return o; }, mkLeg = () => { const o = mk(); o.userData.shin = mk(); return o; };
  const torso = mk(), head = mk(), mouth = mk(), eyes = [], arms = [], legs = [];
  for (const sx of [-1, 1]) {
    const a = mk(); a.userData = { sx, ph: sx > 0 ? 0 : 1.7 }; arms.push(a);
    const l = mk(); l.userData = { sx, ph: sx > 0 ? 0.9 : 2.6 }; legs.push(l);
  }
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: babyBubbleTex(), transparent: true, depthTest: false })); bubble.scale.set(0.34, 0.34, 1); bubble.position.set(0, 0.52, 0.1); bubble.visible = false; bubble.renderOrder = 5; group.add(bubble);
  const bubble2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: babyToyTex(), transparent: true, depthTest: false })); bubble2.scale.set(0.34, 0.34, 1); bubble2.position.set(0, 0.52, 0.1); bubble2.visible = false; bubble2.renderOrder = 5; group.add(bubble2);
  group.userData.mouthY = 0.15; group.userData.mouthZ = 0.165;
  // puppet (lying frame: x right, y up, z toward the head)  ->  model frame (standing): (x,y,z) -> (-x, z, y)
  const pArm = [mkArm(), mkArm()], pLeg = [mkLeg(), mkLeg()], pHead = mk(), grip = [true, true];
  const conv = (src, dst) => { const q = src.quaternion; dst.quaternion.set(-q.x, q.z, q.y, q.w); };
  const st = { dt: 0, t: 0, sf: 0, run: 0, swim: false, legs: pLeg, arms: pArm, head: pHead, grip };
  const B = { group, torso, head, arms, legs, mouth, eyes, bubble, bubble2 };
  B.sync = dt => {
    for (const a of arms) { a.rotation.y = -a.rotation.y; a.rotation.x += 0.25; conv(a, pArm[a.userData.sx > 0 ? 0 : 1]); }   // swing the arms OUT (and slightly up) so they never fold into the chubby body
    for (const l of legs) { const i = l.userData.sx > 0 ? 0 : 1; conv(l, pLeg[i]); pLeg[i].userData.shin.rotation.x = 0.3 + Math.max(0, pLeg[i].rotation.x) * 1.2; }
    conv(head, pHead); st.dt = dt; st.t += dt;
    const cry = !!rig2 && B.crying; rig.root.visible = !cry; if (rig2) rig2.root.visible = cry; (cry ? rig2 : rig).apply(st);
  };
  return B;
}
function makeBaby() {
  if (MODELS.baby) { try { return makeBabyGLB(); } catch (e) { console.warn('3D baby not usable, keeping the built-in one', e); } }
  const group = new THREE.Group(), SK = M(0xf4c7a1, 0.7), ON = M(0xfff0b3, 0.9), DK = M(0x2b1d14, 0.8), PK = M(0xf29aa0, 0.7);
  const add = (par, geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; par.add(m); return m; };
  const torso = add(group, new THREE.CapsuleGeometry(0.075, 0.13, 4, 10), ON, 0, 0.078, -0.03); torso.rotation.x = Math.PI / 2;
  const head = new THREE.Group(); head.position.set(0, 0.09, 0.17); group.add(head); const eyes = [];
  add(head, new THREE.SphereGeometry(0.09, 16, 12), SK, 0, 0, 0).scale.set(1, 0.95, 1.05);
  add(head, new THREE.SphereGeometry(0.05, 10, 8), DK, 0, 0.02, 0.075).scale.set(1.2, 0.45, 0.8);                 // a little hair on the crown
  for (const sx of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.018, 8, 6), SK, sx * 0.088, 0, -0.01);                                     // ears
    const eye = add(head, new THREE.BoxGeometry(0.032, 0.005, 0.007), DK, sx * 0.032, 0.083, 0.03); eye.rotation.z = sx * 0.18; eyes.push(eye);   // closed, sleepy eyes
    add(head, new THREE.SphereGeometry(0.02, 8, 6), PK, sx * 0.052, 0.074, -0.012).scale.set(1, 0.4, 0.8);           // rosy cheeks
  }
  add(head, new THREE.SphereGeometry(0.011, 8, 6), SK, 0, 0.09, -0.005);                                             // nose
  const mouth = add(head, new THREE.BoxGeometry(0.03, 0.005, 0.01), M(0xd9626b, 0.7), 0, 0.087, -0.04);              // mouth
  const arms = [], legs = [];
  for (const sx of [-1, 1]) {
    const a = new THREE.Group(); a.position.set(sx * 0.1, 0.115, 0.06); group.add(a);
    const up = add(a, new THREE.CylinderGeometry(0.02, 0.024, 0.085, 8), ON, 0, 0, -0.042); up.rotation.x = Math.PI / 2;
    add(a, new THREE.SphereGeometry(0.03, 8, 6), SK, 0, 0, -0.09);                                                    // tiny fist
    a.userData = { sx, ph: sx > 0 ? 0 : 1.7 }; arms.push(a);
    const l = new THREE.Group(); l.position.set(sx * 0.045, 0.062, -0.11); group.add(l);
    const th = add(l, new THREE.CylinderGeometry(0.03, 0.026, 0.1, 8), ON, 0, 0, -0.05); th.rotation.x = Math.PI / 2;
    add(l, new THREE.SphereGeometry(0.032, 8, 6), SK, 0, 0, -0.112);                                                  // foot
    l.userData = { sx, ph: sx > 0 ? 0.9 : 2.6 }; legs.push(l);
  }
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: babyBubbleTex(), transparent: true, depthTest: false })); bubble.scale.set(0.34, 0.34, 1); bubble.position.set(0, 0.52, 0.1); bubble.visible = false; bubble.renderOrder = 5; group.add(bubble);   // "hungry!" speech bubble
  const bubble2 = new THREE.Sprite(new THREE.SpriteMaterial({ map: babyToyTex(), transparent: true, depthTest: false })); bubble2.scale.set(0.34, 0.34, 1); bubble2.position.set(0, 0.52, 0.1); bubble2.visible = false; bubble2.renderOrder = 5; group.add(bubble2);   // "wants to play" bubble
  return { group, torso, head, arms, legs, mouth, eyes, bubble, bubble2 };
}
let _bbt = null, _btt = null;
function babyToyTex() {
  if (_btt) return _btt; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.strokeStyle = '#e0a020'; x.lineWidth = 6; x.beginPath(); x.arc(64, 58, 50, 0, Math.PI * 2); x.fill(); x.stroke();
  x.beginPath(); x.moveTo(52, 104); x.lineTo(64, 124); x.lineTo(78, 104); x.fill(); x.font = '56px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🧸', 64, 62);
  _btt = new THREE.CanvasTexture(c); _btt.colorSpace = THREE.SRGBColorSpace; return _btt;
}
function babyBubbleTex() {
  if (_bbt) return _bbt; const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.strokeStyle = '#e0457b'; x.lineWidth = 6; x.beginPath(); x.arc(64, 58, 50, 0, Math.PI * 2); x.fill(); x.stroke();
  x.beginPath(); x.moveTo(52, 104); x.lineTo(64, 124); x.lineTo(78, 104); x.fill(); x.font = '56px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('🍼', 64, 62);
  _bbt = new THREE.CanvasTexture(c); _bbt.colorSpace = THREE.SRGBColorSpace; return _bbt;
}
const baby = { state: 'bed', bed: null, grp: makeBaby(), tp: makeBaby(), fp: makeBaby(), t: 0 };
scene.add(baby.grp.group);
baby.tp.group.position.set(0, 1.12, 0.3); baby.tp.group.rotation.y = Math.PI / 2; baby.tp.group.scale.setScalar(1.1);   // cradled across the chest (third person)
baby.fp.group.position.set(-0.22, -0.13, 0); baby.fp.group.rotation.y = Math.PI / 2; baby.fp.group.scale.setScalar(1.35);      // in front of the camera (first person)
const babyHand = new THREE.Object3D();                       // invisible "held item" that raises the carrying arm
function placeBaby(s) {
  baby.bed = s; baby.state = 'bed'; const g = baby.grp.group;
  if (s.type === 'crib') g.position.set(s.px, s.by + s.top, s.pz); else g.position.set(s.px + s.hd * 0.35, s.by + 0.69, s.pz);
  g.rotation.y = s.hd > 0 ? Math.PI / 2 : -Math.PI / 2; g.visible = true;
  refreshHeld();
}
const babyBeds = () => [...cribs, ...spots.filter(s => s.type === 'sleep')];   // same order on every client -> bed ids
const itemNet = { bottle: { holder: null, av: null }, bear: { holder: null, av: null } };   // multiplayer: who else carries them
function itemNetDrop(k) { const n = itemNet[k]; if (n.av && n.av.setHold) n.av.setHold(null); n.holder = null; n.av = null; }
const babyNet = { holder: null, clone: null, carrier: null };   // multiplayer: somebody else is carrying the baby
function babyDropRemote() {
  if (babyNet.clone && babyNet.clone.group.parent) babyNet.clone.group.parent.remove(babyNet.clone.group);
  if (babyNet.carrier && babyNet.carrier.setCradle) babyNet.carrier.setCradle(false);
  babyNet.holder = babyNet.carrier = null;
}
const babyOk = () => !(driving || seat || hug || swimming || buyOpen || phoneOpen || feed || play);
const nearBaby = () => { if (baby.state !== 'bed' || !babyOk()) return false; const p = baby.grp.group.position; return Math.hypot(P.x - p.x, P.z - p.z) < 1.9 && Math.abs(P.y - baby.bed.by) < 1.3; };
const bedForBaby = () => baby.state === 'held' && babyOk() ? [...cribs, ...spots.filter(s => s.type === 'sleep')].find(s => Math.hypot(P.x - s.px, P.z - s.pz) < (s.type === 'crib' ? 2.0 : 2.4) && Math.abs(P.y - s.by) < 1.3) : null;
function babyAction() {
  if (nearBaby()) { baby.state = 'held'; if (window.VillaGame && window.VillaGame.babyChanged) window.VillaGame.babyChanged('pick'); baby.grp.group.visible = false; refreshHeld(); toast('👶 បីកូនហើយ ❤️'); return true; }
  const b = bedForBaby(); if (b) { placeBaby(b); if (window.VillaGame && window.VillaGame.babyChanged) window.VillaGame.babyChanged('place', babyBeds().indexOf(b)); toast(b.type === 'crib' ? '🛏 ដាក់កូនក្នុងគ្រែតូចហើយ 😴' : '🛏 ដាក់កូនលើគ្រែហើយ 😴'); return true; }
  return false;
}
const babyBtn = document.createElement('button'); babyBtn.id = 'babyBtn'; document.body.appendChild(babyBtn);
babyBtn.onclick = e => { babyAction(); e.currentTarget.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyK' && running) babyAction(); });
/* ---- milk bottle in the kitchen: the baby gets hungry at random, carry the bottle to the baby to feed it ---- */
function makeBottle() {            // origin at the base of the bottle, nipple pointing up (about 0.22 m tall)
  const g = new THREE.Group(), GL = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15, transparent: true, opacity: 0.32 }), WT = M(0xf4f4ee, 0.5), CL = new THREE.MeshStandardMaterial({ color: 0xe8f4ff, roughness: 0.1, transparent: true, opacity: 0.55 });
  const add = (geo, mat, y, x = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.034, 0.034, 0.13, 14), GL, 0.065);
  const mg = new THREE.CylinderGeometry(0.031, 0.031, 0.115, 14); mg.translate(0, 0.0575, 0); const milk = add(mg, M(0xfffaf0, 0.6), 0.008); g.userData.milk = milk;     // the milk (scaled as it is drunk)
  for (let k = 0; k < 4; k++) add(new THREE.BoxGeometry(k % 2 ? 0.012 : 0.02, 0.003, 0.004), new THREE.MeshBasicMaterial({ color: 0xf2c200 }), 0.03 + k * 0.025, 0, 0.0345);   // measuring marks
  add(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 14), WT, 0.14); add(new THREE.CylinderGeometry(0.03, 0.038, 0.016, 14), WT, 0.158);
  add(new THREE.CylinderGeometry(0.009, 0.015, 0.035, 10), CL, 0.184); add(new THREE.SphereGeometry(0.0115, 10, 8), CL, 0.204);                                          // clear nipple
  return g;
}
const BOTTLE_H = 0.215, BOTTLE_HOME = { x: -9.45, y: 0.95, z: -4.9 };
const bottle = { state: 'home', model: makeBottle() };       // 'home' (on the kitchen counter) | 'held' | 'feeding'
bottle.model.position.set(BOTTLE_HOME.x, BOTTLE_HOME.y, BOTTLE_HOME.z); scene.add(bottle.model);
baby.hungry = false; baby.nextH = 45 + Math.random() * 75; baby.cryT = 0;
/* ---- teddy bear on the wooden bedside table: the baby sometimes wants to play, bring it the bear ---- */
function makeBear() {              // fluffy brown teddy sitting, origin at its bottom, faces +z, about 0.24 m tall
  const g = new THREE.Group(), FUR = M(0xb5651d, 0.95), CR = M(0xf3e2c4, 0.9), DK = M(0x4a2a12, 0.6), EY = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.2 });
  const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); return m; };
  const S = r => new THREE.SphereGeometry(r, 14, 10);
  add(S(0.07), FUR, 0, 0.07, 0, 1, 1.05, 0.95);                                   // body
  add(S(0.045), CR, 0, 0.07, 0.045, 1, 1.1, 0.5);                                 // belly
  add(S(0.058), FUR, 0, 0.17, 0.005);                                             // head
  for (const sx of [-1, 1]) {
    add(S(0.024), FUR, sx * 0.045, 0.22, 0, 1, 1, 0.7); add(S(0.012), CR, sx * 0.045, 0.22, 0.012, 1, 1, 0.5);   // ears
    add(S(0.013), EY, sx * 0.022, 0.185, 0.052);                                   // eyes
    add(S(0.024), FUR, sx * 0.085, 0.095, 0.02, 0.8, 1.4, 0.8).rotation.z = sx * 0.5;   // arms
    add(S(0.028), FUR, sx * 0.045, 0.02, 0.05, 1, 0.8, 1.4);                       // legs
    add(S(0.026), CR, sx * 0.045, 0.02, 0.075, 1, 0.8, 0.8);                       // foot pads
  }
  add(S(0.026), CR, 0, 0.16, 0.05, 1, 0.85, 0.9); add(S(0.011), DK, 0, 0.168, 0.071);   // muzzle + nose
  const rb = add(new THREE.TorusGeometry(0.04, 0.006, 6, 16), M(0xd8423c, 0.5), 0, 0.118, 0.006); rb.rotation.x = Math.PI / 2;   // red neck ribbon
  return g;
}
const BEAR_HOME = { x: 1.9, y: U + 0.55, z: -5.45 };
const bear = { state: 'home', model: makeBear() };            // 'home' (on the bedside table) | 'held' | 'playing'
bear.model.position.set(BEAR_HOME.x, BEAR_HOME.y, BEAR_HOME.z); bear.model.rotation.y = 0.35; scene.add(bear.model);
baby.wantP = false; baby.nextP = 25 + Math.random() * 60;
let feed = null, play = null;
placeBaby(cribs.find(c => c.by > 1) || spots.find(s => s.node === 'B3') || spots.find(s => s.type === 'sleep'));   // put the baby on its bed (after the bottle exists, because refreshHeld looks at both)
const handsFree = () => !bunchHeld && !held && !drink && !eating && baby.state !== 'held' && bear.state !== 'held';
const nearBear = () => !driving && !seat && !swimming && Math.abs(P.y - U) < 1.3 && Math.hypot(P.x - BEAR_HOME.x, P.z - BEAR_HOME.z) < 1.8;
const nearHome = () => !driving && !seat && !swimming && Math.abs(P.y) < 1 && Math.hypot(P.x - BOTTLE_HOME.x, P.z - BOTTLE_HOME.z) < 1.7;
const babyReach = () => baby.state === 'held' || (baby.state === 'bed' && Math.hypot(P.x - baby.grp.group.position.x, P.z - baby.grp.group.position.z) < 2.2 && Math.abs(P.y - baby.bed.by) < 1.3);
// Baby crying: the supplied clip loops while the baby is hungry; its volume follows the distance to the baby
const cry = { buf: null, loading: false, src: null, gain: null };
function cryLoad() {
  if (cry.buf || cry.loading) return; cry.loading = true;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    fetch(cryData).then(r => r.arrayBuffer()).then(ab => actx.decodeAudioData(ab)).then(b => { cry.buf = b; }).catch(() => { cry.loading = false; });
  } catch (e) { cry.loading = false; }
}
function cryStop() { if (cry.src) { try { cry.src.stop(); } catch (e) {} cry.src.disconnect(); cry.src = null; } }
function cryUpdate(on, dist) {
  if (!on) { cryStop(); return; }
  cryLoad();
  if (!cry.buf || !actx) return;
  try {
    if (actx.state === 'suspended') actx.resume();
    const vol = Math.pow(Math.max(0, 1 - dist / 40), 2);       // full volume beside the cot, silent beyond 40 m
    if (!cry.src) {
      cry.gain = cry.gain || actx.createGain(); cry.gain.connect(actx.destination);
      cry.src = actx.createBufferSource(); cry.src.buffer = cry.buf; cry.src.loop = true; cry.src.connect(cry.gain); cry.src.start();
    }
    cry.gain.gain.setTargetAtTime(vol, actx.currentTime, 0.1);
  } catch (e) { /* no audio */ }
}
function startFeed() {
  const hs = [], onBed = baby.state === 'bed', targets = onBed ? [baby.grp.group] : [baby.tp.group, baby.fp.group];
  for (const tg of targets) { const h = new THREE.Group(), m = makeBottle(); m.position.y = -BOTTLE_H; h.add(m); h.position.set(0, tg.userData.mouthY ?? 0.178, tg.userData.mouthZ ?? 0.125); h.rotation.x = 2.215; tg.add(h); hs.push([h, m.userData.milk]); }   // nipple at the baby's mouth
  if (window.VillaGame && window.VillaGame.actChanged) window.VillaGame.actChanged('feed', true); feed = { t: 0, dur: 6, hs }; bottle.state = 'feeding'; refreshHeld(); toast('🍼 កូនកំពុងបៅ... ❤️');
}
function endFeed(ok) {
  if (!feed) return; feed.hs.forEach(([h]) => h.removeFromParent()); feed = null; if (window.VillaGame && window.VillaGame.actChanged) window.VillaGame.actChanged('feed', false);
  if (ok) { baby.hungry = false; baby.nextH = 80 + Math.random() * 120; if (window.VillaGame && window.VillaGame.needChanged) window.VillaGame.needChanged('h', false); bottle.state = 'home'; bottle.model.visible = true; if (window.VillaGame && window.VillaGame.itemChanged) window.VillaGame.itemChanged('bottle', 'home'); toast('😊 កូនឆ្អែតហើយ! ដបត្រឡប់ទៅផ្ទះបាយវិញ'); }
  else { bottle.state = 'held'; toast('🍼 ឈប់បៅ'); }
  refreshHeld();
}
function bottleAction() {
  if (!babyOk()) return false;
  if (bottle.state === 'held') {
    if (babyReach()) { if (!baby.hungry) { toast('👶 កូនមិនទាន់ឃ្លានទេ 😴'); return true; } startFeed(); return true; }
    if (nearHome()) { bottle.state = 'home'; bottle.model.visible = true; if (window.VillaGame && window.VillaGame.itemChanged) window.VillaGame.itemChanged('bottle', 'home'); refreshHeld(); toast('🍼 ដាក់ដបវិញហើយ'); return true; }
    return false;
  }
  if (bottle.state === 'home' && nearHome() && handsFree()) { bottle.state = 'held'; bottle.model.visible = false; if (window.VillaGame && window.VillaGame.itemChanged) window.VillaGame.itemChanged('bottle', 'pick'); refreshHeld(); toast('🍼 យកដបទឹកដោះគោហើយ ' + (baby.hungry ? '— ទៅឲ្យកូនបៅ!' : '')); return true; }
  return false;
}
function startPlay() {
  const bs = [], g = baby.grp.group;
  const b = makeBear(); b.scale.setScalar(0.6); b.position.set(0, 0.15, 0.03); g.add(b); bs.push(b);
  if (window.VillaGame && window.VillaGame.actChanged) window.VillaGame.actChanged('play', true); play = { t: 0, dur: 8, bs }; bear.state = 'playing'; refreshHeld(); toast('🧸 កូនកំពុងលេងតុក្កតា... 😄');
}
function endPlay(ok) {
  if (!play) return; play.bs.forEach(b => b.removeFromParent()); play = null; if (window.VillaGame && window.VillaGame.actChanged) window.VillaGame.actChanged('play', false);
  if (ok) { baby.wantP = false; baby.nextP = 60 + Math.random() * 120; if (window.VillaGame && window.VillaGame.needChanged) window.VillaGame.needChanged('p', false); bear.state = 'home'; bear.model.visible = true; if (window.VillaGame && window.VillaGame.itemChanged) window.VillaGame.itemChanged('bear', 'home'); toast('😄 កូនសប្បាយហើយ! តុក្កតាត្រឡប់ទៅលើតុវិញ'); }
  else { bear.state = 'held'; toast('🧸 ឈប់លេង'); }
  refreshHeld();
}
function bearAction() {
  if (!babyOk()) return false;
  if (bear.state === 'held') {
    if (babyReach() && baby.state === 'bed') {
      if (baby.hungry) { toast('👶 កូនឃ្លាន! ឲ្យទឹកដោះគោសិន 🍼'); return true; }
      if (!baby.wantP) { toast('👶 កូនមិនទាន់ចង់លេងទេ 😴'); return true; }
      startPlay(); return true;
    }
    if (nearBear()) { bear.state = 'home'; bear.model.visible = true; if (window.VillaGame && window.VillaGame.itemChanged) window.VillaGame.itemChanged('bear', 'home'); refreshHeld(); toast('🧸 ដាក់តុក្កតាវិញហើយ'); return true; }
    return false;
  }
  if (bear.state === 'home' && nearBear() && handsFree() && bottle.state !== 'held') { bear.state = 'held'; bear.model.visible = false; if (window.VillaGame && window.VillaGame.itemChanged) window.VillaGame.itemChanged('bear', 'pick'); refreshHeld(); toast('🧸 យកតុក្កតាហើយ ' + (baby.wantP ? '— ទៅឲ្យកូនលេង!' : '')); return true; }
  return false;
}
const bearBtn = document.createElement('button'); bearBtn.id = 'bearBtn'; document.body.appendChild(bearBtn);
bearBtn.onclick = e => { bearAction(); e.currentTarget.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyJ' && running) bearAction(); });
const bottleBtn = document.createElement('button'); bottleBtn.id = 'bottleBtn'; document.body.appendChild(bottleBtn);
bottleBtn.onclick = e => { bottleAction(); e.currentTarget.blur(); };
addEventListener('keydown', e => { if (e.code === 'KeyL' && running) bottleAction(); });
function babyStep(dt) {
  baby.t += dt; const t = baby.t;
  // random hunger
  if (!baby.hungry && !feed && !play && !dogNet.follow) { baby.nextH -= dt; if (baby.nextH <= 0) { baby.hungry = true; baby.cryT = 4; if (window.VillaGame && window.VillaGame.needChanged) window.VillaGame.needChanged('h', true); toast('👶 កូនឃ្លានទឹកដោះគោហើយ! 🍼 (ដបនៅលើតុក្នុងផ្ទះបាយ)'); } }
  if (!baby.hungry && !feed && !play && !baby.wantP && !dogNet.follow) { baby.nextP -= dt; if (baby.nextP <= 0) { baby.wantP = true; if (window.VillaGame && window.VillaGame.needChanged) window.VillaGame.needChanged('p', true); toast('👶 កូនចង់លេងតុក្កតា! 🧸 (នៅលើតុឈើក្បែរគ្រែ)'); } }
  const bp = baby.state === 'bed' ? baby.grp.group.position : P;
  if (rAct.kind) {   // somebody else is feeding / playing: show it on our copy of the baby (they decide when it ends)
    rAct.t += dt;
    if (baby.state !== 'bed' || feed || play || rAct.t > 12) rActStop();
    else if (rAct.kind === 'feed') { const lv = Math.max(0.08, 1 - rAct.t / 6); rAct.milk.forEach(m => m.scale.y = lv); }
    else rAct.objs.forEach(b => { b.position.y = 0.15 + Math.abs(Math.sin(rAct.t * 4)) * 0.025; b.rotation.z = Math.sin(rAct.t * 5) * 0.25; });
  }
  const rFeed = rAct.kind === 'feed', rPlay = rAct.kind === 'play';
  cryUpdate(baby.hungry && !feed && !rFeed, Math.hypot(P.x - bp.x, (P.y - bp.y) * 1.5, P.z - bp.z));
  if (feed) {
    feed.t += dt; const lv = Math.max(0.08, 1 - feed.t / feed.dur); feed.hs.forEach(([, milk]) => milk.scale.y = lv);
    const far = baby.state === 'bed' && Math.hypot(P.x - bp.x, P.z - bp.z) > 3.2;
    if (far) endFeed(false); else if (feed.t >= feed.dur) endFeed(true);
  }
  if (play) {
    play.t += dt; play.bs.forEach(b => { b.position.y = 0.15 + Math.abs(Math.sin(play.t * 4)) * 0.025; b.rotation.z = Math.sin(play.t * 5) * 0.25; });
    if (baby.state !== 'bed' || Math.hypot(P.x - bp.x, P.z - bp.z) > 3.2) endPlay(false); else if (play.t >= play.dur) endPlay(true);
  }
  const mode = feed || rFeed ? 'feed' : baby.hungry ? 'cry' : play || rPlay ? 'play' : 'calm';
  const anim = B => {
    const cry = mode === 'cry', pl = mode === 'play', amp = cry ? 2.4 : pl ? 2 : mode === 'feed' ? 0.5 : 1, spd = cry ? 2.2 : pl ? 1.8 : 1;
    B.torso.scale.set(1 + Math.sin(t * 2.2 * spd) * (cry ? 0.06 : 0.03), 1, 1 + Math.sin(t * 2.2 * spd) * (cry ? 0.06 : 0.03)); B.head.rotation.z = Math.sin(t * (cry ? 8 : 0.7)) * (cry ? 0.12 : 0.06);
    for (const a of B.arms) { const { sx, ph } = a.userData; a.rotation.y = sx * (0.35 + Math.sin(t * 1.7 * spd + ph) * 0.22 * amp); a.rotation.x = Math.sin(t * 1.3 * spd + ph) * 0.3 * amp; }
    for (const l of B.legs) { const { sx, ph } = l.userData; l.rotation.x = Math.sin(t * 2.0 * spd + ph) * 0.24 * amp; l.rotation.y = sx * (0.22 + Math.sin(t * 1.5 * spd + ph) * 0.12 * amp); }
    B.mouth.scale.set(cry ? 1.3 : pl ? 1.6 : mode === 'feed' ? 0.7 : 1, cry ? 4 + Math.sin(t * 9) * 1.2 : pl ? 2.4 + Math.sin(t * 7) * 0.8 : mode === 'feed' ? 2 + Math.sin(t * 8) * 1.2 : 1, cry ? 1.5 : 1);
    B.eyes.forEach(e => e.scale.y = cry ? 3 : 1);
    B.bubble.visible = cry; B.bubble.position.y = 0.52 + Math.sin(t * 5) * 0.02;
    B.bubble2.visible = mode === 'calm' && baby.wantP; B.bubble2.position.y = 0.52 + Math.sin(t * 3) * 0.02;
    B.crying = cry; if (B.sync) B.sync(dt);
  };
  if (baby.state === 'bed') anim(baby.grp); else { anim(baby.tp); anim(baby.fp); baby.grp.group.visible = false; }
  if (babyNet.holder && babyNet.clone && babyNet.clone.group.parent) anim(babyNet.clone);   // the baby in somebody else's arms moves / cries / waves too
  const nb = nearBaby(), bd = bedForBaby(), show = nb || !!bd;
  babyBtn.classList.toggle('show', show);
  if (show) babyBtn.textContent = (nb ? '👶 បីកូន' : bd.type === 'crib' ? '🛏 ដាក់កូនក្នុងគ្រែតូច' : '🛏 ដាក់កូនលើគ្រែ') + (mobile ? '' : ' [K]');
  let bt = '';
  if (babyOk()) {
    if (bottle.state === 'held') { if (babyReach()) bt = '🍼 ឲ្យកូនបៅ'; else if (nearHome()) bt = '↩ ដាក់ដបវិញ'; }
    else if (bottle.state === 'home' && nearHome() && handsFree()) bt = '🍼 យកដបទឹកដោះគោ';
  }
  let bb = '';
  if (babyOk()) {
    if (bear.state === 'held') { if (babyReach() && baby.state === 'bed') bb = '🧸 ឲ្យកូនលេង'; else if (nearBear()) bb = '↩ ដាក់តុក្កតាវិញ'; }
    else if (bear.state === 'home' && nearBear() && handsFree() && bottle.state !== 'held') bb = '🧸 យកតុក្កតា';
  }
  bearBtn.classList.toggle('show', !!bb); if (bb) bearBtn.textContent = bb + (mobile ? '' : ' [J]');
  bottleBtn.classList.toggle('show', !!bt); if (bt) bottleBtn.textContent = bt + (mobile ? '' : ' [L]');
}
function refreshHeld() { // show the carried bowl on the controlled character (third person) and in front of the camera (first person)
  boy.setHold(null); girl.setHold(null); boy.setCradle(false); girl.setCradle(false); heldFP.clear(); heldFP.position.set(0.24, -0.3, -0.55); heldFP.rotation.set(0, 0, 0);
  baby.tp.group.removeFromParent();
  if (baby.state === 'held') { me.group.add(baby.tp.group); me.setCradle(true); heldFP.add(baby.fp.group); return; }   // carrying the baby
  if (bottle.state === 'held' && !held && !drink) { me.setHold(makeBottle()); const bf = makeBottle(); bf.scale.setScalar(2.1); bf.position.y = -0.2; heldFP.add(bf); return; }   // carrying the milk bottle
  if (bunchHeld) { me.setHold(makeBunch()); const bf = makeBunch(); bf.scale.setScalar(1.6); bf.position.y = -0.1; heldFP.add(bf); return; }   // carrying a chopped banana bunch
  if (bear.state === 'held' && !held && !drink) { me.setHold(makeBear()); const bf = makeBear(); bf.scale.setScalar(1.7); bf.position.y = -0.22; heldFP.add(bf); return; }   // carrying the teddy bear
  if (drink && !held) { me.setHold(makeCan(drink.col)); const c = makeCan(drink.col); c.scale.setScalar(2); heldFP.add(c); return; }
  if (!held) return;
  me.setHold(makeBowl(held.kind));
  const b = makeBowl(held.kind); b.scale.setScalar(1.7); heldFP.add(b);
}
const nearTable = () => {
  if (driving || seat || hug || swimming || Math.abs(P.y) > 1) return false;
  return tableDist(P.x, P.z) < 1.5;
};
function placeHeld() {
  const slot = TABLE_SLOTS.find(s => !tableItems.some(i => i.slot === s));
  if (!slot) { toast('តុពេញហើយ'); return; }
  const mesh = makeBowl(held.kind); mesh.position.set(slot[0], 0.75, slot[1]); scene.add(mesh);
  tableItems.push({ slot, kind: held.kind, mesh }); tableNet({ act: 'place', slot: TABLE_SLOTS.indexOf(slot), kind: held.kind }); held = null; refreshHeld(); toast('ដាក់លើតុរួចរាល់ 🍽');
}
const tableDist = (x, z) => Math.hypot(Math.max(-4.6 - x, 0, x + 2.4), Math.max(-4.75 - z, 0, z + 3.65));   // distance to the table rectangle
let eating = null;                                                    // { t, dur, items } while the seated player eats
function makeSpoon() {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.3, metalness: 0.8 });
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), m); h.position.y = 0.05; g.add(h);
  const t = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), m); t.position.y = 0.14; t.scale.set(1, 0.4, 1.4); g.add(t);
  return g;
}
function setFood(it, frac) { // the food in the bowl goes down while eating
  const f = it.mesh.children[1];
  if (it.kind === 'rice') f.scale.y = Math.max(0.04, 0.8 * (1 - frac)); else f.position.y = 0.066 - 0.025 * frac;
}
let aiMeal = null;                                                     // { items, dur, t } while the following AI character eats too
function startEating(s) { // sit at the table with food on it -> eat the nearest bowls (a following AI joins and eats too)
  if (held || !tableItems.length || tableDist(s.x, s.z) > 1.0) return;
  const near = (a, b) => Math.hypot(a.slot[0] - b.x, a.slot[1] - b.z);
  const sorted = tableItems.slice().sort((a, b) => near(a, s) - near(b, s));
  let aiSeat = null;
  if (other.mode() === 'follow' && !aiMeal) {
    const op = other.getPose();                                       // wherever the AI stands (any corner of the house): she takes the free table chair nearest to her
    aiSeat = spots.filter(sp => sp.type === 'sit' && !sp.taken && tableDist(sp.x, sp.z) < 1.0)
      .sort((a, b) => Math.hypot(a.x - op.x, a.z - op.z) - Math.hypot(b.x - op.x, b.z - op.z))[0] || null;
  }
  const mine = sorted.slice(0, Math.min(2, aiSeat && sorted.length > 1 ? Math.ceil(sorted.length / 2) : sorted.length));
  eating = { t: 0, dur: 4 * mine.length, items: mine };
  me.setHold(makeSpoon());                                            // spoon in the hand (third person)
  heldFP.clear(); const b = makeBowl(mine[0].kind); b.scale.setScalar(1.7); heldFP.add(b);   // bowl lifted toward you (first person)
  if (aiSeat) {
    const rest = sorted.filter(i => !mine.includes(i)).sort((a, b) => near(a, aiSeat) - near(b, aiSeat));
    const aiItems = (rest.length ? rest : mine).slice(0, 2), dur = 4 * aiItems.length;       // the other bowls (or share if there are no more)
    if (other.goEat(aiSeat, dur, null, makeSpoon())) aiMeal = { items: aiItems, dur, t: 0 };
  }
  toast(aiMeal ? '🍽 ញាំជាមួយ ' + other.name : '🍽 កំពុងញាំ...');
}
function finishAIMeal(done) {
  const m = aiMeal; aiMeal = null; if (!m) return;
  m.items.forEach(it => { const k = tableItems.indexOf(it); if (done) { scene.remove(it.mesh); if (k >= 0) tableItems.splice(k, 1); } else if (k >= 0) setFood(it, 0); });
}
function stopEating(finished) {
  if (!eating) return;
  const e = eating; eating = null;
  e.items.forEach(it => { const k = tableItems.indexOf(it); if (finished) { scene.remove(it.mesh); if (k >= 0) { tableItems.splice(k, 1); tableNet({ act: 'clear', slot: TABLE_SLOTS.indexOf(it.slot) }); } } else if (k >= 0) setFood(it, 0); });   // finished: the bowls disappear
  refreshHeld();
  if (finished) toast('ញាំអស់ហើយ ឆ្ងាញ់ណាស់ 😋');
}
function eatingStep(dt) {
  if (aiMeal) {                                                       // the AI's bowls go down while she is seated
    const m = other.mode();
    if (m === 'seated') {
      aiMeal.t += dt; const frac = Math.min(1, aiMeal.t / aiMeal.dur);
      aiMeal.items.forEach(it => { if (!(eating && eating.items.includes(it))) setFood(it, frac); });
      if (aiMeal.t >= aiMeal.dur) finishAIMeal(true);
    } else if (aiMeal.t > 0 && m !== 'enter') finishAIMeal(aiMeal.t >= aiMeal.dur * 0.9);   // interrupted (or just finished)
    else if (aiMeal.t === 0 && m !== 'script' && m !== 'enter') finishAIMeal(false);          // never made it to the chair
  }
  if (!eating) return;
  if (!seat) { stopEating(false); return; }                           // stood up early: the food stays
  eating.t += dt; const frac = Math.min(1, eating.t / eating.dur);
  eating.items.forEach(it => setFood(it, frac));
  const lift = Math.max(0, Math.sin(eating.t * 3.2));
  heldFP.position.set(0.1, -0.32 + lift * 0.2, -0.5 + lift * 0.1);
  if (eating.t >= eating.dur) stopEating(true);
}

/* ================= INPUT ================= */
const controls = new PointerLockControls(camera, renderer.domElement);
const keys = {}; const joy = { x: 0, y: 0 }; let running = false, jumpReq = false;
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;   // typing in the phone
  keys[e.code] = true;
  if (e.code === 'Space') { jumpReq = true; e.preventDefault(); }
  if (e.code === 'KeyE' && running) interact();
  if (e.code === 'KeyF' && running) toggleSeat();
  if (e.code === 'KeyV' && running) setMode(camMode === 'fps' ? 'tps' : 'fps');
  if (e.code === 'KeyG' && running) followMe();
  if (e.code === 'KeyH' && running) startHug();
  if (e.code === 'KeyO' && running) toggleShop();
  if (e.code === 'KeyR' && running) cookAction();
});
addEventListener('keyup', e => keys[e.code] = false);

const showMenu = (title, btn) => { $('menu').style.display = 'flex'; $('mt').textContent = title; $('play').textContent = btn; };
const hideMenu = () => $('menu').style.display = 'none';
controls.addEventListener('lock', () => { running = true; hideMenu(); });
controls.addEventListener('unlock', () => { running = false; if (!buyOpen && phoneOpen !== 'unlocked') showMenu('Paused', 'Resume'); });
$('play').onclick = () => {
  try { const d = document, el = d.documentElement; if (!(d.fullscreenElement || d.webkitFullscreenElement)) { const p = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el); p && p.catch && p.catch(() => {}); } } catch (e) { /* fullscreen not supported */ }   // Start Game goes full screen automatically
  if (mobile) { running = true; hideMenu(); } else controls.lock();
};
$('pauseBtn').onclick = () => { running = false; showMenu('Paused', 'Resume'); };
$('switchBtn').onclick = e => { switchChar(); e.currentTarget.blur(); };
const setMode = m => { camMode = m; $('camFps').classList.toggle('on', m === 'fps'); $('camTps').classList.toggle('on', m === 'tps'); };
$('camFps').onclick = () => setMode('fps'); $('camTps').onclick = () => setMode('tps');
setMode('tps');   // the game starts in third person
$('camDist').oninput = e => camDist = +e.target.value;
$('fov').oninput = e => { camera.fov = +e.target.value; camera.updateProjectionMatrix(); };
$('sens').oninput = e => { lookSens = +e.target.value; controls.pointerSpeed = lookSens; };
$('settingsBtn').onclick = e => { if (mobile && running) { running = false; showMenu('Paused', 'Resume'); } $('settings').classList.add('show'); e.currentTarget.blur(); };
$('closeSettings').onclick = () => $('settings').classList.remove('show');
renderer.domElement.addEventListener('mousedown', e => { if (controls.isLocked && e.button === 0) clickAt(innerWidth / 2, innerHeight / 2); });
$('cookBtn').onclick = e => { cookAction(); e.currentTarget.blur(); };
$('shopBtn').onclick = e => { toggleShop(); e.currentTarget.blur(); };
$('hugBtn').onclick = e => { startHug(); e.currentTarget.blur(); };
$('followBtn').onclick = e => { followMe(); e.currentTarget.blur(); };
$('sitBtn').onclick = e => { toggleSeat(); e.currentTarget.blur(); };
$('fs').onclick = e => {
  const d = document, el = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
  else (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
  e.currentTarget.blur();
};
$('jumpBtn').ontouchstart = e => { e.preventDefault(); jumpReq = true; };
$('useBtn').ontouchstart = e => { e.preventDefault(); if (running) interact(); };

// Touch: joystick (left) + drag-to-look (anywhere else)
let joyId = null, lookId = null, lx = 0, ly = 0, tap = null;
const joyEl = $('joy'), knob = $('knob');
function joyMove(t) {
  const r = joyEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = (t.clientX - cx) / 55, dy = (t.clientY - cy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
}
joyEl.addEventListener('touchstart', e => { e.preventDefault(); joyId = e.changedTouches[0].identifier; joyMove(e.changedTouches[0]); }, { passive: false });
document.addEventListener('touchstart', e => {
  if (!mobile || !running) return;
  for (const t of e.changedTouches) if (lookId === null && !t.target.closest('#mobile,#switchBtn,#sitBtn,#cookBtn,#topleft,#settingsBtn,#settings,#buyBtn,#fuelBtn,#babyBtn,#bottleBtn,#bearBtn,#cartBtn,#buyPanel,#phoneBtn,#phone')) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; tap = { x: t.clientX, y: t.clientY, t: performance.now() }; }
}, { passive: false });
document.addEventListener('touchmove', e => {
  if (!e.target.closest('#settings,#menu,#buyPanel,#phone')) e.preventDefault();  // allow scrolling inside menus
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) joyMove(t);
    if (t.identifier === lookId) {
      camera.rotation.y -= (t.clientX - lx) * 0.005 * lookSens;
      camera.rotation.x = Math.max(-1.45, Math.min(1.45, camera.rotation.x - (t.clientY - ly) * 0.005 * lookSens));
      lx = t.clientX; ly = t.clientY;
    }
  }
}, { passive: false });
const touchEnd = e => { for (const t of e.changedTouches) {
  if (t.identifier === joyId) { joyId = null; joy.x = joy.y = 0; knob.style.transform = ''; }
  if (t.identifier === lookId) { lookId = null; if (tap && running && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 12 && performance.now() - tap.t < 350) clickAt(t.clientX, t.clientY); tap = null; } } };
document.addEventListener('touchend', touchEnd); document.addEventListener('touchcancel', touchEnd);

/* ================= DOOR INTERACTION ================= */
const fwdV = new THREE.Vector3(), tmp = new THREE.Vector3();
function nearestDoor() {
  camera.getWorldDirection(fwdV); let best = null, bd = 2.3;
  for (const d of doors) {
    tmp.copy(d.pos).sub(eyePos); const dist = Math.hypot(tmp.x, tmp.z);
    if (dist < bd && Math.abs(tmp.y) < 2.2 && tmp.normalize().dot(fwdV) > 0.25) { best = d; bd = dist; }
  }
  return best;
}
function interact() {
  if (bananaUse()) return;
  if (nearFridge()) { fridge.open = !fridge.open; fridge.byMe = true; fridgeNet(fridge.open); return; }
  if (nearWardrobe()) { openWard(); return; }
  const d = nearestDoor(); if (!d) return;
  if (d.open && Math.hypot(P.x - d.pos.x, P.z - d.pos.z) < 0.9) return; // don't close on the player
  d.open = !d.open;
  if (window.VillaGame && window.VillaGame.doorChanged) window.VillaGame.doorChanged(doors.indexOf(d), d.open);   // multiplayer: tell the room
}

/* ================= MAIN LOOP ================= */
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const clock = new THREE.Clock();
/* ---- refuelling at the gas station pumps ---- */
const GAS_PUMPS = [[98, 94.6], [98, 97.4], [108, 94.6], [108, 97.4]];
const nearPump = (x, z) => GAS_PUMPS.some(([px, pz]) => Math.hypot(x - px, z - pz) < 4.2);
const fuelBtn = document.createElement('button'); fuelBtn.id = 'fuelBtn'; document.body.appendChild(fuelBtn);
let fueling = null;
function fuelTarget() {                                   // the vehicle you are driving (stopped at a pump) or the closest one parked at a pump
  if (buyOpen || phoneOpen) return null;
  if (driving) return nearPump(dv.x, dv.z) && Math.abs(dv.v) < 2 ? dv : null;
  let best = null, bd = 1e9;
  for (const v of fleet) { if (!nearPump(v.x, v.z)) continue; const d = Math.hypot(P.x - v.x, P.z - v.z); if (d < 6 && d < bd) { best = v; bd = d; } }
  return best;
}
function stopFuel(msg) { if (!fueling) return; const f = fueling; fueling = null; if (f.spent > 0) { saveGame(); updateMoney(true); } toast(msg || ('⛽ ចាក់សាំងរួចរាល់ ' + Math.round(f.v.fuel * 100) + '% · ចំណាយ ' + fmt(f.spent))); }
fuelBtn.onclick = e => { e.currentTarget.blur(); if (fueling) { stopFuel(); return; } const v = fuelTarget(); if (!v) return; if (v.fuel === undefined) v.fuel = 1; if (v.fuel >= 0.995) { toast('⛽ ធុងពេញហើយ'); return; } if (save.money < 1) { toast('លុយមិនគ្រប់ទេ 💸'); return; } fueling = { v, acc: 0, spent: 0 }; };
addEventListener('pagehide', () => saveGame()); document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });
let lastFuelSig = '';
function fuelStep(dt) {
  const sig = fleet.map(v => Math.round((v.fuel === undefined ? 1 : v.fuel) * 100)).join(',');   // save as soon as any tank level changes by 1 % (no need to wait for the page to close)
  if (sig !== lastFuelSig) { lastFuelSig = sig; saveGame(); }
  const t = fuelTarget();
  if (fueling) {
    const f = fueling, v = f.v;
    if (t !== v || Math.abs(v.v) > 1.5) { stopFuel('⛽ ឈប់ចាក់សាំង'); }
    else {
      const add = Math.min(1 - v.fuel, dt * 0.2); f.acc += add * v.cap; const whole = Math.floor(f.acc);
      if (whole > 0) { if (save.money < whole) { v.fuel += add * Math.max(0, save.money / Math.max(whole, 1)); stopFuel('លុយអស់ 💸 · ចាក់បាន ' + Math.round(v.fuel * 100) + '%'); } else { save.money -= whole; f.acc -= whole; f.spent += whole; updateMoney(false); } }
      if (fueling) { v.fuel += add; if (v.fuel >= 0.999) { v.fuel = 1; stopFuel(); } }
    }
  }
  const show = !!t && (t.fuel === undefined ? false : t.fuel < 0.995 || !!fueling);
  fuelBtn.classList.toggle('show', show);
  if (show) fuelBtn.textContent = fueling ? '⏹ ឈប់ចាក់ ⛽ ' + Math.round(t.fuel * 100) + '%' : '⛽ ចាក់សាំង ' + Math.round(t.fuel * 100) + '% · ' + fmt(Math.ceil((1 - t.fuel) * t.cap));
}
function update(dt) {
  swimming = false;
  allVeh().forEach(v => carStep(v, dt));
  ghosts.forEach(g => carStep(g, dt));
  cartStep(dt); bananaStep(dt);
  if (driving) { /* camera + position handled in carStep */ } else if (riding) rideStep(); else if (seat) seatStep(dt); else if (hug) hugStep(dt); else {
  const wd = poolDepth(P.x, P.z, P.y), swimNow = wd > 1.05, wadeNow = wd > 0.05 && !swimNow; swimming = swimNow;   // in the pool?
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - joy.y;
  const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
  const len = Math.hypot(f, s), n = len > 1 ? 1 / len : 1;
  const sp = swimNow ? (keys.ShiftLeft ? 3.4 : 2.4) : wadeNow ? 2.8 : (keys.ShiftLeft ? 6.5 : 4.2), yaw = camera.rotation.y, sn = Math.sin(yaw), cs = Math.cos(yaw);
  const tx = (-sn * f + cs * s) * n * sp, tz = (-cs * f - sn * s) * n * sp, k = 1 - Math.exp(-dt * 12);
  vx += (tx - vx) * k; vz += (tz - vz) * k;
  P.x = Math.max(-230, Math.min(175, P.x + vx * dt)); P.z = Math.max(-258, Math.min(262, P.z + vz * dt));
  resolve(); carPushPlayer();

  if (swimNow) swimStep(dt, f); else {
  if (jumpReq && P.on) { P.vy = 6.8; P.on = false; } jumpReq = false;
  let gh = surfaceH(P.x, P.z, P.y);
  if (P.on && P.vy <= 0 && P.y - gh < 0.35 && P.y >= gh - 0.01) { P.y = gh; P.vy = 0; }
  else { P.vy -= 22 * dt; P.y += P.vy * dt; gh = surfaceH(P.x, P.z, P.y); if (P.y <= gh) { P.y = gh; P.vy = 0; P.on = true; } else P.on = false; }
  if (P.y < gh) P.y = gh;
  }

  const moving = Math.hypot(vx, vz); bob += moving * dt * 2.2;
  eyeY += (P.y + EYE - eyeY) * (1 - Math.exp(-dt * 14));
  camera.position.set(P.x, eyeY + (P.on ? Math.sin(bob) * 0.025 * Math.min(1, moving / 4) : 0), P.z);
  }

  for (const d of doors) {
    d.ang += ((d.open ? Math.PI / 2 : 0) - d.ang) * (1 - Math.exp(-dt * 6));
    d.pivot.rotation.y = d.base + d.sign * d.ang;
    d.col.on = d.ang < 0.8;
  }
  eyePos.copy(camera.position);
  girl.update(dt); boy.update(dt); dogStep(dt); parkStep(dt); babyStep(dt); shopStep(dt); aiDriveStep(dt); pcStep(dt); fridgeStep(dt); fuelStep(dt); poolStep(dt); cookStep(dt); eatingStep(dt);
  me.drive(dt, { x: P.x, y: P.y, z: P.z, vx, vz, seat: driving && dv.bike ? bikeSeat : riding && riding.v.bike ? rideSeatFor(riding.v) : seat, yaw: camera.rotation.y, swim: swimming, swimY: P.y + EYE - 0.4, eating: !!eating, hug: hug && { ang: hug.ang, e: Math.max(0, Math.min(1, hug.t / .6, (5 - hug.t) / .4)) } });
  const nc = nearVeh(), nr = nearRide(), ns = driving || riding || nc || nr || seat || nearSpot(), sb = $('sitBtn');
  sb.classList.toggle('show', !!ns); sb.classList.toggle('drv', !!driving);   // while driving the exit button moves up under the speed / fuel bar so it does not cover the vehicle
  if (ns) sb.textContent = (riding ? '🚪 ចុះ' : driving ? (dv.bike ? '🚪 Get off' : '🚪 Exit car') : nr && !nc ? '🚗 ជិះជាមួយ' : nc ? (nc.bike ? '🏍 Ride' : '🚗 Drive') : seat ? (seat.gk === 'teach' ? '🧍 បញ្ឈប់បង្រៀន' : '🧍 Stand up') : ns.type === 'sleep' ? '🛏 Sleep' : ns.gk === 'teach' ? '🎓 បើកបង្រៀន' : ns.type === 'gym' ? '🏋️ ហាត់' : '🪑 Sit') + (mobile ? '' : ' [F]');
  const fb = $('followBtn'), cf = canFollow(); fb.classList.toggle('show', cf); if (cf) fb.textContent = 'តាមខ្ញុំ' + (mobile ? '' : ' [G]');
  const hb = $('hugBtn'), ch = canHug(); hb.classList.toggle('show', ch); if (ch) hb.textContent = (AI_COMPANION ? 'ឱប' : ((mpHugState() || {}).label || 'ឱប')) + (mobile ? '' : ' [H]');
  const cbuy = canBuy() && !buyOpen; buyBtn.classList.toggle("show", cbuy); if (cbuy) buyBtn.textContent = '🛒 ទិញ' + (mobile ? '' : ' [B]');
  const shb = $('shopBtn'), cs = canShop(); shb.classList.toggle('show', cs); if (cs) shb.textContent = (shop.open ? 'បិទហាង' : 'បើកហាង') + (mobile ? '' : ' [O]');
  const np = nearPot(), nt = nearTable(), cb = $('cookBtn'); let cookTxt = '';           // stove / table button
  if (drink && !held) cookTxt = drinkAnim ? '' : '🥤 ផឹក';
  else if (fridge.open && nearFridge() && !held && !eating) cookTxt = '🥤 យកភេសជ្ជៈ';
  else if (held && nt) cookTxt = '🍽 ដាក់លើតុ';
  else if (np && np.state !== 'cooking' && !(held && np.state === 'done')) cookTxt = np.emoji + (np.state === 'done' ? ' ដួស' : ' ដាំ') + potWord(np);
  cb.classList.toggle('show', !!cookTxt); if (cookTxt) cb.textContent = cookTxt + (mobile ? '' : ' [R]');
  const nd = nearestDoor(), nf = nearFridge(), ab = aimBunch(), pb = canPutBunch(), ps = canSellFruit(), nc2 = needCircle(), pt = canPutTruck();
  const nw = nearWardrobe();
  $('prompt').classList.toggle('show', !!nd || nf || !!nw || !!ab || pb || ps || nc2 || pt);
  if (nc2 && !ps && !ab && !pb) { $('prompt').textContent = '🛒 អូសរទេះ/បើកឡានចូលរង្វង់ក្រហម ដើម្បីលក់ចេក'; return; }
  if (pt && !pb && !ps) { $('prompt').textContent = '🛻 ដាក់ចេកក្នុងឡាន — ' + (mobile ? 'ចុច Use' : 'ចុច E'); return; }
  if (ab || pb || ps) { $('prompt').textContent = ps ? '🍌 លក់ចេកក្នុងរទេះ +' + fmt(sellCount() * FRUIT.price) + ' — ' + (mobile ? 'ចុច Use' : 'ចុច E') : pb ? 'ដាក់ចេកក្នុងរទេះ 🍌 — ' + (mobile ? 'ចុច Use' : 'ចុច E') : 'កាប់ចេក 🍌🔪 — ' + (mobile ? 'ចុច Use' : 'ចុច E'); return; }
  if (nw && !nf) $('prompt').textContent = '👗 ទូខោអាវ — ' + (mobile ? 'ចុច Use' : 'ចុច E') + ' ដើម្បីបើក'; else if (nf) $('prompt').textContent = `Press E to ${fridge.open ? 'Close' : 'Open'} Fridge 🧊`; else if (nd) $('prompt').textContent = `Press E to ${nd.open ? 'Close' : 'Open'} Door`;
}
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (running) update(dt);
  if (window.VillaGame && window.VillaGame.frame) window.VillaGame.frame(dt);   // multiplayer: move remote players + send our position
  applyView();
  poolWater.position.y = WATER_Y + Math.sin(performance.now() / 700) * 0.012;                      // gentle ripples
  const uw = camera.position.y < WATER_Y && inPool(camera.position.x, camera.position.z);          // underwater look
  if (uw !== wasUW) {
    wasUW = uw; $('waterFx').classList.toggle('show', uw);
    const c = uw ? 0x1b7fb0 : 0x9fd0ff; scene.fog.color.set(c); scene.background.set(c); scene.fog.near = uw ? 1 : 70; scene.fog.far = uw ? 16 : 230;
  }
  sun.target.position.set(eyePos.x, 0, eyePos.z); sun.position.set(eyePos.x - 18, 30, eyePos.z + 22); // shadows follow the player
  sunDisc.position.set(eyePos.x - 72, 120, eyePos.z + 88);
  renderer.render(scene, camera);
}
/* ---- Multiplayer bridge (Phase 2): the only things multiplayer/ code may touch. Nothing here changes single-player behaviour. ---- */
window.VillaGame = {
  frame: null,   // set by multiplayer/remoteSync.js; called once per rendered frame with dt
  doorChanged: null,   // set by multiplayer/remoteSync.js; called when THIS player opens/closes a door
  babyChanged: null, needChanged: null, itemChanged: null, actChanged: null,
  setBabyAct(k, on) {   // another player started / stopped feeding or playing with the baby
    rActStop();
    if (!on || baby.state !== 'bed' || feed || play) return;
    const g = baby.grp.group; rAct.kind = k; rAct.t = 0;
    if (k === 'feed') { const h = new THREE.Group(), m = makeBottle(); m.position.y = -BOTTLE_H; h.add(m); h.position.set(0, g.userData.mouthY ?? 0.178, g.userData.mouthZ ?? 0.125); h.rotation.x = 2.215; g.add(h); rAct.objs = [h]; rAct.milk = [m.userData.milk]; }
    else { const b = makeBear(); b.scale.setScalar(0.6); b.position.set(0, 0.15, 0.03); g.add(b); rAct.objs = [b]; }
  },
  getShop() {   // what the others should see of OUR coffee shop (null = not running one)
    if (!shop.open && !shop.custs.length) return null;
    return { open: shop.open, c: shop.custs.slice(0, 6).map(c => { const p = c.getPose(), sit = c.isSeated && c.isSeated() && c.seatSpot ? spots.indexOf(c.seatSpot) : -1; return { i: c.nid, x: p.x, z: p.z, yaw: p.ang, k: c.kindName, s: sit, cup: !!c.hasCup }; }) };
  },
  setShop(d) {   // another player's coffee shop: the OPEN sign and their customers
    const on = !!d && (d.open || (d.c && d.c.length));
    shopNet.owner = on ? d.by : null; shopNet.at = performance.now();
    const m = openSign.material[5]; m.map = (d && d.open) || shop.open ? signOpen : signClosed; m.needsUpdate = true;
    const seen = new Set();
    for (const o of (on ? d.c : [])) {
      seen.add(o.i); let e = shopNet.custs.get(o.i);
      if (!e) { e = { av: null, x: o.x, z: o.z, yaw: o.yaw, t: o }; try { e.av = this.createAvatar(o.k, 0, 'Guest'); } catch (err) { e.av = null; } shopNet.custs.set(o.i, e); }
      e.t = o;
    }
    for (const [id, e] of [...shopNet.custs]) if (!seen.has(id)) { if (e.av) disposeRemote(e.av); shopNet.custs.delete(id); }
  },
  potChanged: null, fridgeChanged: null,
  setPot(d, silent) {   // the room's word about a stove pot (somebody started it / served a bowl)
    const p = pots[d.pot]; if (!p) return;
    const was = p.state; p.state = d.state; p.left = d.left; p.t = d.t || 0; if (d.state === 'idle') p.shown = '';
    if (!silent && d.state === 'cooking' && was !== 'cooking') toast(p.emoji + ' មានគេចាប់ផ្ដើមដាំ' + potWord(p));
  },
  setFridge(open) { fridge.open = !!open; fridge.byMe = false; },   // somebody else opened / closed it
  makeHold: key => key === 'bunch' ? makeBunch() : key === 'rice' || key === 'soup' ? makeBowl(key) : key === 'spoon' ? makeSpoon() : /^can[0-4]$/.test(key) ? makeCan(CAN_COLS[+key[3]]) : null,
  tableChanged: null,
  getTable: () => tableItems.map(it => ({ slot: TABLE_SLOTS.indexOf(it.slot), kind: it.kind })).filter(o => o.slot >= 0),
  setTableItem(d) {   // somebody put a bowl on the table / finished eating one
    const slot = TABLE_SLOTS[d.slot]; if (!slot) return;
    const k = tableItems.findIndex(i => i.slot === slot);
    if (d.act === 'place') { if (k < 0) { const mesh = makeBowl(d.kind); mesh.position.set(slot[0], 0.75, slot[1]); scene.add(mesh); tableItems.push({ slot, kind: d.kind, mesh }); } }
    else if (k >= 0) { scene.remove(tableItems[k].mesh); tableItems.splice(k, 1); }
  },
  setTableState(items) {   // the room's whole table: make ours match
    const want = new Map(items.map(o => [o.slot, o.kind]));
    for (const it of [...tableItems]) { const idx = TABLE_SLOTS.indexOf(it.slot); if (!want.has(idx) || want.get(idx) !== it.kind) this.setTableItem({ act: 'clear', slot: idx }); }
    for (const [slot, kind] of want) this.setTableItem({ act: 'place', slot, kind });
  },
  walletEnter() { walletNet.on = true; walletNet.personal = save.money; walletNet.known = null; walletNet.entry = null; updateMoney(false); toast('💰 កាបូបរួមក្នុងបន្ទប់'); },
  walletTotal: () => { save.money = Math.round(save.money); walletNet.known = walletNet.entry = save.money; return save.money; },   // the host seeds the room wallet with its own money
  walletDelta() { if (!walletNet.on || walletNet.known === null || save.money === walletNet.known) return 0; const d = Math.round(save.money - walletNet.known); if (!d) return 0; walletNet.known += d; return d; },   // whole cents only (the server rejects fractions)
  walletUnsent(d) { if (walletNet.known !== null) walletNet.known -= d; },   // the message could not be sent: try again next time
  setWallet(total) {   // the room's total: ours plus whatever we changed since our last message
    if (!walletNet.on) return;
    if (walletNet.entry === null) walletNet.entry = total;   // the first total we hear is where we start counting our gains
    save.money = walletNet.known === null ? total : total + (save.money - walletNet.known);
    walletNet.known = total; updateMoney(false);
  },
  walletLeave() { if (!walletNet.on) return; const mine = walletBanked(); walletNet.on = false; save.money = mine; walletNet.known = walletNet.entry = null; updateMoney(false); saveGame(); if (mine !== walletNet.personal) toast('💰 លុយរបស់អ្នកក្រោយចាកចេញ៖ ' + fmt(mine)); },
  setItemState(d, selfId) {   // the room's word about the bottle / bear: carried by somebody else, or back home
    if (!d) { for (const k of ['bottle', 'bear']) itemNetDrop(k); return; }
    const o = d.item === 'bottle' ? bottle : d.item === 'bear' ? bear : null; if (!o) return;
    if (d.by && d.by !== selfId) {
      if (o.state === 'held' || o.state === 'feeding' || o.state === 'playing') { if (feed && d.item === 'bottle') endFeed(false); if (play && d.item === 'bear') endPlay(false); }
      o.state = 'remote'; o.model.visible = false; itemNet[d.item].holder = d.by; refreshHeld();
    } else if (!d.by) {
      itemNetDrop(d.item);
      if (o.state === 'remote') { o.state = 'home'; o.model.visible = true; }
    }
  },
  tickItems() {   // keep the bottle / bear in the carrier's hand (their avatar may appear or be replaced at any time)
    if (!this.getRemoteAvatar) return;
    for (const k of ['bottle', 'bear']) {
      const n = itemNet[k]; if (!n.holder) continue;
      const av = this.getRemoteAvatar(n.holder);
      const busy = (k === 'bottle' && rAct.kind === 'feed') || (k === 'bear' && rAct.kind === 'play');   // it is at the baby's mouth / in its arms right now: not in the carrier's hand
      const want = busy ? null : av;
      if (want !== n.av) { if (n.av && n.av.setHold) n.av.setHold(null); n.av = want; if (want && want.setHold) want.setHold(k === 'bottle' ? makeBottle() : makeBear()); }
    }
  },
  getHeldItems: () => [bottle.state !== 'home' && bottle.state !== 'remote' ? 'bottle' : null, bear.state !== 'home' && bear.state !== 'remote' ? 'bear' : null].filter(Boolean),
  getNeeds: () => ({ h: baby.hungry, p: baby.wantP }),
  setBabyNeed(k, on, silent) {
    if (!on && ((k === 'h' && rAct.kind === 'feed') || (k === 'p' && rAct.kind === 'play'))) rActStop();   // the room's word: the baby got hungry / wants to play, or somebody satisfied it
    if (k === 'h') {
      if (on && !baby.hungry) { baby.hungry = true; baby.cryT = 4; if (!silent) toast('👶 កូនឃ្លានទឹកដោះគោហើយ! 🍼 (ដបនៅលើតុក្នុងផ្ទះបាយ)'); }
      else if (!on && baby.hungry) { baby.hungry = false; baby.nextH = 80 + Math.random() * 120; if (feed) endFeed(false); if (!silent) toast('😊 មានគេឱ្យកូនបៅរួចហើយ'); }
    } else if (k === 'p') {
      if (on && !baby.wantP) { baby.wantP = true; if (!silent) toast('👶 កូនចង់លេងតុក្កតា! 🧸 (នៅលើតុឈើក្បែរគ្រែ)'); }
      else if (!on && baby.wantP) { baby.wantP = false; baby.nextP = 60 + Math.random() * 120; if (play) endPlay(false); if (!silent) toast('😄 មានគេលេងជាមួយកូនរួចហើយ'); }
    }
  },
  tickBaby() {   // keep the baby in the carrier's arms (their avatar may be created or replaced at any time)
    if (!babyNet.holder || !this.getRemoteAvatar) return;
    const av = this.getRemoteAvatar(babyNet.holder);
    if (!av) { if (babyNet.clone && babyNet.clone.group.parent) babyNet.clone.group.parent.remove(babyNet.clone.group); babyNet.carrier = null; return; }
    if (!babyNet.clone) { babyNet.clone = makeBaby(); babyNet.clone.group.position.set(0, 1.12, 0.3); babyNet.clone.group.rotation.y = Math.PI / 2; babyNet.clone.group.scale.setScalar(1.1); }
    if (babyNet.clone.group.parent !== av.group) av.group.add(babyNet.clone.group);
    if (babyNet.carrier !== av) { if (babyNet.carrier && babyNet.carrier.setCradle) babyNet.carrier.setCradle(false); babyNet.carrier = av; }
    if (av.setCradle) av.setCradle(true);
    babyNet.clone.group.visible = true;
  },
  setBabyState(d, selfId) {   // the server's word about the baby: carried by somebody, or lying in bed `bed`
    if (!d) { babyDropRemote(); return; }
    if (d.st === 'held' && d.by && d.by !== selfId) {
      baby.state = 'remote'; baby.grp.group.visible = false; babyNet.holder = d.by; refreshHeld();   // (also takes it out of our own arms if a race made us hold it too)
    } else if (d.st === 'bed') {
      babyDropRemote();
      const b = babyBeds()[d.bed];
      if (b && !(baby.state === 'held' && !d.reject)) placeBaby(b); else if (!b && baby.state === 'remote') { baby.state = 'bed'; baby.grp.group.visible = true; }
    } else if (d.st === 'held' && d.by === selfId) { babyDropRemote(); }
  },
  getDog: () => ({ x: dog.x, z: dog.z, yaw: dog.yaw, sp: dog.sp, sl: dog.state === 'sleep' || dog.state === 'wake' ? 1 : 0, sn: dog.sniff > 0 ? 1 : 0 }),
  dogFollow(on) { dogNet.follow = !!on; if (!on) dogNet.t = null; },
  setDog(d) { dogNet.t = d; dogNet.at = performance.now(); },
  driveVehicle(id, k, p) {   // a remote player drives original vehicle k (0 car, 1 bike), or k = 2: one they bought (a ghost built from their description)
    if (k === 2) {
      if (!p || (p.kind !== 'car' && p.kind !== 'bike') || !Number.isInteger(p.col)) return false;
      const own = p.uid && fleet.find(f => f.vinfo && f.vinfo.u === p.uid);   // a family vehicle we own too: move the real one, no ghost
      if (own) {
        if ((driving && dv === own) || (own.remoteDrv && own.remoteDrv !== id)) return false;
        own.remoteDrv = id; own.ai = null; Object.assign(own, { x: p.x, z: p.z, h: p.h, v: p.v, steer: p.steer });
        if (!own.bike) return {};
        const sn = Math.sin(own.h), cs = Math.cos(own.h), sz = own.seatZ ?? 0.3;
        return { seat: { type: 'sit', bike: true, x: own.x - sn * sz, z: own.z - cs * sz, by: own.seatBy ?? 0.28, yaw: own.h - Math.PI, dream: !!own.dream, sport: !!own.sport } };
      }
      const g = ghostVeh(id, p); g.remoteDrv = id; Object.assign(g, { x: p.x, z: p.z, h: p.h, v: p.v, steer: p.steer });
      if (!g.bike) return {};
      const sn = Math.sin(g.h), cs = Math.cos(g.h), sz = g.seatZ ?? 0.3;
      return { seat: { type: 'sit', bike: true, x: g.x - sn * sz, z: g.z - cs * sz, by: g.seatBy ?? 0.28, yaw: g.h - Math.PI, dream: !!g.dream, sport: !!g.sport } };
    }
    const v = fleet[k]; if (!v || k > 1 || (driving && dv === v) || (v.remoteDrv && v.remoteDrv !== id)) return false;
    v.remoteDrv = id; v.ai = null; Object.assign(v, { x: p.x, z: p.z, h: p.h, v: p.v, steer: p.steer });
    if (!v.bike) return {};
    const sn = Math.sin(v.h), cs = Math.cos(v.h), sz = v.seatZ ?? 0.3;   // same seat the local rider uses
    return { seat: { type: 'sit', bike: true, x: v.x - sn * sz, z: v.z - cs * sz, by: v.seatBy ?? 0.28, yaw: v.h - Math.PI, dream: !!v.dream, sport: !!v.sport } };
  },
  rideVehicle(id, k, rd, selfId) {   // a remote passenger sits on original vehicle k (or k = 2: a bought / family one, found through its driver rd): where to draw them
    let v;
    if (k === 2) {
      v = rd === selfId ? (driving ? dv : null) : (ghosts.get(rd) || fleet.find(f => f.remoteDrv === rd));
      if (!v || (v.rider && v.rider !== id)) return false;
    } else v = fleet[k];
    if (!v || k > 2) return false; v.rider = id;
    return v.bike ? { seat: rideSeatFor(v) } : {};
  },
  unrideVehicle(id, k) { if (k === 2) { for (const v of [...fleet, ...ghosts.values()]) if (v.rider === id) v.rider = null; return; } const v = fleet[k]; if (v && v.rider === id) v.rider = null; },
  releaseVehicle(id, k) { if (k === 2) { dropGhost(id); for (const f of fleet) if (f.remoteDrv === id) { f.remoteDrv = null; f.v = 0; } return; } const v = fleet[k]; if (v && v.remoteDrv === id) { v.remoteDrv = null; v.v = 0; } },
  bananaChanged: null, cartChanged: null, loadChanged: null,   // set by multiplayer/remoteSync.js
  setFarmRoom(inRoom, host) { farmNet.room = !!inRoom; farmNet.host = !!host; if (!inRoom) { farmNet.chop = null; if (cartNet.owner) this.setCart(null); } },
  getBananaStages: () => bananaTrees.map(t => t.stage === 'ripe' ? 'r' : t.stage === 'green' ? 'g' : 'n').join(''),
  setBanana(d) {   // the room's word about the banana trees: somebody chopped / one grew / the full list
    if (!d) return;
    const set = (i, ch) => { const t = bananaTrees[i], st = STAGE_NAME[ch]; if (t && st && t.stage !== st) setBananaStage(t, st); };
    if (d.act === 'chop') set(d.i, 'n');
    else if (d.act === 'grow') set(d.i, d.st);
    else if (d.act === 'reset' && typeof d.s === 'string') {
      const rejected = farmNet.chop && performance.now() - farmNet.chop.at < 4000 && d.s[farmNet.chop.i] !== 'r';
      for (let i = 0; i < d.s.length; i++) set(i, d.s[i]);
      if (rejected && bunchHeld) { bunchHeld = false; refreshHeld(); toast('មានអ្នកដទៃកាប់ចេកនោះមុនហើយ'); }
      farmNet.chop = null;
    }
  },
  setLoad(d) {   // how many banana bunches lie on the cart ('cart') or on a family truck (its uid)
    if (!d || !Number.isInteger(d.n)) return;
    const arr = d.tgt === 'cart' ? cartLoad : (fleet.find(v => v.truck && v.vinfo && v.vinfo.u === d.tgt) || {}).load;
    if (!arr) return;
    const v = d.tgt === 'cart' ? null : fleet.find(f => f.load === arr), cap = d.tgt === 'cart' ? CART_SLOTS.length : BED_SLOTS.length * 2, n = Math.max(0, Math.min(cap, d.n));
    while (arr.length > n) arr.pop().removeFromParent();
    while (arr.length < n) { if (v) addTruckBunch(v); else addCartBunch(); }
  },
  setCart(d, selfId) {   // the room's word about the hand cart: parked somewhere, or pulled / hitched by somebody else
    const c = cartObj, g = c.g;
    if (!d) { if (cartNet.owner) { cartNet.owner = null; cartNet.has = false; cartPark(true); } return; }
    if (d.by && d.by === selfId) return;
    if (d.reject && (c.pulling || c.hitched)) { cartPark(true); toast('មានអ្នកដទៃកំពុងអូសរទេះ'); }
    if (d.mode === 'pull' || d.mode === 'hitch') {
      if (c.pulling || c.hitched) return;   // we were first locally; the server will correct us if not
      cartNet.owner = d.by; cartNet.tx = d.x; cartNet.tz = d.z; cartNet.tr = d.r; cartNet.has = true; c.col.on = false;
      if (!c.wasRemote) c.wasRemote = true;
    } else {
      cartNet.owner = null; cartNet.has = false; c.wasRemote = false;
      if (typeof d.x === 'number' && !c.pulling && !c.hitched) { g.position.x = d.x; g.position.z = d.z; g.rotation.y = d.r; cartPark(true); }
    }
  },
  vehBought: null,   // set by multiplayer/remoteSync.js: tells the room about a vehicle we just bought
  addSharedVehicle(d, announce) {   // a family member bought a vehicle: it is ours too (kept in our own save)
    if (!d || typeof d.uid !== 'string' || (d.kind !== 'car' && d.kind !== 'bike') || !Number.isInteger(d.col)) return false;
    if (fleet.some(v => v.vinfo && v.vinfo.u === d.uid)) return false;
    const model = d.model || '', same = fleet.filter(v => !!v.bike === (d.kind === 'bike'));
    const nv = addVeh(d.kind, d.col, same.length, model, d.uid);
    if (!save.fleet) save.fleet = [];
    save.fleet.push({ kind: d.kind, col: d.col, model: model || undefined, uid: d.uid });
    nv.fuel = 1; saveGame();
    if (announce) toast('🚗 គ្រួសារទិញយានថ្មី — វាជារបស់យើងទាំងអស់គ្នា (នៅចំណតផ្ទះ)');
    return true;
  },
  hugState: null, hugPressed: null,   // set by multiplayer/remoteSync.js (hug another player: ask -> they accept)
  toast: msg => toast(msg),
  busy: () => !!(hug || driving || riding || seat || swimming),
  startPlayerHug(pp, stepIn) {   // embrace the player standing at pp; the one who accepts steps in close to the one who asked
    if (hug || driving || seat) return false;
    const dx = pp.x - P.x, dz = pp.z - P.z, d = Math.hypot(dx, dz) || 1;
    if (stepIn) { P.x = pp.x - dx / d * 0.38; P.z = pp.z - dz / d * 0.38; }
    hug = { t: 0, ang: Math.atan2(dx, dz), camYaw: Math.atan2(-dx, -dz) };
    vx = vz = 0;
    return true;
  },
  getSeat(i) { return spots[i] || null; },   // the chair/bed object a remote player sits on (same list on every client)
  markSeat(i, id) { const s = spots[i]; if (s && !s.taken) s.taken = 'remote:' + id; },   // nobody (player or NPC) sits in a chair that is taken
  freeSeat(i, id) { const s = spots[i]; if (s && s.taken === 'remote:' + id) s.taken = null; },
  setDoor(i, open) {   // a door changed by another player
    const d = doors[i]; if (!d) return;
    if (!open && Math.hypot(P.x - d.pos.x, P.z - d.pos.z) < 0.9) return;   // same rule as locally: never close a door on someone standing in it
    d.open = !!open;
  },
  getLocalState() {   // read-only snapshot of the character this player controls
    const k = me === boy ? 'boy' : 'girl';
    return { x: P.x, y: P.y, z: P.z, yaw: camera.rotation.y, vx, vz, onGround: P.on, swim: swimming, hold: held ? held.kind : bunchHeld ? 'bunch' : drink ? 'can' + Math.max(0, CAN_COLS.indexOf(drink.col)) : null, eating: !!eating, seated: !!seat, seatIndex: seat ? spots.indexOf(seat) : -1, hugAng: hug ? hug.ang : null, driving: !!driving, ride: riding ? (riding.v.key >= 0 && riding.v.key <= 1 ? riding.v.key : 2) : -1, rd: riding && !(riding.v.key >= 0 && riding.v.key <= 1) ? riding.v.remoteDrv : null, veh: driving ? (dv.key <= 1 ? dv.key : 2) : -1, vd: driving && dv.key > 1 ? dv.vinfo : null, vh: driving ? dv.h : 0, vv: driving ? dv.v : 0, vs: driving ? dv.steer : 0, char: k, outfit: outfitNow[k] ?? (save.outfit?.[k] || 0) };
  },
  createAvatar(kind, outfit, name) {   // a remote player's body: same models + same puppet/rig animation as the local characters, driven only by network data
    const list = OUTFITS[kind] ? OUTFITS[kind].list() : [], m = list[outfit] || list[0] || null;
    const ch = createCharacter({ ...common, kind: kind === 'boy' ? 'boy' : 'girl', name, start: 'HC', glb: m && { ...m, scene: SkeletonUtils.clone(m.scene) } });
    ch.control();                 // no AI, no collider: it only does what the network tells it
    ch.group.visible = true;
    ch.group.traverse(o => {      // control() hides the name tag; show it again with just the player's name
      if (!o.isSprite) return;
      const c = o.material.map && o.material.map.image, t = c && c.getContext && c.getContext('2d');
      if (t) { t.clearRect(0, 0, 320, 80); t.fillStyle = 'rgba(15,18,24,.72)'; t.beginPath(); t.roundRect(4, 14, 312, 52, 18); t.fill(); t.textAlign = 'center'; t.textBaseline = 'middle'; t.fillStyle = '#ffd98a'; t.font = 'bold 30px system-ui'; t.fillText(String(name).slice(0, 16), 160, 41); o.material.map.needsUpdate = true; }
      o.visible = true;
    });
    return ch;
  },
  disposeAvatar(ch) {   // removes the body from the scene and frees what only it used (shared model geometry/materials/textures are kept)
    const keep = new Set();
    for (const m of Object.values(MODELS)) if (m && m.scene) m.scene.traverse(o => { if (o.geometry) keep.add(o.geometry); for (const mm of [].concat(o.material || [])) { keep.add(mm); for (const v of Object.values(mm)) if (v && v.isTexture) keep.add(v); } });
    ch.dispose();
    ch.group.traverse(o => {
      if (o.skeleton) o.skeleton.dispose();
      if (o.geometry && !keep.has(o.geometry)) o.geometry.dispose();
      for (const mm of [].concat(o.material || [])) { if (keep.has(mm)) continue; for (const v of Object.values(mm)) if (v && v.isTexture && !keep.has(v)) v.dispose(); mm.dispose(); }
    });
  },
};
switchChar();   // the game starts with Ny Ny (the girl) under our control; G1 G1 becomes the AI character
/* ---- single character: the other body is removed from play (no AI, no collider, invisible) and the player picks who to be in the menu ---- */
other.control(); other.group.visible = false;
function chooseChar(kind) {   // swap which character the player controls (same spot); the other one stays hidden and inactive
  const want = kind === 'boy' ? boy : girl;
  if (want === me) return true;
  if (driving || seat || hug) return false;
  [me, other] = [other, me];
  me.control();                      // fresh start for the body we now control
  other.group.visible = false;
  switchLabel(); refreshHeld();
  return true;
}
(function setupCharPicker() {
  const box = $('charPick'); if (!box) return;
  const btns = [...box.querySelectorAll('button[data-k]')];
  const mark = () => btns.forEach(b => b.classList.toggle('on', (b.dataset.k === 'boy' ? boy : girl) === me));
  btns.forEach(b => { b.onclick = () => { if (!chooseChar(b.dataset.k)) { toast('ចុះពីយានជំនិះ ឬក្រោកឡើងសិន'); return; } try { localStorage.setItem('villaChar', b.dataset.k); } catch (e) { /* storage blocked */ } mark(); }; });
  let saved = null; try { saved = localStorage.getItem('villaChar'); } catch (e) { /* storage blocked */ }
  if (saved === 'boy' || saved === 'girl') chooseChar(saved);
  mark();
})();
camera.position.set(P.x, EYE, P.z);
loop();
try { window.dispatchEvent(new CustomEvent('villa:ready')); } catch (e) { /* multiplayer hook (Phase 1): lets multiplayer/ code know the game finished booting */ }
