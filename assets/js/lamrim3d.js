// Lam Rim: a first-person walk through the Mandala of the Steps.
// Forest → river → triangle room → hallway of windows → mirror room → hexagon → crystal hall → courtyard.
// World units are metres; the walk runs toward -z. Text lives in lamrim-data.js.
// Every room, from the forest to the courtyard, is built in full detail.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Water } from 'three/addons/objects/Water.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './lamrim-textures.js';

// Canvases we paint pixel by pixel stay in ordinary memory; left to the browser they can be
// moved onto the GPU between frames, which makes painting them many times slower.
const CPU2D = { willReadFrequently: true };

// Let the page draw its "preparing" state once before the world is built. (Pausing more
// often than this turned out to make the whole build several times slower.)
await new Promise(function (r) { setTimeout(r, 0); });
const DATA = window.LAMRIM;
const STATIONS = DATA.stations;
const byId = {};
STATIONS.forEach(function (s, i) { s.index = i; byId[s.id] = s; });

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const EYE = 1.6;
const STORE_KEY = 'lamrim3d-v1';
const COARSE = window.matchMedia('(pointer: coarse)').matches;

// ---------------------------------------------------------------------------
// Renderer, scene, camera, and a soft film look (glow, vignette, grain)
// ---------------------------------------------------------------------------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.getElementById('lr-nogl').hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, COARSE ? 1.25 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a14);
scene.fog = new THREE.FogExp2(0x070a14, 0.03);

const camera = new THREE.PerspectiveCamera(66, 1, 0.05, 300);
camera.rotation.order = 'YXZ';

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: COARSE ? 0 : 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.9);
composer.addPass(bloom);
const film = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.42 }, grain: { value: 0.022 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: [
    'uniform sampler2D tDiffuse; uniform float time, vignette, grain; varying vec2 vUv;',
    'float rand(vec2 c){ return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }',
    'void main(){',
    '  vec4 c = texture2D(tDiffuse, vUv);',
    '  vec2 d = vUv - 0.5;',
    '  c.rgb *= clamp(1.0 - dot(d, d) * vignette * 2.4, 0.0, 1.0);',
    '  float n = rand(vUv * vec2(1931.0, 1213.0) + fract(time * 7.0)) - 0.5;',
    '  c.rgb += n * grain * (0.25 + c.rgb);',
    '  gl_FragColor = c;',
    '}'
  ].join('\n')
});
composer.addPass(film);
composer.addPass(new OutputPass());

const hemi = new THREE.HemisphereLight(0x8fa2d4, 0x2a2418, 0.22);
scene.add(hemi);
const moonDir = new THREE.Vector3(-0.42, 0.36, -0.83).normalize();
const moon = new THREE.DirectionalLight(0xa9bce6, 1.1);
// The visible moon hangs ahead (for its path on the water); its light falls from behind-left,
// so the bank and the facade are softly lit rather than lost in the building's shadow.
moon.position.set(-30, 36, 62);
moon.target.position.set(0, 0, 22);
moon.castShadow = true;
moon.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048);
moon.shadow.camera.left = -26; moon.shadow.camera.right = 26;
moon.shadow.camera.top = 26; moon.shadow.camera.bottom = -26;
moon.shadow.camera.near = 10; moon.shadow.camera.far = 130;
moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03;
scene.add(moon, moon.target);
const sun = new THREE.DirectionalLight(0xfff0d4, 0);
sun.position.set(12, 30, -40);
sun.target.position.set(0, 0, -62);
scene.add(sun, sun.target);

// ---------------------------------------------------------------------------
// Surfaces and small helpers
// ---------------------------------------------------------------------------
const T = {
  plaster: TX.plaster(),
  penbey: TX.penbey(),
  floor: TX.planks({ color: [124, 86, 56], rows: 6 }),
  dark: TX.planks({ color: [66, 40, 28], rows: 8 }),
  boat: TX.planks({ color: [112, 76, 48], rows: 10 }),
  stone: TX.stone(),
  earth: TX.earth(),
  wool: TX.cloth([112, 30, 28]),
  shroud: TX.cloth([226, 218, 200]),
  frieze: TX.frieze()
};
function surface(t, opts, repeat) {
  const m = new THREE.MeshStandardMaterial(Object.assign({ map: t.map, normalMap: t.normalMap, roughness: 0.9 }, opts || {}));
  return m;
}
function std(color, opts) { return new THREE.MeshStandardMaterial(Object.assign({ color: color, roughness: 0.9 }, opts || {})); }

const M = {
  wall: surface(T.plaster, { vertexColors: true, normalScale: new THREE.Vector2(0.55, 0.55) }),
  facade: surface(T.plaster, { vertexColors: true, color: 0xf2ece0, normalScale: new THREE.Vector2(0.7, 0.7) }),
  maroon: surface(T.penbey, { color: 0xffffff }),
  maroonWall: surface(T.penbey, { color: 0xffffff, vertexColors: true }),
  floor: surface(T.floor, { roughness: 0.75 }),
  ceil: surface(T.dark, { side: THREE.DoubleSide }),
  beam: surface(T.dark, { roughness: 0.8 }),
  ground: surface(T.earth, { roughness: 1 }),
  wood: surface(T.boat, { roughness: 0.8 }),
  stone: surface(T.stone, { roughness: 0.95 }),
  dark: std(0x1c1814),
  bronze: std(0x8a6438, { metalness: 0.85, roughness: 0.35 }),
  iron: std(0x22201e, { metalness: 0.7, roughness: 0.55 }),
  glassWall: std(0xdfe8f5, { transparent: true, opacity: 0.28, roughness: 0.1, metalness: 0.2, emissive: 0x6a7fa6, emissiveIntensity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
  leaf: std(0x3f6b3a, { flatShading: true }),
  gold: std(0xd8b46a, { metalness: 0.75, roughness: 0.3 }),
  doorBlue: std(0x3f63a8, { emissive: 0x0c1c44, emissiveIntensity: 0.7 }),
  doorRed: std(0xa83a30, { emissive: 0x40100c, emissiveIntensity: 0.7 }),
  doorLight: std(0xf3e7c8, { emissive: 0x8a7a50, emissiveIntensity: 0.6 })
};
// Plank floors and stone are mapped in metres: one texture tile covers ~2.5 m.
[T.floor, T.dark, T.stone, T.earth].forEach(function (t) { t.map.repeat.set(0.4, 0.4); t.normalMap.repeat.set(0.4, 0.4); });
T.plaster.map.repeat.set(0.35, 0.35); T.plaster.normalMap.repeat.set(0.35, 0.35);
T.penbey.map.repeat.set(0.6, 0.6); T.penbey.normalMap.repeat.set(0.6, 0.6);

function mesh(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x || 0, y || 0, z || 0);
  (parent || scene).add(m);
  return m;
}
function shade(m, cast, receive) { m.castShadow = cast !== false; m.receiveShadow = receive !== false; return m; }

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', CPU2D);
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData = { ctx: ctx, w: w, h: h };
  return t;
}

const softDot = canvasTexture(64, 64, function (ctx, w) {
  const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.4)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, w);
});

function glow(color, size, x, y, z, opacity) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: color, transparent: true, opacity: opacity == null ? 0.9 : opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  s.scale.set(size, size, size);
  s.position.set(x, y, z);
  scene.add(s);
  return s;
}

function pointLight(color, intensity, distance, x, y, z) {
  const l = new THREE.PointLight(color, intensity, distance, 1.4);
  l.position.set(x, y, z);
  scene.add(l);
  return l;
}

// A small particle system with its own update function.
function particles(n, mat, init) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  scene.add(p);
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(init(i));
  return { points: p, pos: pos, parts: parts };
}

// ---------------------------------------------------------------------------
// Walkable space: union of polygons (x, z). Gated regions only count when open.
// ---------------------------------------------------------------------------
const regions = [];
const obstacles = [];
const openGates = {};
function rect(x0, x1, z0, z1) { return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; }
function region(poly, gate) { regions.push({ poly: poly, gate: gate || null }); }
function block(x, z, r) { const o = { x: x, z: z, r: r }; obstacles.push(o); return o; }

function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const R = 0.3;
const SAMPLES = [[0, 0]];
for (let k = 0; k < 8; k++) SAMPLES.push([Math.cos(k * Math.PI / 4) * R, Math.sin(k * Math.PI / 4) * R]);

function walkable(x, z) {
  for (let s = 0; s < SAMPLES.length; s++) {
    const px = x + SAMPLES[s][0], pz = z + SAMPLES[s][1];
    let ok = false;
    for (let r = 0; r < regions.length; r++) {
      const g = regions[r];
      if (g.gate && !openGates[g.gate]) continue;
      if (inPoly(px, pz, g.poly)) { ok = true; break; }
    }
    if (!ok) return false;
  }
  for (let o = 0; o < obstacles.length; o++) {
    const ob = obstacles[o];
    const dx = x - ob.x, dz = z - ob.z;
    if (dx * dx + dz * dz < (ob.r + 0.25) * (ob.r + 0.25)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Architecture helpers
// ---------------------------------------------------------------------------
const doors = {};

// Box geometry with UVs in metres (no colour attribute), for textured blocks.
function boxGeo(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    if (nx > 0.5) uv.setXY(i, z, y); else if (ny > 0.5) uv.setXY(i, x, z); else uv.setXY(i, x, y);
  }
  return g;
}

// Box geometry with UVs in metres and a soft darkening near the floor (ambient occlusion).
function wallGeometry(t, h, L) {
  const g = new THREE.BoxGeometry(t, h, L, 1, Math.max(2, Math.round(h * 2)), 1);
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  const col = new Float32Array(pos.count * 3);
  const ox = Math.random() * 7, oy = Math.random() * 7;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i));
    if (nx > 0.5) uv.setXY(i, z + ox, y + oy); else if (ny > 0.5) uv.setXY(i, x + ox, z + oy); else uv.setXY(i, x + ox, y + oy);
    const yy = y + h / 2;
    const ao = 0.62 + 0.38 * THREE.MathUtils.smoothstep(yy, 0, 1.2);
    const top = 1 - 0.12 * THREE.MathUtils.smoothstep(yy, h - 0.7, h);
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao * top;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// A wall from a to b ([x, z]); `door` cuts a centred opening, optionally closed by a coloured panel.
// `dado` adds a maroon lower band, `frieze` a painted strip under the ceiling.
function wall(a, b, opts) {
  opts = opts || {};
  const h = opts.h || 3.6, mat = opts.mat || M.wall, door = opts.door, th = opts.t || 0.22;
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), ang = Math.atan2(dx, dz);
  function seg(s, e, y0, y1, m, t2) {
    if (e - s < 0.01 || y1 - y0 < 0.01) return null;
    const g = (m || mat).vertexColors ? wallGeometry(t2 || th, y1 - y0, e - s) : new THREE.BoxGeometry(t2 || th, y1 - y0, e - s);
    const w = shade(mesh(g, m || mat, a[0] + (dx / L) * (s + e) / 2, (y0 + y1) / 2, a[1] + (dz / L) * (s + e) / 2));
    w.rotation.y = ang;
    return w;
  }
  function trims(s, e, top) {
    if (opts.dado) seg(s, e, 0, opts.dado, M.maroonWall, th + 0.03);
    if (opts.frieze && top) {
      const f = seg(s, e, h - 0.42, h - 0.18, friezeMat, th + 0.04);
      if (f) f.castShadow = false;
    }
  }
  if (!door) { seg(0, L, 0, h); trims(0, L, true); return; }
  const c = L / 2, w = door.w || 2, dh = door.h || 2.6;
  seg(0, c - w / 2, 0, h); trims(0, c - w / 2, true);
  seg(c + w / 2, L, 0, h); trims(c + w / 2, L, true);
  seg(c - w / 2, c + w / 2, dh, h);
  if (opts.frieze) trims(c - w / 2, c + w / 2, true);
  if (door.mat) {
    const p = mesh(new THREE.BoxGeometry(0.14, dh, w - 0.04), door.mat, a[0] + (dx / L) * c, dh / 2, a[1] + (dz / L) * c);
    p.rotation.y = ang;
    doors[door.gate] = { mesh: p, h: dh, t: 0, opening: false };
  }
}
const friezeMat = new THREE.MeshStandardMaterial({ map: T.frieze, roughness: 0.7 });
T.frieze.repeat.set(1, 1);

function slab(poly, y, mat) {
  const shape = new THREE.Shape(poly.map(function (p) { return new THREE.Vector2(p[0], -p[1]); }));
  const m = mesh(new THREE.ShapeGeometry(shape), mat, 0, y, 0);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

function polyWalls(poly, opts, doorEdges) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const d = doorEdges && doorEdges[i];
    if (d === 'open') continue;
    wall(a, b, Object.assign({}, opts, d ? { door: d } : {}));
  }
}

let seedN = 7;
function rnd() { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; }

// ---------------------------------------------------------------------------
// 1. The forest: ground, pines, grass, a path to the water
// ---------------------------------------------------------------------------
(function groundMesh() {
  const g = new THREE.PlaneGeometry(150, 56, 150, 56);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = -p.getY(i) + 50.4;  // world z (plane centred at z = 50.4)
    const open = Math.max(1 - THREE.MathUtils.smoothstep(Math.abs(x), 8, 15), 1 - THREE.MathUtils.smoothstep(z, 31, 36));
    const edge = THREE.MathUtils.smoothstep(z, 22.4, 24);
    const hgt = (Math.sin(x * 0.19) + Math.sin(z * 0.23 + 1.3) + Math.sin((x + z) * 0.11) * 0.8) * 0.45 * (1 - open) * edge;
    p.setZ(i, hgt + (rnd() - 0.5) * 0.04 * edge);
    uv.setXY(i, x, z);
  }
  g.computeVertexNormals();
  const m = mesh(g, M.ground, 0, 0, 50.4);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
})();
region(rect(-9, 9, 22.4, 30));

// a worn earth path from the clearing to the water
(function pathMesh() {
  const alpha = canvasTexture(64, 4, function (c, w, h) {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, '#fff'); g.addColorStop(0.7, '#fff'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  alpha.colorSpace = THREE.NoColorSpace;
  const mat = surface(T.earth, { color: 0xb8a48c, alphaMap: alpha, transparent: true, depthWrite: false });
  const m = mesh(new THREE.PlaneGeometry(2.4, 9), mat, 0, 0.012, 27);
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
})();

// Pines: a tapered bark trunk carrying dozens of drooping, needle-covered branches
// (crossed alpha cards set in whorls), merged into one geometry and instanced.
const forest = (function () {
  const branchTex = TX.branchCard();
  const barkT = TX.bark();
  const parts = [];
  const TREE_H = 9;
  const trunk = new THREE.CylinderGeometry(0.06, 0.22, TREE_H, 9, 4);
  trunk.translate(0, TREE_H / 2, 0);
  const tuv = trunk.attributes.uv;
  for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 2, tuv.getY(i) * 6);
  let k = 0;
  const whorls = 15;
  for (let w = 0; w < whorls; w++) {
    const f = w / (whorls - 1);                      // 0 at the bottom whorl, 1 at the top
    const y = 1.6 + f * (TREE_H - 1.9);
    const len = 0.45 + 2.2 * Math.pow(1 - f, 0.85);
    const count = 5 + Math.round((1 - f) * 3);
    for (let b = 0; b < count; b++) {
      const ang = (b / count) * Math.PI * 2 + w * 2.399 + (rnd() - 0.5) * 0.4;
      const droop = -0.18 - (1 - f) * 0.3 + (rnd() - 0.5) * 0.12;
      [0, Math.PI / 2].forEach(function (roll) {
        const card = new THREE.PlaneGeometry(len, len * 0.5);
        card.translate(len / 2, -len * 0.09, 0);      // attach at the trunk
        card.rotateX(roll + (rnd() - 0.5) * 0.3);
        card.rotateZ(droop);
        card.rotateY(ang);
        card.translate(0, y + (rnd() - 0.5) * 0.15, 0);
        parts.push(card);
      });
      k++;
    }
  }
  // the leader at the very top
  const tip = new THREE.PlaneGeometry(0.5, 0.9); tip.translate(0, TREE_H + 0.1, 0); parts.push(tip);
  const tip2 = tip.clone(); tip2.rotateY(Math.PI / 2); parts.push(tip2);
  const foliageGeo = mergeGeometries(parts);
  const foliageMat = new THREE.MeshStandardMaterial({ map: branchTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.95, color: 0xffffff });
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: branchTex, alphaTest: 0.42 });
  const barkMat = new THREE.MeshStandardMaterial({ map: barkT.map, normalMap: barkT.normalMap, roughness: 1 });

  const spots = [];
  for (let i = 0; i < 500 && spots.length < 170; i++) {
    const x = (rnd() - 0.5) * 110, z = 23.5 + rnd() * 50;
    if (Math.abs(x) < 9.5 && z < 33) continue;
    if (Math.abs(x) < 3 && z < 42) continue;
    spots.push([x, z]);
  }
  [[-8.2, 31.6], [-4.6, 32.8], [5.2, 32.3], [8.8, 30.9], [-10.4, 26.2], [10.6, 25.2]].forEach(function (p) { spots.push(p); });
  const fol = new THREE.InstancedMesh(foliageGeo, foliageMat, spots.length);
  const trk = new THREE.InstancedMesh(trunk, barkMat, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3(), col = new THREE.Color();
  spots.forEach(function (p, i) {
    const s = 0.55 + rnd() * 0.75;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2);
    sc.set(s * (0.85 + rnd() * 0.3), s * (0.85 + rnd() * 0.35), s * (0.85 + rnd() * 0.3));
    v.set(p[0], -0.1, p[1]);
    m4.compose(v, q, sc);
    fol.setMatrixAt(i, m4);
    trk.setMatrixAt(i, m4);
    col.setHSL(0.3 + rnd() * 0.06, 0.2 + rnd() * 0.2, 0.75 + rnd() * 0.25);
    fol.setColorAt(i, col);
  });
  fol.customDepthMaterial = depthMat;
  fol.castShadow = true; fol.receiveShadow = true;
  trk.castShadow = true; trk.receiveShadow = true;
  scene.add(fol, trk);
  return fol;
})();

// Grass tufts: crossed cards scattered over the clearing, kept off the path.
(function grass() {
  const card = new THREE.PlaneGeometry(0.7, 0.5);
  card.translate(0, 0.25, 0);
  const card2 = card.clone(); card2.rotateY(Math.PI / 2);
  const geo = mergeGeometries([card, card2]);
  const mat = new THREE.MeshStandardMaterial({ map: TX.grassCard(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, color: 0xb8c4a8 });
  const n = COARSE ? 700 : 1500;
  const inst = new THREE.InstancedMesh(geo, mat, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  let i = 0;
  while (i < n) {
    const x = (rnd() - 0.5) * 34, z = 22.8 + rnd() * 14;
    if (Math.abs(x) < 1.3 && z < 31.5) continue;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI);
    const k = 0.6 + rnd() * 0.9;
    s.set(k, k * (0.7 + rnd() * 0.6), k);
    v.set(x, 0, z);
    m4.compose(v, q, s);
    inst.setMatrixAt(i++, m4);
  }
  inst.receiveShadow = true;
  scene.add(inst);
})();

// Sky: stars of two sizes, and a moon with a soft halo.
const stars = (function () {
  function layer(n, size, op) {
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const th = rnd() * Math.PI * 2, ph = Math.acos(1 - rnd() * 0.9);
      pos[i * 3] = Math.cos(th) * Math.sin(ph) * 180;
      pos[i * 3 + 1] = Math.cos(ph) * 180;
      pos[i * 3 + 2] = Math.sin(th) * Math.sin(ph) * 180;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xdfe6ff, size: size, sizeAttenuation: false, transparent: true, opacity: op, fog: false, depthWrite: false }));
    scene.add(p);
    return p;
  }
  return [layer(1600, 1.0, 0.6), layer(220, 1.8, 0.9)];
})();
stars.material = { set opacity(v) { stars[0].material.opacity = 0.6 * v / 0.85; stars[1].material.opacity = 0.9 * v / 0.85; } };
const moonPos = moonDir.clone().multiplyScalar(150);
const moonDisc = mesh(new THREE.SphereGeometry(3.2, 32, 24), new THREE.MeshBasicMaterial({ map: TX.moonFace(), fog: false, transparent: true, color: 0xfff6e8 }), moonPos.x, moonPos.y, moonPos.z + 22);
const moonHalo = glow(0x9fb2dc, 34, moonPos.x, moonPos.y, moonPos.z + 22, 0.22);

// Fireflies drifting between the trees.
const fireflies = particles(70, new THREE.PointsMaterial({ map: softDot, color: 0xd8f08a, size: 0.06, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }), function () {
  const side = rnd() < 0.5 ? -1 : 1;
  return { x: side * (3.5 + rnd() * 14), y: 0.4 + rnd() * 2.2, z: 23.5 + rnd() * 14, p: rnd() * 6.28, s: 0.3 + rnd() * 0.6 };
});

// ---------------------------------------------------------------------------
// The river: reflective water, banks, rocks, mist
// ---------------------------------------------------------------------------
const waterNormals = TX.waterNormals();
const water = new Water(new THREE.PlaneGeometry(160, 8.8), {
  textureWidth: COARSE ? 256 : 512, textureHeight: COARSE ? 256 : 512,
  waterNormals: waterNormals,
  sunDirection: moonDir.clone(),
  sunColor: 0x9fb4e0,
  waterColor: 0x031020,
  distortionScale: 0.7,
  fog: true
});
water.rotation.x = -Math.PI / 2;
water.position.set(0, -0.28, 18.4);
water.material.uniforms.size.value = 7;
scene.add(water);
// near bank: a low earthen lip
shade(mesh(boxGeo(160, 0.7, 0.5), M.ground, 0, -0.35, 22.65), false);
// far bank: stone embankment and the landing with steps down to the water
shade(mesh(boxGeo(160, 1.2, 0.4), M.stone, 0, -0.64, 14.2), false);
shade(mesh(boxGeo(6.4, 0.54, 3.0), M.stone, 0, -0.25, 12.85));
[[0.15, 14.65, 2.6], [0.3, 15.05, 2.4], [0.45, 15.45, 2.2]].forEach(function (st, i) {
  shade(mesh(boxGeo(st[2], 0.16, 0.42), M.stone, 0, -st[0] - 0.08, st[1]));
});
(function farGround() {
  const g = new THREE.PlaneGeometry(160, 6);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 160, uv.getY(i) * 6);
  const m = mesh(g, M.ground, 0, -0.04, 11.6);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
})();
// rocks along the near bank
(function rocks() {
  const base = new THREE.IcosahedronGeometry(1, 2);
  const p = base.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
    const k = 1 + 0.18 * Math.sin(v.x * 3.1 + v.y * 2.3) + 0.12 * Math.sin(v.z * 5.7);
    p.setXYZ(i, v.x * k, v.y * k * 0.62, v.z * k);
  }
  base.computeVertexNormals();
  const mat = surface(T.stone, { color: 0x9a9286, roughness: 0.95 });
  const spots = [[-3.4, 22.7, 0.45], [-5.8, 22.5, 0.6], [-9, 22.8, 0.5], [3.2, 22.6, 0.4], [6.4, 22.7, 0.7], [10.5, 22.5, 0.5], [-13, 22.6, 0.6], [13.4, 22.7, 0.55], [-2.2, 23.1, 0.22], [2.5, 23.2, 0.25]];
  spots.forEach(function (s) {
    const r = shade(mesh(base, mat, s[0], -0.08, s[1]));
    r.scale.setScalar(s[2]);
    r.rotation.y = rnd() * 6;
  });
})();
// mist drifting low over the water
const mistLayers = [];
(function () {
  const t = TX.mist();
  for (let i = 0; i < 6; i++) {
    const m = mesh(new THREE.PlaneGeometry(18, 5), new THREE.MeshBasicMaterial({ map: t, color: 0xaabbd8, transparent: true, opacity: 0.09, depthWrite: false }), -30 + i * 12, 0.15 + (i % 3) * 0.18, 17.6 + (i % 2) * 1.6);
    m.rotation.x = -Math.PI / 2;
    m.userData.speed = 0.15 + rnd() * 0.15;
    mistLayers.push(m);
  }
})();

// The boat: a plank-built rowing boat with two seats and a pair of oars.
const boat = new THREE.Group();
scene.add(boat);
(function () {
  const L = 3.6, W = 0.72, D = 0.46, SEG = 28, RAD = 14;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, z = (t - 0.5) * L;
    const taper = Math.pow(Math.sin(Math.PI * t), 0.6), w = W * taper + 0.01;
    const d = D * (0.45 + 0.55 * Math.sin(Math.PI * t));
    const sheer = 0.12 * Math.pow(Math.abs(t - 0.5) * 2, 2.2);
    for (let j = 0; j <= RAD; j++) {
      const th = j / RAD * Math.PI;
      pos.push(-Math.cos(th) * w, sheer - Math.sin(th) * d, z);
      uv.push(t * L / 1.6, j / RAD * 0.9);
    }
  }
  for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
    const a = i * (RAD + 1) + j, b = a + RAD + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const hullMat = surface(T.boat, { side: THREE.DoubleSide, roughness: 0.75 });
  shade(mesh(g, hullMat, 0, 0.42, 0, boat));
  // gunwale rails
  const railPts = [];
  for (let i = 0; i <= SEG; i++) { const t = i / SEG; railPts.push(new THREE.Vector3(-(W * Math.pow(Math.sin(Math.PI * t), 0.6) + 0.01), 0.42 + 0.12 * Math.pow(Math.abs(t - 0.5) * 2, 2.2), (t - 0.5) * L)); }
  const rail = new THREE.CatmullRomCurve3(railPts);
  const railGeo = new THREE.TubeGeometry(rail, 40, 0.03, 6);
  const railMat = surface(T.dark, { roughness: 0.6, side: THREE.DoubleSide });
  shade(mesh(railGeo, railMat, 0, 0, 0, boat));
  shade(mesh(railGeo, railMat, 0, 0, 0, boat)).scale.x = -1;
  shade(mesh(boxGeo(1.2, 0.05, 0.3), M.wood, 0, 0.3, 0.55, boat));
  shade(mesh(boxGeo(1.1, 0.05, 0.28), M.wood, 0, 0.3, -0.65, boat));
  [-1, 1].forEach(function (side) {
    const oar = new THREE.Group(); boat.add(oar);
    shade(mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.4, 8), M.wood, 0, 0, 0, oar)).rotation.x = Math.PI / 2;
    shade(mesh(boxGeo(0.14, 0.02, 0.5), M.wood, 0, 0, -1.3, oar));
    oar.position.set(side * 0.38, 0.36, -0.1);
    oar.rotation.y = side * 0.06;
  });
})();
boat.position.set(0, -0.12, 20.6);

// A mooring post on the near bank.
shade(mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 10), M.beam, 1.5, 0.4, 22.75));

// ---------------------------------------------------------------------------
// The landing and the building's face: whitewashed walls, a maroon band,
// trapezoid windows and a painted doorway, in the manner of Tibetan temples.
// ---------------------------------------------------------------------------
region(rect(-2, 2, 11.2, 14.4));
const lantern = pointLight(0xffa860, 3.2, 14, 1.75, 2.45, 13.1);
(function lanternPost() {
  shade(mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.9, 10), M.beam, 2.1, 1.45, 13.1));
  shade(mesh(boxGeo(0.5, 0.05, 0.05), M.iron, 1.88, 2.85, 13.1));
  const box = new THREE.Group(); scene.add(box); box.position.set(1.75, 2.45, 13.1);
  shade(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6), M.iron, 0, 0.27, 0, box), true, false);
  shade(mesh(new THREE.ConeGeometry(0.16, 0.14, 4), M.iron, 0, 0.17, 0, box), true, false).rotation.y = Math.PI / 4;
  mesh(boxGeo(0.2, 0.3, 0.2), new THREE.MeshStandardMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.25, roughness: 0.1, emissive: 0xff9a40, emissiveIntensity: 0.6, depthWrite: false }), 0, -0.02, 0, box);
  mesh(boxGeo(0.22, 0.03, 0.22), M.iron, 0, -0.18, 0, box);
  glow(0xffb060, 0.5, 1.75, 2.43, 13.1, 0.9);
  glow(0xff9a50, 2.2, 1.75, 2.43, 13.1, 0.18);
})();

(function facade() {
  const H = 5.4, Z = 11.6;
  wall([-14, Z], [-1.25, Z], { h: H - 0.8, mat: M.facade, t: 0.4 });
  wall([1.25, Z], [14, Z], { h: H - 0.8, mat: M.facade, t: 0.4 });
  // maroon band of packed twigs along the top, then a dark cornice
  shade(mesh(boxGeo(28, 0.8, 0.46), M.maroon, 0, H - 0.4, Z));
  shade(mesh(boxGeo(28.2, 0.14, 0.6), M.beam, 0, H + 0.07, Z));
  shade(mesh(boxGeo(28.2, 0.1, 0.5), M.beam, 0, H - 0.86, Z));
  // wall above the doorway
  const above = shade(mesh(wallGeometry(0.4, H - 0.8 - 3.1, 2.5), M.facade, 0, 3.1 + (H - 0.8 - 3.1) / 2, Z));
  above.rotation.y = Math.PI / 2;
  // painted doorway: maroon posts and lintel, gold edging, a small canopy
  const red = std(0x6e1e1a, { roughness: 0.6 });
  [-1.3, 1.3].forEach(function (x) { shade(mesh(boxGeo(0.2, 3.1, 0.5), red, x, 1.55, Z)); });
  shade(mesh(boxGeo(2.9, 0.22, 0.55), red, 0, 3.12, Z));
  shade(mesh(boxGeo(3.0, 0.05, 0.58), M.gold, 0, 3.25, Z));
  shade(mesh(boxGeo(3.1, 0.12, 0.7), M.beam, 0, 3.35, Z + 0.06));
  shade(mesh(boxGeo(3.4, 0.1, 0.95), M.beam, 0, 3.48, Z + 0.14));
  for (let i = 0; i < 9; i++) shade(mesh(boxGeo(0.1, 0.1, 0.24), M.maroon, -1.3 + i * 0.325, 3.42, Z + 0.4));
  // trapezoid windows with black frames and warm light behind
  const frameShape = new THREE.Shape();
  frameShape.moveTo(-0.62, -0.7); frameShape.lineTo(0.62, -0.7); frameShape.lineTo(0.48, 0.7); frameShape.lineTo(-0.48, 0.7); frameShape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-0.32, -0.45); hole.lineTo(0.32, -0.45); hole.lineTo(0.32, 0.45); hole.lineTo(-0.32, 0.45); hole.closePath();
  frameShape.holes.push(hole);
  const frameGeo = new THREE.ShapeGeometry(frameShape);
  const black = std(0x141110, { roughness: 0.8 });
  const glassGlow = new THREE.MeshStandardMaterial({ color: 0x1a120c, emissive: 0xffa050, emissiveIntensity: 0.35, roughness: 0.4 });
  [-9.5, -5.2, 5.2, 9.5].forEach(function (x) {
    mesh(frameGeo, black, x, 2.55, Z + 0.215);
    mesh(new THREE.PlaneGeometry(0.64, 0.9), glassGlow, x, 2.55, Z + 0.205);
    shade(mesh(boxGeo(1.4, 0.1, 0.32), M.beam, x, 3.35, Z + 0.12));
    for (let k = -1; k <= 1; k++) mesh(boxGeo(0.025, 0.9, 0.02), M.beam, x + k * 0.16, 2.55, Z + 0.22);
  });
})();

