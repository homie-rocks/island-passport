/** Procedural PNW island look: splat terrain, stylized ocean, towns, orcas, trees, highway. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry,
  DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, SphereGeometry, ShaderMaterial,
  TorusGeometry, Vector3, type Scene, type Texture,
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
  cedar: '#3d5c3a',
  cedarTrunk: '#5a3a28',
};

/** Vertex colour = painterly land tint; splat weights live in a second colour-like attribute. */
export function landColour(h: number): string {
  if (h <= 0.12) return LOOK.sandWet;
  if (h < 0.35) return mixHex(LOOK.sand, LOOK.meadow, (h - 0.12) / 0.23);
  if (h < 0.55) return mixHex(LOOK.sand, LOOK.meadow, 0.55 + (h - 0.35) / 0.5);
  if (h < 2.4) return mixHex(LOOK.meadow, LOOK.meadowDark, (h - 0.55) / 1.85);
  if (h < 4.8) return mixHex(LOOK.meadowDark, LOOK.rock, (h - 2.4) / 2.4);
  return mixHex(LOOK.rock, LOOK.rockDark, Math.min(1, (h - 4.8) / 3));
}

function splatWeights(h: number): [number, number, number] {
  // R=sand G=grass B=rock — used by terrain shader for Fal texture blending
  if (h < 0.35) return [1, 0, 0];
  if (h < 0.7) {
    const t = (h - 0.35) / 0.35;
    return [1 - t, t, 0];
  }
  if (h < 2.8) return [0, 1, 0];
  if (h < 4.2) {
    const t = (h - 2.8) / 1.4;
    return [0, 1 - t, t];
  }
  return [0, 0, 1];
}

export function waterColour(mapX: number, mapY: number, nearLand: boolean): string {
  const west = 1 - Math.max(0, Math.min(1, mapX / MAP_W));
  const lat = mapY / MAP_H;
  let c = mixHex(LOOK.waterDeep, LOOK.water, west * 0.75 + (1 - lat) * 0.15);
  c = mixHex(c, LOOK.waterMid, 0.35);
  if (nearLand) c = mixHex(c, LOOK.foam, 0.35 + west * 0.25);
  return c;
}

type HeightTile = { at: number[]; size: number[]; heights: number[] };

