#!/usr/bin/env node
/** Continuous Vancouver Island heightfield (~120×200 m) with shared corner heights.
 *  AAA pass: TILE=1 for smooth coastlines, town pads flattened, soft coastal shelves. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dir = dirname(fileURLToPath(import.meta.url));
const out = join(__dir, '../map/main.json');

const LON0 = -124.5, LAT0 = 49.0, K = 111 / 8, CL = Math.cos(49 * Math.PI / 180);
const P = (lat, lon) => [(lon - LON0) * CL * K, -(lat - LAT0) * K];

const ISLAND = [[50.78,-128.42],[50.6,-128.2],[50.45,-127.95],[50.3,-127.75],[50.12,-127.55],[50.0,-127.3],[49.85,-127.05],[49.72,-126.8],[49.6,-126.6],[49.4,-126.3],[49.3,-126.0],[49.16,-125.93],[49.12,-125.89],[49.08,-125.87],[49.03,-125.72],[48.96,-125.6],[48.93,-125.5],[48.88,-125.3],[48.95,-125.08],[48.83,-125.13],[48.72,-124.98],[48.6,-124.73],[48.54,-124.42],[48.44,-124.05],[48.35,-123.73],[48.31,-123.55],[48.41,-123.38],[48.43,-123.3],[48.53,-123.38],[48.66,-123.39],[48.6,-123.47],[48.66,-123.56],[48.74,-123.6],[48.87,-123.65],[48.93,-123.72],[48.99,-123.81],[49.12,-123.89],[49.2,-123.96],[49.26,-124.12],[49.32,-124.3],[49.35,-124.44],[49.46,-124.72],[49.55,-124.85],[49.67,-124.9],[49.8,-125.05],[49.95,-125.2],[50.05,-125.27],[50.2,-125.4],[50.33,-125.75],[50.4,-126.05],[50.5,-126.5],[50.58,-126.9],[50.63,-127.15],[50.7,-127.4],[50.75,-127.6],[50.88,-127.95],[50.85,-128.3]];
const BLOBS = [[49.53,-124.82,.08,.035],[49.52,-124.66,.035,.04],[50.15,-125.25,.13,.05],[48.95,-123.6,.06,.02],[48.68,-123.25,.03,.07],[50.62,-126.75,.05,.12],[48.83,-123.5,.11,.06],[49.17,-123.84,.05,.025]];

const MAP_W = 120, MAP_H = 200, MARGIN = 6;
const poly = ISLAND.map(([a, b]) => P(a, b));
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const [x, y] of poly) {
  minX = Math.min(minX, x); maxX = Math.max(maxX, x);
  minY = Math.min(minY, y); maxY = Math.max(maxY, y);
}
const sx = (MAP_W - 2 * MARGIN) / (maxX - minX);
const sy = (MAP_H - 2 * MARGIN) / (maxY - minY);
const sc = Math.min(sx, sy);
const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
const toMap = ([x, y]) => [
  MAP_W / 2 + (x - cx) * sc,
  MAP_H / 2 + (y - cy) * sc,
];
const POLY = poly.map(toMap);

function inPoly(x, y, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function ellMap(x, y, [la, lo, a, b]) {
  const [ecx, ecy] = toMap(P(la, lo));
  const rx = b * CL * K * sc, ry = a * K * sc;
  return ((x - ecx) / rx) ** 2 + ((y - ecy) / ry) ** 2 < 1;
}
function land(x, y) {
  return inPoly(x, y, POLY) || BLOBS.some((b) => ellMap(x, y, b));
}

/** Smooth signed distance to coastline (positive inland). */
function coastDist(x, y) {
  const on = land(x, y);
  let lo = 0, hi = 10;
  for (let iter = 0; iter < 10; iter++) {
    const mid = (lo + hi) * 0.5;
    let hitOpposite = false;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const lx = x + Math.cos(ang) * mid, ly = y + Math.sin(ang) * mid;
      if (land(lx, ly) !== on) { hitOpposite = true; break; }
    }
    if (hitOpposite) hi = mid; else lo = mid;
  }
  return on ? (lo + hi) * 0.5 : -(lo + hi) * 0.5;
}

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
};
const fbm = (x, y) => { let a = 0, f = 1, w = 0.5; for (let i = 0; i < 5; i++) { a += w * vn(x * f, y * f); f *= 2.03; w *= 0.5; } return a; };