// ---------------------------------------------------------------------------
// 2. The triangle room (lesser scope): coffin, fire, robe
// ---------------------------------------------------------------------------
const tri = [[-1.2, 11.7], [1.2, 11.7], [6, 3], [-6, 3]];
region(tri);
slab(tri, 0.001, M.floor);
slab(tri, 3.6, M.ceil);
wall([-1.2, 11.4], [-6, 3], { dado: 0.85, frieze: true });
wall([1.2, 11.4], [6, 3], { dado: 0.85, frieze: true });
region(rect(-0.9, 0.9, 2.3, 3.5), 'Y');
// ceiling beams across the room
[10.2, 8.2, 6.2, 4.2].forEach(function (z) {
  const half = 1.2 + (11.6 - z) / 8.6 * 4.8;
  shade(mesh(boxGeo(half * 2, 0.24, 0.26), M.beam, 0, 3.46, z));
});
pointLight(0xffd6a8, 1.2, 9, 0, 3.1, 8.4);
pointLight(0xffe2c0, 1.6, 3.2, 0, 1.5, 8.4);          // a candle's warmth over the coffin
pointLight(0xffc888, 1.8, 4.5, 0, 2.2, 4.2);          // light falling on the curtain

// The base wall with the doorway and its saffron curtain (the yellow door).
(function baseWall() {
  wall([-6, 3], [6, 3], { door: { w: 2, h: 2.6 }, dado: 0.85, frieze: true });
  const red = std(0x6e1e1a, { roughness: 0.6 });
  [-1.07, 1.07].forEach(function (x) { shade(mesh(boxGeo(0.18, 2.7, 0.3), red, x, 1.35, 3)); });   // laps over the wall's cut edge, so the two faces don't flicker
  shade(mesh(boxGeo(2.4, 0.18, 0.32), red, 0, 2.7, 3));
  shade(mesh(boxGeo(2.45, 0.04, 0.34), M.gold, 0, 2.8, 3));
  // curtain: saffron cloth, blue border, a knot-like lattice at its centre
  const cloth = TX.cloth([196, 128, 36], function (u, v) {
    if (u < 0.07 || u > 0.93 || v < 0.05 || v > 0.95) return [32, 56, 110];
    const cu = Math.abs(u - 0.5), cv = Math.abs(v - 0.55);
    const d = cu + cv * 0.8;
    if (d < 0.2 && (Math.abs((u * 18) % 2 - 1) < 0.25 || Math.abs((v * 14) % 2 - 1) < 0.25)) return [32, 56, 110];
    if (Math.abs(d - 0.21) < 0.012) return [236, 214, 160];
    return null;
  }, { size: 1024, weave: [16, 21] });
  const g = new THREE.PlaneGeometry(1.95, 2.5, 40, 1);   // reaches the jambs, so the next room doesn't show at the edges
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 11) * 0.035);
  g.computeVertexNormals();
  g.translate(0, -1.25, 0);                   // pivot at the top, so it can roll upward
  const mat = new THREE.MeshStandardMaterial({ map: cloth.map, normalMap: cloth.normalMap, roughness: 0.95, side: THREE.DoubleSide, transparent: true });
  const curtain = shade(mesh(g, mat, 0, 2.58, 3.05));
  doors.Y = { mesh: curtain, curtain: true, h: 2.5, t: 0, opening: false };
})();

// Butter lamps on a low shelf either side of the doorway.
const butterFlames = [];
[-1, 1].forEach(function (side) {
  shade(mesh(boxGeo(2.8, 0.08, 0.34), M.beam, side * 3.2, 0.95, 3.32));
  shade(mesh(boxGeo(2.8, 0.9, 0.06), M.beam, side * 3.2, 0.48, 3.17), true, true);
  const cup = new THREE.LatheGeometry([new THREE.Vector2(0, 0), new THREE.Vector2(0.03, 0), new THREE.Vector2(0.025, 0.04), new THREE.Vector2(0.045, 0.07), new THREE.Vector2(0.055, 0.11), new THREE.Vector2(0.05, 0.115)], 16);
  for (let i = 0; i < 6; i++) {
    const x = side * (2.05 + i * 0.44);
    shade(mesh(cup, M.gold, x, 0.99, 3.34), true, false);
    butterFlames.push(glow(0xffc070, 0.16, x, 1.14, 3.34, 0.95));
    glow(0xff9a40, 0.6, x, 1.14, 3.34, 0.12);
  }
  pointLight(0xffb070, 1.1, 5, side * 3.2, 1.4, 3.7);
});

// Coffin: dark lacquered wood, brass corners, a glass lid; inside, a shrouded figure,
// jewels for the good done on one side and small crawling creatures on the other.
const coffin = new THREE.Group();
scene.add(coffin);
coffin.position.set(0, 0, 8.4);
const bugs = [];
(function () {
  const lacquer = surface(T.dark, { roughness: 0.45, color: 0xd8c8c0 });
  shade(mesh(boxGeo(1.15, 0.18, 2.45), M.stone, 0, 0.09, 0, coffin));
  shade(mesh(boxGeo(0.92, 0.06, 2.2), lacquer, 0, 0.21, 0, coffin));
  [[-0.43, 0], [0.43, 0]].forEach(function (p) { shade(mesh(boxGeo(0.06, 0.42, 2.2), lacquer, p[0], 0.45, 0, coffin)); });
  [[-1.07], [1.07]].forEach(function (p) { shade(mesh(boxGeo(0.92, 0.42, 0.06), lacquer, 0, 0.45, p[0], coffin)); });
  [[-0.44, -1.08], [0.44, -1.08], [-0.44, 1.08], [0.44, 1.08]].forEach(function (p) { shade(mesh(boxGeo(0.1, 0.44, 0.1), M.gold, p[0], 0.45, p[1], coffin)); });
  const glass = new THREE.MeshStandardMaterial({ color: 0xdfe8ee, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.12, depthWrite: false });
  mesh(boxGeo(0.86, 0.025, 2.14), glass, 0, 0.67, 0, coffin);
  // shrouded figure
  T.shroud.map.repeat.set(5, 3); T.shroud.normalMap.repeat.set(5, 3);
  const shroud = surface(T.shroud, { roughness: 0.95, normalScale: new THREE.Vector2(0.4, 0.4) });
  const body = shade(mesh(new THREE.CapsuleGeometry(0.17, 1.05, 8, 20), shroud, 0, 0.42, 0.12, coffin));
  body.rotation.x = Math.PI / 2; body.scale.set(1.1, 1, 0.62);
  shade(mesh(new THREE.SphereGeometry(0.12, 24, 18), std(0xc9ab90, { roughness: 0.7 }), 0, 0.44, -0.72, coffin));
  shade(mesh(new THREE.SphereGeometry(0.135, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), shroud, 0, 0.45, -0.75, coffin)).rotation.x = -0.9;
  // jewels
  const gemCols = [0xd6304a, 0x3a64d8, 0x2fae6a, 0xf2f6ff, 0xe8b040, 0xd6304a, 0x9a4ad8];
  gemCols.forEach(function (c, i) {
    const gm = new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.02, metalness: 0.2, clearcoat: 1, emissive: c, emissiveIntensity: 0.45 });
    shade(mesh(new THREE.OctahedronGeometry(0.035, 0), gm, 0.3, 0.32, -0.7 + i * 0.24, coffin), true, false).rotation.set(rnd(), rnd(), rnd());
  });
  // creatures
  const shell = std(0x16110d, { roughness: 0.25, metalness: 0.3 });
  for (let i = 0; i < 7; i++) {
    const b = shade(mesh(new THREE.SphereGeometry(0.035, 12, 8), shell, -0.3, 0.3, -0.7 + i * 0.22, coffin), true, false);
    b.scale.set(0.8, 0.45, 1.4);
    b.userData.base = -0.7 + i * 0.22;
    bugs.push(b);
  }
})();
block(0, 7.8, 0.55); block(0, 9.0, 0.55);

// The eternal flame: a bronze brazier on three legs, glowing coals, rising flame and embers.
const FIRE = { x: -4.2, z: 4.2 };
const coals = [];
(function brazier() {
  const g = new THREE.Group(); scene.add(g); g.position.set(FIRE.x, 0, FIRE.z);
  const bowl = new THREE.LatheGeometry([0, 0.2, 0.38, 0.5, 0.56, 0.58, 0.56].map(function (r, i) { return new THREE.Vector2(r, i * 0.05); }), 32);
  shade(mesh(bowl, M.bronze, 0, 0.62, 0, g));
  shade(mesh(new THREE.TorusGeometry(0.57, 0.025, 8, 40), M.bronze, 0, 0.92, 0, g)).rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const leg = shade(mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.72, 8), M.bronze, Math.cos(a) * 0.36, 0.33, Math.sin(a) * 0.36, g));
    leg.rotation.z = Math.cos(a) * 0.32; leg.rotation.x = -Math.sin(a) * 0.32;
  }
  const coalMat = new THREE.MeshStandardMaterial({ color: 0x120a07, roughness: 0.95, emissive: 0xc8380c, emissiveIntensity: 0.5 });
  for (let i = 0; i < 22; i++) {
    const a = rnd() * Math.PI * 2, r = rnd() * 0.42;
    const c = mesh(new THREE.DodecahedronGeometry(0.05 + rnd() * 0.04, 0), coalMat, Math.cos(a) * r, 0.82 + rnd() * 0.06, Math.sin(a) * r, g);
    c.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
    coals.push(c);
  }
  g.userData.coalMat = coalMat;
  coals.mat = coalMat;
})();
block(FIRE.x, FIRE.z, 0.62);
const fireLight = new THREE.PointLight(0xff8a3a, 6, 12, 1.4);
fireLight.position.set(FIRE.x, 1.5, FIRE.z);
fireLight.castShadow = true;
fireLight.shadow.mapSize.set(COARSE ? 256 : 512, COARSE ? 256 : 512);
fireLight.shadow.camera.near = 0.2; fireLight.shadow.camera.far = 12;
fireLight.shadow.bias = -0.004; fireLight.shadow.radius = 5;
scene.add(fireLight);
const fireGlow = glow(0xff7a30, 2.8, FIRE.x, 1.2, FIRE.z, 0.35);
const flame = particles(COARSE ? 70 : 120, new THREE.PointsMaterial({ map: softDot, color: 0xffa04a, size: 0.32, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true }), function () {
  return { t: rnd(), life: 0.6 + rnd() * 0.6, a: rnd() * 6.28, r: rnd() * 0.22 };
});
flame.points.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(flame.parts.length * 3), 3));
const embers = particles(28, new THREE.PointsMaterial({ map: softDot, color: 0xffc070, size: 0.05, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }), function () {
  return { t: rnd(), life: 1.6 + rnd() * 1.8, a: rnd() * 6.28, r: rnd() * 0.3, sx: (rnd() - 0.5) * 0.3, sz: (rnd() - 0.5) * 0.3 };
});

// The diamond robe on a wooden stand: deep maroon wool with folds, set with stones.
const robe = new THREE.Group();
scene.add(robe);
robe.position.set(4.2, 0, 4.2);
const robeGems = [];
(function () {
  shade(mesh(new THREE.CylinderGeometry(0.04, 0.05, 2.05, 10), M.beam, 0, 1.02, 0, robe));
  shade(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 8), M.beam, 0, 1.92, 0, robe)).rotation.z = Math.PI / 2;
  shade(mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.05, 20), M.beam, 0, 0.025, 0, robe));
  const prof = [[0.0, 2.0], [0.12, 1.98], [0.36, 1.9], [0.42, 1.72], [0.4, 1.45], [0.44, 1.1], [0.52, 0.7], [0.6, 0.35], [0.63, 0.12]];
  const lathe = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 64);
  const p = lathe.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x), r = Math.hypot(x, z);
    const fold = 1 + (0.06 + 0.06 * (1.9 - y) / 1.9) * Math.sin(a * 13 + Math.sin(y * 3) * 0.6);
    p.setX(i, Math.cos(a) * r * fold); p.setZ(i, Math.sin(a) * r * fold);
  }
  lathe.computeVertexNormals();
  const wool = new THREE.MeshPhysicalMaterial({ map: T.wool.map, normalMap: T.wool.normalMap, roughness: 0.9, sheen: 0.8, sheenColor: new THREE.Color(0xd06a50), sheenRoughness: 0.6, side: THREE.DoubleSide });
  T.wool.map.repeat.set(12, 8); T.wool.normalMap.repeat.set(12, 8);
  shade(mesh(lathe, wool, 0, 0, 0, robe));
  shade(mesh(new THREE.TorusGeometry(0.2, 0.05, 10, 32), new THREE.MeshPhysicalMaterial({ color: 0xc8862a, roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color(0xffd080) }), 0, 1.9, 0, robe)).rotation.x = Math.PI / 2;
  const gemMats = [0, 1, 2].map(function () { return new THREE.MeshStandardMaterial({ color: 0xa9bde0, roughness: 0.1, metalness: 0.35, flatShading: true, emissive: 0xbfd8ff, emissiveIntensity: 0.12 }); });
  const gemGeo = new THREE.IcosahedronGeometry(0.016, 0);   // many small facets, so each stone catches the light unevenly
  for (let i = 0; i < 46; i++) {
    const y = 0.25 + rnd() * 1.55;
    let r = 0.6;
    for (let k = 0; k < prof.length - 1; k++) if (y <= prof[k][1] && y >= prof[k + 1][1]) { const f = (y - prof[k + 1][1]) / (prof[k][1] - prof[k + 1][1]); r = prof[k + 1][0] + (prof[k][0] - prof[k + 1][0]) * f; }
    const a = rnd() * Math.PI * 2;
    const fold = 1 + (0.06 + 0.06 * (1.9 - y) / 1.9) * Math.sin(a * 13 + Math.sin(y * 3) * 0.6);
    const m = mesh(gemGeo, gemMats[i % 3], Math.cos(a) * r * fold * 1.02, y, Math.sin(a) * r * fold * 1.02, robe);
    m.rotation.set(rnd() * 3, rnd() * 3, 0);
    robeGems.push(m);
  }
  robe.userData.gemMats = gemMats;
})();
block(4.2, 4.2, 0.62);
const robeSpot = new THREE.SpotLight(0xcfe0ff, 6, 6, 0.45, 0.85, 1.4);
robeSpot.position.set(3.4, 3.4, 5.4);
robeSpot.target = robe;
scene.add(robeSpot);

// A shaft of moonlight from a high window on the left wall, and dust drifting in the room.
(function moonShaft() {
  const beamTex = canvasTexture(4, 128, function (c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  const cone = new THREE.CylinderGeometry(0.25, 0.9, 3.4, 24, 1, true);
  cone.translate(0, -1.7, 0);
  const shaft = mesh(cone, new THREE.MeshBasicMaterial({ map: beamTex, color: 0x9fb8e8, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), -3.3, 3.35, 7.2);
  shaft.rotation.z = -0.45; shaft.rotation.x = 0.15;
  mesh(new THREE.PlaneGeometry(0.5, 0.36), new THREE.MeshBasicMaterial({ color: 0x8aa2d0 }), -3.47, 3.0, 7.0).rotation.y = Math.atan2(4.8, 8.6) + Math.PI / 2;
})();
const dust = particles(COARSE ? 70 : 130, new THREE.PointsMaterial({ map: softDot, color: 0xffe2c0, size: 0.02, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }), function () {
  return { x: (rnd() - 0.5) * 7, y: 0.3 + rnd() * 3, z: 3.5 + rnd() * 7.5, p: rnd() * 6.28, s: 0.05 + rnd() * 0.08 };
});

// ---------------------------------------------------------------------------
// 3. Hallway of windows (medium scope)
// Thick whitewashed walls; deep windows on the left with black trapezoid surrounds,
// red lattice frames and pleated valances. Late sun falls through them across the floor,
// and each window looks out on something lovely that slowly changes.
// ---------------------------------------------------------------------------
const HALL_H = 3.4;
const WIN = { z: [1.3, -1.5, -4.3, -7.1], w: 1.2, y0: 0.85, y1: 2.45 };
region(rect(-1.6, 1.6, -8.75, 2.6));
region(rect(-0.75, 0.75, -9.5, -8.5));
slab(rect(-1.6, 1.6, -9, 3), 0.001, M.floor);
shade(mesh(boxGeo(3.6, 0.2, 12.2), M.ceil, 0, HALL_H + 0.1, -3.0));
wall([1.6, 3], [1.6, -9], { h: HALL_H, dado: 0.85, frieze: true, t: 0.3 });

// Plaster block with floor-based shading at its true height (for pieces above windows).
function aoBox(sx, sy, sz, y0, H) {
  H = H || HALL_H;
  const g = wallGeometry(sx, sy, sz);
  const pos = g.attributes.position, col = g.attributes.color;
  for (let i = 0; i < pos.count; i++) {
    const yy = pos.getY(i) + sy / 2 + y0;
    const v = (0.62 + 0.38 * THREE.MathUtils.smoothstep(yy, 0, 1.2)) * (1 - 0.12 * THREE.MathUtils.smoothstep(yy, H - 0.7, H));
    col.setXYZ(i, v, v, v);
  }
  return g;
}
(function leftWall() {
  const X = -1.85, T2 = 0.5, red = std(0x6e1e1a, { roughness: 0.6 }), black = std(0x141110, { roughness: 0.95 });
  const edges = [3];
  WIN.z.forEach(function (z) { edges.push(z + WIN.w / 2, z - WIN.w / 2); });
  edges.push(-9.1);
  for (let i = 0; i < edges.length; i += 2) {           // full-height piers between windows
    const a = edges[i], b = edges[i + 1];
    shade(mesh(aoBox(T2, HALL_H, a - b, 0), M.wall, X, HALL_H / 2, (a + b) / 2));
  }
  // painted trapezoid surround: wider at the sill, as on the outside of the building
  const trap = new THREE.Shape([new THREE.Vector2(-0.98, 0), new THREE.Vector2(0.98, 0), new THREE.Vector2(0.78, 1.86), new THREE.Vector2(-0.78, 1.86)]);
  trap.holes.push(new THREE.Path([new THREE.Vector2(-WIN.w / 2, 0.1), new THREE.Vector2(-WIN.w / 2, 1.7), new THREE.Vector2(WIN.w / 2, 1.7), new THREE.Vector2(WIN.w / 2, 0.1)]));
  const trapGeo = new THREE.ShapeGeometry(trap);
  WIN.z.forEach(function (z) {
    shade(mesh(aoBox(T2, WIN.y0, WIN.w, 0), M.wall, X, WIN.y0 / 2, z));
    shade(mesh(aoBox(T2, HALL_H - WIN.y1, WIN.w, WIN.y1), M.wall, X, (HALL_H + WIN.y1) / 2, z));
    const tp = mesh(trapGeo, black, -1.592, WIN.y0 - 0.1, z);
    tp.rotation.y = Math.PI / 2; tp.receiveShadow = true;
    // sill, and a small cornice of stacked beams and rafter ends over the window
    shade(mesh(boxGeo(0.62, 0.06, WIN.w + 0.16), M.beam, -1.82, WIN.y0 + 0.03, z));
    shade(mesh(boxGeo(0.12, 0.1, 1.8), red, -1.54, WIN.y1 + 0.13, z));
    for (let k = 0; k < 11; k++) shade(mesh(boxGeo(0.1, 0.06, 0.06), M.beam, -1.53, WIN.y1 + 0.22, z - 0.8 + k * 0.16));
    shade(mesh(boxGeo(0.14, 0.06, 1.95), red, -1.53, WIN.y1 + 0.28, z));
    // lattice: a red frame with thin dark mullions, set halfway into the wall
    const fx = -1.95, fh = WIN.y1 - WIN.y0;
    [[0, WIN.y0 + 0.035, WIN.w, 0.07], [0, WIN.y1 - 0.035, WIN.w, 0.07]].forEach(function (b) { shade(mesh(boxGeo(0.08, b[3], b[2]), red, fx, b[1], z)); });
    [-1, 1].forEach(function (s) { shade(mesh(boxGeo(0.08, fh, 0.07), red, fx, (WIN.y0 + WIN.y1) / 2, z + s * (WIN.w / 2 - 0.035))); });
    for (let k = 1; k < 4; k++) shade(mesh(boxGeo(0.04, fh, 0.025), M.beam, fx, (WIN.y0 + WIN.y1) / 2, z - WIN.w / 2 + k * WIN.w / 4));
    for (let k = 1; k < 5; k++) shade(mesh(boxGeo(0.04, 0.025, WIN.w), M.beam, fx, WIN.y0 + k * fh / 5, z));
  });
  // maroon dado and painted frieze along the inside face
  shade(mesh(wallGeometry(0.03, 0.85, 12.1), M.maroonWall, -1.585, 0.425, -3.05), false, true);
  const fr = mesh(new THREE.BoxGeometry(0.04, 0.24, 12.1), friezeMat, -1.58, HALL_H - 0.3, -3.05);
  fr.receiveShadow = true;
})();
// Corbels and beams across the ceiling.
for (let z = 2.2; z > -9; z -= 1.4) {
  shade(mesh(boxGeo(3.3, 0.2, 0.18), M.beam, 0, HALL_H - 0.1, z));
  [-1, 1].forEach(function (s) { shade(mesh(boxGeo(0.26, 0.14, 0.34), M.beam, s * 1.42, HALL_H - 0.27, z)); });
}
// A long woollen runner down the middle of the floor.
(function runner() {
  const c = TX.cloth([118, 34, 30], function (u, v) {
    if (u < 0.08 || u > 0.92) return [30, 46, 84];
    if (u < 0.12 || u > 0.88) return [196, 146, 66];
    const d = Math.abs(u - 0.5) * 1.6 + Math.abs(v - 0.5);
    if (Math.abs(d - 0.32) < 0.03) return [196, 146, 66];
    if (d < 0.14) return [30, 46, 84];
    return null;
  }, { weave: [8, 83] });
  c.map.repeat.set(1, 7);
  const r = mesh(new THREE.PlaneGeometry(1.1, 11.4), new THREE.MeshStandardMaterial({ map: c.map, normalMap: c.normalMap, roughness: 1 }), 0, 0.008, -3.1);
  r.rotation.x = -Math.PI / 2; r.receiveShadow = true;
})();
pointLight(0xffd6a8, 1.1, 8, 0.8, 2.9, -1.0);
pointLight(0xffd6a8, 1.1, 8, 0.8, 2.9, -6.0);

// The late sun outside: a warm low light from the left, only on while you're indoors.
const hallSun = new THREE.DirectionalLight(0xffc68a, 0);
const SUN_DIR = new THREE.Vector3(1, -0.62, -0.2).normalize();
hallSun.position.set(0, 0, -3).addScaledVector(SUN_DIR, -24);
hallSun.target.position.set(0, 0, -3);
hallSun.castShadow = true;
hallSun.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048);
hallSun.shadow.camera.left = -17; hallSun.shadow.camera.right = 17;
hallSun.shadow.camera.top = 7; hallSun.shadow.camera.bottom = -7;
hallSun.shadow.camera.near = 8; hallSun.shadow.camera.far = 40;
hallSun.shadow.bias = -0.0004; hallSun.shadow.normalBias = 0.02;
scene.add(hallSun, hallSun.target);

// Shafts of light: each window's opening swept along the sun, fading as it goes.
const shaftMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
WIN.z.forEach(function (z) {
  const near = [[WIN.y0, z - WIN.w / 2], [WIN.y0, z + WIN.w / 2], [WIN.y1, z + WIN.w / 2], [WIN.y1, z - WIN.w / 2]];
  const pts = [], cols = [];
  near.forEach(function (p) { pts.push(-1.9, p[0], p[1]); cols.push(0.035, 0.024, 0.013); });
  near.forEach(function (p) { pts.push(-1.9 + SUN_DIR.x * 5, p[0] + SUN_DIR.y * 5, p[1] + SUN_DIR.z * 5); cols.push(0, 0, 0); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
  mesh(g, shaftMat);
});
const sunDust = particles(COARSE ? 90 : 170, new THREE.PointsMaterial({ map: softDot, color: 0xffe0a8, size: 0.022, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }), function () {
  return { w: Math.floor(rnd() * 4), u: rnd(), v: rnd(), d: 0.2 + rnd() * 3.2, p: rnd() * 6.28, s: 0.02 + rnd() * 0.05 };
});

// Pleated valances that stir in the draught from each window.
const valances = [];
(function () {
  const c = TX.cloth([150, 34, 30], function (u, v) {
    if (v > 0.84) return [120, 28, 26];
    if (v > 0.7) return [232, 224, 206];
    if (v > 0.52) return [36, 64, 128];
    if (v > 0.34) return [176, 44, 36];
    if (v > 0.18) return [40, 110, 72];
    return [214, 160, 54];
  }, { weave: [12, 2.5] });
  WIN.z.forEach(function (z, i) {
    const g = new THREE.PlaneGeometry(1.6, 0.34, 32, 4);
    g.userData.base = g.attributes.position.array.slice();
    const m = shade(mesh(g, new THREE.MeshStandardMaterial({ map: c.map, normalMap: c.normalMap, roughness: 0.95, side: THREE.DoubleSide }), -1.47, WIN.y1 - 0.12, z));
    m.rotation.y = Math.PI / 2;
    valances.push({ g: g, p: i * 1.7 });
  });
})();
function stirValances(t) {
  valances.forEach(function (v) {
    const a = v.g.attributes.position.array, b = v.g.userData.base;
    for (let i = 0; i < a.length; i += 3) {
      const x = b[i], down = (0.17 - b[i + 1]) / 0.34;
      a[i + 2] = Math.cos(x * 40) * 0.012 + down * (0.025 + 0.02 * Math.sin(t * 1.3 + v.p)) * (1 + 0.4 * Math.sin(x * 5 + t * 2.1 + v.p));
    }
    v.g.attributes.position.needsUpdate = true;
    v.g.computeVertexNormals();
  });
}

// Small helpers for colours, easing and seeded randomness, used further on.
function rgba(c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a == null ? 1 : a) + ')'; }
function mixC(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
function sstep(a, b, x) { return THREE.MathUtils.smoothstep(x, a, b); }
function seeded(n) { let s = n; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
// age through one cycle: young, slowly older, held, then quickly put back
function ageAt(s) { return s < 0.06 ? 0 : s < 0.78 ? sstep(0, 1, (s - 0.06) / 0.72) : s < 0.88 ? 1 : 1 - sstep(0, 1, (s - 0.88) / 0.12); }

// The doorway at the end of the hall, framed in red and gold like the first.
(function () {
  wall([-5, -9], [5, -9], { h: 3.6, door: { w: 2, h: 2.6 }, dado: 0.6, t: 0.22 });
  const red = std(0x6e1e1a, { roughness: 0.6 });
  [-1.08, 1.08].forEach(function (x) { shade(mesh(boxGeo(0.16, 2.7, 0.3), red, x, 1.35, -9)); });
  shade(mesh(boxGeo(2.4, 0.18, 0.32), red, 0, 2.7, -9));
  shade(mesh(boxGeo(2.45, 0.04, 0.34), M.gold, 0, 2.8, -9));
})();

// ---------------------------------------------------------------------------
// 4. Mirror room (medium scope)
// Tall mirrors in gilt frames on every wall, a polished stone floor, a hanging lamp,
// and small glass figures scattered underfoot. The side mirrors are true reflections.
// ---------------------------------------------------------------------------
const MR = { x: 4.9, z0: -9, z1: -17, h: 3.6, c: -13 };
region(rect(-4.7, 4.7, -16.82, -9.2));
const cubeRT = new THREE.WebGLCubeRenderTarget(256);
const cubeCam = new THREE.CubeCamera(0.1, 60, cubeRT);
cubeCam.position.set(0, 1.6, MR.c);
scene.add(cubeCam);
const envUsers = [];
const polished = surface(T.stone, { color: 0x6a5a50, roughness: 0.24, envMap: cubeRT.texture, envMapIntensity: 0.55 });
slab(rect(-5, 5, -17.1, -8.9), 0.001, polished);
const mrCeil = slab(rect(-5, 5, -17.1, -8.9), MR.h, M.ceil); mrCeil.castShadow = true;
wall([-5, -9], [-5, -17], { h: MR.h, dado: 0.6, frieze: true });
wall([5, -9], [5, -17], { h: MR.h, dado: 0.6, frieze: true });
wall([-5, -17], [5, -17], { h: MR.h, door: { w: 1.9, h: 2.6 }, dado: 0.6, frieze: true });
// coffered ceiling
[-11, -13, -15].forEach(function (z) { shade(mesh(boxGeo(9.8, 0.22, 0.2), M.beam, 0, MR.h - 0.11, z)); });
[-2.5, 0, 2.5].forEach(function (x) { shade(mesh(boxGeo(0.2, 0.18, 7.8), M.beam, x, MR.h - 0.09, MR.c)); });

// Static mirrors (front and back walls) use the room's pre-rendered reflection.
const mirrorMat = new THREE.MeshBasicMaterial({ color: 0xaeb2b6, envMap: cubeRT.texture });   // pure reflection, no highlights of its own
const goldFrame = std(0xb88a40, { metalness: 0.8, roughness: 0.35 });
function gildedFrame(w, h, x, y, z, ry) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  [[0, h / 2 + 0.06, w + 0.24, 0.12], [0, -h / 2 - 0.06, w + 0.24, 0.12]].forEach(function (b) { shade(mesh(boxGeo(b[2], b[3], 0.1), goldFrame, b[0], b[1], 0.03, g)); });
  [-1, 1].forEach(function (s) { shade(mesh(boxGeo(0.12, h, 0.1), goldFrame, s * (w / 2 + 0.06), 0, 0.03, g)); });
  // a beaded inner edge
  const bead = new THREE.SphereGeometry(0.018, 8, 6);
  const n = Math.round(w / 0.07);
  const beads = new THREE.InstancedMesh(bead, goldFrame, n * 2);
  const mm = new THREE.Matrix4();
  for (let i = 0; i < n; i++) {
    mm.makeTranslation(-w / 2 + (i + 0.5) * w / n, h / 2 - 0.01, 0.08); beads.setMatrixAt(i * 2, mm);
    mm.makeTranslation(-w / 2 + (i + 0.5) * w / n, -h / 2 + 0.01, 0.08); beads.setMatrixAt(i * 2 + 1, mm);
  }
  g.add(beads);
  return g;
}
[[-3.0, -9.12, Math.PI], [3.0, -9.12, Math.PI], [-2.95, -16.88, 0], [2.95, -16.88, 0]].forEach(function (p) {
  const m = mesh(new THREE.PlaneGeometry(2.6, 2.3), mirrorMat, p[0], 1.85, p[1]);
  m.rotation.y = p[2];
  envUsers.push(m);
  gildedFrame(2.6, 2.3, p[0], 1.85, p[1], p[2]);
});

// The side walls: one long true mirror each, divided into three bays by red-and-gold pilasters.
const reflectors = [];
const MW = 7.2, MH = 2.5;
[-1, 1].forEach(function (side) {
  const x = side * 4.875, ry = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  const r = new Reflector(new THREE.PlaneGeometry(MW, MH), {
    textureWidth: Math.round(window.innerWidth * renderer.getPixelRatio() * (COARSE ? 0.5 : 0.75)),
    textureHeight: Math.round(window.innerHeight * renderer.getPixelRatio() * (COARSE ? 0.5 : 0.75)),
    color: 0x767a7e, clipBias: 0.002, multisample: COARSE ? 0 : 4
  });
  r.position.set(x, 1.9, MR.c); r.rotation.y = ry;
  scene.add(r);
  reflectors.push(r);
  // a stand-in just behind, seen when the opposite mirror reflects this one
  const back = mesh(new THREE.PlaneGeometry(MW, MH), mirrorMat, x + side * 0.01, 1.9, MR.c);
  back.rotation.y = ry;
  envUsers.push(back);
  gildedFrame(MW, MH, x, 1.9, MR.c, ry);
  const red = std(0x6e1e1a, { roughness: 0.55 });
  [-1.2, 1.2].forEach(function (dz) {
    const px = x - side * 0.05;
    shade(mesh(boxGeo(0.1, MH, 0.22), red, px, 1.9, MR.c + dz));
    shade(mesh(boxGeo(0.12, MH, 0.03), goldFrame, px, 1.9, MR.c + dz - 0.1));
    shade(mesh(boxGeo(0.12, MH, 0.03), goldFrame, px, 1.9, MR.c + dz + 0.1));
  });
});

// The hanging lamp: a pierced brass hangLamp on a chain.
const hangLamp = new THREE.Group();
scene.add(hangLamp);
hangLamp.position.set(0, 2.55, MR.c);
(function () {
  const brass = std(0xa47a3c, { metalness: 0.85, roughness: 0.32 });
  shade(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.95, 6), M.iron, 0, 0.62, 0, hangLamp), true, false);
  const prof = [[0.02, 0.32], [0.06, 0.3], [0.08, 0.24], [0.16, 0.16], [0.19, 0.06], [0.19, -0.06], [0.15, -0.16], [0.07, -0.24], [0.02, -0.3]];
  const body = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 12);
  shade(mesh(body, new THREE.MeshStandardMaterial({ color: 0xa47a3c, metalness: 0.85, roughness: 0.35, wireframe: true }), 0, 0, 0, hangLamp), true, false);
  shade(mesh(new THREE.TorusGeometry(0.19, 0.012, 6, 24), brass, 0, 0.06, 0, hangLamp), true, false).rotation.x = Math.PI / 2;
  shade(mesh(new THREE.TorusGeometry(0.19, 0.012, 6, 24), brass, 0, -0.06, 0, hangLamp), true, false).rotation.x = Math.PI / 2;
  mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), 0, 0, 0, hangLamp);
})();
const lanternGlow = glow(0xffc884, 1.4, 0, 2.55, MR.c, 0.3);
envUsers.push(hangLamp, lanternGlow);
const lanternLight = new THREE.PointLight(0xffd2a0, 10, 12, 1.4);
lanternLight.position.set(0, 2.4, MR.c);
lanternLight.castShadow = true;
lanternLight.shadow.mapSize.set(COARSE ? 256 : 512, COARSE ? 256 : 512);
lanternLight.shadow.camera.near = 0.15; lanternLight.shadow.camera.far = 11;
lanternLight.shadow.bias = -0.003; lanternLight.shadow.radius = 4;
scene.add(lanternLight);
pointLight(0xffe0c0, 1.4, 9, 0, 3.2, -10.2);
// two small butter lamps on brackets either side of the far door
[-1.55, 1.55].forEach(function (x) {
  shade(mesh(boxGeo(0.34, 0.05, 0.22), M.beam, x, 1.55, -16.78));
  shade(mesh(new THREE.CylinderGeometry(0.05, 0.035, 0.07, 14), M.gold, x, 1.61, -16.78), true, false);
  butterFlames.push(glow(0xffc070, 0.16, x, 1.72, -16.78, 0.95));
  glow(0xff9a40, 0.6, x, 1.72, -16.78, 0.12);
  pointLight(0xffb070, 0.8, 4, x, 1.9, -16.5);
});

