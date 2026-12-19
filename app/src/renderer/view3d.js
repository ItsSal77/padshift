// 3D controller view (optional, Settings > 3D controller view, or the 3D button on the card).
// Loaded only when someone turns it on, so the normal view stays as light as before.
//
// Each controller has a real, textured 3D model (controllers/3d/<skin>.glb, see CREDITS in
// THIRD-PARTY-NOTICES). Buttons that are their own piece light up and press down; buttons that
// are only painted on the model have a thin "glow skin" over them (material "hl") that stays
// invisible until that button is pressed. Sticks tilt on a pivot, triggers swing on a hinge.
// If a model is missing or can't load, the model is made here instead: the picture's outline
// becomes a solid, rounded body, the picture itself is its face.
// Controllers with a gyro (DualSense, DualShock 4, Switch Pro...) turn with your hands: the core
// fuses gyro + accelerometer into an orientation ("q" in the live state). Others can be turned
// with the mouse. Nothing here talks to the controller; it only draws.
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { RoomEnvironment } from './vendor/RoomEnvironment.js';

const TEX = 1024;                 // longest side of the face picture, in pixels
const kits = new Map();           // skin id -> Promise<kit> (the slow part, done once per picture)
const models = new Map();         // skin id -> Promise<{ scene } | null> (3D models)

// a skin's 3D model: the main process reads the file, three.js reads the model
function modelFor(id, load) {
  if (!models.has(id)) {
    const p = (async () => {
      const r = await load(id);
      if (!r || !r.glb) return null;
      const u8 = r.glb instanceof Uint8Array ? r.glb : new Uint8Array(r.glb);
      const buf = u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength);
      const gltf = await new GLTFLoader().parseAsync(buf, '');
      return { scene: gltf.scene };
    })();
    p.catch(() => models.delete(id));
    models.set(id, p);
  }
  return models.get(id);
}

// ------------------------------------------------------------------ pictures to canvases
async function raster(svg, W, H) {
  svg.setAttribute('width', String(W));
  svg.setAttribute('height', String(H));
  const text = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  // read back often (masks, outline): keep it in memory, not on the graphics card
  c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, W, H);
  return c;
}

// the smallest box around what is drawn on a canvas (alpha > 8), padded
function crop(c, pad) {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const { width: W, height: H } = c;
  const d = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    const row = y * W * 4;
    for (let x = 0; x < W; x++) {
      if (d[row + x * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  out.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, w, h);
  const a = out.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alpha[i] = a[i * 4 + 3];
  return { x: x0, y: y0, w, h, c: out, alpha };
}

// average colour of the opaque pixels near the outline (the body's edge colour)
function edgeColour(c) {
  const g = document.createElement('canvas');
  g.width = 96;
  g.height = Math.max(8, Math.round((96 * c.height) / c.width));
  const ctx = g.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(c, 0, 0, g.width, g.height);
  const d = ctx.getImageData(0, 0, g.width, g.height).data;
  let r = 0, gg = 0, b = 0, n = 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= g.width || y >= g.height ? 0 : d[(y * g.width + x) * 4 + 3]);
  for (let y = 0; y < g.height; y++) {
    for (let x = 0; x < g.width; x++) {
      const i = (y * g.width + x) * 4;
      if (d[i + 3] < 200) continue;
      if (at(x - 2, y) > 40 && at(x + 2, y) > 40 && at(x, y - 2) > 40 && at(x, y + 2) > 40) continue;
      r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++;
    }
  }
  if (!n) return [40, 44, 52];
  return [r / n, gg / n, b / n].map(Math.round);
}

// ------------------------------------------------------------------ the outline (silhouette)
// The picture's alpha on a small grid -> holes filled, close parts joined -> each solid piece's
// outline traced, simplified and smoothed. Outlines come back in face-picture pixels.
function outlines(base) {
  const gw = 220;
  const gh = Math.max(8, Math.round((gw * base.height) / base.width));
  const k = base.width / gw;
  const g = document.createElement('canvas');
  g.width = gw;
  g.height = gh;
  const ctx = g.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(base, 0, 0, gw, gh);
  const d = ctx.getImageData(0, 0, gw, gh).data;
  const P = 3; // empty border, so tracing never runs off the grid
  const W = gw + 2 * P, H = gh + 2 * P;
  let m = new Uint8Array(W * H);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) m[(y + P) * W + x + P] = d[(y * gw + x) * 4 + 3] > 90 ? 1 : 0;
  const morph = (src, grow) => {
    const out = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        let v = grow ? 0 : 1;
        for (let dy = -1; dy <= 1 && v === (grow ? 0 : 1); dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const s = src[(y + dy) * W + x + dx];
            if (grow && s) { v = 1; break; }
            if (!grow && !s) { v = 0; break; }
          }
        }
        out[y * W + x] = v;
      }
    }
    return out;
  };
  m = morph(morph(m, true), false);           // join pieces a pixel apart
  // fill holes: anything empty that the outside can't reach is inside
  const out = new Uint8Array(W * H);
  const stack = [0];
  out[0] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % W, y = (i / W) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1]) {
      if (j >= 0 && !out[j] && !m[j]) { out[j] = 1; stack.push(j); }
    }
  }
  for (let i = 0; i < W * H; i++) m[i] = out[i] ? 0 : 1;
  // pieces
  const lab = new Int32Array(W * H);
  const pieces = [];
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i]) continue;
    const id = pieces.length + 1;
    let n = 0, first = i;
    const st = [i];
    lab[i] = id;
    while (st.length) {
      const c = st.pop();
      n++;
      if (c < first) first = c;
      for (const j of [c - 1, c + 1, c - W, c + W]) if (m[j] && !lab[j]) { lab[j] = id; st.push(j); }
    }
    pieces.push({ id, n, first });
  }
  const total = pieces.reduce((s, p) => s + p.n, 0);
  const RING = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]]; // clockwise from west
  const res = [];
  for (const p of pieces) {
    if (p.n < total * 0.004) continue;
    const solid = (x, y) => lab[y * W + x] === p.id;
    // Moore-neighbour tracing from the top-left pixel of the piece
    const sx = p.first % W, sy = (p.first / W) | 0;
    const pts = [[sx, sy]];
    let cx = sx, cy = sy, bx = sx - 1, by = sy;
    for (let it = 0; it < 40000; it++) {
      let ib = 0;
      for (let r = 0; r < 8; r++) if (cx + RING[r][0] === bx && cy + RING[r][1] === by) { ib = r; break; }
      let found = false;
      for (let s = 1; s <= 8; s++) {
        const r = (ib + s) % 8;
        const nx = cx + RING[r][0], ny = cy + RING[r][1];
        if (solid(nx, ny)) {
          const pr = (ib + s - 1) % 8;
          bx = cx + RING[pr][0];
          by = cy + RING[pr][1];
          if (cx === sx && cy === sy && pts.length > 2 && nx === pts[1][0] && ny === pts[1][1]) { found = null; break; }
          cx = nx; cy = ny;
          found = true;
          break;
        }
      }
      if (!found) break;
      pts.push([cx, cy]);
    }
    if (pts.length > 1 && pts[pts.length - 1][0] === sx && pts[pts.length - 1][1] === sy) pts.pop();
    if (pts.length < 8) continue;
    let poly = simplify(pts, 0.7);
    for (let i = 0; i < 2; i++) poly = chaikin(poly);
    res.push(poly.map(([x, y]) => [(x - P + 0.5) * k, (y - P + 0.5) * k]));
  }
  return res;
}

