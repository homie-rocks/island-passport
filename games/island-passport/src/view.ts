// Island Passport view: third-person sandbox — walk / drive / bike / boat / surf / seaplane,
// venue hosts, whales & wildlife, live Enjoy world feed. Presentation only; rules own outcomes.
import {
  AmbientLight, BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, Fog, Group,
  HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, NoToneMapping, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion,
  RepeatWrapping, RingGeometry, Scene, SphereGeometry, Vector3, WebGLRenderer, type Material,
} from 'three';
import { createModels, stylize } from '@homie-rocks/studio/assets';
import { crowd, type Character } from '@homie-rocks/studio/animate';
import { guardGestures, PALETTE, AI_MARK, type Slot } from '@homie-rocks/studio/netplay';
import { createBubbles, createLabels, exposePort, paintBubbles, type BubbleIn, type BubbleOut, type LabelIn, type LabelOut } from '@homie-rocks/studio/port';
import { openRoom, type Entity } from '@homie-rocks/studio/rules/view';
import type rules from './rules';
import { createGameAudio } from './audio';
import { applySky, loadTerrainTextures, loadTownBadge, publicUrl, slotPath } from './media';
import {
  MAP_W, MAP_H, XZ, LOOK, mixHex, buildLandMesh, buildWater, animateWater, buildTownCluster,
  buildHighway, scatterTrees, scatterBoulders, makeOrca, makeExplorerStandIn, hostLabel,
  cullLandmarkTags, sampleTownHeight,
} from './world-look';
import styleFile from '../style.json';
import mapFile from '../map/main.json';

const room = openRoom<typeof rules>({ net: { game: 'island-passport', arrival: 'game' } });
const net = room.net;
guardGestures({ touch: 'canvas' });
const R_AV = 0.44;
const HERO_M = 1.7;
const MAX_SLOTS = 16;
const T = room.tune as Record<string, number>;
const MODE_NAMES = ['Walk', 'Drive', 'Bike', 'Boat', 'Surf', 'Fly'] as const;
const MODE_FR = ['Marche', 'Auto', 'Vélo', 'Bateau', 'Surf', 'Vol'] as const;
const HOST_ROLES = ['Shop', 'Café', 'Guide', 'Event'] as const;
const HOST_ROLES_FR = ['Boutique', 'Café', 'Guide', 'Événement'] as const;
const TOWN_NAMES = [
  'Victoria', 'Nanaimo', 'Tofino', 'Campbell River', 'Courtenay',
  'Comox', 'Port Alberni', 'Parksville', 'Duncan', 'Ucluelet',
] as const;
const HEROES = ['knight', 'barbarian', 'mage', 'rogue', 'rogue-hooded'] as const;
const HERO_BUDGET = { triangles: 8000, texturePx: 1024, materials: 2, bytes: 1536 * 1024 };

const colourOf = (slot: number, seat: number | null): string => PALETTE[(seat ?? slot) % PALETTE.length] as string;
const BOT_NAMES = ['Cedar', 'Marin', 'Sooke', 'Hal', 'Tess', 'Kai', 'Nora', 'Reed', 'Wren', 'Lux'];
const botName = (key: number): string => BOT_NAMES[Math.abs(key) % BOT_NAMES.length] as string;
const labelName = (name: string, bot: boolean): string => (name.endsWith(AI_MARK) ? name : bot ? `${name} · explorer` : name);
function botKey(id: string, seat: number | null): number {
  if (seat !== null && seat >= 0) return seat;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return h;
}

/* ------------------------------------------------------------------ style */
interface StyleTokens {
  palette: { bg: string; ink: string; accent: string; accent2: string; danger: string; good: string; gold: string; ramp?: string[] };
  fonts?: { display?: string; body?: string } | null;
  light?: { time?: string; key?: number[]; intensity?: number; hardness?: number; sky?: string; ground?: string; fog?: number } | null;
  camera?: { pitch?: number; distance?: number; fov?: number } | null;
  materials?: { model?: string; outline?: boolean } | null;
}
const STYLE = styleFile as unknown as StyleTokens;
/** stylize() rejects `materials: null`; strip nulls for the assets helper. */
const STYLE_DRAW = { ...STYLE, materials: STYLE.materials ?? undefined };
const PAL = STYLE.palette;
const LIGHT = { key: [-0.45, -1, -0.3], intensity: 2.15, hardness: 0.38, sky: '#b8d9ec', ground: '#3d7a52', fog: 0.42, ...(STYLE.light ?? {}) };
const CAM = { pitch: 32, distance: 9, fov: 48, ...(STYLE.camera ?? {}) };
const FONT_DISPLAY = STYLE.fonts?.display ? `"${STYLE.fonts.display}", system-ui, sans-serif` : 'system-ui, sans-serif';
const FONT_BODY = STYLE.fonts?.body ? `"${STYLE.fonts.body}", system-ui, sans-serif` : 'system-ui, sans-serif';

const COL = {
  sky: LIGHT.sky ?? PAL.bg,
  meadow: LOOK.meadow,
  meadowDark: LOOK.meadowDark,
  water: LOOK.water,
  waterDeep: LOOK.waterDeep,
  sand: LOOK.sand,
  town: PAL.gold,
  ink: PAL.ink,
  paper: mixHex(PAL.bg, '#ffffff', 0.55),
  shadow: '#1a2f33',
};

/* ------------------------------------------------------------------ i18n (inline, mirrors passport STR keys we need) */
let lang: 'en' | 'fr' = (() => {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'fr' || q === 'en') return q;
  try { const s = localStorage.getItem('pp-lang'); if (s === 'fr' || s === 'en') return s; } catch { /* */ }
  return (navigator.language || '').toLowerCase().startsWith('fr') ? 'fr' : 'en';
})();
function setLang(l: 'en' | 'fr'): void {
  lang = l;
  try { localStorage.setItem('pp-lang', l); } catch { /* */ }
  document.documentElement.lang = l === 'fr' ? 'fr-CA' : 'en-CA';
}
const copy = {
  en: {
    title: 'Island Passport', stamps: 'stamps', mode: 'Mode', interact: 'Interact', jump: 'Jump',
    nearHost: 'Press E / Interact to greet', nearTown: 'Press E to stamp this town',
    live: 'Live on the Island', loading: 'Raising the Island…', whale: 'Whale!', stamped: 'Stamp earned!',
    checkin: 'Check in', venues: 'venues', events: 'events',
  },
  fr: {
    title: 'Passeport de l’île', stamps: 'tampons', mode: 'Mode', interact: 'Interagir', jump: 'Sauter',
    nearHost: 'E / Interagir pour saluer', nearTown: 'E pour tamponner cette ville',
    live: 'En direct sur l’île', loading: 'On lève l’île…', whale: 'Baleine!', stamped: 'Tampon gagné!',
    checkin: 'Je suis ici', venues: 'lieux', events: 'événements',
  },
};
const t = (k: keyof typeof copy.en): string => copy[lang][k];
const modeLabel = (m: number): string => (lang === 'fr' ? MODE_FR : MODE_NAMES)[Math.max(0, Math.min(5, m | 0))]!;
const roleLabel = (r: number): string => (lang === 'fr' ? HOST_ROLES_FR : HOST_ROLES)[Math.max(0, Math.min(3, r | 0))]!;