// The blue door: two lacquered leaves with brass studs and ring pulls, swinging away from you.
function doubleDoor(z, color, emissive, gate) {
  const red = std(0x6e1e1a, { roughness: 0.6 });
  [-1.03, 1.03].forEach(function (x) { shade(mesh(boxGeo(0.16, 2.7, 0.3), red, x, 1.35, z)); });
  shade(mesh(boxGeo(2.3, 0.18, 0.32), red, 0, 2.7, z));
  shade(mesh(boxGeo(2.35, 0.04, 0.34), M.gold, 0, 2.8, z));
  const lacquer = std(color, { roughness: 0.42, emissive: emissive, emissiveIntensity: 0.4 });
  const stud = new THREE.SphereGeometry(0.018, 10, 8);
  const leaves = [];
  [-1, 1].forEach(function (s) {
    const hinge = new THREE.Group(); hinge.position.set(s * 0.95, 0, z - 0.02); scene.add(hinge);
    const lw = 0.94;
    shade(mesh(boxGeo(lw, 2.58, 0.07), lacquer, -s * lw / 2, 1.29, 0, hinge));
    [0.3, 1.29, 2.28].forEach(function (y) { shade(mesh(boxGeo(lw - 0.06, 0.05, 0.02), M.gold, -s * lw / 2, y, 0.045, hinge)); });
    for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) shade(mesh(stud, M.gold, -s * (0.14 + k * 0.22), 0.5 + r * 0.4, 0.05, hinge), true, false);
    const ring = shade(mesh(new THREE.TorusGeometry(0.06, 0.008, 8, 24), M.gold, -s * 0.84, 1.25, 0.07, hinge), true, false);
    ring.rotation.x = 0.2;
    leaves.push(hinge);
  });
  doors[gate] = { leaves: leaves, swing: true, t: 0, opening: false };
}
doubleDoor(-17, 0x2f4f94, 0x0a1430, 'B');
region(rect(-0.9, 0.9, -18.4, -16.6), 'B');
wall([-1.15, -17.1], [-1.15, -18.1], { h: 3.2 });
wall([1.15, -17.1], [1.15, -18.1], { h: 3.2 });
slab(rect(-1.15, 1.15, -18.2, -17), 3.2, M.ceil);
slab(rect(-1.15, 1.15, -18.2, -17), 0.001, M.floor);

// Glass figures underfoot: small vases, stupas, bells and bottles that catch the light.
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0xe6f2ff, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.42, envMap: cubeRT.texture, envMapIntensity: 2.6, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.5, side: THREE.DoubleSide, depthWrite: false });
const figurines = [];
(function () {
  const shapes = [
    [[0, 0], [0.05, 0], [0.07, 0.05], [0.08, 0.12], [0.05, 0.2], [0.03, 0.24], [0.045, 0.28], [0, 0.28]],
    [[0, 0], [0.1, 0], [0.1, 0.03], [0.08, 0.03], [0.08, 0.06], [0.065, 0.06], [0.075, 0.1], [0.07, 0.14], [0.05, 0.17], [0.02, 0.18], [0.015, 0.3], [0.006, 0.34], [0, 0.35]],
    [[0, 0], [0.09, 0], [0.085, 0.02], [0.06, 0.08], [0.045, 0.16], [0.03, 0.2], [0.01, 0.22], [0, 0.24]],
    [[0, 0], [0.04, 0], [0.07, 0.06], [0.06, 0.14], [0.02, 0.2], [0.015, 0.26], [0, 0.26]]
  ].map(function (p) { return new THREE.LatheGeometry(p.map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 20); });
  let seed = 11;
  function r() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (1.0 + r() * 3.2), z = -9.9 - r() * 6.4;
    const sc = 0.8 + r() * 0.6;
    const m = shade(mesh(shapes[i % 4], glassMat, x, 0.002, z), true, false);
    m.scale.setScalar(sc);
    envUsers.push(m);
    const spark = glow(0xffffff, 0.09, x, 0.2 * sc, z, 0);
    figurines.push({ m: m, x: x, z: z, wob: 0, spark: spark, ph: r() * 6.28 });
    block(x, z, 0.12);
  }
})();

// ---------------------------------------------------------------------------
// 5. Hexagon (great scope): the hall of the six perfections
// A tall six-sided hall around four red pillars that hold up a lantern roof; sun falls
// through its high windows onto the incense at the centre. One perfection stands by
// each side wall, with a still pool and a sunny window in the two far corners.
// ---------------------------------------------------------------------------
const HZ = -25, HR = 8, HH = 5;
const hex = [];
for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; hex.push([Math.cos(a) * HR, HZ + Math.sin(a) * HR]); }
// vertices: 0 (8,-25), 1 (4,-18.07), 2 (-4,-18.07), 3 (-8,-25), 4 (-4,-31.93), 5 (4,-31.93)
// A point at angle `deg` from the centre, `d` metres out (side walls face 30°, 150°, 210°, 330°).
function hexAt(deg, d) { const a = deg * Math.PI / 180; return [Math.cos(a) * d, HZ + Math.sin(a) * d]; }
region(hex);
slab(hex, 0.001, M.floor);
const LANT = 2.35;                     // half-width of the opening for the lantern roof
(function ceiling() {
  const shape = new THREE.Shape(hex.map(function (p) { return new THREE.Vector2(p[0], -p[1]); }));
  shape.holes.push(new THREE.Path([[-LANT, -HZ - LANT], [LANT, -HZ - LANT], [LANT, -HZ + LANT], [-LANT, -HZ + LANT]].map(function (p) { return new THREE.Vector2(p[0], p[1]); })));
  const c = shade(mesh(new THREE.ShapeGeometry(shape), M.ceil, 0, HH, 0));
  c.rotation.x = -Math.PI / 2;
})();
polyWalls(hex, { h: HH, dado: 0.9, frieze: true }, { 0: 'open', 1: { w: 2, h: 2.6 }, 4: { w: 2, h: 2.6 } });

// A rotated block of plaster along a wall, from s to e metres and y0 to y1 high.
function along(a, b, s, e, y0, y1, th, mat) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
  const g = mat && !mat.vertexColors ? boxGeo(th, y1 - y0, e - s) : aoBox(th, y1 - y0, e - s, y0, HH);
  const m = shade(mesh(g, mat || M.wall, a[0] + dx / L * (s + e) / 2, (y0 + y1) / 2, a[1] + dz / L * (s + e) / 2));
  m.rotation.y = Math.atan2(dx, dz);
  return m;
}

// The right-hand wall (edge 0) has a deep window near the corner: the window of joyful effort.
const JOY = { s: 2.0, w: 1.4, y0: 0.9, y1: 2.6 };
const joyWin = new THREE.Group();
(function joyWall() {
  const a = hex[0], b = hex[1];
  along(a, b, 0, JOY.s - JOY.w / 2, 0, HH, 0.22);
  along(a, b, JOY.s + JOY.w / 2, 8, 0, HH, 0.22);
  along(a, b, JOY.s - JOY.w / 2, JOY.s + JOY.w / 2, 0, JOY.y0, 0.22);
  along(a, b, JOY.s - JOY.w / 2, JOY.s + JOY.w / 2, JOY.y1, HH, 0.22);
  along(a, b, 0, 8, 0, 0.9, 0.25, M.maroonWall);
  const f = along(a, b, 0, 8, HH - 0.42, HH - 0.18, 0.26, friezeMat); f.castShadow = false;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  joyWin.position.set(a[0] + dx / 8 * JOY.s, 0, a[1] + dz / 8 * JOY.s);
  joyWin.rotation.y = Math.atan2(dx, dz);        // local -x faces into the hall, local z runs along the wall
  scene.add(joyWin);
  const red = std(0x6e1e1a, { roughness: 0.6 }), fh = JOY.y1 - JOY.y0;
  [-1, 1].forEach(function (s) { shade(mesh(boxGeo(0.34, fh + 0.2, 0.1), red, -0.04, (JOY.y0 + JOY.y1) / 2, s * (JOY.w / 2 + 0.05), joyWin)); });
  shade(mesh(boxGeo(0.34, 0.1, JOY.w + 0.3), red, -0.04, JOY.y1 + 0.05, 0, joyWin));
  shade(mesh(boxGeo(0.5, 0.06, JOY.w + 0.3), M.beam, -0.12, JOY.y0 + 0.03, 0, joyWin));
  for (let k = 1; k < 4; k++) shade(mesh(boxGeo(0.04, fh, 0.025), M.beam, 0.02, (JOY.y0 + JOY.y1) / 2, -JOY.w / 2 + k * JOY.w / 4, joyWin));
  for (let k = 1; k < 5; k++) shade(mesh(boxGeo(0.04, 0.025, JOY.w), M.beam, 0.02, JOY.y0 + k * fh / 5, 0, joyWin));
  for (let k = 0; k < 12; k++) shade(mesh(boxGeo(0.12, 0.06, 0.06), M.beam, -0.16, JOY.y1 + 0.16, -0.85 + k * 0.155, joyWin));
  shade(mesh(boxGeo(0.16, 0.06, 1.95), red, -0.16, JOY.y1 + 0.23, 0, joyWin));
})();
// what the window looks out on, and the sun that comes in through it
const joyTex = canvasTexture(384, 320, function () {});
const joyView = mesh(new THREE.PlaneGeometry(3.6, 3.0), new THREE.MeshBasicMaterial({ map: joyTex, fog: false, color: 0xc8c0b4 }), 1.4, 1.8, 0, joyWin);
joyView.rotation.y = -Math.PI / 2;
const joySun = new THREE.SpotLight(0xffe0b0, 0, 16, 0.36, 0.5, 1.2);
joySun.position.copy(joyWin.localToWorld(new THREE.Vector3(6.5, 6.2, -1.2)));
joySun.target.position.copy(joyWin.localToWorld(new THREE.Vector3(-2.6, 0, 0.3)));
joySun.castShadow = true;
joySun.shadow.mapSize.set(COARSE ? 512 : 1024, COARSE ? 512 : 1024);
joySun.shadow.camera.near = 4; joySun.shadow.camera.far = 16; joySun.shadow.bias = -0.0006;
scene.add(joySun, joySun.target);

function drawJoy(t) {
  const c = joyTex.userData.ctx, w = joyTex.userData.w, h = joyTex.userData.h;
  const sky = c.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, '#7fb2e6'); sky.addColorStop(1, '#f6e2b8');
  c.fillStyle = sky; c.fillRect(0, 0, w, h);
  const sun = c.createRadialGradient(w * 0.8, h * 0.16, 4, w * 0.8, h * 0.16, 70);
  sun.addColorStop(0, 'rgba(255,250,225,1)'); sun.addColorStop(0.25, 'rgba(255,240,200,0.7)'); sun.addColorStop(1, 'rgba(255,240,200,0)');
  c.fillStyle = sun; c.fillRect(0, 0, w, h);
  // snow peaks far away, then green hills
  c.fillStyle = '#a9b8cc'; c.beginPath(); c.moveTo(0, h * 0.56);
  [[0.08, 0.4], [0.2, 0.5], [0.34, 0.33], [0.5, 0.5], [0.62, 0.38], [0.78, 0.52], [0.9, 0.42], [1, 0.5]].forEach(function (p) { c.lineTo(w * p[0], h * p[1]); });
  c.lineTo(w, h * 0.6); c.lineTo(0, h * 0.6); c.fill();
  c.fillStyle = '#eef2f6';
  [[0.08, 0.4], [0.34, 0.33], [0.62, 0.38], [0.9, 0.42]].forEach(function (p) { c.beginPath(); c.moveTo(w * p[0], h * p[1]); c.lineTo(w * p[0] - 14, h * p[1] + 16); c.lineTo(w * p[0] + 14, h * p[1] + 16); c.fill(); });
  const grass = c.createLinearGradient(0, h * 0.55, 0, h);
  grass.addColorStop(0, '#9cc46c'); grass.addColorStop(1, '#5e9a44');
  c.fillStyle = grass; c.beginPath(); c.moveTo(0, h * 0.62);
  for (let x = 0; x <= w; x += 12) c.lineTo(x, h * 0.6 - Math.sin(x / w * 3.4) * 14);
  c.lineTo(w, h); c.lineTo(0, h); c.fill();
  for (let k = 0; k < 60; k++) { c.fillStyle = ['#f6e6a0', '#f2b8c8', '#ffffff'][k % 3]; c.fillRect((k * 61.3) % w, h * 0.68 + (k * 37) % (h * 0.3), 3, 3); }
  // a tree on the left
  c.fillStyle = '#5a4030'; c.fillRect(30, h * 0.36, 12, h * 0.3);
  c.fillStyle = '#4f8a3e'; [[36, 0.3, 40], [16, 0.4, 28], [58, 0.4, 30]].forEach(function (b) { c.beginPath(); c.arc(b[0], h * b[1], b[2], 0, Math.PI * 2); c.fill(); });
  // prayer flags strung across, stirring in the wind
  const cols = ['#2f5fb0', '#f2f2ee', '#c8382c', '#3a8a4a', '#e8b83a'];
  c.strokeStyle = 'rgba(80,60,40,0.7)'; c.lineWidth = 1;
  c.beginPath(); c.moveTo(0, 30); c.quadraticCurveTo(w / 2, 80, w, 24); c.stroke();
  for (let k = 0; k < 16; k++) {
    const u = (k + 0.5) / 16, x = u * w, y = (1 - u) * (1 - u) * 30 + 2 * (1 - u) * u * 80 + u * u * 24;
    const sway = Math.sin(t * 3 + k * 0.8) * 3;
    c.fillStyle = cols[k % 5];
    c.beginPath(); c.moveTo(x - 8, y); c.lineTo(x + 8, y); c.lineTo(x + 8 + sway, y + 20); c.lineTo(x - 8 + sway, y + 20); c.fill();
  }
  // children running and jumping, one holding a kite
  for (let k = 0; k < 4; k++) {
    const x = 110 + k * 62 + Math.sin(t * 1.2 + k * 1.7) * 26, ground = h * 0.84 + (k % 2) * 10;
    const hop = Math.abs(Math.sin(t * 4 + k * 1.3)) * 12, y = ground - hop;
    const leg = Math.sin(t * 8 + k) * 6;
    c.strokeStyle = '#3a2a22'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(x, y - 14); c.lineTo(x - 4 + leg, y); c.moveTo(x, y - 14); c.lineTo(x + 4 - leg, y); c.stroke();
    c.fillStyle = ['#c8382c', '#2f5fb0', '#e8a83a', '#7a4aa0'][k];
    c.beginPath(); c.moveTo(x - 7, y - 14); c.lineTo(x + 7, y - 14); c.lineTo(x + 4, y - 32); c.lineTo(x - 4, y - 32); c.fill();
    c.beginPath(); c.moveTo(x - 3, y - 30); c.lineTo(x - 10, y - 22 - leg * 0.6); c.moveTo(x + 3, y - 30); c.lineTo(x + 10, y - 36 + leg * 0.6); c.stroke();
    c.fillStyle = '#6a4632'; c.beginPath(); c.arc(x, y - 37, 6, 0, Math.PI * 2); c.fill();
    if (k === 2) {
      const kx = x + 50 + Math.sin(t * 0.8) * 24, ky = 110 + Math.cos(t * 1.1) * 12;
      c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(x + 10, y - 36); c.quadraticCurveTo(kx - 10, ky + 60, kx, ky + 12); c.stroke();
      c.fillStyle = '#c8382c'; c.beginPath(); c.moveTo(kx, ky - 14); c.lineTo(kx + 11, ky); c.lineTo(kx, ky + 14); c.lineTo(kx - 11, ky); c.fill();
      c.strokeStyle = '#e8b83a'; c.beginPath(); c.moveTo(kx, ky + 14); c.quadraticCurveTo(kx - 8 + Math.sin(t * 5) * 6, ky + 30, kx + 4, ky + 42); c.stroke();
    }
  }
  joyTex.needsUpdate = true;
}

// Four red pillars with painted capitals and bracket boards, carrying beams around the opening.
const PIL = 2.2;
(function pillars() {
  const red = std(0x7a1f1a, { roughness: 0.5 });
  const bracketGeo = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.95, 0.24), new THREE.Vector2(0.95, 0.24), new THREE.Vector2(0.78, 0.08), new THREE.Vector2(0.5, 0), new THREE.Vector2(-0.5, 0), new THREE.Vector2(-0.78, 0.08)]), { depth: 0.2, bevelEnabled: false });
  bracketGeo.translate(0, 0, -0.1);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) {
    const x = p[0] * PIL, z = HZ + p[1] * PIL;
    shade(mesh(boxGeo(0.5, 0.22, 0.5), M.stone, x, 0.11, z));
    shade(mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.0, 8), red, x, 2.22, z));
    [3.9, 0.45].forEach(function (y) { shade(mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.06, 8), M.gold, x, y, z)); });
    shade(mesh(boxGeo(0.4, 0.2, 0.4), friezeMat, x, 4.32, z));
    shade(mesh(bracketGeo, friezeMat, x, 4.42, z));
    shade(mesh(bracketGeo, friezeMat, x, 4.42, z)).rotation.y = Math.PI / 2;
    block(x, z, 0.2);
  });
  // beams round the opening, and a row of rafter ends above them
  [[0, -PIL, 5.0, 0.32], [0, PIL, 5.0, 0.32]].forEach(function (b) { shade(mesh(new THREE.BoxGeometry(b[2], 0.34, b[3]), friezeMat, b[0], 4.83, HZ + b[1])); });
  [[-PIL, 0], [PIL, 0]].forEach(function (b) { shade(mesh(new THREE.BoxGeometry(0.32, 0.34, 5.0), friezeMat, b[0], 4.83, HZ + b[1])); });
  const ends = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 0.14), M.beam, 4 * 26);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let n = 0;
  for (let side = 0; side < 4; side++) for (let k = 0; k < 26; k++) {
    const u = -2.4 + k * 0.192, a = side * Math.PI / 2;
    const px = Math.cos(a) * (LANT + 0.02) - Math.sin(a) * u, pz = Math.sin(a) * (LANT + 0.02) + Math.cos(a) * u;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a + Math.PI / 2);
    mm.compose(new THREE.Vector3(px, HH + 0.05, HZ + pz), q, one);
    ends.setMatrixAt(n++, mm);
  }
  ends.castShadow = true;
  scene.add(ends);
})();

// The lantern roof: a square drum of high windows above the pillars, open to the sun.
const DRUM = { y0: HH, y1: HH + 2.2, win: [-1.35, 0, 1.35], ww: 0.8, wy0: HH + 0.55, wy1: HH + 1.75 };
const drumShafts = [];
(function drum() {
  const sky = new THREE.MeshBasicMaterial({ color: 0xfff0d8, fog: false });
  for (let side = 0; side < 4; side++) {
    const a = side * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
    const P = function (u) { return [c * (LANT + 0.12) - s * u, HZ + s * (LANT + 0.12) + c * u]; };
    const A = P(-2.6), B = P(2.6);
    let last = 0;
    DRUM.win.forEach(function (u) {
      const s0 = u + 2.6 - DRUM.ww / 2, s1 = u + 2.6 + DRUM.ww / 2;
      along(A, B, last, s0, DRUM.y0, DRUM.y1, 0.24, M.beam);
      along(A, B, s0, s1, DRUM.y0, DRUM.wy0, 0.24, M.beam);
      along(A, B, s0, s1, DRUM.wy1, DRUM.y1, 0.24, M.beam);
      last = s1;
      const pane = mesh(new THREE.PlaneGeometry(DRUM.ww, DRUM.wy1 - DRUM.wy0), sky, c * (LANT + 0.5) - s * u, (DRUM.wy0 + DRUM.wy1) / 2, HZ + s * (LANT + 0.5) + c * u);
      pane.rotation.y = -a - Math.PI / 2;
      for (let k = 1; k < 3; k++) shade(mesh(boxGeo(0.03, DRUM.wy1 - DRUM.wy0, 0.03), M.beam, c * (LANT + 0.12) - s * (u - DRUM.ww / 2 + k * DRUM.ww / 3), (DRUM.wy0 + DRUM.wy1) / 2, HZ + s * (LANT + 0.12) + c * (u - DRUM.ww / 2 + k * DRUM.ww / 3)));
      if (side === 2) drumShafts.push(u);
    });
    along(A, B, last, 5.2, DRUM.y0, DRUM.y1, 0.24, M.beam);
  }
  shade(mesh(boxGeo(5.8, 0.24, 5.8), M.ceil, 0, DRUM.y1 + 0.12, HZ));
})();
// The sun through the lantern windows: a spotlight from high on the left, aimed at the incense.
const hexSun = new THREE.SpotLight(0xffdcae, 0, 30, 0.26, 0.55, 1.0);
hexSun.position.set(-5.5, 12.6, HZ + 0.6);
hexSun.target.position.set(0.4, 0, HZ - 0.4);
hexSun.castShadow = true;
hexSun.shadow.mapSize.set(COARSE ? 512 : 1024, COARSE ? 512 : 1024);
hexSun.shadow.camera.near = 6; hexSun.shadow.camera.far = 24; hexSun.shadow.bias = -0.0006;
scene.add(hexSun, hexSun.target);
const HEX_DIR = hexSun.target.position.clone().sub(hexSun.position).normalize();
(function shafts() {
  drumShafts.forEach(function (u) {
    const x = -(LANT + 0.12), z0 = HZ - u - DRUM.ww / 2, z1 = HZ - u + DRUM.ww / 2;
    const near = [[DRUM.wy0, z0], [DRUM.wy0, z1], [DRUM.wy1, z1], [DRUM.wy1, z0]];
    const pts = [], cols = [];
    near.forEach(function (p) { pts.push(x, p[0], p[1]); cols.push(0.07, 0.05, 0.03); });
    near.forEach(function (p) { pts.push(x + HEX_DIR.x * 9, p[0] + HEX_DIR.y * 9, p[1] + HEX_DIR.z * 9); cols.push(0.012, 0.008, 0.005); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
    mesh(g, shaftMat);
  });
})();
const hexFill = [pointLight(0xffe2c0, 4, 14, -4.4, 4.3, HZ), pointLight(0xffe2c0, 4, 14, 4.4, 4.3, HZ), pointLight(0xffd8b0, 3, 12, 0, 4.3, HZ + 4.6), pointLight(0xffd8b0, 3, 12, 0, 4.3, HZ - 4.6), pointLight(0xfff0d8, 3, 9, 0, 6.2, HZ)];

// A round woollen rug under the incense.
(function rug() {
  const t = canvasTexture(512, 512, function (c, w) {
    const r = w / 2;
    [[1, '#22345e'], [0.95, '#c8963e'], [0.92, '#7a1f1a'], [0.7, '#c8963e'], [0.68, '#1f4a3a'], [0.5, '#7a1f1a'], [0.3, '#c8963e'], [0.28, '#22345e']].forEach(function (b) {
      c.fillStyle = b[1]; c.beginPath(); c.arc(r, r, r * b[0], 0, Math.PI * 2); c.fill();
    });
    c.strokeStyle = '#d8b06a'; c.lineWidth = 3;
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * Math.PI * 2;
      c.beginPath(); c.arc(r + Math.cos(a) * r * 0.81, r + Math.sin(a) * r * 0.81, r * 0.06, 0, Math.PI * 2); c.stroke();
    }
  });
  const m = mesh(new THREE.CircleGeometry(1.9, 64), new THREE.MeshStandardMaterial({ map: t, normalMap: T.wool.normalMap, roughness: 1 }), 0, 0.006, HZ);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
})();

// The incense: sticks in a bronze bowl of sand on a six-sided stone plinth.
shade(mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.78, 6), M.stone, 0, 0.39, HZ));
shade(mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 6), M.stone, 0, 0.81, HZ));
shade(mesh(new THREE.LatheGeometry([[0.0, 0], [0.12, 0], [0.13, 0.03], [0.1, 0.05], [0.16, 0.08], [0.24, 0.16], [0.27, 0.24], [0.26, 0.26]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 40), M.bronze, 0, 0.84, HZ));
mesh(new THREE.CircleGeometry(0.25, 32), std(0x8a7c62, { roughness: 1 }), 0, 1.07, HZ).rotation.x = -Math.PI / 2;
const incenseTips = [];
for (let k = 0; k < 5; k++) {
  const a = k * 1.26, r = k ? 0.09 : 0;
  const st = shade(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.42, 5), std(0x6a2a1e), Math.cos(a) * r, 1.28, HZ + Math.sin(a) * r), true, false);
  st.rotation.set(Math.sin(a) * 0.12 * (r ? 1 : 0), 0, -Math.cos(a) * 0.12 * (r ? 1 : 0));
  incenseTips.push(glow(0xff7a30, 0.05, Math.cos(a) * (r + 0.025 * (r ? 1 : 0)), 1.49, HZ + Math.sin(a) * (r + 0.025 * (r ? 1 : 0)), 0));
}
block(0, HZ, 0.56);
const incenseLight = pointLight(0xffb070, 1, 6, 0, 1.6, HZ);
const emberGlow = glow(0xffa050, 0.35, 0, 1.5, HZ, 0.3);

const SMOKE = 260;
const smoke = (function () {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(SMOKE * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: softDot, color: 0xe8dcc8, size: 0.9, transparent: true, opacity: 0.32, depthWrite: false }));
  p.frustumCulled = false; // positions are animated each frame
  scene.add(p);
  const parts = [];
  for (let i = 0; i < SMOKE; i++) parts.push({ age: Math.random() * 8, life: 6 + Math.random() * 4, a: Math.random() * Math.PI * 2, sp: 0.2 + Math.random() * 0.6 });
  return { points: p, parts: parts, pos: pos, lit: 0 };
})();

// A low painted Tibetan table, turned to face the centre of the hall.
const chogtsePanel = canvasTexture(256, 128, function (c, w, h) {
  c.fillStyle = '#7a1f1a'; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#d0a24e'; c.lineWidth = 5; c.strokeRect(10, 10, w - 20, h - 20);
  c.lineWidth = 3;
  for (let k = 0; k < 3; k++) {
    const cx = w * (0.25 + k * 0.25), cy = h / 2;
    c.strokeStyle = ['#d0a24e', '#4a8a6a', '#d0a24e'][k];
    c.beginPath(); c.arc(cx, cy, 18, 0, Math.PI * 1.6); c.stroke();
    c.beginPath(); c.arc(cx + 8, cy - 2, 9, Math.PI, Math.PI * 2.6); c.stroke();
  }
});
function chogtse(deg, d, h) {
  const p = hexAt(deg, d);
  const g = new THREE.Group(); scene.add(g);
  g.position.set(p[0], 0, p[1]);
  g.rotation.y = Math.atan2(-p[0], HZ - p[1]);           // local +z faces the centre
  const red = std(0x6a1c18, { roughness: 0.45 });
  h = h || 0.5;
  shade(mesh(boxGeo(0.92, h - 0.1, 0.5), red, 0, (h - 0.1) / 2 + 0.06, 0, g));
  shade(mesh(boxGeo(1.0, 0.05, 0.56), M.beam, 0, h - 0.015, 0, g));
  const front = mesh(new THREE.PlaneGeometry(0.84, h - 0.16), new THREE.MeshStandardMaterial({ map: chogtsePanel, roughness: 0.5 }), 0, (h - 0.1) / 2 + 0.06, 0.252, g);
  front.receiveShadow = true;
  [[-0.42, -0.21], [0.42, -0.21], [-0.42, 0.21], [0.42, 0.21]].forEach(function (f) { shade(mesh(boxGeo(0.08, 0.06, 0.08), M.beam, f[0], 0.03, f[1], g)); });
  block(p[0], p[1], 0.55);
  g.userData.top = h + 0.01;
  return g;
}

// Giving: a gift wrapped in white cloth, tied with red silk.
(function giving() {
  const g = chogtse(150, 5.65);
  const y = g.userData.top;
  const wrap = TX.cloth([236, 230, 216]);
  wrap.map.repeat.set(2, 2); wrap.normalMap.repeat.set(2, 2);
  const silk = new THREE.MeshPhysicalMaterial({ color: 0xa8201c, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xff8a70), sheenRoughness: 0.3 });
  const box = new THREE.Group(); g.add(box); box.position.y = y; box.rotation.y = 0.35;
  shade(mesh(new THREE.BoxGeometry(0.34, 0.26, 0.34, 4, 4, 4), new THREE.MeshStandardMaterial({ map: wrap.map, normalMap: wrap.normalMap, roughness: 0.9 }), 0, 0.13, 0, box));
  shade(mesh(new THREE.BoxGeometry(0.352, 0.268, 0.05), silk, 0, 0.13, 0, box));
  shade(mesh(new THREE.BoxGeometry(0.05, 0.268, 0.352), silk, 0, 0.13, 0, box));
  [-1, 1].forEach(function (s) {
    const loop = shade(mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 24), silk, s * 0.05, 0.3, 0, box));
    loop.scale.set(1, 0.6, 0.45); loop.rotation.z = s * 0.5;
    const tail = shade(mesh(new THREE.BoxGeometry(0.035, 0.004, 0.14), silk, s * 0.035, 0.268, s * 0.07, box));
    tail.rotation.y = s * 0.5;
  });
  shade(mesh(new THREE.SphereGeometry(0.026, 12, 8), silk, 0, 0.28, 0, box));
})();