function simplify(pts, eps) {
  // Ramer-Douglas-Peucker on the closed loop, split at the point farthest from the first
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) {
    const dd = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (dd > fd) { fd = dd; far = i; }
  }
  const rdp = (a) => {
    if (a.length < 3) return a;
    const [x0, y0] = a[0], [x1, y1] = a[a.length - 1];
    const L = Math.hypot(x1 - x0, y1 - y0) || 1;
    let mi = 0, md = -1;
    for (let i = 1; i < a.length - 1; i++) {
      const dd = Math.abs((y1 - y0) * a[i][0] - (x1 - x0) * a[i][1] + x1 * y0 - y1 * x0) / L;
      if (dd > md) { md = dd; mi = i; }
    }
    if (md <= eps) return [a[0], a[a.length - 1]];
    const l = rdp(a.slice(0, mi + 1));
    return l.slice(0, -1).concat(rdp(a.slice(mi)));
  };
  const one = rdp(pts.slice(0, far + 1));
  const two = rdp(pts.slice(far).concat([pts[0]]));
  return one.slice(0, -1).concat(two.slice(0, -1));
}
function chaikin(p) {
  const out = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length];
    out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
  }
  return out;
}

// ------------------------------------------------------------------ one picture -> kit (cached)
// kit = face picture, stick caps, a mask per button (where it glows), outlines
async function makeKit(id, text, sk) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (!svg || svg.nodeName !== 'svg') throw new Error('bad picture');
  const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0)) throw new Error('no viewBox');
  const s = TEX / Math.max(vb[2], vb[3]);
  const W = Math.round(vb[2] * s), H = Math.round(vb[3] * s);
  const NS = 'http://www.w3.org/2000/svg';
  // a touchpad outline for pictures that don't draw it as its own piece (same as the 2D view)
  if (sk && sk.touchpad && !svg.querySelector('[data-part="touchpad"]')) {
    const tp = doc.createElementNS(NS, 'path');
    tp.setAttribute('d', sk.touchpad);
    tp.setAttribute('data-part', 'touchpad');
    tp.setAttribute('data-role', 'fill');
    tp.setAttribute('fill', 'none');
    svg.appendChild(tp);
  }
  const style = doc.createElementNS(NS, 'style');
  svg.insertBefore(style, svg.firstChild);
  const shot = async (css) => { style.textContent = css; return raster(svg, W, H); };
  // (clip shapes stay visible: some pictures cut their D-pad and bumpers out with them)
  const ONLY = (sel) => `*{visibility:hidden!important}clipPath,clipPath *,${sel}{visibility:visible!important}`;
  const WHITE = 'fill:#fff!important;stroke:#fff!important;fill-opacity:1!important;stroke-opacity:1!important;opacity:1!important;';

  const base = await shot('[data-move]{display:none!important}');
  const sticks = {};
  for (const st of ['ls', 'rs']) {
    if (!svg.querySelector(`[data-move="${st}"]`)) continue;
    const c = crop(await shot(ONLY(`[data-move="${st}"],[data-move="${st}"] *`)), 1);
    if (c) sticks[st] = c;
  }
  const kit = { id, W, H, base, sticks, masks: [], edge: edgeColour(base), shapes: outlines(base), tone: toneMap(base) };
  // the masks of the buttons (where they light up) come a moment later: the model shows first
  kit.masksReady = (async () => {
    const names = [...new Set([...svg.querySelectorAll('[data-part]')].map((e) => e.getAttribute('data-part')))];
    const masks = [];
    for (const n of names) {
      if (n === 'ls' || n === 'rs') continue;
      const P = `[data-part="${n}"]`;
      const el = svg.querySelector(P);
      let fillSel;
      if (n === 'lightbar') fillSel = `${P}[data-role="led"],${P} [data-role="led"]`;
      else fillSel = el.querySelector('[data-role="fill"]') || el.getAttribute('data-role') === 'fill'
        ? `${P}[data-role="fill"],${P} [data-role="fill"]`
        : `${P},${P} *`;
      const fill = crop(await shot(`${ONLY(fillSel)}${fillSel}{${WHITE}}`), 2);
      if (!fill) continue;
      // the button's printed symbol etc., drawn again on top of the lit colour
      let top = null;
      if (n !== 'lightbar' && n !== 'touchpad' && !fillSel.endsWith(' *')) {
        const c = await shot(`${ONLY(`${P},${P} *`)}${P} [data-role="fill"],${P}[data-role="fill"]{visibility:hidden!important}`);
        const tc = document.createElement('canvas');
        tc.width = fill.w;
        tc.height = fill.h;
        tc.getContext('2d').drawImage(c, fill.x, fill.y, fill.w, fill.h, 0, 0, fill.w, fill.h);
        top = tc;
      }
      masks.push({ name: n, ...fill, top });
    }
    style.textContent = '';
    kit.masks = masks;
    return kit;
  })();
  return kit;
}

