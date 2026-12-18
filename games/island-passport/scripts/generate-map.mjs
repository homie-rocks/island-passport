#!/usr/bin/env node
/** Generate map/main.json: Vancouver Island silhouette in ~120×200 m rules space. */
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
  const [cx, cy] = toMap(P(la, lo));
  const rx = b * CL * K * sc, ry = a * K * sc;
  return ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1;
}
function land(x, y) {
  return inPoly(x, y, POLY) || BLOBS.some((b) => ellMap(x, y, b));
}

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v;
};
const fbm = (x, y) => { let a = 0, f = 1, w = 0.5; for (let i = 0; i < 4; i++) { a += w * vn(x * f, y * f); f *= 2.03; w *= 0.5; } return a; };

const TILE = 2;
const heightTiles = [];
for (let y = 0; y < MAP_H; y += TILE) {
  for (let x = 0; x < MAP_W; x += TILE) {
    const cx = x + TILE / 2, cy = y + TILE / 2;
    if (!land(cx, cy) && !land(x + 0.5, y + 0.5) && !land(x + TILE - 0.5, y + TILE - 0.5)) continue;
    const n = fbm(cx * 0.08, cy * 0.08);
    const h = 0.15 + n * 2.4 + (inPoly(cx, cy, POLY) ? 0.2 : 0);
    const jitter = (i) => h + (hash(cx + i, cy) - 0.5) * 0.35;
    heightTiles.push({
      at: [x, y, 0],
      size: [TILE, TILE],
      heights: [jitter(0), jitter(1), jitter(2), jitter(3)],
      base: 0,
    });
  }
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

const circles = [];
const rng = (() => { let s = 42; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
for (let i = 0; i < 18; i++) {
  const x = 8 + rng() * (MAP_W - 16), y = 8 + rng() * (MAP_H - 16);
  if (!land(x, y)) continue;
  circles.push({ at: [Math.round(x * 10) / 10, Math.round(y * 10) / 10, 0], r: 0.45 + rng() * 0.55 });
}

const start = [];
for (let s = 0; s < 16; s++) {
  const a = (s / 16) * Math.PI * 2;
  start.push([
    Math.round((towns[0][0] + Math.cos(a) * 4) * 10) / 10,
    Math.round((towns[0][1] + Math.sin(a) * 4) * 10) / 10,
    0,
  ]);
}

const map = {
  bounds: { min: [0, 0, 0], max: [MAP_W, MAP_H, 24] },
  heightTiles,
  circles,
  spots: { start, towns, obstacles: circles.map((c) => [c.at[0], c.at[1], c.r]) },
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(map));
console.log(`Wrote ${out}: ${heightTiles.length} height tiles, ${towns.length} towns, ${circles.length} rocks`);