// Ethics: a small pine, carefully trained, in a glazed pot.
(function ethics() {
  const g = chogtse(30, 5.65);
  const y = g.userData.top;
  shade(mesh(boxGeo(0.5, 0.12, 0.32), new THREE.MeshPhysicalMaterial({ color: 0x3e5a72, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.2 }), 0, y + 0.06, 0, g));
  const soil = mesh(new THREE.PlaneGeometry(0.46, 0.28), surface(T.earth, { roughness: 1, color: 0x8a9a6a }), 0, y + 0.115, 0, g);
  soil.rotation.x = -Math.PI / 2;
  const bark = std(0x4a3426, { roughness: 0.9 });
  // trunk: short cylinders along a gently twisting line, thinning as it rises
  const pts = [[0.02, 0], [-0.04, 0.09], [0.03, 0.18], [0.09, 0.26], [0.04, 0.34], [-0.04, 0.4]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = new THREE.Vector3(pts[i][0], y + 0.11 + pts[i][1], 0), b = new THREE.Vector3(pts[i + 1][0], y + 0.11 + pts[i + 1][1], 0);
    const len = a.distanceTo(b), r0 = 0.04 - i * 0.006;
    const seg = shade(mesh(new THREE.CylinderGeometry(r0 - 0.006, r0, len + 0.01, 8), bark, (a.x + b.x) / 2, (a.y + b.y) / 2, 0, g));
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  }
  // foliage pads: flat clouds of needle sprays
  const needleTex = TX.branchCard();
  const needles = new THREE.MeshStandardMaterial({ map: needleTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.9, color: 0xc8e0b0 });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: needleTex, alphaTest: 0.42 });
  [[-0.05, 0.47, 0, 0.16], [0.17, 0.33, 0.04, 0.13], [-0.17, 0.27, -0.03, 0.12], [0.08, 0.2, -0.08, 0.1]].forEach(function (pad, i) {
    for (let k = 0; k < 14; k++) {
      const card = mesh(new THREE.PlaneGeometry(pad[3] * 1.2, pad[3] * 0.6), needles, pad[0] + Math.cos(k * 2.4) * pad[3] * 0.4, y + 0.11 + pad[1] + (k % 3) * 0.012, pad[2] + Math.sin(k * 2.4) * pad[3] * 0.35, g);
      card.rotation.set(-Math.PI / 2 + (k % 2 ? 0.35 : -0.25), 0, k * 2.4);
      card.castShadow = true; card.customDepthMaterial = depth;
    }
    if (i) {
      const from = new THREE.Vector3(0.03, y + 0.11 + pad[1] * 0.8, 0), to = new THREE.Vector3(pad[0], y + 0.11 + pad[1], pad[2]);
      const br = shade(mesh(new THREE.CylinderGeometry(0.008, 0.014, from.distanceTo(to), 6), bark, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, g));
      br.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    }
  });
})();

// Patience: a still round pool in the left corner, edged with stone and moss.
const POOL = hexAt(180, 5.5);
const poolPads = [];
const pool = new Reflector(new THREE.CircleGeometry(0.98, 48), {
  textureWidth: Math.round(window.innerWidth * renderer.getPixelRatio() * 0.5),
  textureHeight: Math.round(window.innerHeight * renderer.getPixelRatio() * 0.5),
  color: 0x6c7a76, clipBias: 0.002, multisample: COARSE ? 0 : 4
});
pool.position.set(POOL[0], 0.1, POOL[1]);
pool.rotation.x = -Math.PI / 2;
scene.add(pool);
(function poolEdge() {
  // (profile runs from the outer foot up and over to the water, so the faces look outward)
  const rim = new THREE.LatheGeometry([[1.27, 0], [1.26, 0.1], [1.2, 0.19], [1.05, 0.2], [0.99, 0.16], [0.97, 0.02]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 64);
  shade(mesh(rim, surface(T.stone, { roughness: 0.85, color: 0xb8b0a4 }), POOL[0], 0, POOL[1]));
  const moss = std(0x4a6a34, { roughness: 1 });
  for (let k = 0; k < 22; k++) {
    const a = k * 0.53 + Math.sin(k) * 0.2, r = 1.06 + Math.sin(k * 3.1) * 0.08;
    const m = shade(mesh(new THREE.IcosahedronGeometry(0.035 + (k % 4) * 0.012, 1), k % 3 ? moss : std(0x5e7a3a, { roughness: 1 }), POOL[0] + Math.cos(a) * r, 0.19, POOL[1] + Math.sin(a) * r), false, true);
    m.scale.set(1.4, 0.5, 1.1); m.rotation.y = k;
  }
  const leaf = std(0x3f6a34, { roughness: 0.6, side: THREE.DoubleSide });
  [[0.35, 0.2, 0.14], [-0.3, -0.38, 0.11], [0.1, -0.5, 0.09]].forEach(function (l, i) {
    const m = mesh(new THREE.CircleGeometry(l[2], 24, 0.3, Math.PI * 2 - 0.3), leaf, POOL[0] + l[0], 0.104, POOL[1] + l[1]);
    m.rotation.set(-Math.PI / 2, 0, i * 1.7); m.receiveShadow = true;
    m.renderOrder = 1;            // kept as its own piece, so it can be left out of the reflection
    poolPads.push(m);
  });
})();
block(POOL[0], POOL[1], 1.15);

// Concentration: a brass microscope on a table, with a handwritten tag.
(function concentration() {
  const g = chogtse(210, 5.65);
  const y = g.userData.top;
  const brass = std(0xb08a48, { metalness: 0.85, roughness: 0.28 }), enamel = std(0x161616, { metalness: 0.3, roughness: 0.25 });
  const ms = new THREE.Group(); g.add(ms); ms.position.set(-0.12, y, -0.02); ms.rotation.y = 0.5;
  shade(mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.025, 24, 1, false, 0.6, Math.PI * 2 - 1.2), enamel, 0, 0.0125, 0, ms));
  shade(mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 12), brass, 0, 0.085, -0.04, ms));
  shade(mesh(new THREE.TorusGeometry(0.1, 0.016, 8, 24, Math.PI * 0.7), enamel, 0, 0.2, 0.0, ms)).rotation.set(0, Math.PI / 2, 1.2);
  shade(mesh(boxGeo(0.11, 0.01, 0.1), enamel, 0, 0.15, 0.03, ms));
  const tube = new THREE.Group(); ms.add(tube); tube.position.set(0, 0.27, 0.05); tube.rotation.x = -0.32;
  shade(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 20), brass, 0, 0, 0, tube));
  shade(mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.04, 16), enamel, 0, 0.12, 0, tube));
  shade(mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.05, 16), brass, 0, -0.12, 0, tube));
  [-1, 1].forEach(function (s) { shade(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 16), brass, s * 0.035, -0.05, -0.02, tube)).rotation.z = Math.PI / 2; });
  // the tag, tied to the arm with a thread
  const tagTex = canvasTexture(256, 128, function (c, w, h) {
    c.fillStyle = '#efe4cc'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#b8a888'; c.beginPath(); c.arc(22, h / 2, 7, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2a2420'; c.font = 'italic 30px "Cormorant Garamond", Georgia, serif';
    c.fillText('use me', 46, 54); c.fillText('one hour a day', 46, 90);
  });
  const tag = shade(mesh(new THREE.PlaneGeometry(0.13, 0.065), new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.9, side: THREE.DoubleSide }), 0.16, y + 0.002, 0.1, g), false, true);
  tag.rotation.set(-Math.PI / 2, 0, -0.4);
  const thread = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.1, y + 0.004, 0.08), new THREE.Vector3(0.0, y + 0.05, 0.04), new THREE.Vector3(-0.08, y + 0.17, 0.02)]);
  g.add(new THREE.Line(thread, new THREE.LineBasicMaterial({ color: 0xc8b890 })));
})();

// Wisdom: a cut diamond on a velvet cushion, on a stone pedestal, in a narrow beam of light.
const WIS = hexAt(330, 5.4);
const diamond = new THREE.Group();
(function wisdom() {
  const ped = new THREE.LatheGeometry([[0, 0], [0.3, 0], [0.3, 0.08], [0.22, 0.12], [0.17, 0.2], [0.15, 0.8], [0.2, 0.86], [0.26, 0.9], [0.26, 0.96], [0, 0.96]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 32);
  shade(mesh(ped, surface(T.stone, { roughness: 0.6, color: 0xd8d0c4 }), WIS[0], 0, WIS[1]));
  const velvet = new THREE.MeshPhysicalMaterial({ color: 0x1e2c5a, roughness: 0.9, sheen: 1, sheenColor: new THREE.Color(0x6a80c8), sheenRoughness: 0.5 });
  const cush = shade(mesh(new THREE.SphereGeometry(0.17, 24, 12), velvet, WIS[0], 1.0, WIS[1]));
  cush.scale.set(1, 0.32, 1);
  const cut = new THREE.LatheGeometry([[0.0, -0.11], [0.12, 0.0], [0.122, 0.012], [0.075, 0.05], [0.0, 0.05]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 16);
  diamond.userData.mat = new THREE.MeshPhysicalMaterial({ color: 0xe8f0ff, metalness: 0.6, roughness: 0.04, envMapIntensity: 3, iridescence: 1, iridescenceIOR: 2.1, iridescenceThicknessRange: [200, 900], clearcoat: 1, flatShading: true });
  shade(mesh(cut, diamond.userData.mat, 0, 0, 0, diamond), true, false);
  diamond.position.set(WIS[0], 1.16, WIS[1]);
  diamond.scale.setScalar(0.85);
  scene.add(diamond);
  const beam = new THREE.SpotLight(0xf4f0ff, 5, 7, 0.12, 0.6, 1.0);
  beam.position.set(WIS[0] - 0.6, HH - 0.1, WIS[1] + 0.4);
  beam.target = diamond;
  scene.add(beam);
})();
block(WIS[0], WIS[1], 0.35);
const diamondGlints = [0, 1, 2, 3].map(function (i) { return glow([0xfff4e0, 0xa8c8ff, 0xffb8d8, 0xc8ffd8][i], 0.12, WIS[0], 1.18, WIS[1], 0); });
// The hall's own reflection, for the diamond and the polished bronze.
const hexCubeRT = new THREE.WebGLCubeRenderTarget(128);
const hexCube = new THREE.CubeCamera(0.1, 40, hexCubeRT);
hexCube.position.set(0, 1.6, HZ);
scene.add(hexCube);
diamond.userData.mat.envMap = hexCubeRT.texture;

[[150, 5.65, 0.5], [30, 5.65, 0.5], [210, 5.65, 0.5], [180, 5.5, 0.1], [330, 5.4, 0.9]].forEach(function (p) {
  const at = hexAt(p[0], p[1]);
  const s = new THREE.SpotLight(0xffe0b8, 9, 7, 0.42, 0.7, 1.2);
  s.position.set(at[0] * 0.85, HH - 0.2, (at[1] - HZ) * 0.85 + HZ);
  s.target.position.set(at[0], p[2], at[1]);
  scene.add(s, s.target);
});

// The red door to the crystal hall: two lacquered leaves, like the blue one.
doubleDoor(-31.93, 0x8a2420, 0x2a0806, 'R');
region(rect(-0.9, 0.9, -32.6, -31.4), 'R');

// ---------------------------------------------------------------------------
// 6. Crystal hall (Diamond Way, outline only)
// A round hall like the inside of a crystal at first light: slender white columns,
// frosted rock-crystal walls, a faceted dome, and a quartz cluster at the centre
// that throws small rainbows across the floor. Deliberately without figures,
// implements or script: a book kept closed, four steady lamps, two archways.
// ---------------------------------------------------------------------------
const CZ = -42, CR = 7, CH = 5.0;
const COLS = 16, COL_R = 6.75, CHORD = COL_R * Math.cos(Math.PI / COLS);
function colAt(k) { const a = (k + 0.5) / COLS * Math.PI * 2; return [Math.cos(a) * COL_R, CZ + Math.sin(a) * COL_R]; }
const circ = [];
for (let k = 0; k < COLS; k++) circ.push(colAt(k).map(function (v, i) { return i ? CZ + (v - CZ) * 0.94 : v * 0.94; }));
region(circ);
region(rect(-0.9, 0.9, -36.0, -32.5));
wall([-1.15, -32.0], [-1.15, -35.4], { h: 3.4 });
wall([1.15, -32.0], [1.15, -35.4], { h: 3.4 });
slab(rect(-1.15, 1.15, -35.4, -31.9), 0.001, M.floor);
slab(rect(-1.15, 1.15, -35.4, -31.9), 3.4, M.ceil);

// Floor: polished pale stone with a few inlaid rings rippling out from the centre.
const crystalCubeRT = new THREE.WebGLCubeRenderTarget(256);
const crystalCube = new THREE.CubeCamera(0.1, 40, crystalCubeRT);
crystalCube.position.set(0, 1.4, CZ);
scene.add(crystalCube);
const ringFloorTex = canvasTexture(1024, 1024, function (c, w) {
  const r = w / 2;
  const g = c.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, '#e9e7e2'); g.addColorStop(1, '#dcdad6');
  c.fillStyle = g; c.fillRect(0, 0, w, w);
  for (let k = 0; k < 900; k++) {                       // faint veins in the stone
    c.strokeStyle = 'rgba(160,165,175,' + (0.02 + Math.random() * 0.05) + ')'; c.lineWidth = 0.6 + Math.random();
    const x = Math.random() * w, y = Math.random() * w, a = Math.random() * 6.28, l = 20 + Math.random() * 80;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a + 0.5) * l * 0.5, y + Math.sin(a + 0.5) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
  [0.2, 0.36, 0.56, 0.8].forEach(function (k, i) {
    c.strokeStyle = i % 2 ? 'rgba(170,184,206,0.55)' : 'rgba(196,176,128,0.55)'; c.lineWidth = i % 2 ? 3 : 2;
    c.beginPath(); c.arc(r, r, r * k, 0, Math.PI * 2); c.stroke();
  });
});
const crystalFloor = new THREE.MeshStandardMaterial({ map: ringFloorTex, color: 0xc4c2be, roughness: 0.18, metalness: 0, envMap: crystalCubeRT.texture, envMapIntensity: 0.6 });
const cf = mesh(new THREE.CircleGeometry(CR, 64), crystalFloor, 0, 0.002, CZ);
cf.rotation.x = -Math.PI / 2; cf.receiveShadow = true;

// Walls: a low pale stone plinth, then tall frosted crystal panels between the columns.
const whiteStone = surface(T.plaster, { color: 0xfffcf6, roughness: 0.5, emissive: 0x2a2c30, emissiveIntensity: 0.6 });
const frostTex = canvasTexture(128, 512, function (c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#f6f8fc'); g.addColorStop(1, '#dde5f0');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let k = 0; k < 70; k++) {                         // long crystalline streaks
    c.strokeStyle = 'rgba(255,255,255,' + (0.15 + Math.random() * 0.4) + ')'; c.lineWidth = 0.5 + Math.random() * 2.5;
    const x = Math.random() * w;
    c.beginPath(); c.moveTo(x, Math.random() * h * 0.3); c.lineTo(x + (Math.random() - 0.5) * 20, h * (0.6 + Math.random() * 0.4)); c.stroke();
  }
  for (let k = 0; k < 30; k++) { c.fillStyle = 'rgba(170,190,220,' + Math.random() * 0.15 + ')'; c.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 20 + Math.random() * 80); }
});
const frost = new THREE.MeshStandardMaterial({ map: frostTex, color: 0xffffff, emissive: 0xbcd0ea, emissiveIntensity: 0.55, emissiveMap: frostTex, roughness: 0.5, metalness: 0 });
const lightDoorMat = new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xffd9a0, emissiveIntensity: 1.1, roughness: 0.6, transparent: true });
(function hall() {
  for (let k = 0; k < COLS; k++) {
    const a = colAt(k), b = colAt((k + 1) % COLS), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = ((k + 1) / COLS) * Math.PI * 2;
    const isEntry = Math.abs(Math.sin(mid) - 1) < 0.02, isExit = Math.abs(Math.sin(mid) + 1) < 0.02;
    const door = isEntry || isExit;
    const dw = isEntry ? 2.0 : 1.6, dh = isEntry ? 2.8 : 2.6, c = L / 2;
    if (!door) { along(a, b, 0, L, 0, 0.45, 0.32, whiteStone); along(a, b, 0.1, L - 0.1, 0.45, CH, 0.08, frost).castShadow = false; continue; }
    along(a, b, 0, c - dw / 2, 0, 0.45, 0.32, whiteStone); along(a, b, c + dw / 2, L, 0, 0.45, 0.32, whiteStone);
    along(a, b, 0.1, c - dw / 2 - 0.12, 0.45, CH, 0.08, frost); along(a, b, c + dw / 2 + 0.12, L - 0.1, 0.45, CH, 0.08, frost);
    along(a, b, c - dw / 2 - 0.12, c + dw / 2 + 0.12, dh + 0.2, CH, 0.08, frost);
    // a white stone frame round the doorway
    along(a, b, c - dw / 2 - 0.12, c - dw / 2, 0, dh + 0.2, 0.3, whiteStone);
    along(a, b, c + dw / 2, c + dw / 2 + 0.12, 0, dh + 0.2, 0.3, whiteStone);
    along(a, b, c - dw / 2, c + dw / 2, dh, dh + 0.2, 0.3, whiteStone);
    if (isExit) {
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const p = mesh(new THREE.BoxGeometry(0.1, dh, dw), lightDoorMat, a[0] + dx / L * c, dh / 2, a[1] + dz / L * c);
      p.rotation.y = Math.atan2(dx, dz);
      doors.X = { mesh: p, h: dh, t: 0, opening: false, fade: true };
    }
  }
  // slender columns with turned bases and capitals, and a ring beam above them
  const prof = [[0, 0], [0.26, 0], [0.26, 0.08], [0.2, 0.14], [0.16, 0.2], [0.14, 0.3], [0.13, CH - 0.45], [0.16, CH - 0.35], [0.22, CH - 0.25], [0.26, CH - 0.2], [0.26, CH], [0, CH]];
  const colGeo = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 24);
  for (let k = 0; k < COLS; k++) { const p = colAt(k); shade(mesh(colGeo, whiteStone, p[0], 0, p[1])); block(p[0], p[1], 0.2); }
  const beam = shade(mesh(new THREE.TorusGeometry(COL_R, 0.2, 8, 96), whiteStone, 0, CH + 0.05, CZ));
  beam.rotation.x = Math.PI / 2;
})();
// The dome: faceted panes of frosted glass between white ribs, brightest at the crown.
const domeMat = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, emissive: 0xc8d8f0, emissiveIntensity: 0.75, roughness: 0.4, side: THREE.DoubleSide, flatShading: true });
const dome = mesh(new THREE.SphereGeometry(COL_R + 0.2, COLS, 6, 0, Math.PI * 2, 0, Math.PI / 2), domeMat, 0, CH + 0.1, CZ);
dome.scale.y = 0.5;
dome.rotation.y = Math.PI / COLS;
for (let k = 0; k < COLS; k++) {
  const a = (k + 0.5) / COLS * Math.PI * 2;
  const pts = [];
  for (let i = 0; i <= 12; i++) { const th = i / 12 * Math.PI / 2; pts.push(new THREE.Vector3(Math.cos(a) * Math.cos(th) * (COL_R + 0.12), CH + 0.1 + Math.sin(th) * (COL_R + 0.12) * 0.5, CZ + Math.sin(a) * Math.cos(th) * (COL_R + 0.12))); }
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.05, 6), whiteStone);
}
glow(0xeaf2ff, 6, 0, CH + 3.2, CZ, 0.35);

// Light: a cool clear light from the crown of the dome, and soft fill all round.
const crownLight = new THREE.SpotLight(0xeef4ff, 0, 16, 0.85, 0.7, 1.0);
crownLight.position.set(0.6, CH + 2.8, CZ + 0.6);
crownLight.target.position.set(0, 0.8, CZ + 0.4);
crownLight.castShadow = true;
crownLight.shadow.mapSize.set(COARSE ? 512 : 1024, COARSE ? 512 : 1024);
crownLight.shadow.camera.near = 1; crownLight.shadow.camera.far = 12; crownLight.shadow.bias = -0.0006;
scene.add(crownLight, crownLight.target);
const crystalFill = [0, 1, 2, 3].map(function (i) { const a = i * Math.PI / 2 + Math.PI / 4; return pointLight(0xe4ecff, 3.2, 10, Math.cos(a) * 4, 3.6, CZ + Math.sin(a) * 4); });

// The quartz cluster, on a low round dais behind the teacher's seat.
const QZ = CZ - 1.6;
shade(mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.22, 48), whiteStone, 0, 0.11, QZ));
const quartzMat = new THREE.MeshPhysicalMaterial({ color: 0xf2f6ff, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.62, envMap: crystalCubeRT.texture, envMapIntensity: 2.4, clearcoat: 1, flatShading: true, side: THREE.DoubleSide, depthWrite: false });
const quartz = new THREE.Group();
quartz.position.set(0, 0.22, QZ);
scene.add(quartz);
(function cluster() {
  const rock = shade(mesh(new THREE.DodecahedronGeometry(0.42, 1), std(0x8a8c90, { roughness: 0.9, flatShading: true }), 0, 0.05, 0, quartz));
  rock.scale.set(1.3, 0.45, 1.1);
  let s = 3; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 17; i++) {
    const big = i === 0, len = big ? 1.5 : 0.35 + r() * 0.8, rad = big ? 0.15 : 0.04 + r() * 0.07;
    const g = new THREE.Group(); quartz.add(g);
    const a = r() * Math.PI * 2, tilt = big ? 0.06 : 0.25 + r() * 0.6;
    g.position.set(Math.cos(a) * (big ? 0 : 0.1 + r() * 0.3), 0.12, Math.sin(a) * (big ? 0 : 0.1 + r() * 0.25));
    g.rotation.set(Math.sin(a) * tilt, r() * 3, -Math.cos(a) * tilt);
    const prism = mesh(new THREE.CylinderGeometry(rad, rad * 1.04, len, 6), quartzMat, 0, len / 2, 0, g);
    const tip = mesh(new THREE.ConeGeometry(rad, rad * 2.2, 6), quartzMat, 0, len + rad * 1.1, 0, g);
    prism.castShadow = tip.castShadow = true;
  }
})();
block(0, QZ, 0.75);
const quartzGlow = glow(0xdfeaff, 2.4, 0, 1.4, QZ, 0.22);

// A face for the guide and the teacher: closed eyes, a gentle mouth, ears and a nose.
function makeHead(parent, x, y, z) {
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xb88c68, roughness: 0.5, sheen: 0.35, sheenColor: new THREE.Color(0xffc8a8) });
  const dark = new THREE.MeshBasicMaterial({ color: 0x3a241a });
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  shade(mesh(new THREE.SphereGeometry(0.105, 32, 24), skin, 0, 0, 0, g)).scale.set(0.92, 1.08, 1);
  shade(mesh(new THREE.SphereGeometry(0.07, 24, 16), skin, 0, -0.058, 0.028, g)).scale.set(1.05, 0.85, 1);
  mesh(new THREE.SphereGeometry(0.018, 12, 10), skin, 0, -0.014, 0.1, g).scale.set(0.8, 1.35, 1.1);
  [-1, 1].forEach(function (s) {
    mesh(new THREE.SphereGeometry(0.026, 12, 10), skin, s * 0.097, -0.008, 0.0, g).scale.set(0.42, 1, 0.75);
    const eye = mesh(new THREE.TorusGeometry(0.016, 0.0028, 4, 12, Math.PI), dark, s * 0.034, 0.012, 0.094, g);
    eye.rotation.set(0, s * 0.25, Math.PI);
  });
  const lips = mesh(new THREE.TorusGeometry(0.018, 0.0032, 4, 12, Math.PI), new THREE.MeshBasicMaterial({ color: 0x8a4a3a }), 0, -0.05, 0.09, g);
  lips.rotation.z = Math.PI;
  return g;
}

// The teacher's seat: a low throne of white stone and red lacquer with a brocade cushion,
// turned to face you as you come in. The guide who has walked with you takes it.
const THRONE = { x: 0, z: CZ + 0.4, y: 0.78 };
(function throne() {
  const red = std(0x7a1f1a, { roughness: 0.45 });
  shade(mesh(boxGeo(1.36, 0.24, 1.2), whiteStone, 0, 0.12, THRONE.z));
  shade(mesh(boxGeo(1.2, 0.42, 1.06), red, 0, 0.45, THRONE.z));
  const front = mesh(new THREE.PlaneGeometry(1.08, 0.32), new THREE.MeshStandardMaterial({ map: chogtsePanel, roughness: 0.5 }), 0, 0.45, THRONE.z + 0.535);
  front.receiveShadow = true;
  shade(mesh(boxGeo(1.28, 0.05, 1.14), M.gold, 0, 0.68, THRONE.z));
  const brocade = TX.cloth([196, 140, 52], function (u, v) { const d = Math.abs(u - 0.5) + Math.abs(v - 0.5); return d < 0.12 ? [140, 40, 34] : Math.abs(d - 0.3) < 0.03 ? [40, 70, 120] : null; });
  const cushion = new THREE.MeshPhysicalMaterial({ map: brocade.map, normalMap: brocade.normalMap, roughness: 0.6, sheen: 0.8, sheenColor: new THREE.Color(0xffe0a0) });
  shade(mesh(new THREE.BoxGeometry(1.02, 0.1, 0.92, 6, 2, 6), cushion, 0, 0.74, THRONE.z));
  shade(mesh(boxGeo(1.2, 0.7, 0.1), red, 0, 1.05, THRONE.z - 0.55));
  shade(mesh(boxGeo(1.26, 0.06, 0.14), M.gold, 0, 1.42, THRONE.z - 0.55));
  shade(mesh(new THREE.BoxGeometry(1.0, 0.5, 0.04), cushion, 0, 1.02, THRONE.z - 0.49));
})();
block(0, THRONE.z, 0.8);
// the teacher, seated cross-legged, hands resting in the lap
const teacher = new THREE.Group();
teacher.position.set(0, THRONE.y, THRONE.z - 0.05);
scene.add(teacher);
teacher.visible = false;
(function seated() {
  const wool = new THREE.MeshPhysicalMaterial({ map: T.wool.map, normalMap: T.wool.normalMap, roughness: 0.9, sheen: 0.7, sheenColor: new THREE.Color(0xc0604a), side: THREE.DoubleSide });
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xc8862a, roughness: 0.8, sheen: 0.6, sheenColor: new THREE.Color(0xffd080) });
  const lap = shade(mesh(new THREE.SphereGeometry(0.42, 32, 16), wool, 0, 0.1, 0.06, teacher)); lap.scale.set(1, 0.32, 0.82);
  const prof = [[0.0, 0.12], [0.24, 0.12], [0.25, 0.3], [0.22, 0.5], [0.23, 0.6], [0.18, 0.66], [0.08, 0.7], [0.0, 0.7]];
  const torso = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 40);
  const tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) { const x = tp.getX(i), y = tp.getY(i), zz = tp.getZ(i), a = Math.atan2(zz, x), r = Math.hypot(x, zz); const k = (1 + 0.04 * Math.sin(a * 9 + y * 4)) * (zz < 0 ? 0.92 : 1); tp.setX(i, Math.cos(a) * r * k); tp.setZ(i, Math.sin(a) * r * k * 0.82); }
  torso.computeVertexNormals();
  shade(mesh(torso, wool, 0, 0, 0, teacher));
  // a gold shirt showing at the chest, and the robe's shawl over the left shoulder
  const vest = shade(mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.22, 24, 1, true, -0.7, 1.4), gold, 0, 0.5, 0.005, teacher)); vest.scale.z = 0.86;
  const shawl = shade(mesh(new THREE.CylinderGeometry(0.255, 0.262, 0.16, 32, 1, true), wool, 0, 0.48, 0, teacher)); shawl.rotation.z = -0.6; shawl.scale.z = 0.86;
  function limb(a, b, r, mat) {
    const A = new THREE.Vector3().fromArray(a), B = new THREE.Vector3().fromArray(b);
    const m = shade(mesh(new THREE.CapsuleGeometry(r, A.distanceTo(B), 6, 14), mat, (A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2, teacher));
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  }
  [-1, 1].forEach(function (s) {
    limb([s * 0.21, 0.6, 0.0], [s * 0.26, 0.34, 0.06], 0.062, wool);
    limb([s * 0.26, 0.34, 0.06], [s * 0.07, 0.24, 0.17], 0.055, wool);
  });
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xb88c68, roughness: 0.5, sheen: 0.35, sheenColor: new THREE.Color(0xffc8a8) });
  // hands in the gesture of meditation: right resting in left, thumbs just touching
  [[0, 0.215, 0.17], [0, 0.235, 0.175]].forEach(function (p, i) { const h = shade(mesh(new THREE.CapsuleGeometry(0.035, 0.1, 6, 12), skin, p[0], p[1], p[2], teacher)); h.rotation.z = Math.PI / 2; h.scale.set(1, 1, 0.55); });
  [-1, 1].forEach(function (s) { const th = shade(mesh(new THREE.CapsuleGeometry(0.011, 0.04, 4, 8), skin, s * 0.018, 0.262, 0.19, teacher)); th.rotation.z = s * 1.0; });
  shade(mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.08, 14), skin, 0, 0.74, 0.0, teacher));
  makeHead(teacher, 0, 0.86, 0.01);
})();
const teacherLight = new THREE.SpotLight(0xfff4e6, 0, 6, 0.4, 0.8, 1.2);
teacherLight.position.set(0.2, CH, THRONE.z + 1.2);
teacherLight.target = teacher;
scene.add(teacherLight);

// Cushions in a half-ring before the seat, for the others who receive it with you.
(function students() {
  const wool = new THREE.MeshPhysicalMaterial({ color: 0x7a2420, roughness: 0.9, sheen: 0.6, sheenColor: new THREE.Color(0xd07060) });
  [0, 30, 60, 120, 150, 180].forEach(function (deg) {
    const a = deg * Math.PI / 180, x = Math.cos(a) * 1.75, z = THRONE.z + Math.sin(a) * 1.75;
    shade(mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.12, 28), wool, x, 0.08, z));
    shade(mesh(new THREE.SphereGeometry(0.28, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), wool, x, 0.14, z)).scale.y = 0.25;
    block(x, z, 0.28);
  });
})();

// Four small lights, one after another, travel from the teacher to you and settle there.
const seeds = { t: -1, done: false, items: [] };
for (let k = 0; k < 4; k++) {
  const core = mesh(new THREE.SphereGeometry(0.022, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff8e8, fog: false }), 0, -10, 0);
  const halo = glow(0xffe8c0, 0.32, 0, -10, 0, 0);
  core.userData.noCull = halo.userData.noCull = true;   // they fly about, so room culling must leave them alone
  seeds.items.push({ core: core, halo: halo });
}
const seedFrom = new THREE.Vector3(), seedTo = new THREE.Vector3(), seedAt = new THREE.Vector3();
function updateSeeds(dt) {
  const s = byId.palace;
  if (!teacher.visible) { seeds.t = -1; seeds.done = false; seeds.items.forEach(function (it) { it.core.visible = false; it.halo.visible = false; }); return; }
  if (seeds.t < 0 && !seeds.done && s.fade > 0.75) seeds.t = 0;
  if (seeds.t < 0) return;
  seeds.t += dt;
  seedFrom.set(teacher.position.x, teacher.position.y + 0.5, teacher.position.z + 0.1);
  seedTo.set(Math.sin(-view.yaw) * 0.55 + view.px, 1.3, -Math.cos(view.yaw) * 0.55 + view.pz);
  seeds.items.forEach(function (it, k) {
    const u = (seeds.t - k * 1.9) / 2.2;
    const on = u > 0 && u < 1.25;
    it.core.visible = it.halo.visible = on;
    if (!on) return;
    const e = Math.min(1, u);
    seedAt.lerpVectors(seedFrom, seedTo, ease(e));
    seedAt.y += Math.sin(Math.PI * e) * 0.35;
    const fadeOut = u > 1 ? 1 - (u - 1) / 0.25 : 1;
    it.core.position.copy(seedAt); it.halo.position.copy(seedAt);
    it.core.scale.setScalar(fadeOut * (u > 1 ? 1 + (u - 1) * 3 : 1));
    it.halo.material.opacity = 0.85 * fadeOut * Math.min(1, u * 4);
  });
  if (seeds.t > 3 * 1.9 + 2.8) { seeds.t = -1; seeds.done = true; }
}

