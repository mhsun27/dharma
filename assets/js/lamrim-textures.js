// Procedural surfaces for the Lam Rim walk: plaster, wood, stone, earth, cloth, water.
// Everything is generated on canvases at load time, so the site needs no image files.
import * as THREE from 'three';

// Canvases we paint pixel by pixel stay in ordinary memory; left to the browser they can be
// moved onto the GPU between frames, which makes painting them many times slower.
const CPU2D = { willReadFrequently: true };

// Tileable value noise with a fixed seed, so surfaces look the same on every visit.
function makeNoise(seed) {
  let s = seed || 1;
  const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const perm = new Uint16Array(512);
  const p = [];
  for (let i = 0; i < 256; i++) p.push(i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const g = new Float32Array(256);
  for (let i = 0; i < 256; i++) g[i] = rnd();
  function h(a, b, P) { a = ((a % P) + P) % P; b = ((b % P) + P) % P; return g[perm[(perm[a & 255] + b) & 511]]; }
  return function (x, y, P) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi, P), b = h(xi + 1, yi, P), c = h(xi, yi + 1, P), d = h(xi + 1, yi + 1, P);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// Fractal noise over a size×size grid; `period` is the base cell count across the tile.
function field(size, period, octaves, seed, sx, sy) {
  const n = makeNoise(seed);
  const out = new Float32Array(size * size);
  sx = sx || 1; sy = sy || 1;
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let amp = 1, f = 1, sum = 0;
      for (let o = 0; o < octaves; o++) {
        const P = period * f;
        sum += amp * n(i / size * P * sx, j / size * P * sy, Math.round(P * Math.max(sx, sy)));
        amp *= 0.5; f *= 2;
      }
      out[j * size + i] = sum;
      if (sum < min) min = sum; if (sum > max) max = sum;
    }
  }
  for (let k = 0; k < out.length; k++) out[k] = (out[k] - min) / (max - min);
  return out;
}

function canvasOf(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}
function paint(size, fn) {
  const c = canvasOf(size), ctx = c.getContext('2d', CPU2D), img = ctx.createImageData(size, size);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const rgb = fn(i, j, j * size + i), k = (j * size + i) * 4;
    img.data[k] = rgb[0]; img.data[k + 1] = rgb[1]; img.data[k + 2] = rgb[2]; img.data[k + 3] = rgb.length > 3 ? rgb[3] : 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
function normalFrom(h, size, strength) {
  return paint(size, function (i, j) {
    const l = h[j * size + ((i - 1 + size) % size)], r = h[j * size + ((i + 1) % size)];
    const u = h[((j - 1 + size) % size) * size + i], d = h[((j + 1) % size) * size + i];
    let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    return [(nx * 0.5 + 0.5) * 255, (ny * 0.5 + 0.5) * 255, (nz * 0.5 + 0.5) * 255];
  });
}
function tex(canvas, srgb, repeat) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.repeat.set(repeat, repeat);
  return t;
}
function mix(a, b, t) { return a + (b - a) * t; }
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

// Whitewashed lime plaster: soft mottling, faint stains, a hand-trowelled surface.
export function plaster(tint) {
  const S = 512;
  const lo = field(S, 3, 4, 11), fine = field(S, 24, 3, 12), stain = field(S, 2, 3, 13);
  tint = tint || [232, 224, 208];
  const map = paint(S, function (i, j, k) {
    const m = 0.9 + 0.1 * lo[k] - 0.05 * fine[k] - Math.max(0, stain[k] - 0.62) * 0.35;
    return [tint[0] * m, tint[1] * m, tint[2] * m];
  });
  const h = new Float32Array(S * S);
  for (let k = 0; k < h.length; k++) h[k] = lo[k] * 0.5 + fine[k] * 0.5;
  return { map: tex(map, true), normalMap: tex(normalFrom(h, S, 3.2), false) };
}

// The maroon band at the top of Tibetan walls, traditionally packed twigs: vertical streaks.
export function penbey() {
  const S = 256;
  const streak = field(S, 4, 4, 21, 16, 1), lo = field(S, 2, 3, 22);
  const map = paint(S, function (i, j, k) {
    const m = 0.7 + 0.3 * streak[k] + 0.08 * lo[k];
    return [118 * m, 36 * m, 30 * m];
  });
  return { map: tex(map, true), normalMap: tex(normalFrom(streak, S, 6), false) };
}

