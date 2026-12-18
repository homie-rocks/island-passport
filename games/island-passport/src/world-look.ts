/** Procedural PNW island look: terrain colouring, towns, orcas, trees, highway. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry,
  DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, SphereGeometry, TorusGeometry,
  Vector3, type Scene,
} from 'three';
import { stylize } from '@homie-rocks/studio/assets';

export const MAP_W = 120;
export const MAP_H = 200;

export const XZ = (x: number, y: number): [number, number] => [x - MAP_W / 2, y - MAP_H / 2];

export function mixHex(a: string, b: string, k: number): string {
  const ca = new Color(a); const cb = new Color(b);
  return `#${new Color().copy(ca).lerp(cb, Math.max(0, Math.min(1, k))).getHexString()}`;
}

export const LOOK = {
  meadow: '#4f9a62',
  meadowDark: '#2f6e44',
  meadowDeep: '#1e4a32',
  sand: '#d8c49a',
  sandWet: '#c4a878',
  rock: '#6a6e72',
  rockDark: '#4a4e52',
  water: '#2db8c4',
  waterMid: '#1a7a9a',
  waterDeep: '#0d3d5c',
  foam: '#e8f4f8',
  timber: '#8b5a3c',
  timberDark: '#5c3a24',
  awning: '#c45c4a',
  lantern: '#ffb35a',
  lighthouse: '#f4f0e8',
  lighthouseRed: '#c43c3c',
  pier: '#6b4a32',
  highway: '#4a4e52',
  highwayEdge: '#d4c4a0',
  orcaBlack: '#1a1e22',
  orcaWhite: '#f0f2f4',
  orcaGrey: '#3a424a',
};

export function landColour(h: number): string {
  // Narrower sand band so the island reads emerald from most camera angles.
  if (h <= 0.1) return LOOK.sandWet;
  if (h < 0.28) return mixHex(LOOK.sand, LOOK.meadow, (h - 0.1) / 0.18);
  if (h < 0.45) return mixHex(LOOK.sand, LOOK.meadow, 0.55 + (h - 0.28) / 0.4);
  if (h < 2.4) return mixHex(LOOK.meadow, LOOK.meadowDark, (h - 0.45) / 1.95);
  if (h < 4.8) return mixHex(LOOK.meadowDark, LOOK.rock, (h - 2.4) / 2.4);
  return mixHex(LOOK.rock, LOOK.rockDark, Math.min(1, (h - 4.8) / 3));
}

export function waterColour(mapX: number, mapY: number, nearLand: boolean): string {
  // West coast (lower map X) → turquoise surf; east → deep Pacific.
  const west = 1 - Math.max(0, Math.min(1, mapX / MAP_W));
  const lat = mapY / MAP_H;
  let c = mixHex(LOOK.waterDeep, LOOK.water, west * 0.75 + (1 - lat) * 0.15);
  c = mixHex(c, LOOK.waterMid, 0.35);
  if (nearLand) c = mixHex(c, LOOK.foam, 0.35 + west * 0.25);
  return c;
}

type HeightTile = { at: number[]; size: number[]; heights: number[] };

/** Continuous land mesh from shared-corner heightTiles (no gaps between adjacent tiles). */
export function buildLandMesh(
  tiles: HeightTile[],
  style: unknown,
  shadows: boolean,
): Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const c = new Color();
  const uvAt = (wx: number, wz: number): [number, number] => [
    (wx + MAP_W / 2) / MAP_W,
    (wz + MAP_H / 2) / MAP_H,
  ];
  for (const tile of tiles) {
    const [ax, ay] = tile.at; const [sx, sy] = tile.size; const h = tile.heights;
    const [x0, z0] = XZ(ax, ay); const [x1, z1] = XZ(ax + sx, ay + sy);
    const a: [number, number, number] = [x0, h[0] ?? 0.2, z0];
    const b: [number, number, number] = [x1, h[1] ?? 0.2, z0];
    const cc: [number, number, number] = [x1, h[2] ?? 0.2, z1];
    const d: [number, number, number] = [x0, h[3] ?? 0.2, z1];
    // Consistent diagonal so shared edges match neighbours (no random flip).
    const tris = [[a, d, b], [b, d, cc]];
    for (const tri of tris) {
      for (const v of tri) {
        pos.push(v[0], v[1], v[2]);
        c.set(landColour(v[1]));
        col.push(c.r, c.g, c.b);
        const [u, vv] = uvAt(v[0], v[2]);
        uv.push(u * 48, vv * 80); // denser tiling so PNW paint reads at play camera distance
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  const mat = new MeshLambertMaterial({ vertexColors: true });
  const land = new Mesh(g, mat);
  land.receiveShadow = shadows;
  land.castShadow = false;
  stylize(land, style as never);
  return land;
}

export function buildWater(
  landTiles: HeightTile[],
): { mesh: Mesh; base: Float32Array; geo: PlaneGeometry; foam: Mesh } {
  // Density for wave verts
  const geo = new PlaneGeometry(MAP_W * 1.8, MAP_H * 1.8, 48, 72);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const c = new Color();
  // Approximate land proximity from tile centers
  const landPts: { x: number; y: number; h: number }[] = [];
  for (const t of landTiles) {
    const mx = (t.at[0] ?? 0) + (t.size[0] ?? 2) * 0.5;
    const my = (t.at[1] ?? 0) + (t.size[1] ?? 2) * 0.5;
    const avg = ((t.heights[0] ?? 0) + (t.heights[1] ?? 0) + (t.heights[2] ?? 0) + (t.heights[3] ?? 0)) / 4;
    if (avg > 0.05) landPts.push({ x: mx, y: my, h: avg });
  }
  const nearLand = (mx: number, my: number): boolean => {
    for (let i = 0; i < landPts.length; i += 3) {
      const p = landPts[i]!;
      if (Math.hypot(mx - p.x, my - p.y) < 4.5) return true;
    }
    // denser sample near west coast foam band
    for (const p of landPts) {
      if (Math.hypot(mx - p.x, my - p.y) < 3.2) return true;
    }
    return false;
  };
  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i); const wz = pos.getZ(i);
    const mx = wx + MAP_W / 2; const my = wz + MAP_H / 2;
    const west = mx < MAP_W * 0.42;
    const shore = nearLand(mx, my);
    c.set(waterColour(mx, my, shore || (west && shore)));
    if (west && shore) c.lerp(new Color(LOOK.foam), 0.4);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new BufferAttribute(cols, 3));
  const mat = new MeshLambertMaterial({
    vertexColors: true, transparent: true, opacity: 0.88, flatShading: false, depthWrite: false,
  });
  const mesh = new Mesh(geo, mat);
  mesh.position.set(0, 0.04, 0);
  const base = Float32Array.from(pos.array as Float32Array);

  // West-coast foam ribbon (narrower — avoids pale fog wedges)
  const foamGeo = new PlaneGeometry(10, MAP_H * 0.85, 1, 16);
  foamGeo.rotateX(-Math.PI / 2);
  const foam = new Mesh(
    foamGeo,
    new MeshBasicMaterial({ color: LOOK.foam, transparent: true, opacity: 0.22, side: DoubleSide, depthWrite: false }),
  );
  foam.position.set(-MAP_W * 0.32, 0.07, -8);
  foam.rotation.y = 0.12;
  return { mesh, base, geo, foam };
}