// Rainbows thrown by the crystal: short soft spectra lying on the floor, slowly drifting.
const rainbowTex = canvasTexture(256, 64, function (c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, h);
  ['rgba(255,60,60,0)', 'rgba(255,90,70,0.9)', 'rgba(255,190,60,0.9)', 'rgba(250,250,90,0.9)', 'rgba(90,230,120,0.9)', 'rgba(80,150,255,0.9)', 'rgba(150,90,240,0.9)', 'rgba(150,90,240,0)'].forEach(function (s, i, arr) { g.addColorStop(i / (arr.length - 1), s); });
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'destination-in';
  const f = c.createLinearGradient(0, 0, w, 0);
  f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(0.3, 'rgba(0,0,0,1)'); f.addColorStop(0.7, 'rgba(0,0,0,1)'); f.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = f; c.fillRect(0, 0, w, h);
});
const rainbows = [];
for (let i = 0; i < 16; i++) {
  const m = mesh(new THREE.PlaneGeometry(0.5, 0.11), new THREE.MeshBasicMaterial({ map: rainbowTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), 0, 0.01, CZ);
  m.rotation.x = -Math.PI / 2;
  rainbows.push({ m: m, a: i * 2.4, r: 1.5 + (i * 0.37) % 4, s: 0.9 + (i % 5) * 0.25, sp: (i % 2 ? 1 : -1) * (0.012 + (i % 4) * 0.004) });
}

// The book of commitments: long loose pages between boards, wrapped in saffron silk,
// tied and closed, on a pale wooden reading table.
const BOOK = [-4.1, -40.9];
(function book() {
  const g = new THREE.Group(); scene.add(g);
  g.position.set(BOOK[0], 0, BOOK[1]);
  g.rotation.y = Math.atan2(-2.6 - BOOK[0], -40.0 - BOOK[1]);
  const ash = std(0xd8c8a8, { roughness: 0.55 });
  shade(mesh(boxGeo(0.9, 0.05, 0.5), ash, 0, 0.78, 0, g));
  shade(mesh(boxGeo(0.84, 0.12, 0.44), ash, 0, 0.7, 0, g));
  [[-0.38, -0.18], [0.38, -0.18], [-0.38, 0.18], [0.38, 0.18]].forEach(function (p) { shade(mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.66, 10), ash, p[0], 0.33, p[1], g)); });
  const silkMap = TX.cloth([214, 150, 44]);
  silkMap.map.repeat.set(2, 1); silkMap.normalMap.repeat.set(2, 1);
  const silk = new THREE.MeshPhysicalMaterial({ map: silkMap.map, normalMap: silkMap.normalMap, roughness: 0.4, sheen: 1, sheenColor: new THREE.Color(0xffd890), sheenRoughness: 0.35 });
  const wrapGeo = new THREE.BoxGeometry(0.6, 0.13, 0.2, 12, 3, 4);
  const wp = wrapGeo.attributes.position;
  for (let i = 0; i < wp.count; i++) { const x = wp.getX(i), y = wp.getY(i); wp.setY(i, y * (1 - 0.15 * Math.pow(Math.abs(x) / 0.3, 4)) + Math.sin(x * 40) * 0.003); }
  wrapGeo.computeVertexNormals();
  shade(mesh(wrapGeo, silk, 0, 0.875, 0, g));
  // the cord tied round it, and a small brocade flap at one end
  const cord = std(0x7a2a1e, { roughness: 0.7 });
  [-0.12, 0.12].forEach(function (x) { shade(mesh(new THREE.TorusGeometry(0.1, 0.006, 6, 24), cord, x, 0.875, 0, g)).scale.set(1, 0.72, 1.05); });
  g.children[g.children.length - 1].rotation.y = Math.PI / 2;
  g.children[g.children.length - 2].rotation.y = Math.PI / 2;
  const flap = mesh(new THREE.PlaneGeometry(0.08, 0.1), std(0x2a4a8a, { roughness: 0.5, side: THREE.DoubleSide }), 0.31, 0.88, 0.0, g);
  flap.rotation.y = Math.PI / 2;
})();
block(BOOK[0], BOOK[1], 0.5);

// Four lamps, each in its own arched niche in a white stone altar against the right wall.
const LAMPS = { x: 5.9, z: CZ };
const lampFlames = [];
(function lamps() {
  const g = new THREE.Group(); scene.add(g);
  g.position.set(LAMPS.x, 0, LAMPS.z);
  g.rotation.y = -Math.PI / 2;                          // local +z faces into the hall
  shade(mesh(boxGeo(2.4, 0.5, 0.6), whiteStone, 0, 0.25, 0, g));
  shade(mesh(boxGeo(2.4, 0.9, 0.12), whiteStone, 0, 0.95, -0.24, g));
  shade(mesh(boxGeo(2.5, 0.12, 0.64), whiteStone, 0, 1.46, -0.02, g));
  for (let i = 0; i <= 4; i++) shade(mesh(boxGeo(0.1, 0.9, 0.5), whiteStone, -1.15 + i * 0.575, 0.95, -0.03, g));
  for (let i = 0; i < 4; i++) {
    const x = -0.8625 + i * 0.575;
    const arch = shade(mesh(new THREE.TorusGeometry(0.235, 0.05, 6, 20, Math.PI), whiteStone, x, 1.17, 0.2, g));
    arch.scale.z = 2.0;
    shade(mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.06, 18), M.gold, x, 0.53, 0.0, g), true, false);
    const flame = mesh(new THREE.SphereGeometry(0.018, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0c8 }), x, 0.6, 0.0, g);
    flame.scale.set(0.7, 1.8, 0.7);
    lampFlames.push(flame);
    const wp = new THREE.Vector3(x, 0.62, 0.0); g.updateMatrixWorld(); g.localToWorld(wp);
    glow(0xffc070, 0.14, wp.x, wp.y, wp.z, 0.95);
    glow(0xff9a40, 0.55, wp.x, wp.y, wp.z, 0.14);
  }
  pointLight(0xffc888, 1.4, 4, LAMPS.x - 0.7, 0.9, LAMPS.z);
})();
block(LAMPS.x, LAMPS.z - 0.7, 0.45); block(LAMPS.x, LAMPS.z + 0.7, 0.45);

// Two archways before the door: the first of clear crystal, the second almost only light.
const ARCH = [-45.5, -47.3];
const archGlass = new THREE.MeshPhysicalMaterial({ color: 0xf2f7ff, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.35, envMap: crystalCubeRT.texture, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false });
const archLight = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0.7, fog: false });
ARCH.forEach(function (z, i) {
  const mat = i ? archLight : archGlass, w = 0.85, r = 0.16;
  [-1, 1].forEach(function (s) {
    shade(mesh(new THREE.BoxGeometry(r, 2.0, r), mat, s * w, 1.0, z), !i, false);
    block(s * w, z, 0.12);
  });
  shade(mesh(new THREE.TorusGeometry(w, r / 2, 10, 32, Math.PI), mat, 0, 2.0, z), !i, false);
  if (i) {
    glow(0xffd8a0, 2.0, 0, 1.6, z, 0.16);
    pointLight(0xffd8a8, 2.2, 5, 0, 1.6, z - 0.2);
  }
});
region(rect(-0.75, 0.75, -49.6, -47.9), 'X');

// ---------------------------------------------------------------------------
// 7. Courtyard: open sky, warm stone, the sound of water
// A monastery courtyard in late-morning sun: a cloister of red pillars on all four
// sides under a whitewashed upper storey with a maroon parapet, flowering trees in
// stone planters, prayer flags strung across, and a fountain at the centre.
// ---------------------------------------------------------------------------
const FZ = -62;
const CY = { x: 7.6, z0: -54.7, z1: -69.8, outer: 10.2, oz0: -52.4, oz1: -72.2, gh: 3.4, top: 6.6 };
region(rect(-0.75, 0.75, -52.6, -49.2));
wall([-0.85, -48.65], [-0.85, -52.5], { h: 3, mat: M.wall });
wall([0.85, -48.65], [0.85, -52.5], { h: 3, mat: M.wall });
slab(rect(-0.85, 0.85, -52.5, -48.65), 3.0, M.ceil);
const court = rect(-10, 10, -72, -52.5);
region(court);

// Paving: warm sandstone flags, and a slightly raised walk under the cloister.
const sandstone = surface(T.stone, { color: 0xf2d6b2, roughness: 0.9 });
slab(rect(-CY.outer, CY.outer, CY.oz1, CY.oz0), 0.001, sandstone);
[[0, CY.z0 + 1.1, 2 * CY.outer, 2.2], [0, CY.z1 - 1.2, 2 * CY.outer, 2.4], [-CY.x - 1.3, FZ - 0.25, 2.6, 15.1], [CY.x + 1.3, FZ - 0.25, 2.6, 15.1]].forEach(function (b) {
  shade(mesh(boxGeo(b[2], 0.12, b[3]), sandstone, b[0], 0.06, b[1]), false, true);
});

// Outer walls: whitewashed, two storeys high, with a maroon band and a parapet on top.
(function outerWalls() {
  const o = CY.outer;
  const W = [[[-o, CY.oz0], [-0.85, CY.oz0]], [[0.85, CY.oz0], [o, CY.oz0]], [[-o, CY.oz0], [-o, CY.oz1]], [[o, CY.oz0], [o, CY.oz1]], [[-o, CY.oz1], [o, CY.oz1]]];
  W.forEach(function (w) {
    along(w[0], w[1], 0, Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]), 0, CY.top, 0.3);
    along(w[0], w[1], 0, Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]), 0, 0.9, 0.34, M.maroonWall);
    along(w[0], w[1], 0, Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]), CY.top - 0.75, CY.top, 0.4, M.maroon);
    along(w[0], w[1], 0, Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]), CY.top, CY.top + 0.12, 0.5, M.beam);
  });
  along([-0.85, CY.oz0], [0.85, CY.oz0], 0, 1.7, 3.0, CY.top, 0.3);
  along([-0.85, CY.oz0], [0.85, CY.oz0], 0, 1.7, CY.top - 0.75, CY.top, 0.4, M.maroon);
  // upper-storey windows: black trapezoid surrounds round small red-framed windows
  const trap = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.62, 0), new THREE.Vector2(0.62, 0), new THREE.Vector2(0.48, 1.15), new THREE.Vector2(-0.48, 1.15)]));
  const black = std(0x15110f, { roughness: 0.95 }), red = std(0x7a1f1a, { roughness: 0.55 }), dark = std(0x2a2420, { roughness: 0.4, metalness: 0.2 });
  function upperWindow(x, z, ry) {
    const g = new THREE.Group(); g.position.set(x, 4.15, z); g.rotation.y = ry; scene.add(g);
    mesh(trap, black, 0, 0, 0.005, g);
    shade(mesh(boxGeo(0.66, 0.8, 0.06), red, 0, 0.55, 0.03, g));
    mesh(new THREE.PlaneGeometry(0.52, 0.66), dark, 0, 0.55, 0.065, g);
    for (let k = 1; k < 3; k++) mesh(boxGeo(0.02, 0.66, 0.02), red, -0.26 + k * 0.173, 0.55, 0.075, g);
    shade(mesh(boxGeo(0.95, 0.06, 0.16), M.beam, 0, 1.2, 0.08, g));
  }
  const ins = CY.outer - 0.16;
  [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].forEach(function (x) { upperWindow(x, CY.oz1 + 0.16, 0); if (Math.abs(x) > 2) upperWindow(x, CY.oz0 - 0.16, Math.PI); });
  [-55.6, -59.2, -62.8, -66.4, -70].forEach(function (z) { upperWindow(-ins, z, Math.PI / 2); upperWindow(ins, z, -Math.PI / 2); });
  // gilded finials at the four corners of the roof
  [[-o, CY.oz0], [o, CY.oz0], [-o, CY.oz1], [o, CY.oz1]].forEach(function (p) {
    const f = new THREE.LatheGeometry([[0, 0], [0.22, 0], [0.24, 0.1], [0.18, 0.18], [0.2, 0.55], [0.26, 0.62], [0.12, 0.72], [0.05, 0.95], [0, 1.0]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 16);
    shade(mesh(f, M.gold, p[0] - Math.sign(p[0]) * 0.25, CY.top + 0.12, p[1] - Math.sign(p[1] - FZ) * 0.25));
  });
})();

// The cloister: red pillars with painted capitals, a painted beam, a gallery roof and a low parapet.
(function cloister() {
  const red = std(0x7a1f1a, { roughness: 0.5 });
  const bracket = new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.6, 0.18), new THREE.Vector2(0.6, 0.18), new THREE.Vector2(0.48, 0.06), new THREE.Vector2(0.3, 0), new THREE.Vector2(-0.3, 0), new THREE.Vector2(-0.48, 0.06)]), { depth: 0.16, bevelEnabled: false });
  bracket.translate(0, 0, -0.08);
  const pts = [];
  [-7.6, -5.07, -2.53, 2.53, 5.07, 7.6].forEach(function (x) { pts.push([x, CY.z0, 0]); pts.push([x, CY.z1, 0]); });
  [-57.2, -59.7, -62.25, -64.8, -67.3].forEach(function (z) { pts.push([-CY.x, z, Math.PI / 2]); pts.push([CY.x, z, Math.PI / 2]); });
  pts.forEach(function (p) {
    shade(mesh(boxGeo(0.42, 0.2, 0.42), sandstone, p[0], 0.1, p[1]));
    shade(mesh(new THREE.CylinderGeometry(0.13, 0.15, 2.84, 8), red, p[0], 1.62, p[1]));
    shade(mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 8), M.gold, p[0], 2.9, p[1]));
    shade(mesh(boxGeo(0.32, 0.14, 0.32), friezeMat, p[0], 3.1, p[1]));
    const b = shade(mesh(bracket, friezeMat, p[0], 3.17, p[1])); b.rotation.y = p[2];
    block(p[0], p[1], 0.18);
  });
  // beams along the four inner edges
  shade(mesh(new THREE.BoxGeometry(2 * CY.x + 0.3, 0.26, 0.26), friezeMat, 0, CY.gh - 0.1, CY.z0));
  shade(mesh(new THREE.BoxGeometry(2 * CY.x + 0.3, 0.26, 0.26), friezeMat, 0, CY.gh - 0.1, CY.z1));
  [-CY.x, CY.x].forEach(function (x) { shade(mesh(new THREE.BoxGeometry(0.26, 0.26, CY.z0 - CY.z1), friezeMat, x, CY.gh - 0.1, FZ - 0.25)); });
  // the gallery roof (dark boards below), and a low maroon parapet along its inner edge
  const o = CY.outer;
  [[0, (CY.z0 + CY.oz0) / 2, 2 * o, CY.oz0 - CY.z0 + 0.15], [0, (CY.z1 + CY.oz1) / 2, 2 * o, CY.z1 - CY.oz1 + 0.15], [-(CY.x + o) / 2, FZ - 0.25, o - CY.x + 0.15, CY.z0 - CY.z1], [(CY.x + o) / 2, FZ - 0.25, o - CY.x + 0.15, CY.z0 - CY.z1]].forEach(function (r) {
    shade(mesh(boxGeo(r[2], 0.22, r[3]), M.ceil, r[0], CY.gh + 0.11, r[1]));
  });
  const par = [[0, CY.z0, 2 * CY.x + 0.4, 0.2], [0, CY.z1, 2 * CY.x + 0.4, 0.2], [-CY.x, FZ - 0.25, 0.2, CY.z0 - CY.z1], [CY.x, FZ - 0.25, 0.2, CY.z0 - CY.z1]];
  par.forEach(function (r) { shade(mesh(boxGeo(r[2], 0.5, r[3]), M.maroon, r[0], CY.gh + 0.47, r[1])); shade(mesh(boxGeo(r[2] + 0.06, 0.06, r[3] + 0.06), M.beam, r[0], CY.gh + 0.75, r[1])); });
  // a row of rafter ends under the parapet
  const ends = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.16), M.beam, 400);
  const mm = new THREE.Matrix4(); let n = 0;
  for (let x = -CY.x; x <= CY.x; x += 0.2) { mm.makeTranslation(x, CY.gh + 0.16, CY.z0 + 0.12); ends.setMatrixAt(n++, mm); mm.makeTranslation(x, CY.gh + 0.16, CY.z1 - 0.12); ends.setMatrixAt(n++, mm); }
  const rot = new THREE.Matrix4().makeRotationY(Math.PI / 2);
  for (let z = CY.z0; z >= CY.z1; z -= 0.2) { [-1, 1].forEach(function (s) { mm.makeTranslation(s * (CY.x + 0.12), CY.gh + 0.16, z).multiply(rot); ends.setMatrixAt(n++, mm); }); }
  ends.count = n; ends.castShadow = true;
  scene.add(ends);
})();
// The great door of the assembly hall, closed, at the far side of the cloister.
doubleDoor(-72.0, 0x8a2420, 0x2a0806, 'Z');

// Sky: a deep blue overhead fading to a warm haze, with soft clouds, a sun, and far mountains.
const skyTex = canvasTexture(1024, 512, function (c, w, h) {
  const g = c.createLinearGradient(0, 0, 0, h / 2);
  g.addColorStop(0, '#4f86c6'); g.addColorStop(0.55, '#8fb6dc'); g.addColorStop(0.92, '#e6dccb'); g.addColorStop(1, '#f2dfc0');
  c.fillStyle = g; c.fillRect(0, 0, w, h / 2);
  c.fillStyle = '#efdcbe'; c.fillRect(0, h / 2, w, h / 2);
  let s = 9; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 26; k++) {                        // soft cumulus, drawn as clusters of blurred puffs
    const cx = r() * w, cy = h * (0.18 + r() * 0.24), sc = 0.6 + r() * 1.2;
    for (let j = 0; j < 9; j++) {
      const px = cx + (r() - 0.5) * 90 * sc, py = cy + (r() - 0.6) * 14 * sc, pr = (12 + r() * 20) * sc;
      const pg = c.createRadialGradient(px, py, 0, px, py, pr);
      pg.addColorStop(0, 'rgba(255,255,255,0.75)'); pg.addColorStop(0.6, 'rgba(250,248,244,0.35)'); pg.addColorStop(1, 'rgba(250,248,244,0)');
      c.fillStyle = pg; c.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }
  }
});
skyTex.wrapS = THREE.RepeatWrapping;
const skyDome = mesh(new THREE.SphereGeometry(140, 48, 24), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, transparent: true, opacity: 0, depthWrite: false }), 0, 0, FZ);
skyDome.renderOrder = -1;
const SUN_POS = new THREE.Vector3(15, 19, -53.5);
sun.position.copy(SUN_POS);
sun.target.position.set(0, 0, FZ);
sun.castShadow = true;
sun.shadow.mapSize.set(COARSE ? 1024 : 2048, COARSE ? 1024 : 2048);
sun.shadow.camera.left = -15; sun.shadow.camera.right = 15; sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -15;
sun.shadow.camera.near = 5; sun.shadow.camera.far = 60;
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
const sunDisc = glow(0xfff2d6, 26, 0, 0, 0, 0);
sunDisc.position.copy(SUN_POS.clone().sub(new THREE.Vector3(0, 0, FZ)).normalize().multiplyScalar(120).add(new THREE.Vector3(0, 0, FZ)));
const mountains = (function () {
  const t = canvasTexture(2048, 256, function (c, w, h) {
    c.clearRect(0, 0, w, h);
    [[0.5, '#b8c0cc', 7, 0.55], [0.72, '#a2a898', 13, 0.35]].forEach(function (L, li) {
      c.fillStyle = L[1]; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) {
        const u = x / w * Math.PI * 2;
        const y = h * (1 - L[0] * (0.55 + 0.25 * Math.sin(u * L[2] + li) + 0.12 * Math.sin(u * L[2] * 2.7 + 1.3) + 0.08 * Math.sin(u * 31 + li * 2)));
        c.lineTo(x, y);
      }
      c.lineTo(w, h); c.fill();
      if (!li) {                                          // snow on the far range
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = 'rgba(248,246,240,0.85)'; c.fillRect(0, 0, w, h * 0.42);
        c.globalCompositeOperation = 'source-over';
      }
    });
  });
  t.wrapS = THREE.RepeatWrapping;
  const m = mesh(new THREE.CylinderGeometry(70, 70, 16, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false, opacity: 0 }), 0, 6, FZ);
  m.renderOrder = -1;
  return m;
})();

// The fountain: a round stone basin of clear water, a lotus bowl on a column, water falling in a ring.
const fountainWater = new Water(new THREE.CircleGeometry(1.86, 64), {
  textureWidth: COARSE ? 256 : 512, textureHeight: COARSE ? 256 : 512,
  waterNormals: waterNormals,
  sunDirection: SUN_POS.clone().sub(new THREE.Vector3(0, 0, FZ)).normalize(),
  sunColor: 0xfff0d0,
  waterColor: 0x1d5a66,
  distortionScale: 0.35,
  fog: true
});
fountainWater.rotation.x = -Math.PI / 2;
fountainWater.position.set(0, 0.46, FZ);
fountainWater.material.uniforms.size.value = 3;
scene.add(fountainWater);
(function fountain() {
  // (profile runs from the outer foot up and over to the water, so the faces look outward)
  const rim = new THREE.LatheGeometry([[2.36, 0], [2.34, 0.04], [2.28, 0.1], [2.26, 0.55], [2.2, 0.6], [1.95, 0.6], [1.86, 0.55], [1.84, 0.3]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 96);
  shade(mesh(rim, sandstone, 0, 0, FZ));
  mesh(new THREE.CircleGeometry(1.86, 48), std(0x3a5a5a, { roughness: 0.9 }), 0, 0.3, FZ).rotation.x = -Math.PI / 2;
  const col = new THREE.LatheGeometry([[0, 0.3], [0.32, 0.3], [0.3, 0.42], [0.2, 0.5], [0.16, 0.6], [0.14, 1.3], [0.18, 1.38], [0.12, 1.45], [0.1, 1.5]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 32);
  shade(mesh(col, sandstone, 0, 0, FZ));
  // a lotus bowl: two rings of petals round a shallow dish
  const bowl = new THREE.LatheGeometry([[0, 1.48], [0.2, 1.5], [0.48, 1.62], [0.62, 1.74], [0.6, 1.76], [0.46, 1.66], [0, 1.6]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 48);
  shade(mesh(bowl, sandstone, 0, 0, FZ));
  const petal = new THREE.SphereGeometry(0.16, 12, 8);
  for (let ring = 0; ring < 2; ring++) for (let k = 0; k < 12; k++) {
    const a = (k + ring * 0.5) / 12 * Math.PI * 2, r = ring ? 0.44 : 0.36;
    const p = shade(mesh(petal, sandstone, Math.cos(a) * r, 1.52 + ring * 0.08, FZ + Math.sin(a) * r));
    p.scale.set(0.5, 0.32, 1); p.rotation.set(0, -a + Math.PI / 2, 0); p.rotateX(-0.6 - ring * 0.3);
  }
  const top = mesh(new THREE.CircleGeometry(0.58, 32), std(0x2f6f7a, { roughness: 0.05, metalness: 0.3 }), 0, 1.73, FZ);
  top.rotation.x = -Math.PI / 2;
})();
block(0, FZ, 2.35);
// water falling from the bowl's rim, and rings spreading where it lands
const SPRAY = 220;
const spray = particles(SPRAY, new THREE.PointsMaterial({ map: softDot, color: 0xe6f4ff, size: 0.028, transparent: true, opacity: 0.8, depthWrite: false }), function () {
  return { t: Math.random(), a: Math.random() * Math.PI * 2, v: 0.25 + Math.random() * 0.2 };
});
const ripples = [];
for (let i = 0; i < 10; i++) {
  const m = mesh(new THREE.RingGeometry(0.9, 1.0, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }), 0, 0.47, FZ);
  m.rotation.x = -Math.PI / 2;
  ripples.push({ m: m, t: i / 10, a: i * 2.4 });
}

// a thin falling sheet of water all round the bowl
const sheetTex = canvasTexture(256, 64, function (c, w, h) {
  c.clearRect(0, 0, w, h);
  for (let k = 0; k < 90; k++) { c.fillStyle = 'rgba(255,255,255,' + (0.2 + Math.random() * 0.6) + ')'; c.fillRect(Math.random() * w, 0, 1 + Math.random() * 2, h); }
});
sheetTex.wrapS = sheetTex.wrapT = THREE.RepeatWrapping;
sheetTex.repeat.set(6, 1);
const waterSheet = mesh(new THREE.CylinderGeometry(0.64, 0.78, 1.26, 64, 1, true), new THREE.MeshBasicMaterial({ map: sheetTex, color: 0xdcecf4, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }), 0, 1.1, FZ);

// Prayer wheels: a row of copper drums down each side of the cloister. Walk close and they turn.
const wheels = [];
(function prayerWheels() {
  const copper = std(0xb87444, { metalness: 0.8, roughness: 0.35 }), brass = std(0xd0a050, { metalness: 0.85, roughness: 0.3 });
  const drum = new THREE.LatheGeometry([[0.02, 0], [0.15, 0], [0.17, 0.03], [0.17, 0.42], [0.15, 0.45], [0.02, 0.45]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 32);
  const band = new THREE.TorusGeometry(0.172, 0.012, 6, 32);
  [-1, 1].forEach(function (side) {
    const x = side * 9.72;
    [0.82, 1.42].forEach(function (y) { shade(mesh(boxGeo(0.14, 0.08, 13.4), M.beam, x + side * 0.12, y, FZ - 0.2)); });
    for (let z = -55.8; z >= -68.6; z -= 0.8) {
      const g = new THREE.Group(); g.position.set(x, 0.88, z); scene.add(g);
      shade(mesh(drum, copper, 0, 0, 0, g));
      [0.08, 0.225, 0.37].forEach(function (y) { const b = shade(mesh(band, brass, 0, y, 0, g), true, false); b.rotation.x = Math.PI / 2; });
      shade(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6), M.iron, 0, 0.27, 0, g), false, false);
      wheels.push({ g: g, x: x, z: z, w: 0 });
      block(x, z, 0.2);
    }
  });
})();

// Flowering trees in stone planters: crooked trunks and clouds of leaves and blossom.
const blossomTex = canvasTexture(256, 256, function (c, w) {
  c.clearRect(0, 0, w, w);
  let s = 21; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  c.strokeStyle = 'rgba(70,52,40,0.9)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(w * 0.1, w * 0.9); c.quadraticCurveTo(w * 0.5, w * 0.6, w * 0.9, w * 0.15); c.stroke();
  for (let k = 0; k < 70; k++) {
    const u = r(), x = w * (0.1 + 0.8 * u) + (r() - 0.5) * 70, y = w * (0.9 - 0.75 * u) + (r() - 0.5) * 70;
    if (r() < 0.55) {
      c.fillStyle = 'rgba(' + Math.round(70 + r() * 40) + ',' + Math.round(110 + r() * 40) + ',' + Math.round(50 + r() * 20) + ',1)';
      c.beginPath(); c.ellipse(x, y, 9 + r() * 6, 4 + r() * 2, r() * 3, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = r() < 0.5 ? '#f6dce2' : '#fbeef0';
      for (let p = 0; p < 5; p++) { const a = p * 1.2566; c.beginPath(); c.arc(x + Math.cos(a) * 4, y + Math.sin(a) * 4, 4, 0, Math.PI * 2); c.fill(); }
      c.fillStyle = '#e8b04a'; c.beginPath(); c.arc(x, y, 2, 0, Math.PI * 2); c.fill();
    }
  }
});
const blossomMat = new THREE.MeshStandardMaterial({ map: blossomTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
const blossomDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blossomTex, alphaTest: 0.5 });
const TREES = [[-5.4, -56.8], [5.4, -56.8], [-5.4, -67.4], [5.4, -67.4]];
(function trees() {
  const bark = surface(TX.bark(), { roughness: 0.95, color: 0xd8c8b8 });
  TREES.forEach(function (p, ti) {
    shade(mesh(boxGeo(1.5, 0.62, 1.5), sandstone, p[0], 0.31, p[1]));
    shade(mesh(boxGeo(1.62, 0.08, 1.62), sandstone, p[0], 0.64, p[1]));
    mesh(new THREE.PlaneGeometry(1.3, 1.3), surface(T.earth, { roughness: 1 }), p[0], 0.62, p[1]).rotation.x = -Math.PI / 2;
    block(p[0], p[1], 0.85);
    let s = 31 + ti * 7; const r = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const tips = [];
    (function grow(from, dir, len, rad, depth) {
      const to = from.clone().addScaledVector(dir, len);
      const seg = shade(mesh(new THREE.CylinderGeometry(rad * 0.7, rad, len, 8), bark, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2));
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      if (depth >= 3) { tips.push(to); return; }
      const n = depth === 0 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const a = r() * Math.PI * 2 + k * 2.1, tilt = 0.45 + r() * 0.4;
        const d = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)).add(dir.clone().multiplyScalar(0.6)).normalize();
        grow(to, d, len * (0.62 + r() * 0.15), rad * 0.62, depth + 1);
      }
    })(new THREE.Vector3(p[0], 0.62, p[1]), new THREE.Vector3((r() - 0.5) * 0.25, 1, (r() - 0.5) * 0.25).normalize(), 1.35, 0.13, 0);
    const n = tips.length * 26;
    const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.62), blossomMat, n);
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
    let i = 0;
    tips.forEach(function (tp) {
      for (let k = 0; k < 26; k++) {
        const v = new THREE.Vector3((r() - 0.5) * 1.6, (r() - 0.35) * 0.9, (r() - 0.5) * 1.6);
        e.set(r() * Math.PI, r() * Math.PI, r() * Math.PI); q.setFromEuler(e);
        const k2 = 0.7 + r() * 0.6; sc.set(k2, k2, k2);
        mm.compose(tp.clone().add(v), q, sc);
        leaves.setMatrixAt(i++, mm);
      }
    });
    leaves.castShadow = true; leaves.receiveShadow = true;
    leaves.customDepthMaterial = blossomDepth;
    scene.add(leaves);
  });
})();
const petals = particles(COARSE ? 50 : 90, new THREE.PointsMaterial({ map: softDot, color: 0xffe4ea, size: 0.06, transparent: true, opacity: 0.9, depthWrite: false }), function (i) {
  const p = TREES[i % 4];
  return { x0: p[0], z0: p[1], t: Math.random(), a: Math.random() * 6.28, r: Math.random() * 1.6, s: 0.08 + Math.random() * 0.08 };
});