function heightAt(x, y) {
  const on = land(x, y);
  const cd = coastDist(x, y);
  const n = fbm(x * 0.07, y * 0.07);
  const ridge = fbm(x * 0.025 + 20, y * 0.03 - 8);
  if (!on) {
    if (cd > -3.0) {
      // Soft submerged shelf — avoids stair-step cliff into deep water
      const t = Math.max(0, Math.min(1, (3.0 + cd) / 3.0));
      return 0.02 + t * t * 0.12;
    }
    return 0;
  }
  // Wide sandy beach with gentle rise
  if (cd < 2.4) {
    const t = cd / 2.4;
    return 0.1 + t * 0.32 + n * 0.06 * t;
  }
  const spine = Math.max(0, ridge - 0.35) * 4.2;
  const base = 0.42 + n * 2.6 + spine;
  // Soft blend out of beach band
  const inland = Math.min(1, (cd - 2.4) / 2.2);
  return Math.min(7.5, 0.42 + inland * (base - 0.42));
}

const TILE = 1; // AAA: double resolution vs v1 (was 2)
const NX = Math.floor(MAP_W / TILE) + 1;
const NY = Math.floor(MAP_H / TILE) + 1;
const grid = new Float32Array(NX * NY);
const landMask = new Uint8Array(NX * NY);
for (let j = 0; j < NY; j++) {
  for (let i = 0; i < NX; i++) {
    const x = i * TILE, y = j * TILE;
    const on = land(x, y) || land(x + 0.5, y + 0.5) || heightAt(x, y) > 0.04;
    landMask[j * NX + i] = on ? 1 : 0;
    grid[j * NX + i] = heightAt(x, y);
  }
}

/** 3×3 box smooth on land verts to kill residual stair-steps along the coast. */
{
  const next = new Float32Array(grid);
  for (let j = 1; j < NY - 1; j++) {
    for (let i = 1; i < NX - 1; i++) {
      const idx = j * NX + i;
      if (!landMask[idx]) continue;
      let sum = 0, n = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const k = (j + dj) * NX + (i + di);
          sum += grid[k];
          n += 1;
        }
      }
      next[idx] = sum / n;
    }
  }
  grid.set(next);
}

const TOWNS = [
  ['Victoria', 48.4284, -123.3656],
  ['Nanaimo', 49.1659, -123.9401],
  ['Tofino', 49.1530, -125.9066],
  ['Campbell River', 50.0244, -125.2444],
  ['Courtenay', 49.6877, -124.9936],
  ['Comox', 49.6735, -124.9019],
  ['Port Alberni', 49.2339, -124.8125],
  ['Parksville', 49.3194, -124.3158],
  ['Duncan', 48.7787, -123.7079],
  ['Ucluelet', 48.9417, -125.5463],
];
const towns = TOWNS.map(([, lat, lon]) => {
  const [mx, my] = toMap(P(lat, lon));
  return [Math.round(mx * 10) / 10, Math.round(my * 10) / 10, 0];
});

/** Flatten graded harbour pads so buildings sit level with zero hillside clipping. */
const PAD_R = 5.5;
const PAD_H = 0.55;
for (const [tx, ty] of towns) {
  const r2 = PAD_R * PAD_R;
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const x = i * TILE, y = j * TILE;
      const d2 = (x - tx) ** 2 + (y - ty) ** 2;
      if (d2 > r2) continue;
      if (!landMask[j * NX + i] && grid[j * NX + i] < 0.05) continue;
      const t = 1 - Math.sqrt(d2) / PAD_R;
      const ease = t * t * (3 - 2 * t);
      const idx = j * NX + i;
      grid[idx] = grid[idx] * (1 - ease) + PAD_H * ease;
      landMask[idx] = 1;
    }
  }
}