/* ------------------------------------------------------------------ audio + world feed */
const audio = createGameAudio();
type WorldFeed = { venues?: { id?: string; name?: string; lat?: number; lng?: number; town?: string }[]; events?: { id?: string; title?: string; venueId?: string; startsAt?: string }[] };
let worldFeed: WorldFeed = {};
let worldReady = false;
void (async () => {
  const origin = (() => {
    try {
      if (location.origin && location.origin !== 'null') return location.origin;
      if (document.referrer) return new URL(document.referrer).origin;
    } catch { /* */ }
    return '';
  })();
  const urls = [
    origin ? `${origin}/api/custom/world` : '',
    './data/world.json',
    '../data/world.json',
    origin ? `${origin}/api/public/world` : '',
    'https://www.enjoyvancouverisland.com/api/public/world',
  ].filter(Boolean);
  for (const u of urls) {
    try {
      const r = await fetch(u);
      if (!r.ok) continue;
      worldFeed = await r.json() as WorldFeed;
      worldReady = true;
      break;
    } catch { /* try next */ }
  }
})();

/* ------------------------------------------------------------------ state */
const me = { x: 112, y: 137, h: 0, has: false, mode: 0, stamps: 0, nearHost: false, nearTown: -1 };
const poses = new Map<string, Entity>();
const drawn = new Map<string, { id: string; seat: number; x: number; y: number; h: number; mode: number; stamps: number; bot: boolean }>();
const sparksFx: { x: number; y: number; h: number; vx: number; vy: number; vh: number; at: number; life: number }[] = [];
const toast = { text: '', at: 0 };
let frames = 0;
let firstSnapAt = 0;
let playableAt = 0;

function updateView(): void {
  const v = moveVector();
  room.input({
    ax: Math.round(v.x * 127),
    ay: Math.round(v.y * 127),
    jump: pending.jump || undefined,
    interact: pending.interact || undefined,
    mode: pending.mode || undefined,
  });
  pending.jump = pending.interact = pending.mode = false;
  const own = room.me;
  me.has = Boolean(own);
  if (own) {
    me.x = own.pos.x; me.y = own.pos.y; me.h = own.pos.z;
    me.mode = Number(own.motion.mode) || 0;
    me.stamps = Number(own.stamps) || 0;
    me.nearHost = Boolean(own.nearHost);
    me.nearTown = -1;
    const towns = room.map.spots.towns ?? [];
    for (let i = 0; i < towns.length; i++) {
      const twn = towns[i]!;
      if (Math.hypot(own.pos.x - twn.x, own.pos.y - twn.y) < 5.5) { me.nearTown = i; break; }
    }
  }
  drawn.clear(); poses.clear();
  room.each('explorer', (e) => {
    poses.set(e.id, e);
    drawn.set(e.id, {
      id: e.id,
      seat: e.driver === 'bot' || e.driver === 'ai' ? -1 : (e.seat ?? -1),
      x: e.pos.x, y: e.pos.y, h: e.pos.z,
      mode: Number(e.motion.mode) || 0,
      stamps: Number(e.stamps) || 0,
      bot: e.driver === 'bot' || e.driver === 'ai',
    });
  });
  if (own && !firstSnapAt) firstSnapAt = performance.now();
  if (own && !playableAt && room.status === 'playing') playableAt = performance.now();
}

room.on('jump', () => { /* clip handled in pose */ });
room.on('board', (e) => {
  audio.play('audio.sfx.ferry', { volume: 0.45, pitch: 0.9 + Math.random() * 0.2 });
  const mode = Number((e as { mode?: number }).mode) || 0;
  toast.text = modeLabel(mode);
  toast.at = performance.now();
});
room.on('sparkle', (e) => {
  audio.play('audio.sfx.discovery', { volume: 0.9 });
  const at = (e as { at?: { x: number; y: number } }).at;
  if (at) burst(at.x, at.y, 0.4);
  toast.text = t('stamped');
  toast.at = performance.now();
});
room.on('hello', () => {
  audio.play('audio.sfx.stamp', { volume: 0.8 });
  audio.voice('voice.guide.stamp', lang);
  toast.text = t('stamped');
  toast.at = performance.now();
});
room.on('breach', (e) => {
  audio.play('audio.sfx.whale', { volume: 0.7, pitch: 0.95 + Math.random() * 0.1 });
  const at = (e as { at?: { x: number; y: number } }).at;
  if (at) burst(at.x, at.y, 0.2);
  toast.text = t('whale');
  toast.at = performance.now();
});

function burst(x: number, y: number, h: number): void {
  const now = performance.now();
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * Math.PI * 2; const v = 1.2 + Math.random() * 2.5;
    sparksFx.push({ x, y, h, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vh: 2 + Math.random() * 3, at: now, life: 280 + Math.random() * 220 });
  }
  if (sparksFx.length > 120) sparksFx.splice(0, sparksFx.length - 120);
}

/* ------------------------------------------------------------------ input */
const keys = new Set<string>();
const pending = { jump: false, interact: false, mode: false };
addEventListener('keydown', (e) => {
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'KeyV', 'KeyQ'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && !keys.has('Space')) pending.jump = true;
  if (e.code === 'KeyE' && !keys.has('KeyE')) pending.interact = true;
  if ((e.code === 'KeyV' || e.code === 'KeyQ') && !keys.has(e.code)) pending.mode = true;
  if (e.code === 'KeyL' && !keys.has('KeyL')) setLang(lang === 'en' ? 'fr' : 'en');
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0, active: false };
const canvas = document.getElementById('c') as HTMLCanvasElement;
const hudCanvas = document.getElementById('hud') as HTMLCanvasElement;
const ctx = hudCanvas.getContext('2d') as CanvasRenderingContext2D;
type BtnId = 'jump' | 'interact' | 'mode';
const buttons: { id: BtnId; x: number; y: number; r: number; at: number }[] = [];
let touched = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
const buttonAt = (x: number, y: number) => buttons.find((b) => Math.hypot(x - b.x, y - b.y) <= b.r * 1.15) ?? null;

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') {
    if (e.button === 0) pending.interact = true;
    return;
  }
  touched = true;
  const b = buttonAt(e.clientX, e.clientY);
  if (b) {
    b.at = performance.now();
    if (b.id === 'jump') pending.jump = true;
    else if (b.id === 'interact') pending.interact = true;
    else pending.mode = true;
    return;
  }
  if (stick.active && e.pointerId !== stick.id) { pending.interact = true; return; }
  stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = e.clientX; stick.y = e.clientY; stick.active = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => { if (e.pointerId === stick.id) { stick.x = e.clientX; stick.y = e.clientY; } });
const endStick = (e: PointerEvent): void => { if (e.pointerId === stick.id) { stick.active = false; stick.id = -1; } };
canvas.addEventListener('pointerup', endStick);
canvas.addEventListener('pointercancel', endStick);