// Prayer flags on two lines strung corner to corner over the fountain, stirring in the breeze.
const FLAG_N = 46;
const flagLines = [[[-CY.x, CY.gh + 0.6, CY.z0], [CY.x, CY.gh + 0.6, CY.z1]], [[CY.x, CY.gh + 0.6, CY.z0], [-CY.x, CY.gh + 0.6, CY.z1]]];
const flagGeo = new THREE.PlaneGeometry(0.26, 0.32);
flagGeo.translate(0, -0.16, 0);
const flagCloth = TX.cloth([240, 240, 236]);
const flags = new THREE.InstancedMesh(flagGeo, new THREE.MeshStandardMaterial({ map: flagCloth.map, roughness: 0.9, side: THREE.DoubleSide }), FLAG_N * 2);
const FLAG_COLS = [0x2f5fb0, 0xf2f2ee, 0xc8382c, 0x3a8a4a, 0xe8b83a].map(function (c) { return new THREE.Color(c); });
const flagPts = [];
flagLines.forEach(function (L, li) {
  const a = new THREE.Vector3().fromArray(L[0]), b = new THREE.Vector3().fromArray(L[1]);
  const pts = [];
  for (let k = 0; k <= 40; k++) { const u = k / 40; const p = a.clone().lerp(b, u); p.y -= Math.sin(u * Math.PI) * 0.9; pts.push(p); }
  scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x6a5a48 })));
  for (let k = 0; k < FLAG_N; k++) {
    const u = (k + 0.5) / FLAG_N, p = a.clone().lerp(b, u);
    p.y -= Math.sin(u * Math.PI) * 0.9;
    flagPts.push({ p: p, yaw: Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2, ph: k * 0.7 + li * 3 });
    flags.setColorAt(li * FLAG_N + k, FLAG_COLS[k % 5]);
  }
});
flags.castShadow = true;
scene.add(flags);
const flagM = new THREE.Matrix4(), flagQ = new THREE.Quaternion(), flagE = new THREE.Euler(0, 0, 0, 'YXZ'), flagS = new THREE.Vector3(1, 1, 1);
function stirFlags(t) {
  flagPts.forEach(function (f, i) {
    flagE.set(0.35 + Math.sin(t * 2.2 + f.ph) * 0.25 + Math.sin(t * 5.3 + f.ph * 1.7) * 0.06, f.yaw, Math.sin(t * 1.7 + f.ph) * 0.05);
    flagQ.setFromEuler(flagE);
    flagM.compose(f.p, flagQ, flagS);
    flags.setMatrixAt(i, flagM);
  });
  flags.instanceMatrix.needsUpdate = true;
}
stirFlags(0);

// The open court is raked gravel, as in a Zen garden: straight lines across, and rings
// that follow the edge of the fountain, the planters, the stepping stones and the stone
// platform where the cushions sit.
const SAND = { x: CY.x - 0.13, z0: CY.z0 - 0.13, z1: CY.z1 + 0.13 };
const DAIS = { z: -65.9, hw: 2.5, hd: 0.95 };
const STONES = [[0.12, -55.35], [-0.14, -56.25], [0.1, -57.15], [-0.08, -58.05], [0.05, -58.85]];
// The raking pattern is painted a moment after the walk opens (it's far from the start),
// so it doesn't hold up loading. Until then the gravel is plain.
const sandTex = (function sand() {
  const N = 1024, W = 2 * SAND.x, D = SAND.z0 - SAND.z1;
  const col = document.createElement('canvas'); col.width = col.height = N;
  const nor = document.createElement('canvas'); nor.width = nor.height = N;
  const cc = col.getContext('2d', CPU2D), nc = nor.getContext('2d', CPU2D);
  cc.fillStyle = '#e4dccc'; cc.fillRect(0, 0, N, N);
  nc.fillStyle = '#8080ff'; nc.fillRect(0, 0, N, N);
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const nmap = new THREE.CanvasTexture(nor); nmap.anisotropy = 8;
  const m = mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: map, normalMap: nmap, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.96 }), 0, 0.008, (SAND.z0 + SAND.z1) / 2);
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true;
  // flat stepping stones from the cloister to the fountain
  STONES.forEach(function (p, i) {
    const s = shade(mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.07, 9), sandstone, p[0], 0.035, p[1]), true, true);
    s.rotation.y = i * 0.7; s.scale.set(1, 1, 0.82 + (i % 2) * 0.12);
  });
  return { N: N, W: W, D: D, cc: cc, nc: nc, map: map, nmap: nmap, done: false };
})();
function paintSand() {
  if (sandTex.done) return;
  sandTex.done = true;
  const N = sandTex.N, W = sandTex.W, D = sandTex.D, PERIOD = 0.068, RING = 0.44;
  const h = new Float32Array(N * N);
  const tx = TREES.map(function (p) { return p[0]; }), tz = TREES.map(function (p) { return p[1]; });
  const sx = STONES.map(function (p) { return p[0]; }), sz = STONES.map(function (p) { return p[1]; });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -SAND.x + (i + 0.5) / N * W, z = SAND.z0 - (j + 0.5) / N * D;
    let m = Math.hypot(x, z - FZ) - 2.36;
    for (let k = 0; k < tx.length; k++) m = Math.min(m, Math.max(Math.abs(x - tx[k]), Math.abs(z - tz[k])) - 0.81);
    m = Math.min(m, Math.max(Math.abs(x) - DAIS.hw, Math.abs(z - DAIS.z) - DAIS.hd));
    for (let k = 0; k < sx.length; k++) m = Math.min(m, Math.hypot(x - sx[k], z - sz[k]) - 0.33);
    const phase = m < RING ? m / PERIOD : (SAND.z0 - z) / PERIOD;
    h[j * N + i] = m < 0.015 ? 0.5 : 0.5 + 0.5 * Math.cos(phase * Math.PI * 2);
  }
  const r = seeded(77);
  const ci = sandTex.cc.createImageData(N, N), ni = sandTex.nc.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, v = h[k], g = r();
    const shadeK = 0.9 + 0.1 * v + (g - 0.5) * 0.06;
    ci.data[k * 4] = 228 * shadeK; ci.data[k * 4 + 1] = 220 * shadeK; ci.data[k * 4 + 2] = 204 * shadeK; ci.data[k * 4 + 3] = 255;
    const l = h[j * N + Math.max(0, i - 1)], rr = h[j * N + Math.min(N - 1, i + 1)], u = h[Math.max(0, j - 1) * N + i], d = h[Math.min(N - 1, j + 1) * N + i];
    const nx = (l - rr) * 1.6 + (g - 0.5) * 0.15, ny = (u - d) * 1.6, len = Math.hypot(nx, ny, 1);
    ni.data[k * 4] = (nx / len * 0.5 + 0.5) * 255; ni.data[k * 4 + 1] = (ny / len * 0.5 + 0.5) * 255; ni.data[k * 4 + 2] = (1 / len * 0.5 + 0.5) * 255; ni.data[k * 4 + 3] = 255;
  }
  sandTex.cc.putImageData(ci, 0, 0); sandTex.nc.putImageData(ni, 0, 0);
  sandTex.map.needsUpdate = sandTex.nmap.needsUpdate = true;
}

// A low stone platform beyond the fountain, with a few cushions for sitting a while.
(function seats() {
  shade(mesh(boxGeo(2 * DAIS.hw, 0.1, 2 * DAIS.hd), sandstone, 0, 0.05, DAIS.z));
  const wool = new THREE.MeshPhysicalMaterial({ color: 0x7a2420, roughness: 0.9, sheen: 0.6, sheenColor: new THREE.Color(0xd07060) });
  [-1.4, 0, 1.4].forEach(function (x) {
    shade(mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.14, 32), wool, x, 0.17, DAIS.z));
    const top = shade(mesh(new THREE.SphereGeometry(0.34, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), wool, x, 0.24, DAIS.z));
    top.scale.y = 0.25;
  });
  block(-1.4, DAIS.z, 0.35); block(0, DAIS.z, 0.35); block(1.4, DAIS.z, 0.35);
})();

// Birds wheeling high overhead.
const birds = [];
(function () {
  const wing = new THREE.BufferGeometry();
  wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.08, 0, 0, 0.1, 0.42, 0, 0.02], 3));
  wing.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ color: 0x3a3632, side: THREE.DoubleSide, fog: false });
  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group(); scene.add(g);
    const l = mesh(wing, mat, 0, 0, 0, g), r = mesh(wing, mat, 0, 0, 0, g);
    r.scale.x = -1;
    g.userData.noCull = true;
    birds.push({ g: g, l: l, r: r, rad: 14 + i * 3, h: 16 + (i % 3) * 3, sp: 0.12 + (i % 4) * 0.03, ph: i * 1.1 });
  }
})();

// ---------------------------------------------------------------------------
// The guide: a robed figure with a soft light
// ---------------------------------------------------------------------------
const guide = new THREE.Group();
scene.add(guide);
(function () {
  const prof = [[0.0, 1.38], [0.1, 1.36], [0.2, 1.3], [0.235, 1.12], [0.25, 0.92], [0.29, 0.55], [0.33, 0.2], [0.35, 0.02], [0.0, 0.02]];
  const g = new THREE.LatheGeometry(prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 48);
  const pp = g.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z);
    const k = 1 + 0.05 * (1.2 - y) * Math.sin(a * 11 + y * 2);
    pp.setX(i, Math.cos(a) * r * k); pp.setZ(i, Math.sin(a) * r * k);
  }
  g.computeVertexNormals();
  const wool = new THREE.MeshPhysicalMaterial({ map: T.wool.map, normalMap: T.wool.normalMap, roughness: 0.9, sheen: 0.7, sheenColor: new THREE.Color(0xc0604a), side: THREE.DoubleSide });
  shade(mesh(g, wool, 0, 0, 0, guide));
  const sash = shade(mesh(new THREE.CylinderGeometry(0.255, 0.27, 0.16, 32, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xc8862a, roughness: 0.85, sheen: 0.6, sheenColor: new THREE.Color(0xffd080), side: THREE.DoubleSide }), 0, 1.12, 0, guide));
  sash.rotation.z = 0.55;
  shade(mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), std(0xb8906c, { roughness: 0.6 }), 0, 1.42, 0, guide));
  makeHead(guide, 0, 1.56, 0);
})();
const guideLight = new THREE.PointLight(0xffd8a0, 0.8, 4, 1.4);
scene.add(guideLight);   // kept outside the guide: hiding the guide must not change how many lights there are
const guideLightAt = new THREE.Vector3(0, 1.5, 0.35);
const guideGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: 0xffd8a0, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
guideGlow.scale.set(1.8, 2.4, 1);
guideGlow.position.set(0, 1.0, 0);
guide.add(guideGlow);
guide.position.set(1.2, 0, 13.1);

// You, in the robe from the first room: seen only in the mirrors (the camera sits inside the head).
const avatar = guide.clone();
avatar.children.slice().forEach(function (c) { if (c.isLight || c.isSprite) avatar.remove(c); });
(function () {
  for (let i = 0; i < 30; i++) {
    const y = 0.3 + rnd() * 0.95, a = rnd() * Math.PI * 2, rr = 0.33 - (y - 0.3) * 0.08;
    const g = mesh(new THREE.IcosahedronGeometry(0.012, 0), robe.userData.gemMats[i % 3], Math.cos(a) * rr, y, Math.sin(a) * rr, avatar);
    g.rotation.set(rnd() * 3, rnd() * 3, 0);
  }
})();
scene.add(avatar);
avatar.visible = false;

// ---------------------------------------------------------------------------
// Outside the hallway windows: a real place in the same late sun. Through each window,
// something loved, sped through the years until it wears out, and then (as the custom
// goes) put back as it was: friends at a garden table, a house and a new car, a city
// down the canal, and, in the last window, your own reflection on the glass.
// ---------------------------------------------------------------------------
const outside = new THREE.Group();
outside.userData.noCull = true;
scene.add(outside);
function outMat(color, opts) {
  // outdoor surfaces: no indoor fog, and a little skylight of their own
  return new THREE.MeshStandardMaterial(Object.assign({ color: color, emissive: color, emissiveIntensity: 0.22, roughness: 0.85, fog: false }, opts || {}));
}
function om(geo, mat, x, y, z, parent) { const m = mesh(geo, mat, x, y, z, parent || outside); m.castShadow = true; m.receiveShadow = true; return m; }
const ages = [0, 0, 0, 0];

// The ground: a lawn by the wall, gravel, a stone-edged canal and its far bank.
(function ground() {
  const lawn = outMat(0x7f9a5a, { map: T.earth.map, normalMap: T.earth.normalMap });
  [[-22.1, 40, -0.2, 6.2], [-22.1, 40, -7.7, 4.8], [-4.0, 3.8, -4.3, 2.0]].forEach(function (p) {
    const g = om(new THREE.PlaneGeometry(p[1], p[3]), lawn, p[0], -0.005, p[2]); g.rotation.x = -Math.PI / 2; g.castShadow = false;
  });
  // the canal runs away from the third window, between z -3.3 and -5.3
  const water = new THREE.MeshStandardMaterial({ color: 0x6f8ea6, roughness: 0.12, metalness: 0.2, emissive: 0x2a4a62, emissiveIntensity: 0.6, fog: false, transparent: true, opacity: 0.95 });
  const w = om(new THREE.PlaneGeometry(40, 2.0), water, -26, -0.3, -4.3); w.rotation.x = -Math.PI / 2; w.castShadow = false;
  outside.userData.water = w;
  const edge = outMat(0xb8a890, { map: T.stone.map, normalMap: T.stone.normalMap });
  [-3.3, -5.3].forEach(function (z) { om(boxGeo(40, 0.4, 0.3), edge, -26, -0.15, z); });
  om(boxGeo(0.3, 0.4, 2.3), edge, -5.9, -0.15, -4.3);
  // tall clipped hedges close the garden off beside the rooms either side
  const hedge = outMat(0x46663a, { roughness: 1 });
  om(boxGeo(10, 2.6, 0.3), hedge, -7.2, 1.3, 2.75);
  om(boxGeo(7.3, 2.6, 0.9), hedge, -8.85, 1.3, -9.6);
})();

// Sky and the far city: a warm afternoon sky, and towers along the far end of the canal.
const outSky = (function () {
  const t = canvasTexture(1024, 512, function (c, w, h) {
    const g = c.createLinearGradient(0, 0, 0, h * 0.62);
    g.addColorStop(0, '#6f9ccf'); g.addColorStop(0.7, '#cfd9df'); g.addColorStop(1, '#f6dcb4');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const r = seeded(41);
    for (let k = 0; k < 18; k++) {
      const cx = r() * w, cy = h * (0.12 + r() * 0.3), sc = 0.6 + r();
      for (let j = 0; j < 8; j++) { const px = cx + (r() - 0.5) * 120 * sc, py = cy + (r() - 0.6) * 16 * sc, pr = (16 + r() * 22) * sc; const pg = c.createRadialGradient(px, py, 0, px, py, pr); pg.addColorStop(0, 'rgba(255,250,244,0.7)'); pg.addColorStop(1, 'rgba(255,250,244,0)'); c.fillStyle = pg; c.fillRect(px - pr, py - pr, pr * 2, pr * 2); }
    }
    c.fillStyle = '#9fae94'; c.beginPath(); c.moveTo(0, h * 0.62);
    for (let x = 0; x <= w; x += 8) c.lineTo(x, h * 0.6 - Math.sin(x / w * 9) * 10 - Math.sin(x / w * 23) * 4);
    c.lineTo(w, h); c.lineTo(0, h); c.fill();
  });
  const m = mesh(new THREE.CylinderGeometry(70, 70, 60, 48, 1, true, Math.PI * 1.05, Math.PI * 0.9), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false }), 0, 18, -3, outside);
  return m;
})();
const towers = [];
(function city() {
  const winTex = canvasTexture(64, 128, function (c, w, h) {
    c.fillStyle = '#2a2a30'; c.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) { c.fillStyle = Math.random() < 0.55 ? '#ffd890' : '#3a3c44'; c.fillRect(x, y, 4, 5); }
  });
  winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping;
  const r = seeded(19);
  for (let i = 0; i < 26; i++) {
    const z = -18 + i * 1.6 + r() * 0.8, x = -34 - r() * 10, w = 1.4 + r() * 2.2, h = 6 + r() * 16;
    if (z > -6.3 && z < -2.3 && x > -38) continue;          // keep the canal's far end open
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(0.6, 0.06, 0.5 + r() * 0.2), emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.4, roughness: 0.6, metalness: 0.3, fog: false });
    const b = mesh(new THREE.BoxGeometry(w, h, w), mat, x, h / 2, z, outside);
    b.scale.y = 0.001;
    towers.push({ m: b, h: h, cut: r(), mat: mat, base: mat.color.clone() });
  }
})();
const greenery = [];
(function () {
  const leaf = outMat(0x4f7a3a, { roughness: 1 }), r = seeded(23);
  for (let i = 0; i < 60; i++) {
    const t = towers[i % towers.length];
    const g = mesh(new THREE.IcosahedronGeometry(0.9 + r() * 1.6, 0), leaf, t.m.position.x + (r() - 0.5) * 3, r() * 4, t.m.position.z + (r() - 0.5) * 3, outside);
    g.scale.setScalar(0.001);
    greenery.push({ m: g, s: 1 + r() * 0.8, at: r() });
  }
})();

// Window 1: friends round a garden table under strings of lights.
const party = { people: [], bulbs: [], candles: [], glasses: [] };
(function partyScene() {
  const Z = WIN.z[0], X = -4.4;
  const wood = outMat(0x8a6a4a, { map: T.boat.map, normalMap: T.boat.normalMap });
  const cloth = outMat(0xf2ece0, { roughness: 0.95 });
  om(boxGeo(0.95, 0.05, 2.0), cloth, X, 0.75, Z);
  om(boxGeo(1.0, 0.25, 2.05), cloth, X, 0.63, Z);
  [[-0.38, -0.88], [0.38, -0.88], [-0.38, 0.88], [0.38, 0.88]].forEach(function (p) { om(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 8), wood, X + p[0], 0.25, Z + p[1]); });
  // poles and lights
  const pole = outMat(0x3a2a20);
  [[-2.6, Z + 1.3], [-6.2, Z + 1.3], [-2.6, Z - 1.3], [-6.2, Z - 1.3]].forEach(function (p) { om(new THREE.CylinderGeometry(0.04, 0.05, 3.0, 8), pole, p[0], 1.5, p[1]); });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0, fog: false });
  [[[-2.6, Z + 1.3], [-6.2, Z - 1.3]], [[-6.2, Z + 1.3], [-2.6, Z - 1.3]], [[-2.6, Z + 1.3], [-6.2, Z + 1.3]], [[-2.6, Z - 1.3], [-6.2, Z - 1.3]]].forEach(function (L, li) {
    const pts = [];
    for (let k = 0; k <= 16; k++) {
      const u = k / 16, x = L[0][0] + (L[1][0] - L[0][0]) * u, z = L[0][1] + (L[1][1] - L[0][1]) * u, y = 2.9 - Math.sin(u * Math.PI) * 0.45;
      pts.push(new THREE.Vector3(x, y, z));
      if (k % 2) { const b = mesh(new THREE.SphereGeometry(0.035, 8, 6), bulbMat.clone(), x, y - 0.06, z, outside); const gl = glow(0xffd890, 0.35, x, y - 0.06, z, 0.5); outside.attach(gl); party.bulbs.push({ m: b, g: gl, off: seeded(li * 31 + k)() }); }
    }
    outside.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2a221c, fog: false })));
  });
  // tableware and candles
  const plate = outMat(0xfafaf6, { roughness: 0.3 }), wine = new THREE.MeshStandardMaterial({ color: 0x8a1a28, roughness: 0.2, fog: false, transparent: true, opacity: 0.85 });
  const glassG = new THREE.LatheGeometry([[0, 0], [0.03, 0], [0.006, 0.01], [0.005, 0.08], [0.035, 0.1], [0.04, 0.16], [0.038, 0.18]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 14);
  const glassM = new THREE.MeshStandardMaterial({ color: 0xe8f0f4, roughness: 0.05, transparent: true, opacity: 0.35, fog: false });
  for (let k = 0; k < 5; k++) {
    const z = Z - 0.8 + k * 0.4;
    om(new THREE.CylinderGeometry(0.11, 0.09, 0.015, 20), plate, X - 0.2, 0.785, z);
    const gl = mesh(glassG, glassM, X - 0.05, 0.775, z + 0.15, outside);
    const wn = mesh(new THREE.CylinderGeometry(0.03, 0.012, 0.05, 12), wine, X - 0.05, 0.89, z + 0.15, outside);
    party.glasses.push({ g: gl, w: wn });
  }
  [-0.45, 0.45].forEach(function (dz) {
    const c = om(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 12), outMat(0xf4ead4), X + 0.1, 0.93, Z + dz);
    const f = glow(0xffc070, 0.22, X + 0.1, 1.11, Z + dz, 0.9); outside.attach(f);
    party.candles.push({ c: c, f: f });
  });
  // the people: seated, turned to one another, talking with their hands
  const looks = [
    { at: [X - 0.75, Z - 0.55], face: Math.PI / 2, skin: 0xd6a888, hair: 0x2a1c14, cloth: 0xb04034, leave: 0.42, long: true },
    { at: [X - 0.75, Z + 0.0], face: Math.PI / 2, skin: 0x9a6a4a, hair: 0x161210, cloth: 0x34598a, leave: 0.82 },
    { at: [X - 0.75, Z + 0.55], face: Math.PI / 2, skin: 0xe8c4a4, hair: 0x8a5a2a, cloth: 0xd8b058, leave: 0.6, long: true },
    { at: [X, Z - 1.25], face: 0, skin: 0xc49070, hair: 0x3a2a20, cloth: 0x3f7a52, leave: 0.92 },
    { at: [X, Z + 1.25], face: Math.PI, skin: 0xb07a58, hair: 0x241a14, cloth: 0x8a5a9a, leave: 0.72 }
  ];
  looks.forEach(function (p, i) {
    const g = new THREE.Group(); g.position.set(p.at[0], 0, p.at[1]); g.rotation.y = p.face; outside.add(g);
    // chair
    const chairWood = outMat(0x6a4a30);
    om(boxGeo(0.44, 0.04, 0.42), chairWood, 0, 0.45, 0, g);
    om(boxGeo(0.44, 0.5, 0.04), chairWood, 0, 0.72, -0.2, g);
    [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]].forEach(function (q) { om(boxGeo(0.035, 0.45, 0.035), chairWood, q[0], 0.225, q[1], g); });
    // body
    const body = new THREE.Group(); g.add(body);
    const clothM = outMat(p.cloth, { roughness: 0.9, emissiveIntensity: 0.32 }), skinM = outMat(p.skin, { roughness: 0.55, emissiveIntensity: 0.3 }), hairM = outMat(p.hair, { roughness: 0.7 });
    const torso = new THREE.LatheGeometry([[0, 0], [0.17, 0], [0.19, 0.12], [0.17, 0.3], [0.19, 0.42], [0.12, 0.5], [0.05, 0.53], [0, 0.53]].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 24);
    om(torso, clothM, 0, 0.47, 0, body).scale.z = 0.72;
    om(new THREE.CapsuleGeometry(0.075, 0.32, 6, 12), clothM, -0.09, 0.53, 0.18, body).rotation.x = Math.PI / 2;
    om(new THREE.CapsuleGeometry(0.075, 0.32, 6, 12), clothM, 0.09, 0.53, 0.18, body).rotation.x = Math.PI / 2;
    const arm = new THREE.Group(); arm.position.set(0.2, 0.9, 0.0); body.add(arm);
    om(new THREE.CapsuleGeometry(0.045, 0.24, 6, 10), clothM, 0, -0.14, 0.04, arm).rotation.x = 0.3;
    const fore = new THREE.Group(); fore.position.set(0, -0.27, 0.1); arm.add(fore);
    om(new THREE.CapsuleGeometry(0.04, 0.2, 6, 10), clothM, 0, 0, 0.12, fore).rotation.x = Math.PI / 2;
    om(new THREE.SphereGeometry(0.045, 10, 8), skinM, 0, 0, 0.27, fore);
    const armL = new THREE.Group(); armL.position.set(-0.2, 0.9, 0); body.add(armL);
    om(new THREE.CapsuleGeometry(0.045, 0.26, 6, 10), clothM, 0, -0.14, 0.08, armL).rotation.x = 0.6;
    om(new THREE.SphereGeometry(0.045, 10, 8), skinM, 0, -0.27, 0.24, armL);
    om(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10), skinM, 0, 1.0, 0, body);
    const head = new THREE.Group(); head.position.set(0, 1.13, 0.01); body.add(head);
    om(new THREE.SphereGeometry(0.1, 24, 18), skinM, 0, 0, 0, head).scale.set(0.9, 1.1, 0.98);
    om(new THREE.SphereGeometry(0.016, 10, 8), skinM, 0, -0.01, 0.098, head).scale.set(0.8, 1.3, 1.1);
    [-1, 1].forEach(function (s) { om(new THREE.SphereGeometry(0.024, 10, 8), skinM, s * 0.092, -0.005, 0, head).scale.set(0.45, 1, 0.75); });
    const hairTop = om(new THREE.SphereGeometry(0.106, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hairM, 0, 0.012, -0.008, head);
    hairTop.scale.set(0.93, 1.12, 1.02);
    if (p.long) om(new THREE.CylinderGeometry(0.1, 0.11, 0.2, 18, 1, true, Math.PI * 0.6, Math.PI * 0.8), hairM, 0, -0.08, -0.01, head);
    party.people.push({ g: g, body: body, head: head, arm: arm, fore: fore, hair: hairM, hair0: new THREE.Color(p.hair), skin: skinM, skin0: new THREE.Color(p.skin), cloth: clothM, cloth0: new THREE.Color(p.cloth), leave: p.leave, ph: i * 1.7 });
  });
})();

// Window 2: a new house with a new car on the drive.
const home = { tiles: [], windows: [], vines: [], weeds: [] };
(function homeScene() {
  const frameM0 = function () { return outMat(0xf6f2ea); };
  const Z = -1.8, HX = -12;
  const wallM = outMat(0xece2cc, { map: T.plaster.map, normalMap: T.plaster.normalMap });
  home.wall = wallM; home.wall0 = wallM.color.clone();
  om(boxGeo(1.0, 3.2, 3.4), wallM, HX, 1.6, Z);
  om(boxGeo(2.8, 3.2, 0.2), wallM, HX - 1.3, 1.6, Z + 1.6);
  om(boxGeo(2.8, 3.2, 0.2), wallM, HX - 1.3, 1.6, Z - 1.6);
  // gable roof of tile rows, each row can slip away as the years pass
  const tileM = outMat(0xa8442e, { roughness: 0.8 });
  home.tileM = tileM; home.tile0 = tileM.color.clone();
  [-1, 1].forEach(function (s) {
    for (let r = 0; r < 7; r++) {
      const t = om(boxGeo(1.9, 0.06, 0.3), tileM, HX - 0.7, 3.3 + r * 0.12, Z + s * (1.72 - r * 0.25));
      t.rotation.x = s * 0.45;
      t.scale.x = 1.2;
      home.tiles.push({ m: t, at: 0.55 + ((r * 7 + (s > 0 ? 3 : 0)) % 9) / 22, y0: t.position.y });
    }
  });
  om(boxGeo(0.45, 1.1, 0.45), outMat(0x8a5a44), HX - 1.2, 4.0, Z + 0.8);
  // the gable end facing the windows
  const gable = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-1.75, 0), new THREE.Vector2(1.75, 0), new THREE.Vector2(0, 0.95)]));
  const gm = om(gable, wallM, HX + 0.5, 3.2, Z); gm.rotation.y = Math.PI / 2;
  om(boxGeo(0.12, 0.12, 0.12), frameM0(), HX + 0.52, 3.65, Z);
  // door, windows with frames and warm light inside
  om(boxGeo(0.06, 2.1, 0.95), outMat(0x5a3424), HX + 0.52, 1.05, Z);
  const frameM = outMat(0xf6f2ea);
  [[0.95, -1.05], [0.95, 1.05], [2.15, -1.05], [2.15, 1.05], [2.15, 0]].forEach(function (p) {
    const glassM = new THREE.MeshStandardMaterial({ color: 0x9ab8cc, emissive: 0xffc878, emissiveIntensity: 0.9, roughness: 0.1, metalness: 0.3, fog: false });
    const gpane = om(boxGeo(0.04, 0.8, 0.62), glassM, HX + 0.51, p[0] + 0.45, Z + p[1]);
    om(boxGeo(0.07, 0.9, 0.07), frameM, HX + 0.52, p[0] + 0.45, Z + p[1] - 0.34); om(boxGeo(0.07, 0.9, 0.07), frameM, HX + 0.52, p[0] + 0.45, Z + p[1] + 0.34);
    om(boxGeo(0.07, 0.07, 0.75), frameM, HX + 0.52, p[0] + 0.03, Z + p[1]); om(boxGeo(0.07, 0.07, 0.75), frameM, HX + 0.52, p[0] + 0.87, Z + p[1]);
    home.windows.push({ m: gpane, mat: glassM, at: 0.4 + home.windows.length * 0.07 });
  });
  // climbing vines that grow up the front
  const vineM = outMat(0x3f6a2e, { roughness: 1 });
  for (let k = 0; k < 9; k++) { const v = om(boxGeo(0.05, 3.0, 0.32), vineM, HX + 0.56, 0, Z - 1.5 + k * 0.37); v.scale.y = 0.001; home.vines.push({ m: v, at: 0.35 + (k % 4) * 0.08 }); }
  // the car on a gravel drive, nose towards the canal
  const drive = outMat(0x9a9284, { map: T.stone.map }); const d = om(new THREE.PlaneGeometry(2.6, 4.8), drive, -6.6, 0.005, Z + 0.3); d.rotation.x = -Math.PI / 2;
  const car = new THREE.Group(); car.position.set(-6.6, 0, Z + 0.3); outside.add(car); home.car = car;
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xb01c22, roughness: 0.25, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.05, fog: false, emissive: 0x3a0808, emissiveIntensity: 0.3 });
  home.paint = paint;
  om(new RoundedBoxGeometry(1.75, 0.62, 4.3, 4, 0.18), paint, 0, 0.55, 0, car);
  om(new RoundedBoxGeometry(1.55, 0.55, 2.2, 4, 0.2), paint, 0, 1.08, -0.2, car);
  const glassCar = new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.05, metalness: 0.6, fog: false });
  home.carGlass = glassCar;
  om(new RoundedBoxGeometry(1.58, 0.42, 1.9, 3, 0.15), glassCar, 0, 1.12, -0.2, car);
  const tyre = outMat(0x141414, { roughness: 0.9, emissiveIntensity: 0.05 });
  home.tyres = [];
  [[-0.82, -1.35], [0.82, -1.35], [-0.82, 1.35], [0.82, 1.35]].forEach(function (p) { const w = om(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 20), tyre, p[0], 0.33, p[1], car); w.rotation.z = Math.PI / 2; home.tyres.push(w); om(new THREE.CylinderGeometry(0.17, 0.17, 0.26, 14), outMat(0xb8b8b8, { metalness: 0.8, roughness: 0.3 }), p[0], 0.33, p[1], car).rotation.z = Math.PI / 2; });
  [-0.6, 0.6].forEach(function (x) { mesh(new THREE.BoxGeometry(0.3, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0xfff4d0, fog: false }), x, 0.65, -2.16, car); mesh(new THREE.BoxGeometry(0.3, 0.08, 0.04), new THREE.MeshBasicMaterial({ color: 0x8a1010, fog: false }), x, 0.68, 2.16, car); });
  const weedM = outMat(0x6a8a3a, { roughness: 1 }), r = seeded(61);
  for (let k = 0; k < 40; k++) { const w = om(new THREE.ConeGeometry(0.06, 0.6, 4), weedM, -6.6 + (r() - 0.5) * 2.6, 0, Z + 0.3 + (r() - 0.5) * 4.6); w.scale.setScalar(0.001); home.weeds.push({ m: w, at: 0.3 + r() * 0.5, s: 0.6 + r() }); }
})();