export function animateWater(geo: PlaneGeometry, base: Float32Array, tNow: number, foam: Mesh): void {
  const arr = (geo.attributes.position as BufferAttribute).array as Float32Array;
  for (let i = 0; i < base.length; i += 3) {
    const x = base[i]!; const z = base[i + 2]!;
    const westBoost = x < -10 ? 1.35 : 1;
    arr[i + 1] = 0.04
      + Math.sin(tNow * 0.0011 + x * 0.09 + z * 0.055) * 0.11 * westBoost
      + Math.sin(tNow * 0.00065 + x * 0.035 - z * 0.04) * 0.07 * westBoost
      + Math.sin(tNow * 0.002 + z * 0.12) * 0.03;
  }
  (geo.attributes.position as BufferAttribute).needsUpdate = true;
  geo.computeVertexNormals();
  foam.material = foam.material as MeshBasicMaterial;
  (foam.material as MeshBasicMaterial).opacity = 0.28 + 0.12 * Math.sin(tNow * 0.0015);
  foam.position.y = 0.08 + 0.04 * Math.sin(tNow * 0.0018);
}

const HOST_HOSTS: { name: string; title: string; titleFr: string }[] = [
  { name: 'Tess', title: 'Victoria barista', titleFr: 'Barista · Victoria' },
  { name: 'Marin', title: 'Nanaimo harbour master', titleFr: 'Maître du port · Nanaimo' },
  { name: 'Kai', title: 'Tofino surf guide', titleFr: 'Guide surf · Tofino' },
  { name: 'Reed', title: 'Campbell River host', titleFr: 'Hôte · Campbell River' },
  { name: 'Nora', title: 'Courtenay shopkeeper', titleFr: 'Commerçante · Courtenay' },
  { name: 'Hal', title: 'Comox café host', titleFr: 'Hôte café · Comox' },
  { name: 'Sooke', title: 'Port Alberni guide', titleFr: 'Guide · Port Alberni' },
  { name: 'Cedar', title: 'Parksville shopkeeper', titleFr: 'Commerçant · Parksville' },
  { name: 'Wren', title: 'Duncan café host', titleFr: 'Hôte café · Duncan' },
  { name: 'Lux', title: 'Ucluelet lighthouse keeper', titleFr: 'Gardien · Ucluelet' },
];