// a blurred, small copy of the picture with its colours pushed past the outline: the colour of
// the controller's sides at any point (no streaks)
function toneMap(base) {
  const w = 128, h = Math.max(8, Math.round((128 * base.height) / base.width));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  for (const b of [6, 3, 0]) {
    ctx.filter = b ? `blur(${b}px)` : 'none';
    ctx.drawImage(base, 0, 0, w, h);
  }
  ctx.filter = 'blur(4px)';
  ctx.drawImage(c, 0, 0);
  const d = ctx.getImageData(0, 0, w, h).data;
  return { w, h, d, sx: w / base.width, sy: h / base.height };
}
function kitFor(id, text, sk) {
  if (!kits.has(id)) {
    const p = makeKit(id, text, sk);
    p.catch(() => kits.delete(id));
    kits.set(id, p);
  }
  return kits.get(id);
}

// ------------------------------------------------------------------ small helpers
// The extruded body comes with flat (faceted) normals; average them per position so the rounded
// edges look round. Big flat faces keep their own direction (only near-parallel faces blend).
function smoothNormals(geo) {
  const pos = geo.attributes.position;
  const n = pos.count;
  const fn = new Float32Array(n);  // face normal per triangle, stored on its first vertex index
  const acc = new Map();
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const faces = [];
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const f = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b));
    if (f.lengthSq() < 1e-14) f.set(0, 1, 0);
    f.normalize();
    faces.push(f);
    for (let k = 0; k < 3; k++) {
      const kk = key(i + k);
      if (!acc.has(kk)) acc.set(kk, []);
      acc.get(kk).push(f);
    }
  }
  void fn;
  const nor = new Float32Array(n * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const own = faces[(i / 3) | 0];
    v.set(0, 0, 0);
    for (const f of acc.get(key(i))) if (f.dot(own) > 0.5) v.add(f);
    v.normalize();
    nor[i * 3] = v.x; nor[i * 3 + 1] = v.y; nor[i * 3 + 2] = v.z;
  }
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
}

function tinted(mask, colour) {
  mask.tint = mask.tint || {};
  if (mask.tint[colour]) return mask.tint[colour];
  const c = document.createElement('canvas');
  c.width = mask.w;
  c.height = mask.h;
  const ctx = c.getContext('2d');
  ctx.drawImage(mask.c, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, mask.w, mask.h);
  mask.tint[colour] = c;
  return c;
}
function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,0.55)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const BTN = ['south', 'east', 'west', 'north', 'back', 'guide', 'start', 'ls', 'rs', 'lb', 'rb', 'up', 'down', 'left', 'right',
  'misc1', 'rp1', 'lp1', 'rp2', 'lp2', 'touchpad'];
const ease = (t) => 1 - (1 - t) ** 3;
// "part_south", "part_lt_mesh", and the pieces the loader makes of a button with several
// materials ("part_south_1", "part_south_2") all mean the same button
const partName = (nm) => nm.slice(5).replace(/_\d+$/, '').replace(/_mesh$/, '');