const view3 = { x: MAP_W / 2, y: MAP_H / 2, dist: 12, yaw: 0 };
function moveVector(): { x: number; y: number } {
  let x = 0; let y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  if (stick.active) {
    const dx = stick.x - stick.ox; const dy = stick.y - stick.oy;
    const len = Math.hypot(dx, dy);
    if (len > 6) { const m = Math.min(1, len / 56); x += (dx / len) * m; y += (dy / len) * m; }
  }
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  const c = Math.cos(view3.yaw); const s = Math.sin(view3.yaw);
  return { x: x * c + y * s, y: -x * s + y * c };
}

/* ------------------------------------------------------------------ models */
const models = createModels();
const standIns = new Set<string>();
const loads = { all: 0, done: 0, heroes: 0, heroesDone: 0 };
function sayLoading(): void {
  const p = loads.all ? loads.done / loads.all : 0;
  net.loading(Math.min(0.95, p), loads.heroesDone < loads.heroes ? (lang === 'fr' ? 'les héros' : 'the heroes') : (lang === 'fr' ? 'l’île' : 'the Island'));
}
function expect(hero: boolean): () => void {
  loads.all += 1; if (hero) loads.heroes += 1;
  let settled = false;
  return () => { if (settled) return; settled = true; loads.done += 1; if (hero) loads.heroesDone += 1; sayLoading(); };
}
function track<T>(p: Promise<T>, hero: boolean): Promise<T> { const done = expect(hero); p.then(done, done); return p; }
const heroLoads = new Map<string, Promise<boolean>>();
const clipLoads = new Map<string, Promise<unknown>>();
const heroUrl = (kind: string): string => `./models/${kind}.glb`;
function loadHero(kind: string): Promise<boolean> {
  let p = heroLoads.get(kind);
  if (!p) {
    const url = heroUrl(kind);
    const came = expect(true);
    p = models.load(url, { budget: HERO_BUDGET }).then((m) => {
      came();
      const named = (m.scene.userData?.homie as { anims?: string } | undefined)?.anims;
      if (!named) return true;
      const href = new URL(named, new URL(url, location.href)).href;
      let clips = clipLoads.get(href);
      if (!clips) { clips = track(models.load(href, { budget: { triangles: 0, bytes: 3 * 1024 * 1024 } }), true).catch(() => null); clipLoads.set(href, clips); }
      return clips.then(() => true);
    }, () => { came(); standIns.add(url); return false; });
    heroLoads.set(kind, p);
  }
  return p;
}
void net.ready.then(() => {
  const seat = room.seat;
  const own = seat !== null && !net.watching ? (HEROES[seat % HEROES.length] as string) : null;
  return (own ? loadHero(own) : Promise.resolve(true)).then(() => Promise.all(HEROES.map(loadHero)));
}).then(() => { net.loading(1, t('title')); });
sayLoading();

const PROP_BUDGET = { triangles: 4000, texturePx: 512, materials: 2, bytes: 512 * 1024 };
type PropKey = 'car' | 'sedan' | 'boat' | 'plane' | 'deer' | 'fox' | 'fish' | 'pine' | 'rock' | 'coin';
const PROP_FILES: Record<PropKey, string> = {
  car: 'car-hatchback', sedan: 'car-sedan', boat: 'boat-row-small', plane: 'craft-speeder-a',
  deer: 'animal-deer', fox: 'animal-fox', fish: 'animal-fish', pine: 'pine', rock: 'rock', coin: 'coin',
};
const propReady = new Map<PropKey, Promise<boolean>>();
function loadProp(key: PropKey): Promise<boolean> {
  let p = propReady.get(key);
  if (!p) {
    const done = expect(false);
    p = models.load(`./models/${PROP_FILES[key]}.glb`, { budget: PROP_BUDGET }).then(() => {
      done();
      return true;
    }, () => { done(); return false; });
    propReady.set(key, p);
  }
  return p;
}
for (const k of Object.keys(PROP_FILES) as PropKey[]) void loadProp(k);

/* ------------------------------------------------------------------ renderer */
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = NoToneMapping;
const scene = new Scene();
scene.background = new Color(COL.sky);
scene.fog = new Fog(mixHex(COL.sky, '#cfe6f4', 0.25), 70, 200);
const camera = new PerspectiveCamera(CAM.fov, 1, 0.5, 400);
const REAL_SHADOWS = Math.min(innerWidth, innerHeight) > 540;
if (REAL_SHADOWS) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFSoftShadowMap; }
const SUN_DIR = new Vector3(-(LIGHT.key[0] ?? -0.45), -(LIGHT.key[1] ?? -1), -(LIGHT.key[2] ?? -0.3)).normalize();
const sun = new DirectionalLight('#fff5e0', (LIGHT.intensity ?? 2.15) * 1.05);
sun.position.copy(SUN_DIR).multiplyScalar(40);
if (REAL_SHADOWS) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 120 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  scene.add(sun.target);
}
scene.add(sun, new HemisphereLight(new Color(LIGHT.sky), new Color(LIGHT.ground), 1.25), new AmbientLight(0xffffff, 0.28));

void applySky(scene).then((tex) => {
  // Warm fog from the Fal golden-hour sky average rather than flat blue.
  scene.fog = new Fog(mixHex(COL.sky, '#f0d8bc', 0.35), 70, 200);
  void tex;
});

const heightTiles = (mapFile as { heightTiles: { at: number[]; size: number[]; heights: number[] }[] }).heightTiles;
const landMesh = buildLandMesh(heightTiles, STYLE_DRAW, REAL_SHADOWS);
scene.add(landMesh);
void loadTerrainTextures().then((tex) => {
  if (!(landMesh.material instanceof MeshLambertMaterial)) return;
  // Grass is the dominant island cover; sand/rock remain in vertex colours near coasts/peaks.
  if (tex.grass) {
    tex.grass.wrapS = tex.grass.wrapT = RepeatWrapping;
    tex.grass.repeat.set(1, 1); // UVs already tiled in the mesh
    tex.grass.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4);
    landMesh.material.map = tex.grass;
    landMesh.material.color.set('#ffffff'); // let the map + vertex colours drive tint
    landMesh.material.vertexColors = true;
    landMesh.material.needsUpdate = true;
  }
});

const townBadgeImgs: (HTMLImageElement | null)[] = TOWN_NAMES.map(() => null);
for (const key of ['victoria', 'nanaimo', 'tofino'] as const) {
  const idx = TOWN_NAMES.findIndex((n) => n.toLowerCase() === key);
  if (idx < 0) continue;
  const rel = slotPath(`badge.town.${key}`);
  if (!rel) continue;
  const img = new Image();
  img.decoding = 'async';
  img.src = publicUrl(rel);
  img.onload = () => { townBadgeImgs[idx] = img; };
  void loadTownBadge(key);
}

const waterBuilt = buildWater(heightTiles);
const water = waterBuilt.mesh;
const waterGeo = waterBuilt.geo;
const waterRest = waterBuilt.base;
const foamStrip = waterBuilt.foam;
scene.add(water, foamStrip);