// Planks of aged wood with grain; `dark` gives a lacquered, near-black finish.
export function planks(opts) {
  opts = opts || {};
  const S = 512, rows = opts.rows || 6;
  const grain = field(S, 3, 4, 31, 1, 10), knots = field(S, 6, 2, 32);
  const base = opts.color || [128, 88, 56];
  const map = paint(S, function (i, j, k) {
    const row = Math.floor(j / S * rows), seam = (j / S * rows) % 1;
    const shift = (row * 0.37) % 1;
    const g = grain[j * S + ((i + Math.floor(shift * S)) % S)];
    const rings = 0.5 + 0.5 * Math.sin(g * 40 + row * 3);
    let m = 0.72 + 0.2 * rings + 0.1 * (row % 2) - Math.max(0, knots[k] - 0.8) * 1.2;
    if (seam < 0.025 || seam > 0.975) m *= 0.35;
    return [base[0] * m, base[1] * m, base[2] * m];
  });
  const h = new Float32Array(S * S);
  for (let k = 0; k < h.length; k++) { const j = Math.floor(k / S), seam = (j / S * rows) % 1; h[k] = grain[k] * 0.3 + (seam < 0.025 || seam > 0.975 ? 0 : 0.7); }
  return { map: tex(map, true), normalMap: tex(normalFrom(h, S, 4), false) };
}

// Weathered stone blocks for the landing and embankment.
export function stone() {
  const S = 512;
  const lo = field(S, 4, 5, 41), fine = field(S, 32, 2, 42);
  const map = paint(S, function (i, j, k) {
    const bx = Math.floor(i / 128 + (Math.floor(j / 64) % 2) * 0.5), by = Math.floor(j / 64);
    const gx = (i / 128 + (Math.floor(j / 64) % 2) * 0.5) % 1, gy = (j / 64) % 1;
    const joint = gx < 0.02 || gx > 0.98 || gy < 0.035 || gy > 0.965;
    const tone = 0.82 + ((bx * 7 + by * 13) % 5) * 0.035;
    const m = (joint ? 0.45 : tone) * (0.85 + 0.15 * lo[k]) - 0.06 * fine[k];
    return [150 * m, 142 * m, 130 * m];
  });
  const h = new Float32Array(S * S);
  for (let k = 0; k < h.length; k++) {
    const i = k % S, j = Math.floor(k / S);
    const gx = (i / 128 + (Math.floor(j / 64) % 2) * 0.5) % 1, gy = (j / 64) % 1;
    const joint = gx < 0.02 || gx > 0.98 || gy < 0.035 || gy > 0.965;
    h[k] = (joint ? 0 : 0.6) + lo[k] * 0.25 + fine[k] * 0.15;
  }
  return { map: tex(map, true), normalMap: tex(normalFrom(h, S, 5), false) };
}

// Forest floor: dark earth, moss and needles.
export function earth() {
  const S = 512;
  const lo = field(S, 4, 5, 51), mid = field(S, 16, 3, 52), fine = field(S, 64, 2, 53);
  const map = paint(S, function (i, j, k) {
    const moss = clamp01((lo[k] - 0.45) * 2.2);
    const m = 0.75 + 0.25 * mid[k] - 0.15 * fine[k];
    const r = mix(92, 64, moss), g = mix(76, 86, moss), b = mix(58, 50, moss);
    return [r * m, g * m, b * m];
  });
  const h = new Float32Array(S * S);
  for (let k = 0; k < h.length; k++) h[k] = mid[k] * 0.6 + fine[k] * 0.4;
  return { map: tex(map, true), normalMap: tex(normalFrom(h, S, 4), false) };
}

// Soft ripples for the river surface (tileable normal map).
export function waterNormals() {
  const S = 256;
  const h = field(S, 6, 5, 61);
  return tex(normalFrom(h, S, 9), false);
}

// Woven wool for robes and curtains. The weave is a small tile with a whole number of
// threads (8 pixels each), so it never beats against the pixel grid into a dot pattern.
// A cloth with a `pattern` gets the pattern painted once, large and without threads; its
// weave comes from the normal map, which repeats on its own (`weave` = repeats across).
export function cloth(color, pattern, opts) {
  opts = opts || {};
  const W = 256, TH = Math.PI / 4;
  const lo = field(W, 3, 3, 71);
  color = color || [120, 32, 30];
  const thread = function (i, j) { return Math.sin((i + 0.5) * TH) * Math.sin((j + 0.5) * TH); };
  const h = new Float32Array(W * W);
  for (let k = 0; k < h.length; k++) h[k] = 0.5 + 0.5 * thread(k % W, Math.floor(k / W));
  const normalMap = tex(normalFrom(h, W, 2), false);
  let map;
  if (!pattern) {
    map = paint(W, function (i, j, k) {
      const m = (0.95 + 0.05 * thread(i, j)) * (0.85 + 0.15 * lo[k]);
      return [color[0] * m, color[1] * m, color[2] * m];
    });
  } else {
    const S = opts.size || 512, q = W / S;
    map = paint(S, function (i, j) {
      const m = 0.85 + 0.15 * lo[Math.floor(j * q) * W + Math.floor(i * q)];
      const c = pattern(i / S, j / S) || color;
      return [c[0] * m, c[1] * m, c[2] * m];
    });
    const w = opts.weave || [8, 8];
    normalMap.repeat.set(w[0], w[1]);
  }
  return { map: tex(map, true), normalMap: normalMap };
}