const TERRAIN_VERT = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vSplat;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  attribute vec3 splat;
  void main() {
    vColor = color;
    vSplat = splat;
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const TERRAIN_FRAG = /* glsl */ `
  uniform sampler2D mapGrass;
  uniform sampler2D mapRock;
  uniform sampler2D mapSand;
  uniform float hasGrass;
  uniform float hasRock;
  uniform float hasSand;
  varying vec3 vColor;
  varying vec3 vSplat;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  void main() {
    vec3 splat = normalize(max(vSplat, vec3(0.001)));
    vec3 base = vColor;
    if (hasSand > 0.5) base = mix(base, texture2D(mapSand, vUv).rgb, splat.r * 0.85);
    if (hasGrass > 0.5) base = mix(base, texture2D(mapGrass, vUv).rgb, splat.g * 0.9);
    if (hasRock > 0.5) base = mix(base, texture2D(mapRock, vUv).rgb, splat.b * 0.85);
    float ndl = clamp(dot(normalize(vNormalW), normalize(vec3(-0.35, 1.0, -0.25))), 0.0, 1.0);
    vec3 lit = base * (0.55 + 0.45 * ndl);
    // Soft painterly rim toward sky
    lit += vec3(0.08, 0.1, 0.06) * (1.0 - ndl) * 0.35;
    gl_FragColor = vec4(lit, 1.0);
  }
`;

export function buildLandMesh(
  tiles: HeightTile[],
  style: unknown,
  shadows: boolean,
): Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const splat: number[] = [];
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
    const tris = [[a, d, b], [b, d, cc]];
    for (const tri of tris) {
      for (const v of tri) {
        pos.push(v[0], v[1], v[2]);
        c.set(landColour(v[1]));
        col.push(c.r, c.g, c.b);
        const [sr, sg, sb] = splatWeights(v[1]);
        splat.push(sr, sg, sb);
        const [u, vv] = uvAt(v[0], v[2]);
        uv.push(u * 56, vv * 94);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('splat', new BufferAttribute(new Float32Array(splat), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();

  // Start with Lambert + vertex colours; view upgrades to splat shader when textures load.
  const mat = new MeshLambertMaterial({ vertexColors: true });
  const land = new Mesh(g, mat);
  land.receiveShadow = shadows;
  land.castShadow = false;
  land.userData.splatReady = false;
  stylize(land, style as never);
  return land;
}

/** Wire Fal grass/rock/sand into a multi-layer splat ShaderMaterial. */
export function applyTerrainSplat(
  land: Mesh,
  tex: { grass: Texture | null; rock: Texture | null; sand: Texture | null },
): void {
  const blank = tex.grass ?? tex.rock ?? tex.sand;
  if (!blank) return;
  const mat = new ShaderMaterial({
    vertexColors: true,
    uniforms: {
      mapGrass: { value: tex.grass ?? blank },
      mapRock: { value: tex.rock ?? blank },
      mapSand: { value: tex.sand ?? blank },
      hasGrass: { value: tex.grass ? 1 : 0 },
      hasRock: { value: tex.rock ? 1 : 0 },
      hasSand: { value: tex.sand ? 1 : 0 },
    },
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
  });
  const old = land.material;
  land.material = mat;
  if (Array.isArray(old)) old.forEach((m) => m.dispose());
  else (old as { dispose?: () => void }).dispose?.();
  land.userData.splatReady = true;
}

const OCEAN_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  void main() {
    vUv = uv;
    vec3 p = position;
    float west = smoothstep(20.0, -40.0, p.x);
    float wave =
      sin(uTime * 1.1 + p.x * 0.09 + p.z * 0.055) * 0.12 * (1.0 + west * 0.4)
      + sin(uTime * 0.65 + p.x * 0.035 - p.z * 0.04) * 0.08
      + sin(uTime * 2.0 + p.z * 0.14) * 0.035;
    p.y += wave;
    vFoam = west * 0.55 + max(0.0, wave) * 2.2;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const OCEAN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uFoam;
  uniform vec3 uSun;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vFoam;
  void main() {
    float depth = smoothstep(-55.0, 35.0, vWorld.x);
    vec3 col = mix(uDeep, uShallow, 1.0 - depth * 0.85);
    // Soft organic ripples (avoid grid-like interference)
    float r1 = sin(vWorld.x * 0.11 + vWorld.z * 0.17 + uTime * 1.1);
    float r2 = sin(vWorld.x * 0.23 - vWorld.z * 0.09 + uTime * 0.7 + 1.7);
    float r3 = sin((vWorld.x + vWorld.z) * 0.08 + uTime * 1.6);
    float ripple = r1 * 0.45 + r2 * 0.35 + r3 * 0.2;
    col += vec3(0.03, 0.055, 0.065) * ripple;
    vec3 V = normalize(cameraPosition - vWorld);
    vec3 N = normalize(vec3(ripple * 0.12, 1.0, ripple * 0.08));
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float sunGlint = pow(max(dot(reflect(-uSun, N), V), 0.0), 64.0);
    col += vec3(1.0, 0.93, 0.72) * (fres * 0.18 + sunGlint * 0.9);
    float foam = smoothstep(0.4, 0.95, vFoam) * (0.5 + 0.5 * sin(uTime * 1.5 + vWorld.z * 0.15));
    col = mix(col, uFoam, foam * 0.5);
    gl_FragColor = vec4(col, 0.9);
  }
`;

export type WaterBundle = {
  mesh: Mesh;
  base: Float32Array;
  geo: PlaneGeometry;
  foam: Mesh;
  material: ShaderMaterial;
};

export function buildWater(landTiles: HeightTile[]): WaterBundle {
  const geo = new PlaneGeometry(MAP_W * 1.8, MAP_H * 1.8, 72, 110);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as BufferAttribute;
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new Color(LOOK.water) },
      uDeep: { value: new Color(LOOK.waterDeep) },
      uFoam: { value: new Color(LOOK.foam) },
      uSun: { value: new Vector3(-0.35, 0.85, -0.25).normalize() },
    },
    vertexShader: OCEAN_VERT,
    fragmentShader: OCEAN_FRAG,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  const mesh = new Mesh(geo, material);
  mesh.position.set(0, 0.04, 0);
  const base = Float32Array.from(pos.array as Float32Array);

  // Soft foam ribbon along west coast
  const foamGeo = new PlaneGeometry(8, MAP_H * 0.85, 1, 24);
  foamGeo.rotateX(-Math.PI / 2);
  const foam = new Mesh(
    foamGeo,
    new MeshBasicMaterial({ color: LOOK.foam, transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false }),
  );
  foam.position.set(-MAP_W * 0.32, 0.07, -8);
  foam.rotation.y = 0.12;
  void landTiles;
  return { mesh, base, geo, foam, material };
}

export function animateWater(geo: PlaneGeometry, base: Float32Array, tNow: number, foam: Mesh, material?: ShaderMaterial): void {
  if (material) {
    material.uniforms.uTime.value = tNow * 0.001;
  } else {
    // Fallback CPU waves if shader not available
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
  }
  const fm = foam.material as MeshBasicMaterial;
  fm.opacity = 0.22 + 0.12 * Math.sin(tNow * 0.0015);
  foam.position.y = 0.08 + 0.04 * Math.sin(tNow * 0.0018);
}

/** Boat / seaplane / orca wake ribbon (scrolling translucent strip). */
export function makeWakeRibbon(): Mesh {
  const geo = new PlaneGeometry(0.9, 4.5, 1, 8);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -2.2);
  const mat = new MeshBasicMaterial({
    color: LOOK.foam, transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide,
  });
  const m = new Mesh(geo, mat);
  m.visible = false;
  return m;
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

/** Footprint-aware town cluster — zero overlapping buildings / cars / pier. */
export function buildTownCluster(
  index: number,
  tx: number,
  ty: number,
  role: number,
  eventLive: boolean,
  style: unknown,
  shadows: boolean,
): { root: Group; beacon: Mesh | null; height: number; footprints: { x: number; z: number; r: number }[] } {
  const root = new Group();
  const [x, z] = XZ(tx, ty);
  root.position.set(x, 0, z);
  const footprints: { x: number; z: number; r: number }[] = [];
  const claim = (lx: number, lz: number, r: number): boolean => {
    for (const f of footprints) {
      if (Math.hypot(f.x - lx, f.z - lz) < f.r + r + 0.35) return false;
    }
    footprints.push({ x: lx, z: lz, r });
    return true;
  };

  // Soft graded sand apron (subtle — not a bright disc)
  const pad = new Mesh(
    new CylinderGeometry(4.6, 4.9, 0.06, 28),
    new MeshLambertMaterial({ color: mixHex(LOOK.sand, LOOK.meadow, 0.22), transparent: true, opacity: 0.92 }),
  );
  pad.position.y = 0.03;
  pad.receiveShadow = shadows;
  root.add(pad);

  // Timber storefronts — wide grid so roofs never kiss (gable overhang ~0.7)
  const slots: [number, number][] = [
    [-2.8, -1.2], [0.0, -1.4], [2.6, -1.0], [-1.6, 1.5],
  ];
  let built = 0;
  for (let i = 0; i < slots.length && built < 4; i++) {
    const [lx, lz] = slots[i]!;
    const w = 1.15 + (i % 2) * 0.2;
    const d = 1.0 + (i % 3) * 0.1;
    const h = 1.4 + (i === 1 ? 0.5 : i === 2 ? 0.28 : 0.08);
    if (!claim(lx, lz, Math.max(w, d) * 0.72 + 0.35)) continue;
    const box = new Mesh(
      new BoxGeometry(w, h, d),
      new MeshLambertMaterial({
        color: i === 1 ? mixHex(LOOK.timber, '#a87848', 0.3) : mixHex(LOOK.timber, LOOK.timberDark, 0.2 + i * 0.08),
      }),
    );
    box.position.set(lx, h / 2 + 0.08, lz);
    box.castShadow = shadows;
    box.receiveShadow = shadows;
    stylize(box, style as never);
    root.add(box);
    // Window glow
    const win = new Mesh(
      new BoxGeometry(0.28, 0.32, 0.06),
      new MeshStandardMaterial({ color: '#ffe6a0', emissive: LOOK.lantern, emissiveIntensity: 0.85 }),
    );
    win.position.set(lx, 0.9, lz + d * 0.52);
    root.add(win);
    // Striped awning
    const awn = new Mesh(
      new BoxGeometry(w * 0.98, 0.1, 0.55),
      new MeshLambertMaterial({ color: i % 2 ? LOOK.awning : '#3d6e8a' }),
    );
    awn.position.set(lx, h + 0.16, lz + d * 0.42);
    root.add(awn);
    // Gable roof + chimney
    const roof = new Mesh(
      new ConeGeometry(Math.max(w, d) * 0.7, 0.58, 4),
      new MeshLambertMaterial({ color: mixHex(LOOK.awning, LOOK.timberDark, 0.35) }),
    );
    roof.position.set(lx, h + 0.48, lz);
    roof.rotation.y = Math.PI / 4;
    root.add(roof);
    if (i === 1) {
      const chim = new Mesh(
        new BoxGeometry(0.18, 0.45, 0.18),
        new MeshLambertMaterial({ color: LOOK.rock }),
      );
      chim.position.set(lx + 0.35, h + 0.85, lz - 0.15);
      root.add(chim);
    }
    built += 1;
  }

  // Café lanterns
  for (let i = 0; i < 2; i++) {
    const lamp = new Mesh(
      new SphereGeometry(0.12, 8, 6),
      new MeshStandardMaterial({ color: LOOK.lantern, emissive: LOOK.lantern, emissiveIntensity: 0.9 }),
    );
    lamp.position.set(-0.8 + i * 1.6, 1.55, 0.2);
    root.add(lamp);
    if (shadows) {
      const pl = new PointLight(LOOK.lantern, 0.5, 5.5, 2);
      pl.position.copy(lamp.position);
      root.add(pl);
    }
  }

  // Red-and-white lighthouse with glass lantern room
  if (index === 0 || index === 2 || index === 9) {
    const lx = 2.6, lz = -1.4;
    if (claim(lx, lz, 0.7)) {
      const shaft = new Mesh(
        new CylinderGeometry(0.28, 0.4, 3.6, 12),
        new MeshLambertMaterial({ color: LOOK.lighthouse }),
      );
      shaft.position.set(lx, 1.85, lz);
      const band = new Mesh(
        new CylinderGeometry(0.32, 0.32, 0.38, 12),
        new MeshLambertMaterial({ color: LOOK.lighthouseRed }),
      );
      band.position.set(lx, 2.5, lz);
      const band2 = band.clone();
      band2.position.y = 1.3;
      const glass = new Mesh(
        new CylinderGeometry(0.34, 0.34, 0.5, 10),
        new MeshStandardMaterial({
          color: '#c8e8ff', emissive: '#ffd080', emissiveIntensity: 1.1, transparent: true, opacity: 0.75,
        }),
      );
      glass.position.set(lx, 3.55, lz);
      const cap = new Mesh(
        new ConeGeometry(0.45, 0.55, 8),
        new MeshLambertMaterial({ color: LOOK.lighthouseRed }),
      );
      cap.position.set(lx, 3.95, lz);
      for (const m of [shaft, band, band2, cap]) { stylize(m, style as never); m.castShadow = shadows; }
      root.add(shaft, band, band2, glass, cap);
      // Rotating beam (updated in view via userData)
      const beam = new Mesh(
        new ConeGeometry(0.08, 6, 6, 1, true),
        new MeshBasicMaterial({ color: '#fff4c8', transparent: true, opacity: 0.22, depthWrite: false }),
      );
      beam.rotation.x = Math.PI / 2;
      beam.position.set(lx, 3.55, lz);
      beam.name = 'lighthouseBeam';
      root.add(beam);
    }
  }

  // Wooden pier with pilings + bollards (extends cleanly over water)
  const pierDir = index === 2 || index === 9 ? -1 : (index % 2 ? -1 : 1);
  for (let i = 0; i < 5; i++) {
    const px = pierDir * (3.2 + i * 1.0);
    const pz = 2.2;
    if (i === 0 && !claim(px, pz, 0.9)) continue;
    const plank = new Mesh(
      new BoxGeometry(0.95, 0.12, 1.5),
      new MeshLambertMaterial({ color: mixHex(LOOK.pier, LOOK.timberDark, i * 0.08) }),
    );
    plank.position.set(px, 0.2, pz);
    stylize(plank, style as never);
    root.add(plank);
    for (const side of [-0.55, 0.55]) {
      const pile = new Mesh(
        new CylinderGeometry(0.08, 0.1, 0.85, 6),
        new MeshLambertMaterial({ color: LOOK.timberDark }),
      );
      pile.position.set(px + side * 0.2, -0.15, pz + 0.55);
      root.add(pile);
    }
    if (i === 4) {
      const bollard = new Mesh(
        new CylinderGeometry(0.1, 0.12, 0.35, 8),
        new MeshLambertMaterial({ color: LOOK.rockDark }),
      );
      bollard.position.set(px, 0.4, pz);
      root.add(bollard);
    }
  }

  // Parked coastal car — opposite side from the pier, clear of all buildings
  {
    const cx = -pierDir * 3.4, cz = 2.8;
    if (claim(cx, cz, 1.25)) {
      const body = new Mesh(
        new BoxGeometry(1.45, 0.42, 0.78),
        new MeshLambertMaterial({ color: mixHex(LOOK.awning, '#e07050', 0.3) }),
      );
      body.position.set(cx, 0.4, cz);
      body.castShadow = shadows;
      const cabin = new Mesh(
        new BoxGeometry(0.75, 0.34, 0.7),
        new MeshLambertMaterial({ color: '#7ec8e0' }),
      );
      cabin.position.set(cx - 0.12, 0.68, cz);
      for (const wx of [-0.42, 0.42]) {
        for (const wz of [-0.36, 0.36]) {
          const wheel = new Mesh(
            new CylinderGeometry(0.16, 0.16, 0.11, 10),
            new MeshLambertMaterial({ color: '#1a1e22' }),
          );
          wheel.rotation.z = Math.PI / 2;
          wheel.position.set(cx + wx, 0.16, cz + wz);
          root.add(wheel);
        }
      }
      stylize(body, style as never);
      root.add(body, cabin);
    }
  }

  // Event beacon / welcome arch
  let beacon: Mesh | null = null;
  if (role % 4 === 3 || eventLive) {
    const arch = new Mesh(
      new TorusGeometry(1.35, 0.08, 8, 24, Math.PI),
      new MeshStandardMaterial({ color: '#f0c060', emissive: '#f0a020', emissiveIntensity: eventLive ? 1.1 : 0.55 }),
    );
    arch.rotation.x = Math.PI / 2;
    arch.position.set(0.2, 2.15, 2.6);
    root.add(arch);
    beacon = new Mesh(
      new SphereGeometry(0.28, 10, 8),
      new MeshStandardMaterial({ color: '#ffe08a', emissive: '#ffb020', emissiveIntensity: 1.4 }),
    );
    beacon.position.set(0.2, 2.75, 2.6);
    root.add(beacon);
  }

  return { root, beacon, height: index === 0 || index === 2 || index === 9 ? 4.1 : 2.5, footprints };
}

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
    road.position.set((x0 + x1) / 2, 0.12, (z0 + z1) / 2);
    road.rotation.y = Math.atan2(dx, dz);
    stylize(road, style as never);
    g.add(road);
    const edge = new Mesh(
      new BoxGeometry(1.55, 0.04, len),
      new MeshLambertMaterial({ color: LOOK.highwayEdge }),
    );
    edge.position.set(road.position.x, 0.09, road.position.z);
    edge.rotation.y = road.rotation.y;
    g.add(edge);
  }
  return g;
}

/** Instanced Douglas-fir style trees (trunk + canopy) with gentle wind sway via matrix update. */
export function scatterTrees(
  tiles: HeightTile[],
  style: unknown,
  shadows: boolean,
  count = 280,
): { canopy: InstancedMesh; trunks: InstancedMesh; bases: Float32Array } {
  const canopyGeo = new ConeGeometry(0.65, 2.6, 7);
  canopyGeo.translate(0, 1.55, 0);
  const trunkGeo = new CylinderGeometry(0.1, 0.14, 0.9, 6);
  trunkGeo.translate(0, 0.45, 0);
  const canopy = new InstancedMesh(canopyGeo, new MeshLambertMaterial({ color: LOOK.cedar }), count);
  const trunks = new InstancedMesh(trunkGeo, new MeshLambertMaterial({ color: LOOK.cedarTrunk }), count);
  const mtx = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const s = new Vector3();
  const bases = new Float32Array(count * 4); // x,y,z,scale
  const candidates: { x: number; y: number; h: number }[] = [];
  for (const t of tiles) {
    const h = ((t.heights[0] ?? 0) + (t.heights[2] ?? 0)) / 2;
    if (h < 0.55 || h > 5.2) continue;
    const mx = (t.at[0] ?? 0) + (t.size[0] ?? 1) * 0.5;
    const my = (t.at[1] ?? 0) + (t.size[1] ?? 1) * 0.5;
    candidates.push({ x: mx, y: my, h });
  }
  let n = 0;
  for (let i = 0; i < candidates.length && n < count; i += Math.max(1, Math.floor(candidates.length / count))) {
    const c = candidates[i]!;
    // Keep clear of town pads (~6m)
    // Towns are dense near Victoria etc.; skip near map spots loosely via height pads (h≈0.55)
    if (c.h > 0.5 && c.h < 0.62 && ((i * 17) % 5) < 2) continue;
    const [x, z] = XZ(c.x + ((i * 17) % 7) * 0.06, c.y + ((i * 13) % 5) * 0.08);
    const scale = 0.75 + ((i * 31) % 10) * 0.07;
    bases[n * 4] = x; bases[n * 4 + 1] = c.h; bases[n * 4 + 2] = z; bases[n * 4 + 3] = scale;
    p.set(x, c.h, z);
    q.setFromAxisAngle(new Vector3(0, 1, 0), (i * 0.7) % (Math.PI * 2));
    s.set(scale * 0.9, scale, scale * 0.9);
    mtx.compose(p, q, s);
    canopy.setMatrixAt(n, mtx);
    trunks.setMatrixAt(n, mtx);
    n += 1;
  }
  canopy.count = trunks.count = n;
  canopy.instanceMatrix.needsUpdate = trunks.instanceMatrix.needsUpdate = true;
  canopy.castShadow = trunks.castShadow = shadows;
  stylize(canopy, style as never);
  stylize(trunks, style as never);
  return { canopy, trunks, bases };
}

export function swayTrees(canopy: InstancedMesh, trunks: InstancedMesh, bases: Float32Array, tNow: number): void {
  const mtx = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const s = new Vector3();
  const n = canopy.count;
  for (let i = 0; i < n; i++) {
    const x = bases[i * 4]!; const y = bases[i * 4 + 1]!; const z = bases[i * 4 + 2]!; const scale = bases[i * 4 + 3]!;
    const sway = Math.sin(tNow * 0.0011 + i * 0.37) * 0.045;
    p.set(x + sway * 0.15, y, z);
    q.setFromAxisAngle(new Vector3(0, 0, 1), sway);
    s.set(scale * 0.9, scale, scale * 0.9);
    mtx.compose(p, q, s);
    canopy.setMatrixAt(i, mtx);
    trunks.setMatrixAt(i, mtx);
  }
  canopy.instanceMatrix.needsUpdate = trunks.instanceMatrix.needsUpdate = true;
}

export function scatterBoulders(
  tiles: HeightTile[],
  style: unknown,
  shadows: boolean,
  count = 90,
): InstancedMesh {
  const geo = new SphereGeometry(0.55, 7, 6);
  const mat = new MeshLambertMaterial({ color: LOOK.rock });
  const mesh = new InstancedMesh(geo, mat, count);
  const mtx = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const s = new Vector3();
  let n = 0;
  for (let i = 0; i < tiles.length && n < count; i += Math.max(1, Math.floor(tiles.length / (count * 2)))) {
    const t = tiles[i]!;
    const h = (t.heights[0] ?? 0);
    if (h < 0.15 || h > 1.0) continue;
    const mx = (t.at[0] ?? 0) + 0.4; const my = (t.at[1] ?? 0) + 0.35;
    const [x, z] = XZ(mx, my);
    p.set(x, h * 0.45 + 0.12, z);
    q.setFromAxisAngle(new Vector3(0.2, 1, 0.1).normalize(), i * 0.9);
    s.set(0.7 + (i % 5) * 0.15, 0.42 + (i % 3) * 0.1, 0.6 + (i % 4) * 0.12);
    mtx.compose(p, q, s);
    mesh.setMatrixAt(n++, mtx);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  stylize(mesh, style as never);
  return mesh;
}

/** Driftwood logs along the beach band. */
export function scatterDriftwood(tiles: HeightTile[], style: unknown, count = 40): InstancedMesh {
  const geo = new CylinderGeometry(0.12, 0.15, 1.8, 6);
  geo.rotateZ(Math.PI / 2);
  const mesh = new InstancedMesh(geo, new MeshLambertMaterial({ color: LOOK.timberDark }), count);
  const mtx = new Matrix4(); const q = new Quaternion(); const p = new Vector3(); const s = new Vector3();
  let n = 0;
  for (let i = 0; i < tiles.length && n < count; i += Math.max(1, Math.floor(tiles.length / (count * 3)))) {
    const t = tiles[i]!;
    const h = ((t.heights[0] ?? 0) + (t.heights[1] ?? 0)) * 0.5;
    if (h < 0.1 || h > 0.4) continue;
    const [x, z] = XZ((t.at[0] ?? 0) + 0.3, (t.at[1] ?? 0) + 0.2);
    p.set(x, h + 0.1, z);
    q.setFromAxisAngle(new Vector3(0, 1, 0), i * 1.1);
    s.set(0.8 + (i % 3) * 0.15, 1, 0.8);
    mtx.compose(p, q, s);
    mesh.setMatrixAt(n++, mtx);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  stylize(mesh, style as never);
  return mesh;
}

/** Sculpted killer whale with iconic markings. */
export function makeOrca(humpback = false): Group {
  const g = new Group();
  const black = new MeshLambertMaterial({ color: humpback ? LOOK.orcaGrey : LOOK.orcaBlack });
  const white = new MeshLambertMaterial({ color: LOOK.orcaWhite });
  const body = new Mesh(new SphereGeometry(1, 14, 12), black);
  body.scale.set(humpback ? 2.6 : 2.35, humpback ? 1.05 : 0.88, 1.08);
  const belly = new Mesh(new SphereGeometry(0.95, 12, 10), white);
  belly.scale.set(2.1, 0.55, 0.92);
  belly.position.set(0, -0.32, 0.1);
  // Saddle patch
  const saddle = new Mesh(new SphereGeometry(0.55, 10, 8), white);
  saddle.scale.set(1.1, 0.35, 0.7);
  saddle.position.set(0, 0.35, -0.55);
  const snout = new Mesh(new SphereGeometry(0.55, 10, 8), black);
  snout.scale.set(1.1, 0.7, 0.85);
  snout.position.set(0, 0.05, 1.4);
  const chin = new Mesh(new SphereGeometry(0.35, 10, 8), white);
  chin.scale.set(1.1, 0.55, 1.2);
  chin.position.set(0, -0.2, 1.4);
  const eyePatch = new Mesh(new SphereGeometry(0.34, 10, 8), white);
  eyePatch.position.set(0.58, 0.2, 0.95);
  const eyePatchL = eyePatch.clone();
  eyePatchL.position.x = -0.58;
  const dorsal = new Mesh(new ConeGeometry(0.28, humpback ? 0.7 : 1.4, 6), black);
  dorsal.position.set(0, humpback ? 0.85 : 1.2, -0.1);
  dorsal.rotation.z = 0.08;
  dorsal.rotation.x = -0.15;
  const finL = new Mesh(new ConeGeometry(0.22, 0.95, 5), black);
  finL.position.set(-0.98, -0.15, 0.35);
  finL.rotation.z = 1.1; finL.rotation.y = 0.3;
  const finR = finL.clone();
  finR.position.x = 0.98; finR.rotation.z = -1.1;
  const fluke = new Mesh(new BoxGeometry(1.7, 0.12, 0.6), black);
  fluke.position.set(0, 0.05, -2.05);
  fluke.name = 'fluke';
  const flukeNotch = new Mesh(new ConeGeometry(0.2, 0.35, 4), black);
  flukeNotch.position.set(0, 0.08, -2.3);
  flukeNotch.rotation.x = Math.PI / 2;
  const spout = new Mesh(
    new ConeGeometry(0.14, 0.85, 5),
    new MeshBasicMaterial({ color: LOOK.foam, transparent: true, opacity: 0.6 }),
  );
  spout.position.set(0, 1.15, 0.95);
  spout.name = 'spout';
  // Splash ring (shown on breach)
  const splash = new Mesh(
    new TorusGeometry(1.1, 0.12, 6, 20),
    new MeshBasicMaterial({ color: LOOK.foam, transparent: true, opacity: 0.55 }),
  );
  splash.rotation.x = Math.PI / 2;
  splash.position.y = 0.15;
  splash.name = 'splash';
  splash.visible = false;
  for (const m of [body, belly, saddle, snout, chin, eyePatch, eyePatchL, dorsal, finL, finR, fluke, flukeNotch]) {
    stylize(m, { materials: { model: 'toon' } } as never);
  }
  g.add(body, belly, saddle, snout, chin, eyePatch, eyePatchL, dorsal, finL, finR, fluke, flukeNotch, spout, splash);
  g.scale.setScalar(humpback ? 1.35 : 1.18);
  return g;
}

/** Articulated coastal explorer: jacket, backpack, beanie, arms & legs. */
export function makeExplorerStandIn(colour: string): Group {
  const g = new Group();
  const skin = '#e8c4a0';
  const dark = mixHex(colour, '#1a2f33', 0.35);
  const torso = new Mesh(
    new CylinderGeometry(0.26, 0.3, 0.55, 10),
    new MeshLambertMaterial({ color: colour }),
  );
  torso.position.y = 1.05;
  torso.name = 'torso';
  const hips = new Mesh(
    new CylinderGeometry(0.24, 0.26, 0.28, 10),
    new MeshLambertMaterial({ color: dark }),
  );
  hips.position.y = 0.68;
  const head = new Mesh(new SphereGeometry(0.2, 12, 10), new MeshLambertMaterial({ color: skin }));
  head.position.y = 1.48;
  head.name = 'head';
  const beanie = new Mesh(
    new SphereGeometry(0.22, 10, 8),
    new MeshLambertMaterial({ color: mixHex(colour, '#1a2f33', 0.25) }),
  );
  beanie.scale.set(1, 0.65, 1);
  beanie.position.y = 1.6;
  const pack = new Mesh(
    new BoxGeometry(0.32, 0.38, 0.16),
    new MeshLambertMaterial({ color: LOOK.timberDark }),
  );
  pack.position.set(0, 1.05, -0.26);
  // Arms
  for (const side of [-1, 1]) {
    const arm = new Mesh(
      new CylinderGeometry(0.07, 0.08, 0.45, 6),
      new MeshLambertMaterial({ color: colour }),
    );
    arm.position.set(side * 0.34, 1.05, 0);
    arm.rotation.z = side * 0.15;
    arm.name = side < 0 ? 'armL' : 'armR';
    g.add(arm);
  }
  // Legs
  for (const side of [-1, 1]) {
    const leg = new Mesh(
      new CylinderGeometry(0.08, 0.09, 0.55, 6),
      new MeshLambertMaterial({ color: dark }),
    );
    leg.position.set(side * 0.12, 0.32, 0);
    leg.name = side < 0 ? 'legL' : 'legR';
    g.add(leg);
  }
  g.add(torso, hips, head, beanie, pack);
  return g;
}

/** Animate idle breath / walk cycle on articulated explorer. */
export function animateExplorer(g: Group, tNow: number, speed: number, waving = false): void {
  const breath = 1 + Math.sin(tNow * 0.003) * 0.015;
  const torso = g.getObjectByName('torso');
  if (torso) torso.scale.y = breath;
  const walk = Math.min(1, speed / 4) * Math.sin(tNow * 0.012 * (1 + speed * 0.08));
  const legL = g.getObjectByName('legL');
  const legR = g.getObjectByName('legR');
  const armL = g.getObjectByName('armL');
  const armR = g.getObjectByName('armR');
  if (legL) legL.rotation.x = walk * 0.55;
  if (legR) legR.rotation.x = -walk * 0.55;
  if (armL) armL.rotation.x = waving ? Math.sin(tNow * 0.02) * 0.9 - 0.4 : -walk * 0.4;
  if (armR) armR.rotation.x = waving ? 0 : walk * 0.4;
}

/** Procedural travel-mode vehicles — visually distinct per mode. */
export function makeVehicle(mode: number, accent: string): Group {
  const g = new Group();
  if (mode === 1) {
    // Coastal roadster / camper
    const body = new Mesh(new BoxGeometry(1.7, 0.5, 0.95), new MeshLambertMaterial({ color: accent }));
    body.position.y = 0.45;
    const cabin = new Mesh(new BoxGeometry(0.9, 0.4, 0.88), new MeshLambertMaterial({ color: '#8ec8e0' }));
    cabin.position.set(-0.1, 0.78, 0);
    const lightL = new Mesh(new SphereGeometry(0.08, 6, 4), new MeshStandardMaterial({ color: '#fff8e0', emissive: '#ffe080', emissiveIntensity: 0.9 }));
    lightL.position.set(0.85, 0.45, 0.32);
    const lightR = lightL.clone(); lightR.position.z = -0.32;
    for (const [wx, wz] of [[-0.5, -0.42], [-0.5, 0.42], [0.5, -0.42], [0.5, 0.42]] as const) {
      const wheel = new Mesh(new CylinderGeometry(0.2, 0.2, 0.14, 10), new MeshLambertMaterial({ color: '#1a1e22' }));
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.2, wz);
      wheel.name = 'wheel';
      g.add(wheel);
    }
    g.add(body, cabin, lightL, lightR);
  } else if (mode === 2) {
    // Cruiser bike
    const frame = new Mesh(new BoxGeometry(1.1, 0.08, 0.12), new MeshLambertMaterial({ color: accent }));
    frame.position.y = 0.45;
    const seat = new Mesh(new BoxGeometry(0.3, 0.08, 0.18), new MeshLambertMaterial({ color: LOOK.timberDark }));
    seat.position.set(-0.15, 0.58, 0);
    const bar = new Mesh(new BoxGeometry(0.08, 0.08, 0.55), new MeshLambertMaterial({ color: '#2a2e32' }));
    bar.position.set(0.4, 0.7, 0);
    for (const wx of [-0.4, 0.45]) {
      const wheel = new Mesh(new TorusGeometry(0.28, 0.05, 6, 16), new MeshLambertMaterial({ color: '#1a1e22' }));
      wheel.position.set(wx, 0.28, 0);
      wheel.name = 'wheel';
      g.add(wheel);
    }
    g.add(frame, seat, bar);
  } else if (mode === 3) {
    // Classic wooden Pacific launch
    const hull = new Mesh(new BoxGeometry(2.2, 0.4, 0.95), new MeshLambertMaterial({ color: LOOK.timber }));
    hull.position.y = 0.25;
    const bow = new Mesh(new ConeGeometry(0.48, 0.7, 4), new MeshLambertMaterial({ color: LOOK.timberDark }));
    bow.rotation.z = -Math.PI / 2;
    bow.position.set(1.2, 0.28, 0);
    const wind = new Mesh(new BoxGeometry(0.08, 0.35, 0.7), new MeshLambertMaterial({ color: '#a0d0e8' }));
    wind.position.set(0.35, 0.55, 0);
    g.add(hull, bow, wind);
  } else if (mode === 4) {
    // Vibrant surfboard
    const board = new Mesh(new BoxGeometry(2.0, 0.1, 0.55), new MeshLambertMaterial({ color: accent }));
    board.position.y = 0.12;
    board.rotation.z = 0.08;
    const stripe = new Mesh(new BoxGeometry(1.6, 0.02, 0.12), new MeshLambertMaterial({ color: '#ffffff' }));
    stripe.position.set(0, 0.18, 0);
    g.add(board, stripe);
  } else if (mode === 5) {
    // Red-and-yellow DHC-2 Beaver floatplane
    const fuselage = new Mesh(new CylinderGeometry(0.28, 0.35, 2.4, 10), new MeshLambertMaterial({ color: '#c43c3c' }));
    fuselage.rotation.z = Math.PI / 2;
    fuselage.position.y = 0.85;
    const wing = new Mesh(new BoxGeometry(0.35, 0.08, 3.2), new MeshLambertMaterial({ color: '#f0c56a' }));
    wing.position.set(0, 1.15, 0);
    const tail = new Mesh(new BoxGeometry(0.5, 0.45, 0.08), new MeshLambertMaterial({ color: '#c43c3c' }));
    tail.position.set(-1.1, 1.15, 0);
    const prop = new Mesh(new BoxGeometry(0.08, 0.9, 0.12), new MeshLambertMaterial({ color: '#2a2e32' }));
    prop.position.set(1.3, 0.85, 0);
    prop.name = 'prop';
    for (const side of [-1, 1]) {
      const pontoon = new Mesh(new BoxGeometry(1.6, 0.22, 0.28), new MeshLambertMaterial({ color: '#f4f0e8' }));
      pontoon.position.set(0.1, 0.25, side * 0.55);
      g.add(pontoon);
    }
    g.add(fuselage, wing, tail, prop);
  }
  return g;
}

export function sampleTownHeight(tiles: HeightTile[], tx: number, ty: number): number {
  let best = 0.55; let bestD = Infinity;
  for (const t of tiles) {
    const mx = (t.at[0] ?? 0) + (t.size[0] ?? 1) * 0.5;
    const my = (t.at[1] ?? 0) + (t.size[1] ?? 1) * 0.5;
    const d = Math.hypot(tx - mx, ty - my);
    if (d < bestD) {
      bestD = d;
      best = ((t.heights[0] ?? 0) + (t.heights[1] ?? 0) + (t.heights[2] ?? 0) + (t.heights[3] ?? 0)) / 4;
    }
  }
  return Math.max(0.12, best);
}

/** Screen-space de-overlap: nudge labels apart so pills never stack. */
export function deoverlapLabels<T extends { x: number; y: number; w: number; h: number }>(
  items: T[],
  gap = 6,
): T[] {
  const out = items.map((it) => ({ ...it }));
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!; const b = out[j]!;
        const dx = Math.abs(a.x - b.x);
        const dy = Math.abs(a.y - b.y);
        const minX = (a.w + b.w) * 0.5 + gap;
        const minY = (a.h + b.h) * 0.5 + gap;
        if (dx < minX && dy < minY) {
          const push = (minY - dy) * 0.55 + 2;
          if (a.y <= b.y) { a.y -= push; b.y += push; }
          else { a.y += push; b.y -= push; }
        }
      }
    }
  }
  return out;
}

export function cullLandmarkTags<T extends { dist: number }>(items: T[], max = 3): T[] {
  return items.slice().sort((a, b) => a.dist - b.dist).slice(0, max);
}

/** Distant misty mountain silhouettes on the horizon. */
export function buildHorizonSilhouettes(style: unknown): Group {
  const g = new Group();
  const mat = new MeshLambertMaterial({ color: mixHex(LOOK.meadowDeep, '#4a6070', 0.4), transparent: true, opacity: 0.55 });
  for (let i = 0; i < 7; i++) {
    const peak = new Mesh(new ConeGeometry(8 + (i % 3) * 3, 6 + (i % 4) * 2.5, 5), mat);
    peak.position.set(-40 + i * 14, 2.5, -95 - (i % 2) * 8);
    stylize(peak, style as never);
    g.add(peak);
  }
  return g;
}

void (0 as unknown as Scene); // keep Scene import unused-safe for future fog helpers