// ------------------------------------------------------------------ the view
export function create(opts = {}) {
  const host = document.createElement('div');
  host.className = 'v3d';
  const canvas = document.createElement('canvas');
  host.appendChild(canvas);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: false });
  } catch (e) {
    throw new Error('webgl');
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x30384a, 1.6);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(0.5, 2.2, 1.4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xa8c0ff, 1.4);
  rim.position.set(-1.2, 0.6, -1.6);
  scene.add(rim);

  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }));
  blob.rotation.x = -Math.PI / 2;
  scene.add(blob);

  const pivot = new THREE.Group();     // turned by gyro / mouse
  scene.add(pivot);

  let kit = null, skinId = null, model = null, faceTex = null, faceCtx = null;
  const stickObj = {};
  let colours = { accent: '#5b8cff', glow: 'rgba(91,140,255,0.7)', hl: '#8fb0ff' };
  let live = { bits: 0, a: [0, 0, 0, 0, 0, 0], tp: null, led: null, hl: [] };
  let faceDirty = true, need = true, raf = 0, disposed = false;
  let mdl = null, envTex = null;      // the Blender model when one is shown (else the picture kit)
  let thick = 0.3;

  // orientation
  const qIn = new THREE.Quaternion();
  const qShow = new THREE.Quaternion();
  const qTmp = new THREE.Quaternion();
  const shownQ = new THREE.Quaternion(0, 0, 0, 0);
  let shownY = 0;
  let hasGyro = false, lastQAt = 0, yawRef = 0, yawSet = false, still = 0;
  let drag = null, dragYaw = 0, dragPitch = 0, wasDrag = false;
  let intro = 0;
  const calm = () => document.documentElement.dataset.motion === 'calm';

  function yawOf(q) {
    // which way the controller's top edge (-Z on the model) points, seen from above
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    return Math.atan2(-f.x, -f.z);
  }

  // ---------------------------------------------------------------- building the model
  function clearModel() {
    if (model) {
      pivot.remove(model);
      // a Blender model's shapes stay with the cached model (only this view's copies are freed)
      // a 3D model's shapes and pictures stay with the cached model (only this view's copies are freed)
      if (mdl) for (const t of mdl.own) t.dispose();
      else model.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
    }
    model = null;
    mdl = null;
    for (const k of Object.keys(stickObj)) delete stickObj[k];
  }

  // lighting: the real model is lit like a real object; the picture model keeps its flat light
  function lookFor(real) {
    if (real) {
      if (!envTex) {
        const pm = new THREE.PMREMGenerator(renderer);
        const room = new RoomEnvironment();
        envTex = pm.fromScene(room, 0.04).texture;
        room.dispose();
        pm.dispose();
      }
      scene.environment = envTex;
      scene.environmentIntensity = 0.6;
      renderer.toneMapping = THREE.NeutralToneMapping;
      hemi.intensity = 1.0;
      key.intensity = 2.4;
      rim.intensity = 1.4;
    } else {
      scene.environment = null;
      renderer.toneMapping = THREE.NoToneMapping;
      hemi.intensity = 1.6;
      key.intensity = 2.1;
      rim.intensity = 1.4;
    }
  }

  // ---------------------------------------------------------------- the 3D model
  const mats = (o) => { const l = []; o.traverse((x) => { if (x.isMesh) l.push(...[].concat(x.material)); }); return l; };
  function buildModel(m) {
    clearModel();
    lookFor(true);
    const own = [];
    // the model may come in any size: make it 2 units wide, centred, resting on y = 0 at its middle
    const root = m.scene.clone(true);
    const wrap = new THREE.Group();
    wrap.add(root);
    root.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(root);
    const sc = 2 / Math.max(1e-6, box.max.x - box.min.x);
    root.scale.multiplyScalar(sc);
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);
    const mid = box.getCenter(new THREE.Vector3());
    root.position.sub(mid);
    wrap.updateMatrixWorld(true);
    const aspect = (box.max.z - box.min.z) / (box.max.x - box.min.x);

    const parts = new Map();
    const partOf = (o) => {
      for (let n = o; n && n !== root; n = n.parent) {
        if (n.name && n.name.startsWith('part_')) return partName(n.name);
      }
      return null;
    };
    root.traverse((o) => {
      if (!o.isMesh) return;
      const name = partOf(o);
      const src = [].concat(o.material);
      const isHl = src.length === 1 && src[0].name === 'hl';
      if (isHl) {
        // glow skin over a painted button: nothing to see until it lights up
        const g = new THREE.MeshBasicMaterial({ color: colours.accent, transparent: true, opacity: 0, depthWrite: false,
          blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        own.push(g);
        o.material = g;
        o.renderOrder = 3;
      } else {
        const cl = src.map((mt) => {
          const c = mt.clone();
          own.push(c);
          c.side = THREE.FrontSide;
          // see-through bits (speaker holes...) are cut out instead of blended: no sorting trouble
          if (c.transparent) { c.transparent = false; c.alphaTest = 0.5; c.depthWrite = true; }
          // what the button shows when it isn't lit (its own glow texture, if it has one)
          c.userData.rest = { c: c.emissiveMap ? c.emissive.clone() : new THREE.Color(0x000000), i: c.emissiveMap ? c.emissiveIntensity : 0, base: c.color.clone() };
          if (name && !c.emissiveMap) { c.emissive = new THREE.Color(0x000000); c.emissiveIntensity = 0; }
          return c;
        });
        o.material = Array.isArray(o.material) ? cl : cl[0];
      }
      if (!name || name === 'ls' || name === 'rs') return;
      if (!parts.has(name)) parts.set(name, { mats: [], glow: [], meshes: [] });
      const p = parts.get(name);
      if (isHl) p.glow.push(o.material);
      else {
        p.mats.push(...[].concat(o.material));
        // a pressed button sinks 0.012 (in view units), whatever scale the file uses
        const ws = o.parent.getWorldScale(new THREE.Vector3()).y || 1;
        p.meshes.push({ o, y: o.position.y, dip: 0.012 / ws });
      }
    });
    // hinges (triggers + bumpers that are their own piece) and stick pivots
    const hinge = {};
    for (const n of ['lt', 'rt', 'lb', 'rb']) {
      const h = root.getObjectByName(`part_${n}`);
      const p = parts.get(n);
      if (h && !h.isMesh && p && p.mats.length) hinge[n] = { o: h, q: h.quaternion.clone() };
    }
    for (const st of ['ls', 'rs']) {
      const g = root.getObjectByName(`part_${st}`);
      const cap = g && g.getObjectByName(`${st}_cap`);
      if (!g || !cap) continue;
      const tops = mats(cap);
      for (const t of tops) { t.emissiveMap = null; t.emissive = new THREE.Color(0x000000); t.emissiveIntensity = 0; t.needsUpdate = true; }
      const ws = g.getWorldScale(new THREE.Vector3()).y || 1;
      stickObj[st] = { g, cap, tops, dip: 0.012 / ws, lx: 9, ly: 9, on: false, q: g.quaternion.clone() };
    }
    // touchpad fingers: two small lights that slide over the pad
    let tp = null;
    const tpp = parts.get('touchpad');
    if (tpp && tpp.meshes.length) {
      const tb = new THREE.Box3();
      for (const { o } of tpp.meshes) tb.union(new THREE.Box3().setFromObject(o));
      const r = Math.min(tb.max.x - tb.min.x, tb.max.z - tb.min.z) * 0.09;
      const fg = new THREE.CircleGeometry(r, 28);
      fg.rotateX(-Math.PI / 2);
      own.push(fg);
      const dots = [0, 1].map(() => {
        const fm = new THREE.MeshBasicMaterial({ color: colours.accent, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false });
        own.push(fm);
        const d = new THREE.Mesh(fg, fm);
        d.visible = false;
        d.renderOrder = 4;
        wrap.add(d);
        return d;
      });
      tp = { box: tb, r, dots };
    }
    mdl = { root: wrap, parts, hinge, tp, aspect, own };
    model = wrap;
    pivot.add(model);
    blob.scale.set(2.6, aspect * 2 * 1.45, 1);
    blob.position.y = box.min.y - mid.y - 0.06;
    faceDirty = true;
    fit();
    need = true;
  }

  // buttons light up (pressed: accent colour and a little lower; pointed at: highlight colour),
  // painted buttons glow through their skin, triggers and bumpers move on their hinges,
  // the lightbar shows the controller's colour
  function paintModel() {
    const bits = live.bits >>> 0;
    const hl = new Set(live.hl);
    for (const [name, p] of mdl.parts) {
      let lit = 0, colour = colours.accent, down = false;
      const bi = BTN.indexOf(name);
      if (bi >= 0 && ((bits >>> bi) & 1)) { lit = 1; down = true; }
      if (name === 'lt' || name === 'rt') {
        const v = Math.max(0, Math.min(1, live.a[name === 'lt' ? 4 : 5] || 0));
        if (v > 0.02) lit = 0.35 + 0.65 * v;
      }
      if (name === 'lightbar') {
        for (const mt of p.mats) {
          mt.emissive.set(live.led ? `rgb(${live.led.join(',')})` : '#000000');
          mt.emissiveIntensity = live.led ? 1.3 : 0;
        }
        for (const g of p.glow) {
          if (live.led) g.color.setRGB(live.led[0] / 255, live.led[1] / 255, live.led[2] / 255, THREE.SRGBColorSpace);
          g.opacity = live.led ? 0.95 : 0;
        }
        continue;
      }
      if (!lit && hl.has(name)) { lit = 0.6; colour = colours.hl; }
      const tint = new THREE.Color(colour);
      for (const mt of p.mats) {
        const rest = mt.userData.rest;
        // light buttons take the colour, dark ones glow with it
        mt.color.copy(rest.base);
        if (lit) mt.color.lerp(tint, 0.85 * Math.min(1, lit));
        if (lit) mt.emissive.set(colour);
        else mt.emissive.copy(rest.c);
        mt.emissiveIntensity = lit ? 0.45 * lit : rest.i;
      }
      for (const g of p.glow) {
        g.color.set(colour);
        g.opacity = lit ? Math.min(1, 0.95 * lit) : 0;
      }
      if (name !== 'touchpad' && !mdl.hinge[name]) for (const mm of p.meshes) mm.o.position.y = mm.y - (down ? mm.dip : 0);
    }
    for (const [n, h] of Object.entries(mdl.hinge)) {
      // triggers swing with how far they're pulled, bumpers dip when pressed
      const v = n === 'lt' || n === 'rt'
        ? Math.max(0, Math.min(1, live.a[n === 'lt' ? 4 : 5] || 0))
        : ((bits >>> BTN.indexOf(n)) & 1);
      const ang = (n === 'lt' || n === 'rt' ? -0.32 : -0.1) * v;
      h.o.quaternion.copy(h.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), ang));
    }
    if (mdl.tp) {
      const { box, r, dots } = mdl.tp;
      dots.forEach((d, i) => {
        const f = live.tp && live.tp[i];
        d.visible = !!(f && f[0]);
        if (!d.visible) return;
        d.material.color.set(colours.accent);
        d.position.set(box.min.x + r + f[1] * (box.max.x - box.min.x - 2 * r), box.max.y + 0.004, box.min.z + r + f[2] * (box.max.z - box.min.z - 2 * r));
      });
    }
    need = true;
  }

  function build() {
    clearModel();
    lookFor(false);
    const { W, H } = kit;
    const S = 2 / W;                    // the model is 2 units wide
    thick = 0.165 * 2;
    const bevelT = 0.045 * W, bevelS = 0.022 * W, depth = thick / S - 2 * bevelT;

    // face picture: the art over its own edge colour (so the rounded sides pick up that colour)
    const fc = document.createElement('canvas');
    fc.width = W;
    fc.height = H;
    faceCtx = fc.getContext('2d');
    faceTex = new THREE.CanvasTexture(fc);
    faceTex.colorSpace = THREE.SRGBColorSpace;
    faceTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    faceDirty = true;
    drawFace();

    const uv = {
      generateTopUV(g, v, a, b, c) {
        return [a, b, c].map((i) => new THREE.Vector2((v[i * 3] + W / 2) / W, (v[i * 3 + 1] + H / 2) / H));
      },
      generateSideWallUV(g, v, a, b, c, d) {
        return [a, b, c, d].map((i) => new THREE.Vector2((v[i * 3] + W / 2) / W, (v[i * 3 + 1] + H / 2) / H));
      },
    };
    const shapes = kit.shapes.map((poly) => new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x - W / 2, H / 2 - y))));
    const geo = new THREE.ExtrudeGeometry(shapes, {
      depth, steps: 1, bevelEnabled: true, bevelThickness: bevelT, bevelSize: bevelS, bevelOffset: -bevelS, bevelSegments: 5, UVGenerator: uv,
    });
    // colours: the face keeps the picture; the rounded sides take the picture's colour at that
    // spot (from a blurred copy, so no streaks); everything gets darker towards the bottom
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const wall = new Uint8Array(pos.count);
    for (const g of geo.groups) if (g.materialIndex === 1) wall.fill(1, g.start, g.start + g.count);
    const tm = kit.tone;
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getZ(i) + bevelT) / (depth + 2 * bevelT);
      const shade = 0.22 + 0.78 * THREE.MathUtils.smoothstep(t, 0.3, 0.92);
      let r = 1, gg = 1, b = 1;
      if (wall[i]) {
        const x = Math.max(0, Math.min(tm.w - 1, Math.round((pos.getX(i) + W / 2) * tm.sx)));
        const y = Math.max(0, Math.min(tm.h - 1, Math.round((H / 2 - pos.getY(i)) * tm.sy)));
        const j = (y * tm.w + x) * 4;
        const c = tm.d[j + 3] > 24 ? [tm.d[j], tm.d[j + 1], tm.d[j + 2]] : kit.edge;
        // sRGB picture colour -> the linear colour the renderer works in
        [r, gg, b] = c.map((v) => THREE.MathUtils.clamp(new THREE.Color().setRGB(v / 255, 0, 0, THREE.SRGBColorSpace).r, 0, 1));
      }
      col[i * 3] = r * shade;
      col[i * 3 + 1] = gg * shade;
      col[i * 3 + 2] = b * shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.rotateX(-Math.PI / 2);          // picture plane -> lying flat, face up (+Y), top edge away (-Z)
    geo.translate(0, -depth / 2, 0);
    geo.scale(S, S, S);
    smoothNormals(geo);
    const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, vertexColors: true, roughness: 0.58, metalness: 0.0 });
    const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.0 });
    model = new THREE.Group();
    const body = new THREE.Mesh(geo, [faceMat, wallMat]);
    body.name = 'body';
    model.add(body);
    const topY = (depth / 2 + bevelT) * S;

    // sticks: a short dark shaft and a cap with the stick's own picture on top
    for (const st of ['ls', 'rs']) {
      const k = kit.sticks[st];
      if (!k) continue;
      const r = (Math.min(k.w, k.h) / 2) * S * 0.98;
      const cx = (k.x + k.w / 2 - W / 2) * S, cz = (k.y + k.h / 2 - H / 2) * S;
      const sq = document.createElement('canvas');
      const side = Math.max(k.w, k.h);
      sq.width = sq.height = side;
      sq.getContext('2d').drawImage(k.c, (side - k.w) / 2, (side - k.h) / 2);
      const tex = new THREE.CanvasTexture(sq);
      tex.colorSpace = THREE.SRGBColorSpace;
      const ec = edgeColour(sq);
      const sideCol = new THREE.Color(`rgb(${ec.map((x) => Math.round(x * 0.7)).join(',')})`);
      const g = new THREE.Group();
      g.position.set(cx, topY - r * 0.35, cz);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.5, r * 0.6, 24), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.7 }));
      shaft.position.y = r * 0.3;
      const capH = r * 0.32;
      const capGeo = new THREE.CylinderGeometry(r, r * 0.96, capH, 48);
      const capTop = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: new THREE.Color(0x000000) });
      const capSide = new THREE.MeshStandardMaterial({ color: sideCol, roughness: 0.65 });
      const cap = new THREE.Mesh(capGeo, [capSide, capTop, capSide]);
      cap.position.y = r * 0.6 + capH / 2;
      cap.rotation.y = Math.PI / 2;       // the cylinder's top picture -> same way round as the art
      cap.name = st;
      g.add(shaft, cap);
      model.add(g);
      stickObj[st] = { g, cap, top: capTop, lx: 9, ly: 9, on: false };
    }
    pivot.add(model);
    const bh = kit.H / kit.W * 2;
    blob.scale.set(2.5, bh * 1.35, 1);
    blob.position.y = -0.62;
    fit();
    need = true;
  }

  // ---------------------------------------------------------------- the face picture, live
  function drawFace() {
    if (mdl) {
      if (faceDirty) { faceDirty = false; paintModel(); }
      return;
    }
    if (!kit || !faceCtx || !faceDirty) return;
    faceDirty = false;
    const { W, H } = kit;
    const ctx = faceCtx;
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.filter = 'none';
    ctx.fillStyle = `rgb(${kit.edge.join(',')})`;
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(kit.base, 0, 0);
    const bits = live.bits >>> 0;
    const hl = new Set(live.hl);
    for (const m of kit.masks) {
      let lit = 0, colour = colours.accent, frac = 1;
      const bi = BTN.indexOf(m.name);
      if (bi >= 0 && ((bits >>> bi) & 1)) lit = 1;
      if (m.name === 'lt' || m.name === 'rt') {
        const v = Math.max(0, Math.min(1, live.a[m.name === 'lt' ? 4 : 5] || 0));
        if (v > 0.02) { lit = 0.9; frac = v; }
      }
      if (m.name === 'lightbar') {
        if (!live.led) continue;
        lit = 1;
        colour = `rgb(${live.led.join(',')})`;
      }
      if (!lit && hl.has(m.name)) { lit = 0.75; colour = colours.hl; }
      if (!lit) continue;
      const t = tinted(m, colour);
      const h = Math.max(1, Math.round(m.h * frac));
      // soft glow under it, then the lit colour, then the printed symbol again
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.55 * lit;
      ctx.filter = 'blur(7px)';
      ctx.drawImage(t, 0, 0, m.w, h, m.x, m.y, m.w, h);
      ctx.restore();
      ctx.globalAlpha = m.name === 'touchpad' ? 0.35 : 0.92 * lit;
      ctx.drawImage(t, 0, 0, m.w, h, m.x, m.y, m.w, h);
      ctx.globalAlpha = 1;
      if (m.top) ctx.drawImage(m.top, 0, 0, m.w, h, m.x, m.y, m.w, h);
    }
    // touchpad fingers
    const tpm = kit.masks.find((m) => m.name === 'touchpad');
    if (tpm && live.tp) {
      const r = Math.max(tpm.w, tpm.h) * 0.045;
      for (const f of live.tp) {
        if (!f || !f[0]) continue;
        const x = tpm.x + r + f[1] * (tpm.w - 2 * r), y = tpm.y + r + f[2] * (tpm.h - 2 * r);
        ctx.save();
        ctx.shadowColor = colours.glow;
        ctx.shadowBlur = 10;
        ctx.fillStyle = colours.accent;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    faceTex.needsUpdate = true;
    need = true;
  }

  // ---------------------------------------------------------------- sizing and drawing
  let vw = 0, vh = 0;
  function fit() {
    const r = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
    if (w !== vw || h !== vh) {
      vw = w; vh = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
    }
    // keep the whole controller in view at any card size, seen from the player's side and above
    const aspect = camera.aspect;
    const vf = THREE.MathUtils.degToRad(camera.fov);
    const hf = 2 * Math.atan(Math.tan(vf / 2) * aspect);
    const depthH = mdl ? mdl.aspect * 2 : kit ? (kit.H / kit.W) * 2 : 1.2;
    const needW = mdl ? 2.3 : 2.55, needH = depthH * (mdl ? 1.05 : 1.15) + (mdl ? 0.8 : 0.9);
    const dist = Math.max(needW / 2 / Math.tan(hf / 2), needH / 2 / Math.tan(vf / 2));
    const el = THREE.MathUtils.degToRad(46);
    camera.position.set(0, Math.sin(el) * dist, Math.cos(el) * dist);
    camera.lookAt(0, -0.06, 0);
    camera.updateProjectionMatrix();
    need = true;
  }
  const ro = new ResizeObserver(() => { fit(); kick(); });
  ro.observe(host);

  let lastT = 0;
  function frame(t) {
    raf = 0;
    if (disposed) return;
    const dt = Math.min(0.1, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    let busy = false;
    if (!host.isConnected || document.hidden) { lastT = 0; return; }

    // gyro: follow the controller (a light smoothing only, so it stays real time)
    const gyroLive = hasGyro && performance.now() - lastQAt < 600;
    if (gyroLive) {
      const yaw = yawOf(qIn);
      if (!yawSet) { yawRef = yaw; yawSet = true; }
      // no compass in a controller, so "forward" slowly drifts: bring it back to the screen,
      // gently while it moves, quicker when it rests (tilting is never touched, only turning)
      let dy = yaw - yawRef;
      while (dy > Math.PI) dy -= 2 * Math.PI;
      while (dy < -Math.PI) dy += 2 * Math.PI;
      yawRef += dy * (1 - Math.exp(-dt / (still > 0.6 ? 2.5 : 9)));
      qTmp.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yawRef).multiply(qIn);
      const k = 1 - Math.exp(-dt * 45);
      qShow.slerp(qTmp, k);
      if (qShow.angleTo(qTmp) > 0.002) busy = true;
    } else {
      // no gyro: a calm resting pose
      qTmp.setFromEuler(new THREE.Euler(0.18, 0, 0));
      qShow.slerp(qTmp, 1 - Math.exp(-dt * 6));
      if (qShow.angleTo(qTmp) > 0.002) busy = true;
    }
    // mouse turning springs back when let go
    if (!drag && (Math.abs(dragYaw) > 0.001 || Math.abs(dragPitch) > 0.001)) {
      const k = Math.exp(-dt * 3.2);
      dragYaw *= k;
      dragPitch *= k;
      busy = true;
    }
    let introYaw = 0, introLift = 0;
    if (intro < 1) {
      intro = calm() ? 1 : Math.min(1, intro + dt / 0.7);
      const e = ease(intro);
      introYaw = (1 - e) * -0.9;
      introLift = (1 - e) * -0.25;
      busy = true;
    }
    const qd = new THREE.Quaternion().setFromEuler(new THREE.Euler(dragPitch, dragYaw + introYaw, 0, 'YXZ'));
    pivot.quaternion.copy(qd).multiply(qShow);
    pivot.position.y = introLift;

    // sticks tilt like the real ones
    for (const [st, ix] of [['ls', 0], ['rs', 2]]) {
      const o = stickObj[st];
      if (!o) continue;
      const x = live.a[ix] || 0, y = live.a[ix + 1] || 0;
      if (Math.abs(x - o.lx) > 0.003 || Math.abs(y - o.ly) > 0.003) {
        o.lx = x; o.ly = y;
        need = true;
        const max = mdl ? 0.3 : 0.42;
        if (o.q) o.g.quaternion.copy(o.q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(y * max, 0, -x * max)));
        else o.g.rotation.set(y * max, 0, -x * max);
      }
      const on = ((live.bits >>> (st === 'ls' ? 7 : 8)) & 1) === 1 || live.hl.includes(st);
      if (on !== o.on) {
        o.on = on;
        for (const t of o.tops || [o.top]) {
          t.emissive.set(on ? colours.accent : '#000000');
          t.emissiveIntensity = on ? 0.55 : 0;
        }
        const d = o.dip || 0.012;
        o.cap.position.y += on ? -d : d;
        need = true;
      }
    }
    drawFace();
    // draw only when something visibly changed (a pad resting on the desk still streams tiny
    // sensor noise; redrawing for that would only cost power)
    if (need || pivot.quaternion.angleTo(shownQ) > 0.0015 || Math.abs(pivot.position.y - shownY) > 0.0005) {
      renderer.render(scene, camera);
      shownQ.copy(pivot.quaternion);
      shownY = pivot.position.y;
      need = false;
    }
    if (busy || drag) kick();
  }
  function kick() {
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- mouse
  const ray = new THREE.Raycaster();
  function hit(clientX, clientY) {
    if (!model) return null;
    const r = canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(v, camera);
    const hits = ray.intersectObject(model, true);
    return hits[0] || null;
  }
  function partAt(clientX, clientY) {
    const h = hit(clientX, clientY);
    if (!h) return null;
    let o = h.object;
    if (mdl) {
      for (; o && o !== model; o = o.parent) {
        if (o.name && o.name.startsWith('part_')) {
          const n = partName(o.name);
          return n === 'lightbar' ? null : n;
        }
      }
      return null;
    }
    while (o && o !== model) {
      if (o.name === 'ls' || o.name === 'rs') return o.name;
      o = o.parent;
    }
    if (h.object.name !== 'body' || !h.uv || !kit) return null;
    const px = h.uv.x * kit.W, py = (1 - h.uv.y) * kit.H;
    for (let i = kit.masks.length - 1; i >= 0; i--) {
      const m = kit.masks[i];
      if (m.name === 'lightbar') continue;
      const x = Math.floor(px - m.x), y = Math.floor(py - m.y);
      if (x < 0 || y < 0 || x >= m.w || y >= m.h) continue;
      if (m.alpha[y * m.w + x] > 60) return m.name;
    }
    return null;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, yaw: dragYaw, pitch: dragPitch, moved: false };
    wasDrag = false;
    canvas.setPointerCapture(e.pointerId);
    kick();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; host.classList.add('dragging'); }
    if (!drag.moved) return;
    dragYaw = drag.yaw + dx * 0.008;
    dragPitch = Math.max(-1.1, Math.min(1.1, drag.pitch + dy * 0.008));
    kick();
  });
  const up = (e) => {
    if (!drag) return;
    wasDrag = drag.moved;
    drag = null;
    host.classList.remove('dragging');
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) { /* already released */ }
    kick();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('dblclick', () => recenter());
  // the driver dropped the 3D view (sleep, driver update, GPU reset). dispose() closes its own context
  // on purpose: that is not a lost one
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!disposed && opts.onLost) opts.onLost(); });

  function recenter() {
    yawSet = false;
    dragYaw = 0;
    dragPitch = 0;
    kick();
  }

  // ---------------------------------------------------------------- public
  return {
    host,
    get skin() { return skinId; },
    get ready() { return !!model; },
    get gyro() { return hasGyro && performance.now() - lastQAt < 600; },
    get wasDrag() { const w = wasDrag; wasDrag = false; return w; },
    async setSkin(id, text, sk) {
      if (id === skinId && model) return;
      skinId = id;
      let m = null;
      if (opts.loadModel) {
        try { m = await modelFor(id, opts.loadModel); } catch (e) { m = null; }
      }
      if (disposed || skinId !== id) return;
      if (m) {
        kit = null;
        buildModel(m);
        intro = 0;
        kick();
        return;
      }
      const k = await kitFor(id, text, sk);
      if (disposed || skinId !== id) return;
      kit = k;
      build();
      intro = 0;
      kick();
      k.masksReady.then(() => { if (kit === k) { faceDirty = true; kick(); } }, () => {});
    },
    update(st) {
      if (!st) return;
      const bits = st.b >>> 0;
      if (bits !== live.bits) { live.bits = bits; faceDirty = true; }
      const a = st.a || live.a;
      if (Math.abs((a[4] || 0) - (live.a[4] || 0)) > 0.01 || Math.abs((a[5] || 0) - (live.a[5] || 0)) > 0.01) faceDirty = true;
      live.a = a;
      const tp = st.tp ? JSON.stringify(st.tp) : '';
      if (tp !== live.tpKey) { live.tpKey = tp; live.tp = st.tp; faceDirty = true; }
      if (st.q && st.q[0]) {
        hasGyro = true;
        lastQAt = performance.now();
        qIn.set(st.q[1], st.q[2], st.q[3], st.q[0]).normalize();
        const g = st.g || [0, 0, 0];
        const spin = Math.hypot(g[0], g[1], g[2]);
        still = spin < 0.08 ? still + 1 / 80 : 0;
      }
      kick();
    },
    setLight(rgb) {
      const k = rgb ? rgb.join(',') : '';
      if (k === (live.led ? live.led.join(',') : '')) return;
      live.led = rgb;
      faceDirty = true;
      kick();
    },
    highlight(names) {
      const n = [...(names || [])].sort();
      if (n.join() === live.hl.join()) return;
      live.hl = n;
      faceDirty = true;
      kick();
    },
    setColours(c) {
      colours = { ...colours, ...c };
      faceDirty = true;
      for (const o of Object.values(stickObj)) if (o.on) for (const t of o.tops || [o.top]) t.emissive.set(colours.accent);
      kick();
    },
    partAt,
    recenter,
    redraw() { need = true; kick(); },
    dispose() {
      disposed = true;
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      clearModel();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); }); });
      if (envTex) envTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      host.remove();
    },
  };
}