// Window 4: a blossom tree across the canal, and your reflection on the glass.
const reflection = (function () {
  const Z = WIN.z[3], bark = surface(TX.bark(), { roughness: 0.95, color: 0xd8c8b8 });
  bark.fog = false;
  const tree = new THREE.Group(); tree.position.set(-6.4, 0, Z - 0.4); outside.add(tree);
  const r = seeded(83), tips = [];
  (function grow(from, dir, len, rad, depth) {
    const to = from.clone().addScaledVector(dir, len);
    const seg = om(new THREE.CylinderGeometry(rad * 0.7, rad, len, 8), bark, (from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2, tree);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    if (depth >= 3) { tips.push(to); return; }
    for (let k = 0; k < (depth ? 2 : 3); k++) {
      const a = r() * Math.PI * 2 + k * 2.1, tilt = 0.5 + r() * 0.4;
      grow(to, new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt)).add(dir.clone().multiplyScalar(0.6)).normalize(), len * 0.66, rad * 0.62, depth + 1);
    }
  })(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 1.6, 0.16, 0);
  const bm = blossomMat.clone(); bm.fog = false; bm.emissive = new THREE.Color(0xffffff); bm.emissiveMap = blossomMat.map; bm.emissiveIntensity = 0.2;
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7), bm, tips.length * 24);
  const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3();
  let i = 0;
  tips.forEach(function (tp) { for (let k = 0; k < 24; k++) { e.set(r() * 3, r() * 3, r() * 3); q.setFromEuler(e); const s = 0.7 + r() * 0.6; sc.set(s, s, s); mm.compose(tp.clone().add(new THREE.Vector3((r() - 0.5) * 1.8, (r() - 0.3) * 1.0, (r() - 0.5) * 1.8)), q, sc); leaves.setMatrixAt(i++, mm); } });
  leaves.castShadow = true; leaves.customDepthMaterial = blossomDepth;
  tree.add(leaves);
  // the reflection: you, in the robe, faint on the glass; it ages with the years
  const ghost = avatar.clone();
  ghost.traverse(function (o) { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.26; o.material.depthWrite = false; o.castShadow = false; } });
  ghost.visible = false;
  scene.add(ghost);
  const skins = [];
  ghost.traverse(function (o) { if (o.isMesh && o.material.sheenColor && o.material.color.getHex() === 0xb88c68) skins.push(o.material); });
  return { ghost: ghost, skins: skins, z: Z };
})();

function updateOutside(t, dt) {
  const on = player.z < 4.5 && player.z > -13;          // only from the hallway and its doorways
  outside.visible = on;
  if (!on) { reflection.ghost.visible = false; return; }
  for (let i = 0; i < 4; i++) ages[i] = ageAt((t / 42 + i * 0.27) % 1);
  // friends: hair greys, backs bend, chairs empty one by one, candles burn down, bulbs fail
  const a0 = ages[0];
  party.people.forEach(function (p, i) {
    const here = 1 - sstep(p.leave - 0.03, p.leave + 0.03, a0);
    p.g.visible = true;
    p.body.visible = here > 0.5;
    p.hair.color.copy(p.hair0).lerp(cA.setHex(0xd8d4ce), sstep(0.15, 0.7, a0));
    p.cloth.color.copy(p.cloth0).lerp(cA.setHex(0x8a847c), a0 * 0.4);
    p.cloth.emissive.copy(p.cloth.color);
    p.skin.color.copy(p.skin0).lerp(cA.setHex(0xd8c8bc), a0 * 0.25);
    p.body.rotation.x = a0 * 0.22;
    p.body.position.y = -a0 * 0.05;
    const talk = Math.sin(t * 1.5 + p.ph);
    p.head.rotation.set(Math.sin(t * 0.9 + p.ph) * 0.12 + a0 * 0.2, Math.sin(t * 0.6 + p.ph) * 0.35, 0);
    p.arm.rotation.x = -0.4 - Math.max(0, Math.sin(t * 0.8 + p.ph * 2)) * 0.9 * (1 - a0 * 0.6);
    p.fore.rotation.x = -0.3 + talk * 0.25;
  });
  party.bulbs.forEach(function (b) { const lit = b.off > a0 * 0.9; b.m.material.color.setHex(lit ? 0xffe2a0 : 0x3a3430); b.g.visible = lit; });
  party.candles.forEach(function (c) { const k = 1 - a0 * 0.85; c.c.scale.y = k; c.c.position.y = 0.78 + 0.15 * k; c.f.position.y = 0.8 + 0.3 * k; c.f.visible = a0 < 0.96; });
  party.glasses.forEach(function (g, i) { g.w.visible = party.people[Math.min(i, 4)].body.visible; });
  // the house and car: paint fades and rusts, roof tiles slip, windows go dark, weeds and vines grow
  const a1 = ages[1];
  home.wall.color.copy(home.wall0).lerp(cA.setHex(0x9a9488), a1); home.wall.emissive.copy(home.wall.color);
  home.tileM.color.copy(home.tile0).lerp(cA.setHex(0x5a4a44), a1);
  home.tiles.forEach(function (tl) { const gone = sstep(tl.at, tl.at + 0.06, a1); tl.m.visible = gone < 0.95; tl.m.position.y = tl.y0 - gone * 0.4; });
  home.windows.forEach(function (w) { const dark = sstep(w.at, w.at + 0.05, a1); w.mat.emissiveIntensity = 0.9 * (1 - dark); w.m.visible = a1 < w.at + 0.35; });
  home.vines.forEach(function (v) { const g = sstep(v.at, 0.95, a1); v.m.scale.y = Math.max(0.001, g); v.m.position.y = 1.5 * g; });
  home.weeds.forEach(function (w) { w.m.scale.setScalar(Math.max(0.001, sstep(w.at, 1, a1) * w.s)); w.m.position.y = 0.3 * w.m.scale.y; });
  home.paint.color.setHex(0xb01c22).lerp(cA.setHex(0x6a4a3a), a1);
  home.paint.clearcoat = 1 - a1; home.paint.roughness = 0.25 + a1 * 0.65; home.paint.metalness = 0.5 - a1 * 0.4;
  home.carGlass.color.setHex(0x1a2028).lerp(cA.setHex(0x6a6a5a), a1 * 0.7);
  home.tyres.forEach(function (w) { w.scale.x = 1 - sstep(0.4, 0.8, a1) * 0.25; });
  home.car.position.y = -sstep(0.4, 0.8, a1) * 0.08;
  // the city: towers rise and shine, then go dark, break and are taken back by trees
  const a2 = ages[2], grow = sstep(0, 0.22, a2), decay = sstep(0.38, 0.72, a2), wild = sstep(0.6, 0.92, a2);
  towers.forEach(function (tw) {
    const k = Math.max(0.001, grow * (1 - decay * (0.2 + tw.cut * 0.6)));
    tw.m.scale.y = k; tw.m.position.y = tw.h * k / 2;
    tw.mat.emissiveIntensity = 0.45 * (1 - decay) * (0.8 + 0.2 * Math.sin(t * 0.5 + tw.cut * 6));
    tw.mat.color.copy(tw.base).lerp(cA.setHex(0x5a5650), decay);
  });
  greenery.forEach(function (g) { g.m.scale.setScalar(Math.max(0.001, sstep(g.at * 0.5, 1, wild) * g.s)); });
  outside.userData.water.material.emissiveIntensity = 0.5 + 0.1 * Math.sin(t * 0.7);
  // the reflection: only when you stand at the last window
  const near = Math.abs(view.pz - reflection.z) < 0.9 && view.px < 0.9;
  reflection.ghost.visible = near;
  if (near) {
    const a3 = ages[3];
    reflection.ghost.position.set(-3.96 - view.px, -a3 * 0.08, view.pz);
    reflection.ghost.rotation.set(a3 * 0.12, -view.yaw, 0);
    reflection.skins.forEach(function (m) { m.color.setHex(0xb88c68).lerp(cA.setHex(0xd8ccc4), a3 * 0.6); });
  }
}

// ---------------------------------------------------------------------------
// Stations: where you stand (vp), what you look at, and the route between them
// ---------------------------------------------------------------------------
const LAYOUT = {
  river: { vp: [0, 25.8], look: [1.2, 1.4, 13.1], via: [], panel: [-1.25, 2.0, 22.4] },
  boat: { vp: [0, 23.0], look: [0, 0.4, 20.6], via: [], panel: [1.25, 1.7, 20.3] },
  coffin: { vp: [0, 10.5], look: [0, 0.5, 8.4], via: [[0, 13]], panel: [0, 1.75, 7.1] },
  fire: { vp: [-2.6, 5.7], look: [-4.2, 0.8, 4.2], via: [[-1.6, 8.6]], panel: [-3.3, 1.8, 3.5] },
  robe: { vp: [2.6, 5.7], look: [4.2, 1.2, 4.2], via: [], panel: [3.3, 1.8, 3.5] },
  windows: { vp: [0, -3], look: [-1.5, 1.65, -4.3], via: [[0, 4.2], [0, 2.0]], panel: [1.1, 1.7, -5.2] },
  mirrors: { vp: [0, -12.6], look: [-4.9, 1.6, -13], via: [[0, -9.4]], panel: [2.4, 1.8, -15.6] },
  incense: { vp: [0, -21.2], look: [0, 1.2, HZ], via: [[0, -16.4], [0, -18.6]], panel: [-1.8, 1.9, -24.2] },
  giving: { vp: [-3.42, -23.02], look: [-4.89, 0.75, -22.18], via: [[-1.6, -21.6]], panel: [-4.39, 1.9, -21.31] },
  ethics: { vp: [3.42, -23.02], look: [4.89, 0.85, -22.18], via: [[-1.6, -21.6], [1.6, -21.6]], panel: [4.39, 1.9, -21.31] },
  patience: { vp: [-3.5, -24.3], look: [-5.5, 0.1, HZ], via: [[1.6, -21.6], [0, -22.2]], panel: [-5.07, 1.5, -26.22] },
  joy: { vp: [4.23, -24.87], look: [7.0, 1.7, -23.27], via: [[-1.2, -23.2], [1.2, -23.2]], panel: [7.18, 1.5, -24.78] },
  concentration: { vp: [-3.42, -26.98], look: [-4.89, 0.75, -27.83], via: [[1.2, -26.4], [-1.2, -26.0]], panel: [-4.39, 2.0, -28.7] },
  wisdom: { vp: [3.25, -26.88], look: [4.68, 1.15, -27.7], via: [[-1.2, -26.0], [1.2, -26.0]], panel: [4.18, 2.0, -28.57] },
  palace: { vp: [0, -37.0], look: [0, 1.3, -41.65], via: [[0, -30.4], [0, -33.0]], panel: [-1.9, 2.2, -40.4] },
  book: { vp: [-2.6, -40.0], look: [-4.1, 0.9, -40.9], via: [], panel: [-4.3, 1.9, -39.6] },
  lamps: { vp: [3.9, -42.4], look: [5.9, 0.8, -42], via: [[0, -39.0], [2.6, -39.8]], panel: [5.4, 2.2, -43.6] },
  stages: { vp: [0, -44.75], look: [0, 1.4, -46.4], via: [[2.2, -44.4]], panel: [1.5, 2.5, -45.6] },
  fountain: { vp: [0, -58.7], look: [0, 1.2, FZ], via: [[0, -47.6], [0, -50.5], [0, -54]], panel: [2.3, 2.6, -62.8] }
};
// Doors open when every station of the room before them has been visited.
const GATES = {
  Y: { needs: ['coffin', 'fire', 'robe'], name: 'yellow' },
  B: { needs: ['windows', 'mirrors'], name: 'blue' },
  R: { needs: ['incense', 'giving', 'ethics', 'patience', 'joy', 'concentration', 'wisdom'], name: 'red' },
  X: { needs: ['palace', 'book', 'lamps', 'stages'], name: 'light' }
};

// Markers: a small floating light above each station not yet visited
STATIONS.forEach(function (s) {
  const L = LAYOUT[s.id];
  s.layout = L;
  s.marker = glow(0xffd88a, 0.12, L.look[0], L.look[1] + 0.75, L.look[2], 0.4);
});

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
const player = { x: 0, z: 27.6, yaw: 0, pitch: -0.04 };
let visited = {};
let crossed = false;
let started = false;
let auto = null;       // { path: [[x,z]...], i, station }
let crossing = null;   // { t }
const trail = [];

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ visited: Object.keys(visited), crossed: crossed })); } catch (e) {}
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && Array.isArray(s.visited)) { s.visited.forEach(function (id) { if (byId[id]) visited[id] = true; }); crossed = !!s.crossed; }
  } catch (e) {}
}

function gateReady(g) { return GATES[g].needs.every(function (id) { return visited[id]; }); }

function applyProgress(instant) {
  STATIONS.forEach(function (s) { s.marker.visible = !visited[s.id]; });
  Object.keys(GATES).forEach(function (g) {
    if (gateReady(g) && !openGates[g]) openDoor(g, instant);
  });
  if (visited.incense) smoke.lit = 1;
  if (crossed) boat.position.set(0, 0, 15.2);
}

function openDoor(g, instant) {
  openGates[g] = true;
  const d = doors[g];
  if (!d) return;
  if (instant) {
    if (d.swing) { d.leaves[0].rotation.y = 1.5; d.leaves[1].rotation.y = -1.5; }
    else d.mesh.visible = false;
    return;
  }
  d.opening = true;
  toast(g === 'Y' ? 'The curtain lifts' : 'The ' + GATES[g].name + ' door opens');
}

function resumePosition() {
  // Stand at the last visited station's spot, facing what's there.
  let last = null;
  STATIONS.forEach(function (s) { if (visited[s.id]) last = s; });
  if (!crossed || !last || last.index < 2) {
    if (crossed) { player.x = 0; player.z = 12.6; player.yaw = 0; }
    return;
  }
  player.x = last.layout.vp[0]; player.z = last.layout.vp[1];
  faceTowards(last.layout.look, true);
}

function faceTowards(look, instant) {
  const dx = look[0] - player.x, dz = look[2] - player.z;
  const yaw = Math.atan2(-dx, -dz);
  if (instant) player.yaw = yaw;
  return yaw;
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const hud = {
  where: document.getElementById('lr-where'),
  toast: document.getElementById('lr-toast'),
  guideBtn: document.getElementById('lr-guide'),
  start: document.getElementById('lr-start'),
  begin: document.getElementById('lr-begin'),
  joy: document.getElementById('lr-joy'),
  knob: document.getElementById('lr-knob')
};
let toastTimer;
function toast(msg) {
  hud.toast.textContent = msg;
  hud.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { hud.toast.classList.remove('show'); }, 3000);
}

function zoneName(z) {
  if (z > 22.4) return 'The forest';
  if (z > 11.6) return 'The river';
  if (z > 2.6) return 'Triangle room · lesser scope';
  if (z > -9) return 'Hallway of windows · medium scope';
  if (z > -17.5) return 'Room of mirrors · medium scope';
  if (z > -32.2) return 'Hexagon · great scope';
  if (z > -49.2) return 'Crystal hall · the Diamond Way';
  return 'The courtyard';
}
let lastZone = '';
function updateHud() {
  const z = zoneName(player.z);
  if (z !== lastZone) {
    const parts = z.split(' · ');
    hud.where.innerHTML = '';
    const name = document.createElement('span'); name.className = 'lr-room'; name.textContent = parts[0];
    hud.where.appendChild(name);
    if (parts[1]) { const sc = document.createElement('span'); sc.className = 'lr-scope mono'; sc.textContent = parts[1]; hud.where.appendChild(sc); }
    lastZone = z;
    if (started) {
      hud.where.classList.add('show');
      clearTimeout(updateHud.timer);
      updateHud.timer = setTimeout(function () { hud.where.classList.remove('show'); }, 4200);
    }
  }
  // the room's name steps aside while a station's words are showing
  hud.where.style.opacity = STATIONS.some(function (s) { return s.fade > 0.15; }) ? '0' : '';
  const next = nextStation();
  hud.guideBtn.hidden = !next || !!crossing;
}

// ---------------------------------------------------------------------------
// Words: each station's text appears beside it as flat, quiet type (the same
// monospaced voice as the controls), fading in line by line as you come close.
// Lingering a moment counts as reading it. In bright rooms the type turns dark.
// ---------------------------------------------------------------------------
const wordsLayer = document.getElementById('lr-words');
const projected = new THREE.Vector3();
function buildText(s) {
  const el = document.createElement('div');
  el.className = 'lr-word';
  el.setAttribute('aria-hidden', 'true');
  const parts = [];
  function line(cls, text) { const d = document.createElement('div'); d.className = cls; d.textContent = text; el.appendChild(d); parts.push(d); }
  line('w-title', s.title);
  s.body.forEach(function (p) { line('w-body', p); });
  if (s.reflection) line('w-q', s.reflection);
  if (s.hint) line('w-hint', '→ ' + s.hint);
  wordsLayer.appendChild(el);
  s.word = el;
  s.wordParts = parts;
  const P = s.layout.panel, L = s.layout;
  s.anchor = new THREE.Vector3(P[0], P[1], P[2]);
  s.anchorNarrow = new THREE.Vector3(L.look[0] + (P[0] - L.look[0]) * 0.45, P[1], L.look[2] + (P[2] - L.look[2]) * 0.45);
}
STATIONS.forEach(function (s) { s.fade = 0; s.dwell = 0; buildText(s); });

function placeWord(s) {
  const W = stage.clientWidth, H = stage.clientHeight;
  projected.copy(W < 600 ? s.anchorNarrow : s.anchor).project(camera);
  if (projected.z > 1) { s.word.style.visibility = 'hidden'; return; }
  const w = s.word.offsetWidth, h = s.word.offsetHeight;
  let x = (projected.x * 0.5 + 0.5) * W, y = (-projected.y * 0.5 + 0.5) * H;
  x = clamp(x, 16 + w / 2, W - 16 - w / 2);
  y = clamp(y, 72 + h / 2, H - 120 - h / 2);
  s.word.style.visibility = 'visible';
  s.word.style.transform = 'translate(' + Math.round(x - w / 2) + 'px,' + Math.round(y - h / 2) + 'px)';
  s.box = { x: x - w / 2, y: y - h / 2, w: w, h: h };
}

function panelReach(s) {
  const L = s.layout;
  const dv = Math.hypot(L.vp[0] - player.x, L.vp[1] - player.z);
  const dl = Math.hypot(L.look[0] - player.x, L.look[2] - player.z) - 0.9;
  return Math.min(dv, dl);
}
function updatePanels(dt) {
  // only the nearest station speaks, so neighbouring texts never overlap
  let nearest = null, best = Infinity;
  STATIONS.forEach(function (s) { const r = panelReach(s); if (r < best) { best = r; nearest = s; } });
  STATIONS.forEach(function (s) {
    let target = 0;
    const locked = (s.index >= 2 && !crossed) || (s.id === 'boat' && crossed) || crossing;
    if (!locked && s === nearest) target = clamp((2.7 - panelReach(s)) / 1.3, 0, 1);
    s.fade += (target - s.fade) * Math.min(1, dt * (target > s.fade ? 1.1 : 2.2));
    const on = s.fade > 0.01;
    if (!on) { if (s.word.style.display !== 'none') s.word.style.display = 'none'; s.dwell = 0; return; }
    s.word.style.display = 'block';
    const n = s.wordParts.length;
    for (let i = 0; i < n; i++) {
      const k = clamp(s.fade * (1 + n * 0.3) - i * 0.3, 0, 1);
      s.wordParts[i].style.opacity = (k * k * (3 - 2 * k)).toFixed(3);
    }
    s.word.style.setProperty('--halo', clamp(s.fade * 1.6, 0, 1).toFixed(3));
    placeWord(s);
    if (s.fade > 0.85 && !visited[s.id]) {
      s.dwell += dt;
      if (s.dwell > 2.5) markVisited(s);
    } else s.dwell = 0;
  });
}

function markVisited(s) {
  visited[s.id] = true;
  s.marker.visible = false;
  if (s.id === 'incense') smoke.lit = Math.max(smoke.lit, 0.001);
  Object.keys(GATES).forEach(function (g) { if (!openGates[g] && gateReady(g)) openDoor(g); });
  if (s.id === 'fountain') toast('You’ve walked the whole path. Stay as long as you like.');
  save();
  updateHud();
}

// Step into the boat by walking to the water's edge once its words are showing.
function checkBoat() {
  if (crossed || crossing || byId.boat.fade < 0.5) return;
  if (player.z < 22.95 && Math.abs(player.x) < 1.6) {
    if (!visited.boat) markVisited(byId.boat);
    startCrossing();
  }
}

// ---------------------------------------------------------------------------
// The river crossing
// ---------------------------------------------------------------------------
function startCrossing() {
  crossing = { t: 0, from: [player.x, player.z] };
}
function updateCrossing(dt) {
  crossing.t += dt;
  const t = crossing.t;
  if (t < 1.2) {                               // step into the boat
    const k = ease(t / 1.2);
    player.x = lerp(crossing.from[0], 0, k);
    player.z = lerp(crossing.from[1], 20.9, k);
    player.yaw = lerpAngle(player.yaw, 0, 0.08);
  } else if (t < 7.2) {                        // glide across
    const k = ease((t - 1.2) / 6);
    boat.position.z = lerp(20.6, 15.2, k);
    player.x = 0; player.z = boat.position.z + 0.3;
    player.yaw = lerpAngle(player.yaw, 0, 0.05);
  } else if (t < 8.6) {                        // step onto the landing
    const k = ease((t - 7.2) / 1.4);
    player.z = lerp(15.5, 13.2, k);
  } else {
    crossing = null;
    crossed = true;
    trail.length = 0;
    save();
    toast('Your guide walks with you now');
  }
}

// ---------------------------------------------------------------------------
// Auto-walk ("Guide me")
// ---------------------------------------------------------------------------
function nextStation() {
  for (let i = 0; i < STATIONS.length; i++) if (!visited[STATIONS[i].id]) return STATIONS[i];
  return null;
}
function routeTo(target) {
  // The route is every station's via points and standing spot, in walking order.
  const nodes = [];
  STATIONS.forEach(function (s) {
    s.layout.via.forEach(function (p) { nodes.push({ p: p, s: null }); });
    nodes.push({ p: s.layout.vp, s: s });
  });
  let end = nodes.findIndex(function (n) { return n.s === target; });
  // start at the nearest node at or before the target
  let best = 0, bd = Infinity;
  for (let i = 0; i <= end; i++) {
    const d = Math.hypot(nodes[i].p[0] - player.x, nodes[i].p[1] - player.z);
    if (d < bd) { bd = d; best = i; }
  }
  const path = [];
  for (let i = best; i <= end; i++) path.push(nodes[i].p);
  return path;
}
function startAuto() {
  if (crossing) return;
  if (!crossed && visited.boat) { auto = null; startCrossing(); return; }
  const s = nextStation();
  if (!s) return;
  if (s.index >= 2 && !crossed) return;
  if (auto && auto.station === s) return;
  auto = { path: routeTo(s), i: 0, station: s };
}
hud.guideBtn.addEventListener('click', function () { startAuto(); canvas.focus({ preventScroll: true }); });

function updateAuto(dt) {
  const target = auto.path[auto.i];
  if (!target) {
    const want = faceTowards(auto.station.layout.look);
    player.yaw = lerpAngle(player.yaw, want, 0.12);
    player.pitch = lerp(player.pitch, -0.12, 0.1);
    if (Math.abs(angleDiff(player.yaw, want)) < 0.03) auto = null;
    return;
  }
  const dx = target[0] - player.x, dz = target[1] - player.z, d = Math.hypot(dx, dz);
  if (d < 0.08) { auto.i++; return; }
  const step = Math.min(d, 2.6 * dt);
  player.x += dx / d * step; player.z += dz / d * step;
  player.yaw = lerpAngle(player.yaw, Math.atan2(-dx, -dz), 0.08);
  player.pitch = lerp(player.pitch, -0.04, 0.05);
}

// ---------------------------------------------------------------------------
// Input: keyboard, drag-to-look, touch joystick
// ---------------------------------------------------------------------------
const keys = {};
const joy = { x: 0, y: 0, id: null };
window.addEventListener('keydown', function (e) {
  if (!started) return;
  if (e.target.matches && e.target.matches('input, textarea')) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].indexOf(e.key) >= 0) e.preventDefault();
  if (e.key === 'g' || e.key === 'G') { startAuto(); return; }
  keys[e.code] = true;
  auto = null;
});
window.addEventListener('keyup', function (e) { keys[e.code] = false; });
window.addEventListener('blur', function () { for (const k in keys) keys[k] = false; });