/* stylized coastal towns + highway + forest */
const townGroup = new Group();
scene.add(townGroup);
const townBeacons: (Mesh | null)[] = [];
const townHeights: number[] = [];
{
  const towns = (mapFile as { spots: { towns: number[][] } }).spots.towns;
  const liveEvents = new Set((worldFeed.events ?? []).map((e) => e.venueId).filter(Boolean));
  for (let i = 0; i < towns.length; i++) {
    const [tx, ty] = towns[i]!;
    const ground = sampleTownHeight(heightTiles, tx, ty);
    const eventLive = liveEvents.size > 0 && i % 4 === 3;
    const built = buildTownCluster(i, tx, ty, i % 4, eventLive, STYLE_DRAW, REAL_SHADOWS);
    built.root.position.y = ground;
    townGroup.add(built.root);
    townBeacons.push(built.beacon);
    townHeights.push(built.height + ground);
  }
  scene.add(buildHighway(towns, STYLE_DRAW));
  scene.add(scatterTrees(heightTiles, STYLE_DRAW, REAL_SHADOWS, 240));
  scene.add(scatterBoulders(heightTiles, STYLE_DRAW, REAL_SHADOWS, 90));
}

/* soft discs for shadows */
const shadowMat = new MeshBasicMaterial({ color: COL.shadow, transparent: true, opacity: 0.28, depthWrite: false });
const blobs = new InstancedMesh(new PlaneGeometry(1, 1), shadowMat, MAX_SLOTS + 40);
blobs.rotation.x = -Math.PI / 2;
blobs.instanceMatrix.setUsage(DynamicDrawUsage);
scene.add(blobs);

const youRing = new Mesh(
  new RingGeometry(0.7, 0.9, 28),
  new MeshBasicMaterial({ color: PAL.accent, transparent: true, opacity: 0.85, side: DoubleSide }),
);
youRing.rotation.x = -Math.PI / 2;
youRing.visible = false;
scene.add(youRing);

const sparkMesh = new InstancedMesh(new BoxGeometry(1, 0.08, 0.08), new MeshBasicMaterial({ color: 0xffffff }), 120);
sparkMesh.instanceMatrix.setUsage(DynamicDrawUsage);
sparkMesh.instanceColor = new InstancedBufferAttribute(new Float32Array(120 * 3), 3) as never;
scene.add(sparkMesh);

/* ------------------------------------------------------------------ explorers + vehicles */
interface Hero {
  id: string; kind: string;
  root: Group; body: Group;
  char: Character | null; stand: Mesh | null; mats: MeshStandardMaterial[];
  vehicle: Group | null; vehicleMode: number;
  px: number; py: number; ph: number; grounded: boolean; speed: number; seen: number; yaw: number;
}
const heroes = new Map<string, Hero>();

function standIn(colour: string): Mesh {
  // Group wrapped as Mesh-compatible stand-in root for Hero.stand typing.
  const g = makeExplorerStandIn(colour);
  const proxy = new Mesh(new SphereGeometry(0.01, 3, 2), new MeshBasicMaterial({ visible: false }));
  proxy.add(g);
  return proxy;
}

function clearHero(h: Hero): void {
  if (h.char) { h.char.dispose(); h.char = null; }
  if (h.stand) { h.body.remove(h.stand); h.stand.geometry.dispose(); h.stand = null; }
  for (const m of h.mats) m.dispose();
  h.mats = [];
  if (h.vehicle) { h.root.remove(h.vehicle); h.vehicle = null; h.vehicleMode = -1; }
}

function heroFor(id: string, kind: string, colour: string): Hero {
  let h = heroes.get(id);
  if (h && h.kind === kind) return h;
  if (!h) {
    const root = new Group(); const body = new Group();
    root.add(body); scene.add(root);
    h = { id, kind, root, body, char: null, stand: null, mats: [], vehicle: null, vehicleMode: -1, px: NaN, py: NaN, ph: 0, grounded: true, speed: 0, seen: 0, yaw: 0 };
    heroes.set(id, h);
  }
  h.kind = kind;
  dressHero(h, colour);
  return h;
}

function dressHero(h: Hero, colour: string): void {
  // Modern island explorers: procedural stand-ins (kit heroes are medieval knights).
  clearHero(h);
  h.stand = standIn(colour);
  h.body.add(h.stand);
  h.body.visible = true;
  void loadHero(h.kind); // keep asset pipeline warm for future Fal drop-ins
}

function vehicleKey(mode: number): PropKey | null {
  if (mode === 1) return 'car';
  if (mode === 2) return 'sedan'; // bike proxy: smaller sedan look
  if (mode === 3 || mode === 4) return 'boat';
  if (mode === 5) return 'plane';
  return null;
}

function ensureVehicle(h: Hero, mode: number): void {
  if (h.vehicleMode === mode) return;
  if (h.vehicle) { h.root.remove(h.vehicle); h.vehicle = null; }
  h.vehicleMode = mode;
  const key = vehicleKey(mode);
  // Always keep the explorer visible (standing, seated on vehicle, or riding board).
  h.body.visible = true;
  if (!key) { h.body.position.set(0, 0, 0); return; }
  const g = new Group();
  h.vehicle = g;
  h.root.add(g);
  if (mode === 1) h.body.position.set(0, 0.55, 0);
  else if (mode === 2) h.body.position.set(0, 0.4, 0);
  else if (mode === 3 || mode === 4) h.body.position.set(0, 0.45, 0);
  else if (mode === 5) h.body.position.set(0, 0.7, 0);
  else h.body.position.set(0, 0, 0);
  const proxy = new Mesh(
    mode === 5 ? new ConeGeometry(0.6, 2.2, 6) : mode >= 3 ? new BoxGeometry(1.8, 0.4, 0.9) : new BoxGeometry(1.6, 0.55, 0.9),
    new MeshLambertMaterial({ color: mode === 5 ? PAL.accent2 : mode >= 3 ? '#4a7a9a' : mode === 2 ? PAL.accent : '#c45c4a' }),
  );
  proxy.position.y = mode === 5 ? 0.8 : 0.35;
  if (mode === 4) proxy.rotation.z = 0.25;
  if (mode === 5) proxy.rotation.x = Math.PI / 2;
  stylize(proxy, STYLE_DRAW);
  g.add(proxy);
  void loadProp(key).then((ok) => {
    if (!ok || h.vehicle !== g) return;
    void models.load(`./models/${PROP_FILES[key]}.glb`, { budget: PROP_BUDGET }).then((m) => {
      if (h.vehicle !== g) return;
      const root = m.scene.clone(true);
      root.scale.setScalar(mode === 2 ? 0.55 : mode === 5 ? 0.7 : 0.85);
      root.position.y = mode === 5 ? 0.4 : 0;
      if (mode === 4) root.rotation.z = 0.2;
      root.traverse((o) => { const mesh = o as Mesh; if (mesh.isMesh) { mesh.castShadow = REAL_SHADOWS; stylize(mesh, STYLE_DRAW); } });
      g.clear();
      g.add(root);
    }).catch(() => { /* keep proxy */ });
  });
}