const heightTiles = [];
for (let j = 0; j < NY - 1; j++) {
  for (let i = 0; i < NX - 1; i++) {
    const a = landMask[j * NX + i], b = landMask[j * NX + i + 1];
    const c = landMask[(j + 1) * NX + i + 1], d = landMask[(j + 1) * NX + i];
    if (!(a || b || c || d)) continue;
    const h00 = grid[j * NX + i];
    const h10 = grid[j * NX + i + 1];
    const h11 = grid[(j + 1) * NX + i + 1];
    const h01 = grid[(j + 1) * NX + i];
    if (h00 <= 0.02 && h10 <= 0.02 && h11 <= 0.02 && h01 <= 0.02) continue;
    heightTiles.push({
      at: [i * TILE, j * TILE, 0],
      size: [TILE, TILE],
      heights: [h00, h10, h11, h01],
      base: 0,
    });
  }
}

const circles = [];
const rng = (() => { let s = 42; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
for (let j = 2; j < NY - 2 && circles.length < 64; j += 3) {
  for (let i = 2; i < NX - 2 && circles.length < 64; i += 3) {
    const x = i * TILE + rng() * 0.4, y = j * TILE + rng() * 0.4;
    if (!land(x, y)) continue;
    const cd = coastDist(x, y);
    if (cd < 0.8 || cd > 3.5) continue;
    // Keep rocks clear of town pads
    let nearTown = false;
    for (const [tx, ty] of towns) {
      if (Math.hypot(x - tx, y - ty) < PAD_R + 1) { nearTown = true; break; }
    }
    if (nearTown) continue;
    if (rng() > 0.28) continue;
    circles.push({ at: [Math.round(x * 10) / 10, Math.round(y * 10) / 10, 0], r: 0.35 + rng() * 0.55 });
  }
}

// Building / lighthouse / car footprints as movement blockers (zero clipping into props)
const buildingSlots = [
  [-2.8, -1.2, 1.0], [0.0, -1.4, 1.0], [2.6, -1.0, 1.0], [-1.6, 1.5, 1.0],
];
for (const [tx, ty] of towns) {
  for (const [lx, ly, r] of buildingSlots) {
    circles.push({
      at: [Math.round((tx + lx) * 10) / 10, Math.round((ty + ly) * 10) / 10, 0],
      r,
    });
  }
  // Lighthouse pad for coastal towns (Victoria / Tofino / Ucluelet indices 0,2,9)
  circles.push({ at: [Math.round((tx + 2.6) * 10) / 10, Math.round((ty - 1.4) * 10) / 10, 0], r: 0.75 });
}

const start = [];
for (let s = 0; s < 16; s++) {
  const a = (s / 16) * Math.PI * 2;
  // Spawn on Victoria apron ring, outside building collision circles
  start.push([
    Math.round((towns[0][0] + Math.cos(a) * 4.2) * 10) / 10,
    Math.round((towns[0][1] + Math.sin(a) * 4.2) * 10) / 10,
    0,
  ]);
}

const map = {
  bounds: { min: [0, 0, 0], max: [MAP_W, MAP_H, 24] },
  heightTiles,
  circles,
  spots: {
    start,
    towns,
    obstacles: circles.map((c) => [c.at[0], c.at[1], c.r]),
    highway: towns.map((t) => [t[0], t[1], 0]),
  },
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(map));
console.log(`Wrote ${out}: ${heightTiles.length} continuous tiles (TILE=${TILE}), ${towns.length} towns, ${circles.length} rocks`);