export function hostLabel(town: number, lang: 'en' | 'fr'): string {
  const h = HOST_HOSTS[town % HOST_HOSTS.length]!;
  return lang === 'fr' ? `${h.name} · ${h.titleFr}` : `${h.name} · ${h.title}`;
}

export function buildTownCluster(
  index: number,
  tx: number,
  ty: number,
  role: number,
  eventLive: boolean,
  style: unknown,
  shadows: boolean,
): { root: Group; beacon: Mesh | null; height: number } {
  const root = new Group();
  const [x, z] = XZ(tx, ty);
  root.position.set(x, 0, z);
  const rng = ((index * 7919) % 997) / 997;

  // Timber storefront row + side shed (reads as a village, not a lone tower)
  for (let i = 0; i < 4; i++) {
    const w = 1.15 + (i % 2) * 0.4;
    const d = 1.0 + ((i + index) % 3) * 0.2;
    const h = 1.35 + (i === 1 ? 0.65 : i === 2 ? 0.35 : 0.1);
    const box = new Mesh(
      new BoxGeometry(w, h, d),
      new MeshLambertMaterial({ color: i === 1 ? mixHex(LOOK.timber, '#a87848', 0.3) : mixHex(LOOK.timber, LOOK.timberDark, rng * 0.5 + i * 0.1) }),
    );
    box.position.set(-1.8 + i * 1.25, h / 2 + 0.08, -0.35 + (i % 2) * 0.45);
    box.castShadow = shadows;
    stylize(box, style as never);
    root.add(box);
    // window glow
    const win = new Mesh(
      new BoxGeometry(0.28, 0.32, 0.06),
      new MeshStandardMaterial({ color: '#ffe6a0', emissive: LOOK.lantern, emissiveIntensity: 0.7 }),
    );
    win.position.set(box.position.x, 0.85, box.position.z + d * 0.5);
    root.add(win);
    // awning / roof lip
    const awn = new Mesh(
      new BoxGeometry(w * 0.98, 0.1, 0.5),
      new MeshLambertMaterial({ color: i % 2 ? LOOK.awning : '#3d6e8a' }),
    );
    awn.position.set(box.position.x, h + 0.18, box.position.z + d * 0.42);
    root.add(awn);
    // pitched roof
    const roof = new Mesh(
      new ConeGeometry(Math.max(w, d) * 0.72, 0.55, 4),
      new MeshLambertMaterial({ color: mixHex(LOOK.awning, LOOK.timberDark, 0.35) }),
    );
    roof.position.set(box.position.x, h + 0.45, box.position.z);
    roof.rotation.y = Math.PI / 4;
    root.add(roof);
  }

  // Warm café lanterns
  for (let i = 0; i < 2; i++) {
    const lamp = new Mesh(
      new SphereGeometry(0.12, 8, 6),
      new MeshStandardMaterial({ color: LOOK.lantern, emissive: LOOK.lantern, emissiveIntensity: 0.85 }),
    );
    lamp.position.set(-0.6 + i * 1.4, 1.55, 0.55);
    root.add(lamp);
    if (shadows) {
      const pl = new PointLight(LOOK.lantern, 0.55, 6, 2);
      pl.position.copy(lamp.position);
      root.add(pl);
    }
  }

  // Coastal lighthouse for Victoria / Tofino / Ucluelet
  if (index === 0 || index === 2 || index === 9) {
    const shaft = new Mesh(
      new CylinderGeometry(0.28, 0.38, 3.4, 10),
      new MeshLambertMaterial({ color: LOOK.lighthouse }),
    );
    shaft.position.set(2.2, 1.7, -0.8);
    const band = new Mesh(
      new CylinderGeometry(0.3, 0.3, 0.35, 10),
      new MeshLambertMaterial({ color: LOOK.lighthouseRed }),
    );
    band.position.set(2.2, 2.4, -0.8);
    const cap = new Mesh(
      new ConeGeometry(0.42, 0.55, 8),
      new MeshLambertMaterial({ color: LOOK.lighthouseRed }),
    );
    cap.position.set(2.2, 3.6, -0.8);
    const glow = new Mesh(
      new SphereGeometry(0.22, 8, 6),
      new MeshStandardMaterial({ color: '#fff4c8', emissive: '#ffd080', emissiveIntensity: 1.2 }),
    );
    glow.position.set(2.2, 3.2, -0.8);
    for (const m of [shaft, band, cap]) { stylize(m, style as never); m.castShadow = shadows; }
    root.add(shaft, band, cap, glow);
  }

  // Wooden pier toward west/coast (negative local x ≈ west-ish)
  const pierDir = index === 2 || index === 9 ? -1 : (index % 2 ? -1 : 1);
  for (let i = 0; i < 5; i++) {
    const plank = new Mesh(
      new BoxGeometry(0.9, 0.12, 1.4),
      new MeshLambertMaterial({ color: mixHex(LOOK.pier, LOOK.timberDark, i * 0.08) }),
    );
    plank.position.set(pierDir * (2.8 + i * 0.95), 0.18, 1.6);
    stylize(plank, style as never);
    root.add(plank);
    const pile = new Mesh(
      new CylinderGeometry(0.08, 0.1, 0.7, 6),
      new MeshLambertMaterial({ color: LOOK.timberDark }),
    );
    pile.position.set(plank.position.x + 0.3, -0.15, plank.position.z + 0.5);
    root.add(pile);
  }

  // Event beacon / festive arch
  let beacon: Mesh | null = null;
  if (role % 4 === 3 || eventLive) {
    const arch = new Mesh(
      new TorusGeometry(1.4, 0.08, 8, 24, Math.PI),
      new MeshStandardMaterial({ color: '#f0c060', emissive: '#f0a020', emissiveIntensity: eventLive ? 1.1 : 0.55 }),
    );
    arch.rotation.x = Math.PI / 2;
    arch.position.set(0, 2.2, 1.8);
    root.add(arch);
    beacon = new Mesh(
      new SphereGeometry(0.28, 10, 8),
      new MeshStandardMaterial({ color: '#ffe08a', emissive: '#ffb020', emissiveIntensity: 1.4 }),
    );
    beacon.position.set(0, 2.8, 1.8);
    root.add(beacon);
  }

  // Soft ground ring
  const ring = new Mesh(
    new PlaneGeometry(5.5, 5.5),
    new MeshBasicMaterial({ color: LOOK.sand, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  root.add(ring);

  return { root, beacon, height: index === 0 || index === 2 || index === 9 ? 3.8 : 2.4 };
}

/** Soft paved highway ribbon through town spots. */
export function buildHighway(towns: number[][], style: unknown): Group {
  const g = new Group();
  if (towns.length < 2) return g;
  for (let i = 0; i < towns.length - 1; i++) {
    const a = towns[i]!; const b = towns[i + 1]!;
    const [x0, z0] = XZ(a[0]!, a[1]!); const [x1, z1] = XZ(b[0]!, b[1]!);
    const dx = x1 - x0; const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.5) continue;
    const road = new Mesh(
      new BoxGeometry(1.35, 0.06, len),
      new MeshLambertMaterial({ color: LOOK.highway }),
    );
    road.position.set((x0 + x1) / 2, 0.1, (z0 + z1) / 2);
    road.rotation.y = Math.atan2(dx, dz);
    stylize(road, style as never);
    g.add(road);
    const edge = new Mesh(
      new BoxGeometry(1.55, 0.04, len),
      new MeshLambertMaterial({ color: LOOK.highwayEdge }),
    );
    edge.position.set(road.position.x, 0.07, road.position.z);
    edge.rotation.y = road.rotation.y;
    g.add(edge);
  }
  // Close the loop Victoria ↔ last coastal hop feel: soft link last→first if far
  const a = towns[towns.length - 1]!; const b = towns[0]!;
  const [x0, z0] = XZ(a[0]!, a[1]!); const [x1, z1] = XZ(b[0]!, b[1]!);
  const dx = x1 - x0; const dz = z1 - z0; const len = Math.hypot(dx, dz);
  if (len > 8 && len < 90) {
    const road = new Mesh(
      new BoxGeometry(1.2, 0.05, len),
      new MeshLambertMaterial({ color: mixHex(LOOK.highway, LOOK.rock, 0.2) }),
    );
    road.position.set((x0 + x1) / 2, 0.09, (z0 + z1) / 2);
    road.rotation.y = Math.atan2(dx, dz);
    g.add(road);
  }
  return g;
}

export function scatterTrees(
  tiles: HeightTile[],
  style: unknown,
  shadows: boolean,
  count = 220,
): InstancedMesh {
  const geo = new ConeGeometry(0.55, 2.4, 7);
  geo.translate(0, 1.2, 0);
  const mat = new MeshLambertMaterial({ color: LOOK.meadowDeep });
  const mesh = new InstancedMesh(geo, mat, count);
  const mtx = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const s = new Vector3();
  const candidates: { x: number; y: number; h: number }[] = [];
  for (const t of tiles) {
    const h = ((t.heights[0] ?? 0) + (t.heights[2] ?? 0)) / 2;
    if (h < 0.45 || h > 5.5) continue;
    const mx = (t.at[0] ?? 0) + (t.size[0] ?? 2) * 0.5;
    const my = (t.at[1] ?? 0) + (t.size[1] ?? 2) * 0.5;
    candidates.push({ x: mx, y: my, h });
  }
  let n = 0;
  for (let i = 0; i < candidates.length && n < count; i += Math.max(1, Math.floor(candidates.length / count))) {
    const c = candidates[i]!;
    const [x, z] = XZ(c.x + ((i * 17) % 7) * 0.08, c.y + ((i * 13) % 5) * 0.1);
    const scale = 0.7 + ((i * 31) % 10) * 0.08;
    p.set(x, c.h, z);
    q.setFromAxisAngle(new Vector3(0, 1, 0), (i * 0.7) % (Math.PI * 2));
    s.set(scale * (0.85 + (i % 3) * 0.08), scale, scale * (0.85 + (i % 2) * 0.1));
    mtx.compose(p, q, s);
    mesh.setMatrixAt(n++, mtx);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = false;
  stylize(mesh, style as never);
  return mesh;
}

export function scatterBoulders(
  tiles: HeightTile[],
  style: unknown,
  shadows: boolean,
  count = 80,
): InstancedMesh {
  const geo = new SphereGeometry(0.55, 6, 5);
  const mat = new MeshLambertMaterial({ color: LOOK.rock });
  const mesh = new InstancedMesh(geo, mat, count);
  const mtx = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const s = new Vector3();
  let n = 0;
  for (let i = 0; i < tiles.length && n < count; i += Math.max(1, Math.floor(tiles.length / (count * 2)))) {
    const t = tiles[i]!;
    const h = (t.heights[0] ?? 0);
    if (h < 0.2 || h > 1.2) continue; // coastal band
    const mx = (t.at[0] ?? 0) + 0.6; const my = (t.at[1] ?? 0) + 0.4;
    const [x, z] = XZ(mx, my);
    p.set(x, h * 0.5 + 0.15, z);
    q.setFromAxisAngle(new Vector3(0.2, 1, 0.1).normalize(), i * 0.9);
    s.set(0.7 + (i % 5) * 0.15, 0.45 + (i % 3) * 0.1, 0.6 + (i % 4) * 0.12);
    mtx.compose(p, q, s);
    mesh.setMatrixAt(n++, mtx);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  stylize(mesh, style as never);
  return mesh;
}

/** Sculpted orca (and optional humpback-ish darker variant). */
export function makeOrca(humpback = false): Group {
  const g = new Group();
  const black = new MeshLambertMaterial({ color: humpback ? LOOK.orcaGrey : LOOK.orcaBlack });
  const white = new MeshLambertMaterial({ color: LOOK.orcaWhite });
  // Body
  const body = new Mesh(new SphereGeometry(1, 12, 10), black);
  body.scale.set(humpback ? 2.6 : 2.3, humpback ? 1.05 : 0.85, 1.05);
  // Bold white belly (readable from above and side)
  const belly = new Mesh(new SphereGeometry(0.95, 12, 10), white);
  belly.scale.set(2.05, 0.55, 0.9);
  belly.position.set(0, -0.32, 0.1);
  // Head / snout
  const snout = new Mesh(new SphereGeometry(0.55, 10, 8), black);
  snout.scale.set(1.1, 0.7, 0.85);
  snout.position.set(0, 0.05, 1.35);
  const chin = new Mesh(new SphereGeometry(0.35, 10, 8), white);
  chin.scale.set(1.1, 0.55, 1.2);
  chin.position.set(0, -0.2, 1.35);
  const eyePatch = new Mesh(new SphereGeometry(0.32, 10, 8), white);
  eyePatch.position.set(0.55, 0.18, 0.9);
  const eyePatchL = eyePatch.clone();
  eyePatchL.position.x = -0.55;
  // Dorsal fin (curved tall for orca)
  const dorsal = new Mesh(new ConeGeometry(0.28, humpback ? 0.7 : 1.35, 6), black);
  dorsal.position.set(0, humpback ? 0.85 : 1.15, -0.15);
  dorsal.rotation.z = 0.08;
  dorsal.rotation.x = -0.15;
  // Pectoral fins
  const finL = new Mesh(new ConeGeometry(0.22, 0.9, 5), black);
  finL.position.set(-0.95, -0.15, 0.35);
  finL.rotation.z = 1.1; finL.rotation.y = 0.3;
  const finR = finL.clone();
  finR.position.x = 0.95; finR.rotation.z = -1.1;
  // Tail flukes
  const fluke = new Mesh(new BoxGeometry(1.6, 0.12, 0.55), black);
  fluke.position.set(0, 0.05, -2.0);
  const flukeNotch = new Mesh(new ConeGeometry(0.2, 0.35, 4), black);
  flukeNotch.position.set(0, 0.08, -2.25);
  flukeNotch.rotation.x = Math.PI / 2;
  // Spout spray (subtle)
  const spout = new Mesh(
    new ConeGeometry(0.12, 0.7, 5),
    new MeshBasicMaterial({ color: LOOK.foam, transparent: true, opacity: 0.55 }),
  );
  spout.position.set(0, 1.1, 0.9);
  spout.name = 'spout';
  for (const m of [body, belly, snout, chin, eyePatch, eyePatchL, dorsal, finL, finR, fluke, flukeNotch]) {
    stylize(m, { materials: { model: 'toon' } } as never);
  }
  g.add(body, belly, snout, chin, eyePatch, eyePatchL, dorsal, finL, finR, fluke, flukeNotch, spout);
  g.scale.setScalar(humpback ? 1.35 : 1.15);
  return g;
}

export function makeExplorerStandIn(colour: string): Group {
  const g = new Group();
  // Modern island explorer: soft body, backpack, beanie — not a knight.
  const torso = new Mesh(
    new CylinderGeometry(0.28, 0.32, 0.7, 10),
    new MeshLambertMaterial({ color: colour }),
  );
  torso.position.y = 0.95;
  const hips = new Mesh(
    new CylinderGeometry(0.26, 0.28, 0.35, 10),
    new MeshLambertMaterial({ color: mixHex(colour, '#2a3a40', 0.35) }),
  );
  hips.position.y = 0.5;
  const head = new Mesh(new SphereGeometry(0.22, 12, 10), new MeshLambertMaterial({ color: '#e8c4a0' }));
  head.position.y = 1.45;
  const beanie = new Mesh(
    new SphereGeometry(0.24, 10, 8),
    new MeshLambertMaterial({ color: mixHex(colour, '#1a2f33', 0.2) }),
  );
  beanie.scale.set(1, 0.7, 1);
  beanie.position.y = 1.58;
  const pack = new Mesh(
    new BoxGeometry(0.35, 0.4, 0.18),
    new MeshLambertMaterial({ color: LOOK.timberDark }),
  );
  pack.position.set(0, 1.0, -0.28);
  g.add(torso, hips, head, beanie, pack);
  return g;
}

export function sampleTownHeight(tiles: HeightTile[], tx: number, ty: number): number {
  let best = 0.2; let bestD = Infinity;
  for (const t of tiles) {
    const mx = (t.at[0] ?? 0) + (t.size[0] ?? 2) * 0.5;
    const my = (t.at[1] ?? 0) + (t.size[1] ?? 2) * 0.5;
    const d = Math.hypot(tx - mx, ty - my);
    if (d < bestD) {
      bestD = d;
      best = ((t.heights[0] ?? 0) + (t.heights[1] ?? 0) + (t.heights[2] ?? 0) + (t.heights[3] ?? 0)) / 4;
    }
  }
  return Math.max(0.12, best);
}

/** Pick nearest N landmark tags by world distance to player. */
export function cullLandmarkTags<T extends { dist: number }>(items: T[], max = 3): T[] {
  return items.slice().sort((a, b) => a.dist - b.dist).slice(0, max);
}