function poseHero(h: Hero, at: { x: number; y: number; h: number; mode: number }, dt: number, pose: Entity | undefined): void {
  const [x, z] = XZ(at.x, at.y);
  // Keep avatars visibly above the water plane in every mode (walk wade, boat, surf, fly).
  const floor = at.mode === 5 ? Math.max(at.h, 2.5) : Math.max(at.h, at.mode >= 3 ? 0.35 : 0.18);
  h.root.position.set(x, floor, z);
  h.body.visible = true;
  const dx = at.x - h.px; const dy = at.y - h.py;
  const step = Math.hypot(dx, dy);
  const sp = !Number.isFinite(step) || step > 4 || dt <= 0 ? 0 : step / dt;
  h.speed += (Math.min(sp, 22) - h.speed) * Math.min(1, dt * 10);
  const vh = dt > 0 ? (at.h - h.ph) / dt : 0;
  h.px = at.x; h.py = at.y; h.ph = at.h;
  if (pose) h.yaw = Math.atan2(pose.heading.x, pose.heading.y);
  h.root.rotation.y = h.yaw;
  ensureVehicle(h, at.mode);
  const c = h.char;
  if (!c) { if (h.stand) h.stand.rotation.y = 0; return; }
  c.face(0, dt);
  const moving = at.mode === 0 || at.mode === 2;
  c.move(moving ? Math.min(h.speed, 8) : 0);
  const grounded = pose?.grounded ?? at.h <= 0.05;
  const vertical = pose?.vel.z ?? vh;
  if (h.grounded && !grounded && vertical > 0) c.jump();
  c.air(grounded, vertical); h.grounded = grounded;
  c.update(dt);
}

/* hosts / whales / critters as simple meshes */
const npcRoots = new Map<string, Group>();
function npcRoot(id: string): Group {
  let g = npcRoots.get(id);
  if (!g) { g = new Group(); scene.add(g); npcRoots.set(id, g); }
  return g;
}
function makeWhale(index = 0): Group {
  return makeOrca(index % 3 === 2);
}
function makeCritter(kind: number): Group {
  const g = new Group();
  const colour = kind === 0 ? '#8b6f55' : kind === 1 ? '#c97b3a' : '#6a8a9a';
  const body = new Mesh(new SphereGeometry(0.35, 8, 6), new MeshLambertMaterial({ color: colour }));
  body.scale.set(1.4, 0.8, 0.9);
  g.add(body);
  stylize(body, STYLE_DRAW);
  return g;
}
function makeHost(role: number, town: number): Group {
  const colours = [PAL.accent2, PAL.accent, PAL.good, PAL.gold];
  const g = makeExplorerStandIn(colours[role % 4] as string);
  // Soft role accent: café apron / guide sash
  const sash = new Mesh(
    new BoxGeometry(0.5, 0.12, 0.08),
    new MeshLambertMaterial({ color: colours[role % 4] }),
  );
  sash.position.set(0, 1.05, 0.32);
  g.add(sash);
  g.userData.town = town;
  return g;
}

/* spark pickups */
const sparkVisuals = new Map<string, Mesh>();

/* ------------------------------------------------------------------ camera */
const PITCH0 = (CAM.pitch * Math.PI) / 180;
const HALF = (CAM.fov * Math.PI) / 360;
let PITCH = PITCH0;
function followDistance(cw: number, ch: number, phone: boolean, upright: boolean, mode: number): number {
  const k = (CAM.distance ?? 9) / 9;
  let span = upright ? 7 * k : (phone ? 10 : 14) * k;
  if (mode === 5) span *= 1.55;
  else if (mode === 1 || mode === 3) span *= 1.25;
  return span / (2 * Math.tan(HALF) * Math.min(1, cw / ch));
}
function placeCamera(want: { x: number; y: number; dist: number; yaw: number; lift?: number }, dt: number): void {
  const kp = 1 - Math.pow(0.001, dt);
  view3.x += (want.x - view3.x) * kp;
  view3.y += (want.y - view3.y) * kp;
  view3.dist += (want.dist - view3.dist) * kp;
  let dyaw = want.yaw - view3.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  view3.yaw += dyaw * Math.min(1, dt * 3.2);
  const [tx, tz] = XZ(view3.x, view3.y);
  const back = Math.cos(PITCH) * view3.dist;
  const lift = want.lift ?? 1.1;
  camera.position.set(tx + Math.sin(view3.yaw) * back, Math.sin(PITCH) * view3.dist + lift * 0.2, tz + Math.cos(view3.yaw) * back);
  camera.lookAt(tx, lift, tz);
  camera.updateMatrixWorld();
  if (REAL_SHADOWS) {
    sun.target.position.set(tx, 0, tz);
    sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 50);
  }
  const fog = LIGHT.fog ?? 0.42;
  const f = scene.fog as Fog;
  f.near = view3.dist * (1.8 - fog * 0.4);
  f.far = view3.dist * (5.5 - fog * 1.2);
}

/* ------------------------------------------------------------------ resize + HUD helpers */
let dpr = 1;
function resize(): void {
  const phone = Math.min(innerWidth, innerHeight) <= 540;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 1.5 : 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix();
  dpr = Math.min(2, devicePixelRatio || 1);
  hudCanvas.width = Math.round(innerWidth * dpr); hudCanvas.height = Math.round(innerHeight * dpr);
}
addEventListener('resize', resize);
resize();

const labels = createLabels({ screen: () => ({ w: innerWidth, h: innerHeight }) });
let shownLabels: LabelOut[] = [];
const bubbles = createBubbles({
  measure: (text) => { ctx.font = `600 14px ${FONT_BODY}`; return ctx.measureText(text).width; },
  screen: () => ({ w: innerWidth, h: innerHeight }),
});
net.on('say', (s) => bubbles.say(s.seat, s.text, { id: s.id, kind: s.kind }));
net.on('unchat', (e) => { for (const id of e.ids) bubbles.remove(id); });
let shownBubbles: BubbleOut[] = [];

const v3 = new Vector3();
const mtx = new Matrix4(); const quat = new Quaternion(); const eul = new Euler();
const vpos = new Vector3(); const vscl = new Vector3(); const tint = new Color();

function onScreen(x: number, y: number, h: number, cw: number, ch: number): { x: number; y: number; ok: boolean } {
  const [px, pz] = XZ(x, y);
  v3.set(px, h, pz).project(camera);
  return { x: ((v3.x + 1) / 2) * cw, y: ((1 - v3.y) / 2) * ch, ok: v3.z < 1 && v3.z > -1 };
}

function paper(x: number, y: number, w: number, h: number, r = 12): void {
  ctx.fillStyle = COL.paper;
  ctx.strokeStyle = 'rgba(26,47,51,0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fill(); ctx.stroke();
}