let drag = null;
canvas.addEventListener('pointerdown', function (e) {
  if (!started) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', function (e) {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
  const k = e.pointerType === 'touch' ? 0.006 : 0.0042;
  player.yaw -= dx * k;
  player.pitch = clamp(player.pitch - dy * k * 0.8, -1.1, 1.1);
  if (drag.moved > 6) auto = null;
});
function endDrag(e) {
  if (!drag || drag.id !== e.pointerId) return;
  drag = null;
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

hud.joy.addEventListener('pointerdown', function (e) {
  joy.id = e.pointerId; hud.joy.setPointerCapture(e.pointerId); moveJoy(e); auto = null;
});
hud.joy.addEventListener('pointermove', function (e) { if (joy.id === e.pointerId) moveJoy(e); });
function endJoy(e) { if (joy.id !== e.pointerId) return; joy.id = null; joy.x = joy.y = 0; hud.knob.style.transform = ''; }
hud.joy.addEventListener('pointerup', endJoy);
hud.joy.addEventListener('pointercancel', endJoy);
function moveJoy(e) {
  const r = hud.joy.getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  joy.x = x; joy.y = y;
  hud.knob.style.transform = 'translate(' + (x * 34) + 'px,' + (y * 34) + 'px)';
}

// ---------------------------------------------------------------------------
// Movement
// ---------------------------------------------------------------------------
function move(dt) {
  let f = 0, s = 0, turn = 0;
  if (keys.KeyW || keys.ArrowUp) f += 1;
  if (keys.KeyS || keys.ArrowDown) f -= 1;
  if (keys.KeyA) s -= 1;
  if (keys.KeyD) s += 1;
  if (keys.ArrowLeft || keys.KeyQ) turn += 1;
  if (keys.ArrowRight) turn -= 1;
  f -= joy.y; s += joy.x * 0.8;
  player.yaw += turn * 1.9 * dt;
  const mag = Math.hypot(f, s);
  if (mag < 0.01) return;
  if (mag > 1) { f /= mag; s /= mag; }
  const tiptoe = player.z < -9 && player.z > -17;
  const speed = (tiptoe ? 1.5 : 3.0) * dt;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
  const nx = player.x + (fx * f + rx * s) * speed, nz = player.z + (fz * f + rz * s) * speed;
  if (walkable(nx, nz)) { player.x = nx; player.z = nz; }
  else if (walkable(nx, player.z)) player.x = nx;
  else if (walkable(player.x, nz)) player.z = nz;
  if (tiptoe && !move.warned) { move.warned = true; toast('Tiptoe — the floor is full of glass'); }
}

// ---------------------------------------------------------------------------
// Atmosphere: colour, fog and light change as you move inward
// ---------------------------------------------------------------------------
const ZONES = [
  // z,    background, fog,   hemi, moon, sun, stars
  [30,   0x0a0f1e, 0.024, 0.75, 1.10, 0.0, 1],
  [12.5, 0x0a0f1e, 0.022, 0.40, 1.05, 0.0, 1],
  [10.5, 0x0d0a08, 0.045, 0.12, 0.00, 0.0, 0],
  [2.5,  0x0d0a08, 0.045, 0.14, 0.00, 0.0, 0],
  [-18,  0x1a130e, 0.030, 0.70, 0.00, 0.0, 0],
  [-31,  0x221d22, 0.030, 0.65, 0.00, 0.0, 0],
  [-36,  0xb4c2d8, 0.016, 1.05, 0.00, 0.0, 0],
  [-48,  0xd4d2cc, 0.016, 1.10, 0.00, 0.0, 0],
  [-55,  0xe8dcc6, 0.006, 0.95, 0.00, 3.2, 0]
];
const cA = new THREE.Color(), cB = new THREE.Color();
function atmosphere(z) {
  let i = 0;
  while (i < ZONES.length - 2 && z < ZONES[i + 1][0]) i++;
  const a = ZONES[i], b = ZONES[i + 1];
  const k = clamp((a[0] - z) / (a[0] - b[0]), 0, 1);
  cA.setHex(a[1]); cB.setHex(b[1]); cA.lerp(cB, k);
  scene.background.copy(cA);
  scene.fog.color.copy(cA);
  scene.fog.density = lerp(a[2], b[2], k);
  hemi.intensity = lerp(a[3], b[3], k);
  moon.intensity = lerp(a[4], b[4], k);
  sun.intensity = lerp(a[5], b[5], k);
  const hk = clamp((11 - z) / 1.5, 0, 1) * clamp((z + 19.5) / 1.5, 0, 1);
  hallSun.intensity = 4.2 * hk;
  const xk = clamp((-15.5 - z) / 2, 0, 1) * clamp((z + 36) / 2, 0, 1);
  hexSun.intensity = 150 * xk;
  joySun.intensity = 45 * xk;
  shaftMat.opacity = hk;
  sunDust.points.material.opacity = 0.7 * hk;
  const st = lerp(a[6], b[6], k);
  stars.material.opacity = 0.85 * st;
  moonDisc.material.opacity = st;
  moonHalo.material.opacity = 0.25 * st;
  const ck = clamp((-z - 47) / 6, 0, 1);              // how far into the open courtyard
  skyDome.material.opacity = ck;
  skyDome.visible = ck > 0.01;
  mountains.material.opacity = ck; mountains.visible = ck > 0.01;
  sunDisc.material.opacity = 0.55 * ck;
  hemi.color.setHex(0x8fa2d4).lerp(cB.setHex(0xd6e4f4), ck);
  hemi.groundColor.setHex(0x2a2418).lerp(cB.setHex(0x9a8060), ck);
  renderer.toneMappingExposure = lerp(1.05, 1.15, clamp((-z - 30) / 25, 0, 1));
}

// ---------------------------------------------------------------------------
// The loop
// ---------------------------------------------------------------------------
const clock = new THREE.Clock();
const view = { yaw: 0, pitch: 0, px: 0, pz: 0, speed: 0, phase: 0 };
let viewTick = 0;
function frame() {
  const raw = clock.getDelta();
  step(Math.min(raw, 0.05), clock.elapsedTime, true);
  adaptResolution(raw);
}
// Keep the walk smooth on big screens and slower machines: if frames run slow for a couple
// of seconds, draw at a slightly lower resolution; when there's headroom, sharpen again.
const perf = { acc: 0, n: 0, pr: 0, max: 0 };
function adaptResolution(raw) {
  if (!perf.max) perf.pr = perf.max = renderer.getPixelRatio();
  if (raw > 0.25) return;                       // a hidden tab or a hiccup, not a trend
  perf.acc += raw; perf.n++;
  if (perf.acc < 2) return;
  const avg = perf.acc / perf.n;
  perf.acc = perf.n = 0;
  let pr = perf.pr;
  if (avg > 0.026) pr = Math.max(0.7, pr - 0.15);
  else if (avg < 0.015) pr = Math.min(perf.max, pr + 0.1);
  if (Math.abs(pr - perf.pr) > 0.01) { perf.pr = pr; renderer.setPixelRatio(pr); resize(); }
}
// One tick of the world; tests can run it without drawing.
function step(dt, t, render) {

  if (started) {
    if (crossing) updateCrossing(dt);
    else if (auto) updateAuto(dt);
    else { move(dt); checkBoat(); }
  }

  // guide follows along your trail once you've crossed
  const last = trail[trail.length - 1];
  if (!last || Math.hypot(last[0] - player.x, last[1] - player.z) > 0.25) { trail.push([player.x, player.z]); if (trail.length > 60) trail.shift(); }
  if (crossed && !crossing) {
    let target;
    const seat = player.z < -35.6 && player.z > -46.6 && !(visited.stages && player.z < -44.3);
    if (seat) target = [THRONE.x, THRONE.z + 0.75];
    else if (visited.fountain && player.z < -54) target = [1.4, -59.4];
    else {
      let acc = 0; target = trail[0];
      for (let i = trail.length - 1; i > 0; i--) {
        acc += Math.hypot(trail[i][0] - trail[i - 1][0], trail[i][1] - trail[i - 1][1]);
        if (acc > 1.9) { target = trail[i - 1]; break; }
      }
    }
    if (target) {
      const dx = target[0] - guide.position.x, dz = target[1] - guide.position.z, d = Math.hypot(dx, dz);
      if (d > 0.05) {
        guide.position.x += dx * Math.min(1, dt * 2.2);
        guide.position.z += dz * Math.min(1, dt * 2.2);
      }
      guide.rotation.y = Math.atan2(player.x - guide.position.x, player.z - guide.position.z);
    }
    if (seat && guide.visible && Math.hypot(guide.position.x - THRONE.x, guide.position.z - THRONE.z - 0.75) < 0.3) { guide.visible = false; teacher.visible = true; teacherLight.intensity = 12; }
    if (!seat && teacher.visible) { teacher.visible = false; teacherLight.intensity = 0; guide.visible = true; guide.position.set(THRONE.x + 0.6, 0, THRONE.z + 0.75); }
    updateSeeds(dt);
  } else if (crossing && crossing.t > 7.2) {
    guide.position.z = lerp(guide.position.z, 12.4, dt * 2);
  }
  guide.position.y = Math.sin(t * 1.6) * 0.02;

  // camera: eased look, a slight sway when walking
  view.yaw = lerpAngle(view.yaw, player.yaw, Math.min(1, dt * 12));
  view.pitch += (player.pitch - view.pitch) * Math.min(1, dt * 12);
  const sp = Math.hypot(player.x - view.px, player.z - view.pz) / Math.max(dt, 1e-4);
  view.px = player.x; view.pz = player.z;
  view.speed += (Math.min(sp, 3) - view.speed) * Math.min(1, dt * 6);
  view.phase += dt * view.speed * 2.6;
  const bob = Math.sin(view.phase * 2) * 0.022 * (view.speed / 3);
  const seated = crossing && crossing.t > 1.2 && crossing.t < 7.2;
  camera.position.set(player.x, EYE + (seated ? -0.45 : 0) + bob, player.z);
  camera.rotation.y = view.yaw;
  camera.rotation.x = view.pitch;
  camera.rotation.z = Math.sin(view.phase) * 0.004 * (view.speed / 3) + (seated ? Math.sin(t * 0.8) * 0.01 : 0);
  atmosphere(player.z);

  // animation
  const outside = player.z > 9.5;
  water.visible = outside;
  water.material.uniforms.time.value += dt * 0.45;
  boat.position.y = -0.12 + Math.sin(t * 1.1) * 0.025;
  boat.rotation.z = Math.sin(t * 0.8) * 0.012;
  lantern.intensity = 3.2 + Math.sin(t * 7) * 0.15 + Math.sin(t * 17) * 0.08;
  if (outside) {
    mistLayers.forEach(function (m) { m.position.x += m.userData.speed * dt; if (m.position.x > 40) m.position.x = -40; });
    fireflies.parts.forEach(function (f, i) {
      fireflies.pos[i * 3] = f.x + Math.sin(t * f.s + f.p) * 0.8;
      fireflies.pos[i * 3 + 1] = f.y + Math.sin(t * f.s * 1.3 + f.p * 2) * 0.3;
      fireflies.pos[i * 3 + 2] = f.z + Math.cos(t * f.s * 0.9 + f.p) * 0.8;
    });
    fireflies.points.geometry.attributes.position.needsUpdate = true;
    fireflies.points.material.opacity = 0.55 + Math.sin(t * 2.3) * 0.35;
  }
  if (player.z < 13 && player.z > 1) {
    // flame: particles rise, narrow and cool from yellow to deep orange
    const fc = flame.points.geometry.attributes.color.array;
    flame.parts.forEach(function (p, i) {
      p.t += dt / p.life;
      if (p.t > 1) { p.t = 0; p.a = Math.random() * 6.28; p.r = Math.random() * 0.22; }
      const k = p.t, r = p.r * (1 - k) * (1 - k);
      flame.pos[i * 3] = FIRE.x + Math.cos(p.a + k * 3) * r;
      flame.pos[i * 3 + 1] = 0.9 + k * 0.85 + Math.sin(t * 9 + i) * 0.01;
      flame.pos[i * 3 + 2] = FIRE.z + Math.sin(p.a + k * 3) * r;
      const fade = Math.sin(Math.PI * Math.min(1, k * 1.2));
      fc[i * 3] = 1.0 * fade; fc[i * 3 + 1] = (0.75 - 0.5 * k) * fade; fc[i * 3 + 2] = (0.35 - 0.33 * k) * fade;
    });
    flame.points.geometry.attributes.position.needsUpdate = true;
    flame.points.geometry.attributes.color.needsUpdate = true;
    embers.parts.forEach(function (p, i) {
      p.t += dt / p.life;
      if (p.t > 1) { p.t = 0; p.a = Math.random() * 6.28; p.sx = (Math.random() - 0.5) * 0.4; p.sz = (Math.random() - 0.5) * 0.4; }
      embers.pos[i * 3] = FIRE.x + Math.cos(p.a) * p.r * 0.6 + p.sx * p.t + Math.sin(t * 3 + i) * 0.03;
      embers.pos[i * 3 + 1] = 1.0 + p.t * 2.4;
      embers.pos[i * 3 + 2] = FIRE.z + Math.sin(p.a) * p.r * 0.6 + p.sz * p.t;
    });
    embers.points.geometry.attributes.position.needsUpdate = true;
    const flick = 0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 5.1) * 0.06 + (Math.random() - 0.5) * 0.06;
    fireLight.intensity = 6 * flick;
    fireGlow.material.opacity = 0.3 * flick;
    coals.mat.emissiveIntensity = 0.45 + Math.sin(t * 2.1) * 0.15 + Math.sin(t * 7.7) * 0.06;
    bugs.forEach(function (b, i) {
      b.visible = !visited.fire;
      b.position.z = b.userData.base + Math.sin(t * 0.7 + i * 1.3) * 0.05;
      b.position.x = -0.3 + Math.sin(t * 0.9 + i) * 0.03;
      b.rotation.y = Math.cos(t * 0.7 + i * 1.3) * 0.6;
    });
    robe.userData.gemMats.forEach(function (m, i) { m.emissiveIntensity = 0.1 + 0.9 * Math.pow(0.5 + 0.5 * Math.sin(t * (1.3 + i * 0.7) + i * 2), 6); });
    butterFlames.forEach(function (f, i) { const k = 1 + Math.sin(t * 11 + i * 1.9) * 0.12; f.scale.set(0.12 * k, 0.18 * k, 1); });
    dust.parts.forEach(function (d, i) {
      d.y += d.s * dt * 0.25; if (d.y > 3.4) d.y = 0.3;
      dust.pos[i * 3] = d.x + Math.sin(t * 0.2 + d.p) * 0.3;
      dust.pos[i * 3 + 1] = d.y;
      dust.pos[i * 3 + 2] = d.z + Math.cos(t * 0.17 + d.p) * 0.3;
    });
    dust.points.geometry.attributes.position.needsUpdate = true;
  }

  viewTick += dt;
  const inHall = player.z < 11 && player.z > -17.5;
  updateOutside(t, dt);
  if (inHall) {
    stirValances(t);
    sunDust.parts.forEach(function (d, i) {
      const y = WIN.y0 + d.v * (WIN.y1 - WIN.y0), maxd = Math.min(3.8, (y - 0.05) / -SUN_DIR.y, 3.3 / SUN_DIR.x);
      d.d += d.s * dt; if (d.d > maxd) d.d = 0.15;
      const z = WIN.z[d.w] - WIN.w / 2 + d.u * WIN.w;
      sunDust.pos[i * 3] = -1.9 + SUN_DIR.x * d.d + Math.sin(t * 0.3 + d.p) * 0.05;
      sunDust.pos[i * 3 + 1] = y + SUN_DIR.y * d.d + Math.sin(t * 0.21 + d.p * 2) * 0.06;
      sunDust.pos[i * 3 + 2] = z + SUN_DIR.z * d.d + Math.cos(t * 0.25 + d.p) * 0.05;
    });
    sunDust.points.geometry.attributes.position.needsUpdate = true;
  }
  const inMirrors = player.z < -8.3 && player.z > -17.4;
  avatar.visible = inMirrors;
  if (inMirrors) { avatar.position.set(view.px, 0, view.pz); avatar.rotation.y = view.yaw; }
  reflectors.forEach(function (r) { r.visible = player.z < -7 && player.z > -19; });
  lanternLight.intensity = 10 * (0.94 + Math.sin(t * 6.3) * 0.03 + Math.sin(t * 15.7) * 0.02);
  lanternGlow.material.opacity = 0.26 + Math.sin(t * 6.3) * 0.02;
  // shadow maps are only redrawn near the lights that cast them
  moon.shadow.autoUpdate = player.z > 9;
  fireLight.shadow.autoUpdate = player.z > 0 && player.z < 13;
  hallSun.shadow.autoUpdate = hallSun.intensity > 0;
  lanternLight.shadow.autoUpdate = player.z < -5 && player.z > -19;
  if (player.z < -17 && player.z > -33) drawJoy(t);

  figurines.forEach(function (fg) {
    const d = Math.hypot(player.x - fg.x, player.z - fg.z);
    if (d < 0.9) fg.wob = Math.min(1, fg.wob + dt * 4);
    fg.wob *= 0.96;
    fg.m.rotation.z = Math.sin(t * 25) * 0.15 * fg.wob;
    // a glint that comes and goes as you move around it
    const ang = Math.atan2(player.x - fg.x, player.z - fg.z);
    fg.spark.material.opacity = d < 7 ? Math.pow(Math.max(0, Math.sin(ang * 3 + fg.ph + t * 0.4)), 24) * 0.9 : 0;
  });

  // incense smoke: a thin wisp until lit, then filling the room
  if (smoke.lit > 0 && smoke.lit < 1) smoke.lit = Math.min(1, smoke.lit + dt * 0.25);
  const spread = 0.4 + smoke.lit * 6.5, density = 0.12 + smoke.lit * 0.88;
  for (let i = 0; i < SMOKE; i++) {
    const p = smoke.parts[i];
    p.age += dt;
    if (p.age > p.life) { p.age = 0; p.a = Math.random() * Math.PI * 2; }
    const k = p.age / p.life;
    const show = i / SMOKE < density;
    const r = Math.pow(k, 1.4) * spread * p.sp;
    smoke.pos[i * 3] = show ? Math.cos(p.a + k) * r : 0;
    smoke.pos[i * 3 + 1] = show ? 1.5 + k * (1.4 + smoke.lit * 2.6) : -50;
    smoke.pos[i * 3 + 2] = show ? HZ + Math.sin(p.a + k) * r : HZ;
  }
  smoke.points.geometry.attributes.position.needsUpdate = true;
  smoke.points.material.opacity = 0.2 + smoke.lit * 0.04;
  incenseLight.intensity = 0.4 + smoke.lit * 1.2;
  emberGlow.material.opacity = 0.1 + smoke.lit * 0.35 + Math.sin(t * 4) * 0.05;
  incenseTips.forEach(function (g, i) { g.material.opacity = (0.15 + smoke.lit * 0.85) * (0.8 + 0.2 * Math.sin(t * 3 + i * 1.7)); });
  const inHex = player.z < -15.5 && player.z > -36;
  pool.visible = player.z < -16 && player.z > -34;
  hexSun.shadow.autoUpdate = joySun.shadow.autoUpdate = inHex;
  diamondGlints.forEach(function (g, i) {
    const a = t * 0.6 + i * 1.57;
    g.position.set(WIS[0] + Math.cos(a) * 0.06, 1.17 + Math.sin(t * 1.3 + i) * 0.03, WIS[1] + Math.sin(a) * 0.06);
    g.material.opacity = Math.pow(Math.max(0, Math.sin(t * 1.7 + i * 2.1)), 12) * 0.9;
  });

  diamond.rotation.y = t * 0.25;
  const inCrystal = player.z < -31 && player.z > -51;
  if (inCrystal) {
    rainbows.forEach(function (rb, i) {
      const a = rb.a + t * rb.sp, r = rb.r + Math.sin(t * 0.1 + i) * 0.3;
      rb.m.position.set(Math.cos(a) * r, 0.012, CZ + Math.sin(a) * r);
      rb.m.rotation.z = -a;
      rb.m.scale.setScalar(rb.s);
      rb.m.material.opacity = 0.75 + 0.25 * Math.sin(t * 0.4 + i * 1.3);
    });
    lampFlames.forEach(function (f, i) { f.scale.y = 1.8 + Math.sin(t * 3 + i * 1.7) * 0.05; });
    quartzGlow.material.opacity = 0.18 + Math.sin(t * 0.5) * 0.04;
  }
  crownLight.intensity = inCrystal ? 14 : 0;
  crownLight.shadow.autoUpdate = inCrystal;

  if (player.z < -46) {
    paintSand();
    // water falls from the lotus bowl's rim into the basin
    for (let i = 0; i < SPRAY; i++) {
      const p = spray.parts[i];
      p.t += dt * 1.6; if (p.t > 1) { p.t = 0; p.a = Math.random() * Math.PI * 2; }
      const r = 0.62 + p.v * p.t;
      spray.pos[i * 3] = Math.cos(p.a) * r;
      spray.pos[i * 3 + 1] = 1.74 - 1.28 * p.t * p.t;
      spray.pos[i * 3 + 2] = FZ + Math.sin(p.a) * r;
    }
    spray.points.geometry.attributes.position.needsUpdate = true;
    ripples.forEach(function (rp) {
      rp.t += dt * 0.5; if (rp.t > 1) { rp.t = 0; rp.a = Math.random() * Math.PI * 2; }
      const s = 0.1 + rp.t * 0.35;
      rp.m.position.set(Math.cos(rp.a) * 0.82, 0.47, FZ + Math.sin(rp.a) * 0.82);
      rp.m.scale.set(s, s, s);
      rp.m.material.opacity = 0.12 * (1 - rp.t);
    });
    fountainWater.material.uniforms.time.value += dt * 0.6;
    stirFlags(t);
    sheetTex.offset.y = -t * 1.4;
    wheels.forEach(function (wh) {
      const d = Math.hypot(player.x - wh.x, player.z - wh.z);
      if (d < 1.1) wh.w = Math.min(4, wh.w + dt * 6);
      wh.w *= Math.pow(0.6, dt);
      wh.g.rotation.y += wh.w * dt;
    });
    petals.parts.forEach(function (p, i) {
      p.t += dt * p.s; if (p.t > 1) { p.t = 0; p.a = Math.random() * 6.28; p.r = Math.random() * 1.6; }
      petals.pos[i * 3] = p.x0 + Math.cos(p.a) * p.r + Math.sin(t * 0.8 + i) * 0.3 + p.t * 0.8;
      petals.pos[i * 3 + 1] = 3.4 - p.t * 3.35;
      petals.pos[i * 3 + 2] = p.z0 + Math.sin(p.a) * p.r + Math.cos(t * 0.6 + i) * 0.3;
    });
    petals.points.geometry.attributes.position.needsUpdate = true;
    birds.forEach(function (b) {
      const a = t * b.sp + b.ph;
      b.g.position.set(Math.cos(a) * b.rad, b.h + Math.sin(t * 0.3 + b.ph) * 1.5, FZ + Math.sin(a) * b.rad);
      b.g.rotation.y = -a;
      const f = Math.sin(t * 9 + b.ph * 3) * 0.5;
      b.l.rotation.z = f; b.r.rotation.z = -f;
    });
  }
  sun.shadow.autoUpdate = player.z < -46;

  guide.updateMatrixWorld();
  guideLight.position.copy(guideLightAt).applyMatrix4(guide.matrixWorld);
  guideLight.intensity = guide.visible ? 0.8 : 0;
  budgetLights(player.x, player.z);
  watchBatches();

  STATIONS.forEach(function (s, i) { if (s.marker.visible) s.marker.position.y = s.layout.look[1] + 0.75 + Math.sin(t * 2 + i) * 0.06; });

  updatePanels(dt);

  updateHud();
  animateDoors(dt);
  film.uniforms.time.value = t;
  cullRooms(view.pz);
  if (render) { composer.render(); requestAnimationFrame(frame); }
}
function animateDoors(dt) {
  Object.keys(doors).forEach(function (g) {
    const d = doors[g];
    if (!d.opening) return;
    d.t = Math.min(1, d.t + dt / (d.curtain ? 2.6 : 1.6));
    if (d.swing) {
      d.leaves[0].rotation.y = ease(d.t) * 1.5; d.leaves[1].rotation.y = -ease(d.t) * 1.5;
      if (d.t >= 1) d.opening = false;
      return;
    }
    if (d.fade) {
      d.mesh.material.opacity = 1 - ease(d.t);
      d.mesh.scale.x = 1 + ease(d.t) * 2;
      if (d.t >= 1) { d.opening = false; d.mesh.visible = false; }
      return;
    }
    if (d.curtain) {
      d.mesh.scale.y = 1 - ease(d.t) * 0.94;
      d.mesh.material.opacity = 1 - THREE.MathUtils.smoothstep(d.t, 0.7, 1);
    } else d.mesh.position.y = d.h / 2 - ease(d.t) * (d.h + 0.1);
    if (d.t >= 1) { d.opening = false; d.mesh.visible = false; }
  });
}

// ---------------------------------------------------------------------------
// Utilities, sizing, start
// ---------------------------------------------------------------------------
function lerp(a, b, k) { return a + (b - a) * k; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function ease(x) { return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; }
function angleDiff(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
function lerpAngle(a, b, k) { return a - angleDiff(a, b) * k; }

function resize() {
  const header = document.querySelector('.site-header');
  const top = header ? header.offsetHeight : 0;
  stage.style.marginTop = top + 'px';
  stage.style.height = (window.innerHeight - top) + 'px';
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < 600 ? 74 : 66;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

function begin() {
  started = true;
  hud.start.classList.add('gone');
  setTimeout(function () { hud.start.hidden = true; }, 900);
  canvas.focus({ preventScroll: true });
  if (!crossed && !visited.river) setTimeout(function () { toast(matchMedia('(pointer: coarse)').matches ? 'Use the circle to walk · drag to look' : 'W A S D to walk · drag to look'); }, 1200);
}
hud.begin.addEventListener('click', begin);

document.getElementById('lr-reset').addEventListener('click', function () {
  if (!window.confirm('Begin the walk again from the forest?')) return;
  try { localStorage.removeItem(STORE_KEY); } catch (e) {}
  location.reload();
});

load();
resumePosition();
if (crossed) guide.position.set(player.x + 1, 0, player.z + 1.5);
applyProgress(true);
resize();
view.yaw = player.yaw; view.pitch = player.pitch; view.px = player.x; view.pz = player.z;
// Where each thing in the scene sits, measured once; culling and reflections both use it.
const boxCache = new Map();
scene.updateMatrixWorld(true);
function boxOf(o) {
  if (boxCache.has(o)) return boxCache.get(o);
  const b = new THREE.Box3(), tmp = new THREE.Box3();
  o.traverse(function (c) {
    if (!c.geometry) return;
    if (c.isInstancedMesh) { c.computeBoundingBox(); tmp.copy(c.boundingBox); }
    else { if (!c.geometry.boundingBox) c.geometry.computeBoundingBox(); tmp.copy(c.geometry.boundingBox); }
    if (tmp.isEmpty()) return;
    b.union(tmp.applyMatrix4(c.matrixWorld));
  });
  boxCache.set(o, b);
  return b;
}
// Light budget: every light in the building is shaded on every pixel, which is what made
// frames slow. Only the lights nearest you are switched on, a fixed number of each kind, so
// the shaders never have to be rebuilt as you walk (they depend on how many lights there are).
const LIGHT_SLOTS = { PointLight: 7, SpotLight: 6, PointLightS: 2, SpotLightS: 2, DirectionalLightS: 2 };
const lightSlots = [];
function collectLights() {
  const cats = {};
  scene.traverse(function (o) {
    if (!(o.isPointLight || o.isSpotLight || o.isDirectionalLight)) return;
    const k = o.type + (o.castShadow ? 'S' : '');
    (cats[k] = cats[k] || []).push(o);
  });
  Object.keys(cats).forEach(function (k) { if (LIGHT_SLOTS[k] && cats[k].length > LIGHT_SLOTS[k]) lightSlots.push({ n: LIGHT_SLOTS[k], list: cats[k] }); });
}
const lightAt = new THREE.Vector3();
function budgetLights(px, pz) {
  lightSlots.forEach(function (c) {
    c.list.forEach(function (l) { l.getWorldPosition(lightAt); l.userData.rank = (l.intensity > 0 ? 0 : 1e4) + Math.hypot(lightAt.x - px, lightAt.z - pz); });
    c.list.sort(function (a, b) { return a.userData.rank - b.userData.rank; });
    c.list.forEach(function (l, i) { l.visible = i < c.n; });
  });
}

// Shadow shaders are only built the first time a shadow is drawn. Draw every shadow once
// now, with every room and every hidden thing shown, so no room stalls on entry.
function warmShadows() {
  const hidden = [];
  scene.traverse(function (o) { if (!o.visible && !o.isLight) { hidden.push(o); o.visible = true; } });
  cullable.forEach(function (c) { c.shown = null; c.parts.forEach(function (p) { if (!p.userData.batched) p.layers.set(0); }); });
  const lights = [];
  scene.traverse(function (o) { if (o.isLight && o.castShadow) { lights.push([o, o.shadow.autoUpdate]); o.shadow.needsUpdate = true; } });
  renderer.setRenderTarget(composer.renderTarget1);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  lights.forEach(function (l) { l[0].shadow.autoUpdate = l[1]; });
  hidden.forEach(function (o) { o.visible = false; });
  cullRooms(player.z);
}

// Static batching: the building is made of a couple of thousand small pieces, and the browser
// pays for each one it draws (again for every shadow and mirror). Pieces that never move and
// share a material are merged into one mesh per area. The originals stay in place, unseen,
// and are watched: if any of them moves, changes or hides on its own, its batch is taken
// apart again and the originals take over.
const batches = [];
function shownChain(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }
function batchStatic() {
  const keep = new Set();
  function hold(o) { if (o) o.traverse(function (c) { keep.add(c); }); }
  [guide, avatar, teacher, diamond, quartz].forEach(hold);
  STATIONS.forEach(function (st) { hold(st.marker); });
  envUsers.forEach(hold);
  Object.keys(doors).forEach(function (g) { (doors[g].leaves || []).forEach(hold); });
  scene.children.forEach(function (o) { if (o.userData.noCull) hold(o); });
  scene.updateMatrixWorld(true);
  const count = new Map();
  scene.children.forEach(function (o) { let n = 0; o.traverse(function (c) { if (c.isMesh) n++; }); count.set(o, n); });
  const groups = new Map();
  const plain = THREE.Object3D.prototype.onBeforeRender;
  scene.traverse(function (m) {
    if (!m.isMesh || keep.has(m) || m.isInstancedMesh || m.isSkinnedMesh || m.isReflector || m.isWater) return;
    const mat = m.material, g = m.geometry;
    if (Array.isArray(mat) || mat.transparent || Object.keys(g.morphAttributes).length) return;   // (face groups are harmless with one material)
    if (m.renderOrder !== 0 || m.customDepthMaterial || m.customDistanceMaterial || m.onBeforeRender !== plain) return;
    if (m.matrixWorld.determinant() < 0) return;
    let top = m; while (top.parent && top.parent !== scene) top = top.parent;
    if (top.parent !== scene) return;
    const sig = Object.keys(g.attributes).sort().map(function (k) { const a = g.attributes[k]; return a.isInterleavedBufferAttribute ? 'x' : k + a.itemSize + (a.normalized ? 'n' : ''); }).join(',');
    if (sig.indexOf('x') >= 0) return;
    const key = [Math.floor(m.matrixWorld.elements[14] / 8), mat.uuid, m.castShadow, m.receiveShadow, sig, g.index ? 'i' : '', count.get(top) >= 20 ? top.uuid : ''].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  });
  groups.forEach(function (list) {
    if (list.length < 2) return;
    const geos = list.map(function (m) { return m.geometry.clone().applyMatrix4(m.matrixWorld); });
    const geo = mergeGeometries(geos, false);
    geos.forEach(function (x) { x.dispose(); });
    if (!geo) return;
    const one = new THREE.Mesh(geo, list[0].material);
    one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow;
    one.matrixAutoUpdate = false;
    scene.add(one); one.updateMatrixWorld();
    geo.computeBoundingBox();
    const entry = { z0: geo.boundingBox.min.z, z1: geo.boundingBox.max.z, parts: [one], shown: true };
    cullable.push(entry);
    const vis = shownChain(list[0]);
    one.visible = vis;
    batches.push({ mesh: one, entry: entry, snap: list.map(function (m) {
      m.userData.batched = true; m.layers.set(2);
      return { m: m, mat: m.material, mw: m.matrixWorld.clone() };
    }) });
  });
}
function unbatch(b, i) {
  scene.remove(b.mesh); b.mesh.geometry.dispose();
  b.snap.forEach(function (s) { s.m.userData.batched = false; });
  batches.splice(i, 1);
  cullable.splice(cullable.indexOf(b.entry), 1);
  cullable.forEach(function (c) { c.shown = null; });
  cullRooms(view.pz);
}
function watchBatches() {
  for (let i = batches.length - 1; i >= 0; i--) {
    const b = batches[i];
    let vis = null, broken = false;
    for (let j = 0; j < b.snap.length; j++) {
      const s = b.snap[j];
      if (s.m.material !== s.mat || !s.m.matrixWorld.equals(s.mw)) { broken = true; break; }
      const v = shownChain(s.m);
      if (vis === null) vis = v; else if (v !== vis) { broken = true; break; }
    }
    if (broken) unbatch(b, i); else b.mesh.visible = vis;
  }
}

// Room culling: anything well away from where you stand is left out of the frame
// (walls hide it anyway), which keeps the number of draw calls down.
const cullable = [];
(function () {
  scene.children.forEach(function (o) {
    if (o.isLight || o.isCamera || o.isPoints || o === guide || o === avatar || o.userData.noCull) return;
    const b = boxOf(o);
    if (b.isEmpty() || b.max.z - b.min.z > 120) return;   // sky, stars: always there
    const parts = []; o.traverse(function (c) { parts.push(c); });
    cullable.push({ z0: b.min.z, z1: b.max.z, parts: parts, shown: true });
  });
})();
function cullRooms(pz) {
  cullable.forEach(function (c) {
    const show = c.z1 > pz - 24 && c.z0 < pz + 30;
    if (show === c.shown) return;
    c.shown = show;
    c.parts.forEach(function (p) { if (!p.userData.batched) p.layers.set(show ? 0 : 1); });
  });
}


// Prepare every material's shaders first, in the background where the browser allows it,
// so the captures below don't each stall to compile them.
// (Compiled as for an off-screen target, which is how every frame and capture is drawn.)
scene.updateMatrixWorld(true);
collectLights();
budgetLights(player.x, player.z);
renderer.setRenderTarget(composer.renderTarget1);
await renderer.compileAsync(scene, camera).catch(function () {});
renderer.setRenderTarget(null);
warmShadows();
// Mirror, hexagon and crystal reflections: each room is captured once from its centre,
// with only the rooms around it drawn.
cullRooms(-13);
budgetLights(0, -13);
STATIONS.forEach(function (s) { s.marker.visible = false; });
envUsers.forEach(function (m) { m.visible = false; });
reflectors.forEach(function (r) { r.visible = false; });
atmosphere(-13);
hallSun.intensity = 1.2; shaftMat.opacity = 0; sunDust.points.visible = false;   // keep the sunlit doorway from burning into it
polished.envMap = null;              // the floor reads the reflection, so it must not be drawn into it
const glows = [];
scene.traverse(function (o) { if (o.isSprite && o.visible) { glows.push(o); o.visible = false; } });
cubeCam.update(renderer, scene);
glows.forEach(function (o) { o.visible = true; });
polished.envMap = cubeRT.texture;
sunDust.points.visible = true;
envUsers.forEach(function (m) { m.visible = true; });
atmosphere(player.z);
// Mirrors and the pool re-render the scene; each sees only the rooms around it, and no other mirror.
const allMirrors = reflectors.concat([pool, fountainWater]);
let reflecting = false;
function limitReflection(list, near) {
  const far = [];
  scene.children.forEach(function (o) {
    if (o.isLight || o.isCamera || o === avatar || allMirrors.indexOf(o) >= 0) return;
    const b = boxOf(o);
    if (!b.isEmpty() && !b.intersectsBox(near)) far.push(o);
  });
  list.forEach(function (r) {
    const base = r.onBeforeRender;
    r.onBeforeRender = function (rd, sc, cam) {
      if (reflecting) return;
      reflecting = true;
      const was = far.map(function (o) { const v = o.visible; o.visible = false; return v; });
      const wasM = allMirrors.map(function (o) { const v = o.visible; o.visible = false; return v; });
      base.call(r, rd, sc, cam);
      allMirrors.forEach(function (o, i) { o.visible = wasM[i]; });
      far.forEach(function (o, i) { o.visible = was[i]; });
      reflecting = false;
    };
  });
}
// The hexagon's own reflection, for the diamond: captured once, in the hall's sunlight.
cullRooms(-25);
atmosphere(-25);
budgetLights(0, -25);
pool.visible = false; diamond.visible = false;
scene.traverse(function (o) { if (o.isSprite && o.visible) { glows.push(o); o.visible = false; } });
hexCube.update(renderer, scene);
glows.forEach(function (o) { o.visible = true; });
pool.visible = true; diamond.visible = true;
cullRooms(-42);
atmosphere(-42);
budgetLights(0, -42);
quartz.visible = false;
scene.traverse(function (o) { if (o.isSprite && o.visible) { glows.push(o); o.visible = false; } });
crystalFloor.envMap = null;
crystalCube.update(renderer, scene);
crystalFloor.envMap = crystalCubeRT.texture;
glows.forEach(function (o) { o.visible = true; });
quartz.visible = true;
batchStatic();
limitReflection(reflectors, new THREE.Box3(new THREE.Vector3(-9, -2, -21), new THREE.Vector3(9, 8, 5)));
limitReflection([pool], new THREE.Box3(new THREE.Vector3(-9, -2, -36), new THREE.Vector3(9, 10, -15)));
// The lily pads lie flat on the water: mirrored, they would only show as a rough fringe around themselves.
(function () {
  const base = pool.onBeforeRender;
  pool.onBeforeRender = function (rd, sc, cam) {
    poolPads.forEach(function (m) { m.visible = false; });
    base.call(pool, rd, sc, cam);
    poolPads.forEach(function (m) { m.visible = true; });
  };
})();
limitReflection([fountainWater], new THREE.Box3(new THREE.Vector3(-12, -2, -74), new THREE.Vector3(12, 30, -46)));
warmShadows();   // again, for the merged pieces
atmosphere(player.z);
drawJoy(0);
applyProgress(true);
cullRooms(player.z);
document.body.classList.add('lr-ready');
performance.mark('lamrim-ready');
hud.begin.disabled = false;
hud.begin.textContent = Object.keys(visited).length ? 'Continue the walk' : 'Begin the walk';
// A small handle for testing in the browser console.
window.__lamrim = {
  player: player, scene: scene, visited: visited, walkable: walkable, startAuto: startAuto, nextStation: nextStation,
  seeds: seeds, teacher: teacher, byId: byId, renderer: renderer, composer: composer, bloom: bloom, perf: perf, batches: batches,
  state: function () { return { crossed: crossed, crossing: !!crossing, auto: !!auto, open: Object.keys(openGates) }; },
  step: function (seconds, dt) { dt = dt || 1 / 30; for (let s = 0; s < seconds; s += dt) step(dt, clock.elapsedTime + s, false); },
  renderMs: function (n) {
    const gl = renderer.getContext(), px = new Uint8Array(4);
    step(0.016, clock.elapsedTime, false); composer.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const t0 = performance.now();
    for (let i = 0; i < n; i++) { step(0.016, clock.elapsedTime, false); composer.render(); }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return (performance.now() - t0) / n;
  }
};
requestAnimationFrame(frame);
setTimeout(paintSand, 1500);