// A painted frieze for interior beams: bands of red, blue, green and gold.
export function frieze() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const x = c.getContext('2d', CPU2D);
  x.fillStyle = '#7a2420'; x.fillRect(0, 0, 512, 64);
  x.fillStyle = '#c8962e'; x.fillRect(0, 6, 512, 4); x.fillRect(0, 54, 512, 4);
  for (let i = 0; i < 16; i++) {
    const cx = i * 32 + 16;
    x.fillStyle = ['#1f4f7a', '#2f6a4a', '#1f4f7a', '#b9462e'][i % 4];
    x.beginPath(); x.arc(cx, 32, 11, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#d8b06a'; x.lineWidth = 2; x.stroke();
    x.fillStyle = '#e8d9b8'; x.beginPath(); x.arc(cx, 32, 4, 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// The moon's face.
export function moonFace() {
  const S = 256;
  const lo = field(S, 3, 5, 81);
  const c = paint(S, function (i, j, k) { const m = 0.78 + 0.22 * lo[k]; return [236 * m, 232 * m, 220 * m]; });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Soft, wispy alpha for river mist.
export function mist() {
  const S = 256;
  const lo = field(S, 3, 5, 91);
  const c = paint(S, function (i, j, k) {
    const u = i / S - 0.5, v = j / S - 0.5;
    const edge = clamp01(1 - Math.hypot(u * 1.4, v * 2.2) * 2);
    return [255, 255, 255, 255 * clamp01((lo[k] - 0.35) * 1.8) * edge];
  });
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Grass blades on a transparent card.
export function grassCard() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d', CPU2D);
  let s = 5;
  const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 26; i++) {
    const bx = 10 + rnd() * 108, h = 50 + rnd() * 75, lean = (rnd() - 0.5) * 30;
    const g = x.createLinearGradient(0, 128, 0, 128 - h);
    g.addColorStop(0, 'rgb(28,38,22)'); g.addColorStop(1, 'rgb(' + Math.round(70 + rnd() * 30) + ',' + Math.round(88 + rnd() * 30) + ',48)');
    x.fillStyle = g;
    x.beginPath(); x.moveTo(bx - 2.5, 128); x.quadraticCurveTo(bx + lean * 0.4, 128 - h * 0.6, bx + lean, 128 - h); x.quadraticCurveTo(bx + lean * 0.4 + 1, 128 - h * 0.6, bx + 2.5, 128); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// A conifer branch on a transparent card: a drooping twig with fine needles,
// attached at the left edge (the trunk) and reaching to the right.
export function branchCard() {
  const W = 256, H = 128;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', CPU2D);
  let s = 17;
  const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  function twig(x0, y0, len, ang, depth, width) {
    const pts = [];
    let px = x0, py = y0, a = ang;
    const steps = Math.max(6, Math.round(len / 6));
    for (let i = 0; i <= steps; i++) {
      pts.push([px, py, a]);
      a += 0.012 + (rnd() - 0.5) * 0.02;        // gentle droop
      px += Math.cos(a) * len / steps; py += Math.sin(a) * len / steps;
    }
    x.strokeStyle = 'rgba(52, 40, 30, 0.95)'; x.lineWidth = width;
    x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    pts.forEach(function (p) { x.lineTo(p[0], p[1]); });
    x.stroke();
    // needles along both sides, shorter toward the tip
    pts.forEach(function (p, i) {
      const k = 1 - i / pts.length;
      for (let side = -1; side <= 1; side += 2) {
        for (let n = 0; n < 3; n++) {
          const na = p[2] + side * (0.7 + rnd() * 0.5) + 0.25;
          const nl = (4 + rnd() * 5) * (0.5 + 0.5 * k) * (depth ? 0.8 : 1);
          const g = 96 + rnd() * 50;
          x.strokeStyle = 'rgba(' + Math.round(52 + rnd() * 26) + ',' + Math.round(g) + ',' + Math.round(58 + rnd() * 22) + ',0.95)';
          x.lineWidth = 1.1;
          const ox = p[0] + (rnd() - 0.5) * 3, oy = p[1] + (rnd() - 0.5) * 3;
          x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + Math.cos(na) * nl, oy + Math.sin(na) * nl); x.stroke();
        }
      }
      if (!depth && i > 2 && i < pts.length - 2 && i % 3 === 0) {
        twig(p[0], p[1], len * (0.45 - i / pts.length * 0.3), p[2] + (rnd() < 0.5 ? -0.6 : 0.6), 1, 1.2);
      }
    });
  }
  twig(2, H * 0.32, W * 0.95, 0.12, 0, 2.6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Bark: dark vertical furrows.
export function bark() {
  const S = 128;
  const f = field(S, 3, 4, 101, 6, 1);
  const map = paint(S, function (i, j, k) { const m = 0.5 + 0.5 * f[k]; return [58 * m, 44 * m, 34 * m]; });
  return { map: tex(map, true), normalMap: tex(normalFrom(f, S, 6), false) };
}