function drawHud(cw: number, ch: number, phone: boolean, tNow: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  // top-left status
  const pad = phone ? 12 : 18;
  paper(pad, pad + (phone ? 8 : 4), phone ? 168 : 210, phone ? 64 : 72, 14);
  ctx.fillStyle = COL.ink;
  ctx.font = `700 ${phone ? 16 : 20}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(t('title'), pad + 14, pad + (phone ? 16 : 14));
  ctx.font = `600 ${phone ? 13 : 14}px ${FONT_BODY}`;
  ctx.fillStyle = mixHex(COL.ink, PAL.accent2, 0.35);
  ctx.fillText(`${me.stamps} ${t('stamps')} · ${modeLabel(me.mode)}`, pad + 14, pad + (phone ? 40 : 42));

  // live feed chip — sit under passport card so it never fights Chat/Share
  if (worldReady) {
    const venues = worldFeed.venues?.length ?? 0;
    const events = worldFeed.events?.length ?? 0;
    const chip = `${venues} ${t('venues')} · ${events} ${t('events')}`;
    ctx.font = `600 ${phone ? 11 : 12}px ${FONT_BODY}`;
    const tw = Math.min(cw * 0.55, ctx.measureText(chip).width + 24);
    paper(pad, pad + (phone ? 80 : 86), tw, 28, 14);
    ctx.fillStyle = PAL.accent2;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(chip, pad + 12, pad + (phone ? 94 : 100));
  }

  // prompt near town/host
  if (me.has && (me.nearHost || me.nearTown >= 0)) {
    const msg = me.nearHost ? t('nearHost') : t('nearTown');
    ctx.font = `700 ${phone ? 14 : 16}px ${FONT_BODY}`;
    const tw = ctx.measureText(msg).width + 28;
    paper(cw / 2 - tw / 2, ch - (phone ? 150 : 88), tw, 36, 18);
    ctx.fillStyle = PAL.accent;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(msg, cw / 2, ch - (phone ? 132 : 70));
  }

  // toast (+ town badge when a stamp lands)
  if (toast.text && tNow - toast.at < 2200) {
    const u = (tNow - toast.at) / 2200;
    ctx.globalAlpha = u < 0.15 ? u / 0.15 : u > 0.75 ? (1 - u) / 0.25 : 1;
    ctx.font = `700 ${phone ? 18 : 22}px ${FONT_DISPLAY}`;
    const tw = ctx.measureText(toast.text).width + 36;
    const badge = me.nearTown >= 0 ? townBadgeImgs[me.nearTown] : null;
    const badgeSize = badge ? 44 : 0;
    paper(cw / 2 - (tw + badgeSize) / 2, ch * 0.22, tw + badgeSize, 44, 16);
    if (badge) ctx.drawImage(badge, cw / 2 - (tw + badgeSize) / 2 + 6, ch * 0.22 + 4, 36, 36);
    ctx.fillStyle = PAL.gold;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(toast.text, cw / 2 + badgeSize / 2, ch * 0.22 + 22);
    ctx.globalAlpha = 1;
  }

  // lang toggle hint
  ctx.font = `600 12px ${FONT_BODY}`;
  ctx.fillStyle = 'rgba(26,47,51,0.55)';
  ctx.textAlign = 'right';
  ctx.fillText(lang === 'en' ? 'L · FR' : 'L · EN', cw - pad, ch - (phone ? 18 : 14));

  // minimap / town compass (decluttered navigation for fly + travel)
  {
    const size = phone ? 88 : 112;
    const mx = pad;
    const my = ch - pad - size - (phone ? 8 : 4);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.strokeStyle = 'rgba(26,47,51,0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mx, my, size, size, 14);
    ctx.fill(); ctx.stroke();
    const towns = (mapFile as { spots: { towns: number[][] } }).spots.towns;
    const sx = (size - 16) / MAP_W;
    const sy = (size - 16) / MAP_H;
    // water + sparse land silhouette from height tiles
    ctx.fillStyle = 'rgba(45,184,196,0.28)';
    ctx.fillRect(mx + 8, my + 8, size - 16, size - 16);
    ctx.fillStyle = 'rgba(47,110,68,0.7)';
    for (let i = 0; i < heightTiles.length; i += 6) {
      const tile = heightTiles[i]!;
      const avg = ((tile.heights[0] ?? 0) + (tile.heights[2] ?? 0)) * 0.5;
      if (avg < 0.12) continue;
      const px = mx + 8 + (tile.at[0] ?? 0) * sx;
      const py = my + 8 + (tile.at[1] ?? 0) * sy;
      ctx.fillRect(px, py, Math.max(1.2, (tile.size[0] ?? 2) * sx), Math.max(1.2, (tile.size[1] ?? 2) * sy));
    }
    ctx.fillStyle = 'rgba(212,180,100,0.95)';
    for (const twn of towns) {
      const px = mx + 8 + (twn[0] ?? 0) * sx;
      const py = my + 8 + (twn[1] ?? 0) * sy;
      ctx.beginPath(); ctx.arc(px, py, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    if (me.has) {
      const px = mx + 8 + me.x * sx;
      const py = my + 8 + me.y * sy;
      ctx.fillStyle = PAL.accent;
      ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
      // quick-hop compass: nearest town tick
      let best = -1; let bestD = Infinity;
      for (let i = 0; i < towns.length; i++) {
        const d = Math.hypot((towns[i]![0] ?? 0) - me.x, (towns[i]![1] ?? 0) - me.y);
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0) {
        const twn = towns[best]!;
        ctx.strokeStyle = PAL.gold;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(mx + 8 + (twn[0] ?? 0) * sx, my + 8 + (twn[1] ?? 0) * sy);
        ctx.stroke();
        ctx.font = `700 9px ${FONT_BODY}`;
        ctx.fillStyle = COL.ink;
        ctx.textAlign = 'left';
        ctx.fillText(TOWN_NAMES[best] ?? '', mx + 10, my + 14);
      }
    }
  }

  // touch controls
  buttons.length = 0;
  if (touched || phone) {
    const r = phone ? 30 : 34;
    const bx = cw - pad - r;
    const by = ch - pad - r - 8;
    const defs: { id: BtnId; label: string; ox: number; oy: number }[] = [
      { id: 'jump', label: t('jump'), ox: 0, oy: 0 },
      { id: 'interact', label: t('interact'), ox: -(r * 2.3), oy: 0 },
      { id: 'mode', label: t('mode'), ox: -(r * 1.15), oy: -(r * 2.2) },
    ];
    for (const d of defs) {
      const x = bx + d.ox; const y = by + d.oy;
      buttons.push({ id: d.id, x, y, r, at: 0 });
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.82)'; ctx.fill();
      ctx.strokeStyle = 'rgba(26,47,51,0.18)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = COL.ink;
      ctx.font = `700 ${phone ? 11 : 12}px ${FONT_BODY}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(d.label, x, y);
    }
    // stick ghost
    if (stick.active) {
      ctx.beginPath(); ctx.arc(stick.ox, stick.oy, 42, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(stick.x, stick.y, 18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill();
    }
  }

  // name labels + bubbles (already placed in draw)
  ctx.font = `700 12px ${FONT_BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const lb of shownLabels) {
    if (lb.alpha <= 0) continue;
    ctx.globalAlpha = lb.alpha;
    ctx.fillStyle = COL.paper;
    ctx.beginPath();
    ctx.roundRect(lb.left - 6, lb.top - 1, lb.right - lb.left + 12, lb.bottom - lb.top + 2, 8);
    ctx.fill();
    ctx.fillStyle = lb.self ? PAL.accent : COL.ink;
    ctx.fillText(lb.text, lb.cx, lb.cy);
  }
  ctx.globalAlpha = 1;
  if (shownBubbles.length) {
    paintBubbles(ctx, shownBubbles, { font: `600 13px ${FONT_BODY}`, paper: COL.paper, ink: COL.ink });
  }
}

/* ------------------------------------------------------------------ draw loop */
let lastDraw = 0;
function draw(tNow: number, dt: number): void {
  frames += 1;
  const cw = innerWidth; const ch = innerHeight;
  const phone = Math.min(cw, ch) <= 540;
  const upright = phone && ch > cw * 1.15;
  PITCH = upright ? Math.max(0.42, PITCH0 - 0.12) : PITCH0;

  animateWater(waterGeo, waterRest, tNow, foamStrip);

  // town beacon pulse near player / live events
  for (let i = 0; i < townBeacons.length; i++) {
    const b = townBeacons[i];
    if (!b) continue;
    const hot = me.nearTown === i;
    const pulse = 1 + 0.12 * Math.sin(tNow / 180 + i);
    b.scale.setScalar(hot ? pulse * 1.15 : pulse);
  }

  // camera follow
  const focus = me.has ? me : null;
  const dist = followDistance(cw, ch, phone, upright, focus?.mode ?? 0);
  let yaw = view3.yaw;
  if (focus) {
    const pose = room.me;
    if (pose && (Math.abs(pose.heading.x) + Math.abs(pose.heading.y)) > 0.1) {
      yaw = Math.atan2(pose.heading.x, pose.heading.y) + Math.PI;
    }
  }
  placeCamera({
    x: focus?.x ?? MAP_W / 2,
    y: focus?.y ?? MAP_H / 2,
    dist,
    yaw,
    lift: focus && focus.mode === 5 ? 3.2 : 1.2,
  }, dt);

  let nb = 0;
  youRing.visible = false;
  const tags: LabelIn[] = [];
  const explorerTagCandidates: {
    dist: number; own: boolean; tag: LabelIn; seat: number | null; bot: boolean;
    head: { x: number; y: number };
  }[] = [];
  const heads = new Map<string, { x: number; y: number; seat: number; mine: boolean }>();
  const names = new Map<number, Slot>((net.slots ?? []).map((s) => [s.slot, s]));
  const fs = Math.round(Math.max(14, Math.min(20, (15 * Math.min(cw, ch)) / 720)));
  ctx.font = `700 ${fs}px ${FONT_BODY}`;

  // explorers
  for (const d of drawn.values()) {
    const own = !net.watching && d.seat >= 0 && d.seat === net.seat;
    const x = own && me.has ? me.x : d.x;
    const y = own && me.has ? me.y : d.y;
    const hgt = own && me.has ? me.h : d.h;
    const mode = own && me.has ? me.mode : d.mode;
    const seat = d.seat >= 0 ? d.seat : null;
    const colour = colourOf(d.seat >= 0 ? d.seat : Number.parseInt(d.id.slice(-2), 36) || 0, seat);
    const kind = HEROES[(seat ?? 0) % HEROES.length] as string;
    const hero = heroFor(d.id, kind, colour);
    hero.seen = frames;
    const pose = poses.get(d.id);
    poseHero(hero, { x, y, h: hgt, mode }, dt, pose);
    const [bx, bz] = XZ(x, y);
    blobs.setMatrixAt(nb++, mtx.compose(vpos.set(bx, 0.02, bz), quat.identity(), vscl.set(0.55 * (1 - Math.min(0.6, hgt * 0.2)), 1, 0.55)));
    if (own) {
      youRing.visible = true;
      youRing.position.set(bx, 0.04, bz);
      youRing.scale.setScalar(1 + 0.04 * Math.sin(tNow / 220));
    }
    const slotInfo = seat !== null ? [...names.values()].find((s) => s.seat === seat) : null;
    const nm = own && !net.watching
      ? `You · ${modeLabel(mode)}`
      : labelName(slotInfo?.name ?? (d.bot ? botName(botKey(d.id, seat)) : `Player ${(seat ?? 0) + 1}`), d.bot);
    const head = onScreen(x, y, hgt + HERO_M + 0.2, cw, ch);
    const mid = onScreen(x, y, hgt + HERO_M * 0.45, cw, ch);
    const foot = onScreen(x, y, 0, cw, ch);
    const dist = Math.hypot(x - (focus?.x ?? me.x), y - (focus?.y ?? me.y));
    // Collect candidates; hard-capped after the loop (self + at most one neighbour).
    if (head.ok && (own || dist < (phone ? 7 : 10))) {
      explorerTagCandidates.push({
        dist: own ? -1 : dist,
        own,
        tag: {
          key: d.id, text: nm, x: head.x, y: head.y - 3, w: ctx.measureText(nm).width, h: fs * 1.2,
          below: foot.y + 10 + fs * 1.2,
          body: { left: mid.x - 20, top: head.y, right: mid.x + 20, bottom: foot.y + 8 },
          self: own, rank: own ? 0 : (d.bot ? 8_000 + dist : dist),
        },
        seat, bot: d.bot, head,
      });
    }
  }
  {
    const selfTag = explorerTagCandidates.find((c) => c.own);
    const others = explorerTagCandidates.filter((c) => !c.own).sort((a, b) => a.dist - b.dist);
    const keep = selfTag ? [selfTag, ...others.slice(0, 1)] : others.slice(0, 1);
    for (const c of keep) {
      tags.push(c.tag);
      if (c.seat !== null && !c.bot) {
        heads.set(String(c.tag.key), { x: c.head.x, y: c.head.y - 3, seat: c.seat, mine: c.own });
      }
    }
  }
  crowd([...heroes.values()].map((h) => h.char).filter((c): c is Character => Boolean(c)), camera, { near: 20, far: 45 });
  for (const [id, hero] of heroes) {
    if (hero.seen !== frames) { clearHero(hero); scene.remove(hero.root); heroes.delete(id); }
  }

  // hosts + towns — distance-cull labels (nearest 2–3 only)
  const landmarkCandidates: { dist: number; tag: LabelIn }[] = [];
  const seenNpc = new Set<string>();
  room.each('host', (e) => {
    seenNpc.add(e.id);
    const town = Number(e.town) || 0;
    let g = npcRoots.get(e.id);
    if (!g) {
      g = npcRoot(e.id);
      g.add(makeHost(Number(e.role) || 0, town));
    }
    const ground = sampleTownHeight(heightTiles, e.pos.x, e.pos.y);
    const [x, z] = XZ(e.pos.x, e.pos.y);
    g.position.set(x, Math.max(e.pos.z, ground), z);
    g.rotation.y = tNow * 0.00035 + town * 0.4;
    const text = hostLabel(town, lang);
    const head = onScreen(e.pos.x, e.pos.y, ground + 2.1, cw, ch);
    const dist = Math.hypot(e.pos.x - (focus?.x ?? me.x), e.pos.y - (focus?.y ?? me.y));
    if (head.ok && dist < 28) {
      landmarkCandidates.push({
        dist,
        tag: {
          key: e.id, text, x: head.x, y: head.y - 2, w: ctx.measureText(text).width, h: fs * 1.1,
          self: false, rank: 100 + dist,
        },
      });
    }
  });

  // nearest towns (not every town label)
  {
    const towns = (mapFile as { spots: { towns: number[][] } }).spots.towns;
    for (let i = 0; i < towns.length; i++) {
      const [tx, ty] = towns[i]!;
      const dist = Math.hypot(tx - (focus?.x ?? me.x), ty - (focus?.y ?? me.y));
      if (dist > 32) continue;
      const hh = townHeights[i] ?? 2.4;
      const head = onScreen(tx, ty, hh, cw, ch);
      if (!head.ok) continue;
      const text = TOWN_NAMES[i] ?? 'Town';
      landmarkCandidates.push({
        dist,
        tag: {
          key: `town:${i}`, text, x: head.x, y: head.y - 2, w: ctx.measureText(text).width, h: fs * 1.1,
          self: false, rank: 200 + dist,
        },
      });
    }
  }
  // At most 1 town + 1 host label (plus explorer self/neighbour above) → ~3 pills total.
  const townsOnly = landmarkCandidates.filter((c) => String(c.tag.key).startsWith('town:'));
  const hostsOnly = landmarkCandidates.filter((c) => !String(c.tag.key).startsWith('town:'));
  for (const item of cullLandmarkTags(townsOnly, 1)) tags.push(item.tag);
  for (const item of cullLandmarkTags(hostsOnly, 1)) tags.push(item.tag);

  // whales (sculpted orcas / humpbacks)
  let whaleI = 0;
  room.each('whale', (e) => {
    seenNpc.add(e.id);
    let g = npcRoots.get(e.id);
    if (!g) { g = npcRoot(e.id); g.add(makeWhale(whaleI)); }
    const phase = Number(e.phase) || 0;
    const breach = Math.max(0, Math.sin(phase) * 1.1);
    const [x, z] = XZ(e.pos.x, e.pos.y);
    g.position.set(x, 0.25 + breach * 1.4 + e.pos.z, z);
    g.rotation.y = Math.atan2(Math.cos(phase), Math.sin(phase));
    g.rotation.x = -0.15 + breach * 0.45;
    const spout = g.getObjectByName('spout');
    if (spout) spout.visible = breach > 0.55;
    blobs.setMatrixAt(nb++, mtx.compose(vpos.set(x, 0.02, z), quat.identity(), vscl.set(1.8, 1, 1.2)));
    whaleI += 1;
  });

  // critters
  room.each('critter', (e) => {
    seenNpc.add(e.id);
    let g = npcRoots.get(e.id);
    if (!g) { g = npcRoot(e.id); g.add(makeCritter(Number(e.species) || 0)); }
    const [x, z] = XZ(e.pos.x, e.pos.y);
    g.position.set(x, e.pos.z, z);
    g.rotation.y = Number(e.phase) || 0;
  });

  for (const [id, g] of npcRoots) {
    if (!seenNpc.has(id) && !id.startsWith('spark:')) {
      // hosts/whales/critters cleaned when missing; sparks handled below
      if (!sparkVisuals.has(id)) { scene.remove(g); npcRoots.delete(id); }
    }
  }

  // discovery sparks
  const seenSpark = new Set<string>();
  room.each('spark', (e) => {
    seenSpark.add(e.id);
    let m = sparkVisuals.get(e.id);
    if (!m) {
      m = new Mesh(new SphereGeometry(0.28, 10, 8), new MeshBasicMaterial({ color: PAL.gold }));
      scene.add(m);
      sparkVisuals.set(e.id, m);
    }
    const [x, z] = XZ(e.pos.x, e.pos.y);
    const bob = 0.45 + 0.2 * Math.sin(tNow / 280 + e.pos.x);
    m.position.set(x, bob, z);
    m.rotation.y = tNow * 0.002;
  });
  for (const [id, m] of sparkVisuals) {
    if (!seenSpark.has(id)) { scene.remove(m); sparkVisuals.delete(id); }
  }

  // fx sparks
  let ns = 0;
  for (let i = sparksFx.length - 1; i >= 0; i--) {
    const sp = sparksFx[i]!;
    const age = tNow - sp.at;
    if (age > sp.life) { sparksFx.splice(i, 1); continue; }
    const u = age / sp.life; const s = (age / 1000) * (1 - u * 0.5);
    const [sx, sz] = XZ(sp.x + sp.vx * s, sp.y + sp.vy * s);
    const h = sp.h + sp.vh * s - 4.9 * s * s;
    mtx.compose(vpos.set(sx, Math.max(0.05, h), sz), quat.setFromEuler(eul.set(0, Math.atan2(-sp.vy, sp.vx), 0)), vscl.set(0.18 * (1 - u) + 0.05, 1, 0.18 * (1 - u) + 0.05));
    sparkMesh.setMatrixAt(ns, mtx);
    sparkMesh.setColorAt(ns, tint.set(u < 0.3 ? '#ffffff' : PAL.gold));
    ns += 1;
    if (ns >= 120) break;
  }
  sparkMesh.count = ns; sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
  blobs.count = nb; blobs.instanceMatrix.needsUpdate = true;

  shownLabels = labels.place(tags, dt);
  if (bubbles.size) {
    const anchors: BubbleIn[] = [];
    for (const h of heads.values()) {
      const l = shownLabels.find((x) => x.self === h.mine && x.alpha > 0);
      anchors.push({ key: h.seat, x: l ? l.cx : h.x, y: l ? l.top - 3 : h.y, self: h.mine });
    }
    shownBubbles = bubbles.place(anchors);
  } else {
    shownBubbles = [];
  }

  renderer.render(scene, camera);
  drawHud(cw, ch, phone, tNow);
}

function frame(now: number): void {
  const dt = lastDraw ? Math.min(0.05, (now - lastDraw) / 1000) : 0.016;
  lastDraw = now;
  updateView();
  draw(now, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

exposePort(net, {
  view: 'top',
  self: () => (me.has ? { x: me.x, y: me.y } : null),
  size: R_AV,
  score: () => me.stamps,
  extra: {
    drawCalls: () => renderer.info.render.calls,
    triangles: () => renderer.info.render.triangles,
    mode: () => modeLabel(me.mode),
  },
});

// Soft ambient + island music once a gesture unlocks audio; welcome VO once.
addEventListener('pointerdown', () => {
  audio.loop('audio.ambience.ocean', { volume: 0.26 });
  audio.loop('audio.music.island', { volume: 0.18 });
  audio.voice('voice.guide.welcome', lang);
}, { once: true });
