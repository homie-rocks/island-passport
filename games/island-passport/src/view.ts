// Island Passport view: third-person sandbox — walk / drive / bike / boat / surf / seaplane,
// venue hosts, whales & wildlife, live Enjoy world feed. Presentation only; rules own outcomes.
import {
  ACESFilmicToneMapping, AmbientLight, BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, DoubleSide, DynamicDrawUsage, Euler, Fog, Group,
  HemisphereLight, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, Quaternion,
  RepeatWrapping, RingGeometry, Scene, SphereGeometry, Vector3, WebGLRenderer, type Material,
} from 'three';
import { createModels, stylize } from '@homie-rocks/studio/assets';
import { crowd, type Character } from '@homie-rocks/studio/animate';
import { guardGestures, PALETTE, AI_MARK, type Slot } from '@homie-rocks/studio/netplay';
import { createBubbles, createLabels, exposePort, paintBubbles, PlayerYaw, type BubbleIn, type BubbleOut, type LabelIn, type LabelOut } from '@homie-rocks/studio/port';
import { openRoom, type Entity } from '@homie-rocks/studio/rules/view';
import type rules from './rules';
import { createGameAudio } from './audio';
import { applySky, loadTerrainTextures, loadTownBadge, publicUrl, slotPath } from './media';
import {
  MAP_W, MAP_H, XZ, LOOK, mixHex, buildLandMesh, buildWater, animateWater, buildTownCluster,
  buildHighway, scatterTrees, scatterBoulders, scatterDriftwood, makeOrca, makeExplorerStandIn, hostLabel,
  cullLandmarkTags, sampleTownHeight, applyTerrainSplat, makeVehicle, animateExplorer, makeWakeRibbon,
  swayTrees, buildHorizonSilhouettes, deoverlapLabels,
} from './world-look';
import styleFile from '../style.json';
import mapFile from '../map/main.json';

/* Camera yaw is player-owned (Homie port/camera rules): stick/WASD read against the
 * camera, and the camera never auto-chases body heading — that feedback loop spins
 * the view whenever a thumb holds a slight angle. Explicit look-drag only. */
const lookYaw = new PlayerYaw(0);
const LOOK_SENS = 0.14; // degrees per pixel — intentional look, not twitchy
const view3 = { x: MAP_W / 2, y: MAP_H / 2, dist: 12, yaw: 0 };
const screenBasis = (): { right: [number, number]; up: [number, number] } => {
  const c = Math.cos(view3.yaw);
  const s = Math.sin(view3.yaw);
  // Matches moveVector: screen +x → (c,-s); screen up (key W / stick up) → (-s,-c).
  return { right: [c, -s], up: [-s, -c] };
};

const room = openRoom<typeof rules>({
  net: { game: 'island-passport', arrival: 'game' },
  screenBasis,
});
const net = room.net;
guardGestures({ touch: 'canvas' });
const R_AV = 0.44;
const HERO_M = 1.7;
const MAX_SLOTS = 16;
const T = room.tune as Record<string, number>;
const MODE_NAMES = ['Walk', 'Car', 'Bike', 'Boat', 'Surf', 'Seaplane'] as const;
const MODE_FR = ['Marche', 'Auto', 'Vélo', 'Bateau', 'Surf', 'Hydravion'] as const;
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

/** High-contrast PNW coastal HUD palette (WCAG-friendly). */
const HUD = {
  navy: '#0f2438',
  parchment: '#f8f4ea',
  cedar: '#d99b26',
  seafoam: '#2a8f7a',
  ink: '#0f2438',
  muted: '#3d5568',
};
const COL = {
  sky: LIGHT.sky ?? PAL.bg,
  meadow: LOOK.meadow,
  meadowDark: LOOK.meadowDark,
  water: LOOK.water,
  waterDeep: LOOK.waterDeep,
  sand: LOOK.sand,
  town: PAL.gold,
  ink: HUD.ink,
  paper: HUD.parchment,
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
    title: 'Island Passport', stamp: 'stamp', stamps: 'stamps', mode: 'Mode', interact: 'Interact', jump: 'Jump',
    nearHost: 'Press E / Interact to greet', nearHostTouch: 'Tap Interact to greet',
    nearTown: 'Press E to stamp this town', nearTownTouch: 'Tap Interact to stamp',
    live: 'Live on the Island', loading: 'Raising the Island…', whale: 'Whale!', stamped: 'Stamp earned!',
    checkin: 'Check in', venues: 'venues', events: 'events',
    passport: 'Passport', explorer: 'Explorer', setWaypoint: 'Set Waypoint', travel: 'Travel Modes',
    close: 'Close',
  },
  fr: {
    title: 'Passeport de l’île', stamp: 'tampon', stamps: 'tampons', mode: 'Mode', interact: 'Interagir', jump: 'Sauter',
    nearHost: 'E / Interagir pour saluer', nearHostTouch: 'Touchez Interagir pour saluer',
    nearTown: 'E pour tamponner cette ville', nearTownTouch: 'Touchez Interagir pour tamponner',
    live: 'En direct sur l’île', loading: 'On lève l’île…', whale: 'Baleine!', stamped: 'Tampon gagné!',
    checkin: 'Je suis ici', venues: 'lieux', events: 'événements',
    passport: 'Passeport', explorer: 'Explorateur', setWaypoint: 'Point de route', travel: 'Modes de voyage',
    close: 'Fermer',
  },
};
const t = (k: keyof typeof copy.en): string => copy[lang][k];
const stampWord = (n: number): string => (n === 1 ? t('stamp') : t('stamps'));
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
  // Prefer bundled world.json first (preview / offline), then live Enjoy API — avoids 404 console noise.
  const urls = [
    './data/world.json',
    '../data/world.json',
    origin ? `${origin}/api/custom/world` : '',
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
const toast = { text: '', at: 0, town: -1 };
let frames = 0;
let firstSnapAt = 0;
let playableAt = 0;
let passportOpen = false;
let waypoint: { x: number; y: number; label: string } | null = null;
const stampedTowns = new Set<number>();
let waveUntil = 0;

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
  const town = Number((e as { town?: number }).town);
  if (Number.isFinite(town) && town >= 0) stampedTowns.add(town);
  toast.text = t('stamped');
  toast.at = performance.now();
  toast.town = Number.isFinite(town) ? town : me.nearTown;
});
room.on('hello', () => {
  audio.play('audio.sfx.stamp', { volume: 0.8 });
  audio.voice('voice.guide.stamp', lang);
  toast.text = t('stamped');
  toast.at = performance.now();
  toast.town = me.nearTown;
  waveUntil = performance.now() + 1200;
  if (me.nearTown >= 0) stampedTowns.add(me.nearTown);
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
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'KeyV', 'KeyQ', 'KeyP', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space' && !keys.has('Space')) pending.jump = true;
  if (e.code === 'KeyE' && !keys.has('KeyE')) pending.interact = true;
  if ((e.code === 'KeyV' || e.code === 'KeyQ') && !keys.has(e.code)) pending.mode = true;
  if (e.code === 'KeyL' && !keys.has('KeyL')) setLang(lang === 'en' ? 'fr' : 'en');
  if ((e.code === 'KeyP' || e.code === 'Tab') && !keys.has(e.code)) passportOpen = !passportOpen;
  if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4' || e.code === 'Digit5' || e.code === 'Digit6') {
    // Cycle toward requested mode via mode presses (rules owns mode)
    const want = Number(e.code.slice(-1)) - 1;
    if (want !== me.mode) pending.mode = true;
  }
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

const stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0, active: false };
const look = { id: -1, lx: 0, ly: 0, active: false };
const canvas = document.getElementById('c') as HTMLCanvasElement;
const hudCanvas = document.getElementById('hud') as HTMLCanvasElement;
const ctx = hudCanvas.getContext('2d') as CanvasRenderingContext2D;
type BtnId = 'jump' | 'interact' | 'mode' | 'passport';
const buttons: { id: BtnId; x: number; y: number; r: number; at: number }[] = [];
let touched = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
const buttonAt = (x: number, y: number) => buttons.find((b) => Math.hypot(x - b.x, y - b.y) <= b.r * 1.15) ?? null;
const passportHit = { x: 0, y: 0, w: 0, h: 0 };
const drawerHits: { id: string; x: number; y: number; w: number; h: number; kind: 'close' | 'waypoint' | 'mode'; mode?: number; wx?: number; wy?: number; label?: string }[] = [];

function hitDrawer(x: number, y: number) {
  return drawerHits.find((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) ?? null;
}

function beginLook(e: PointerEvent): void {
  look.id = e.pointerId;
  look.lx = e.clientX;
  look.ly = e.clientY;
  look.active = true;
  canvas.setPointerCapture(e.pointerId);
}

canvas.addEventListener('pointerdown', (e) => {
  const hx = e.clientX; const hy = e.clientY;
  if (passportOpen) {
    const hit = hitDrawer(hx, hy);
    if (hit) {
      if (hit.kind === 'close') passportOpen = false;
      else if (hit.kind === 'waypoint' && hit.wx !== undefined && hit.wy !== undefined) {
        waypoint = { x: hit.wx, y: hit.wy, label: hit.label ?? '' };
        passportOpen = false;
      } else if (hit.kind === 'mode') {
        pending.mode = true;
      }
      return;
    }
  }
  if (hx >= passportHit.x && hx <= passportHit.x + passportHit.w && hy >= passportHit.y && hy <= passportHit.y + passportHit.h) {
    passportOpen = !passportOpen;
    return;
  }
  if (e.pointerType === 'mouse') {
    // Right / middle drag orbits the camera (player-owned yaw). Left click interacts.
    if ((e.button === 2 || e.button === 1) && !passportOpen) {
      beginLook(e);
      return;
    }
    if (e.button === 0 && !passportOpen) pending.interact = true;
    return;
  }
  touched = true;
  const b = buttonAt(hx, hy);
  if (b) {
    b.at = performance.now();
    if (b.id === 'jump') pending.jump = true;
    else if (b.id === 'interact') pending.interact = true;
    else if (b.id === 'passport') passportOpen = !passportOpen;
    else pending.mode = true;
    return;
  }
  // First finger = move stick; second finger = look (never both on the same pointer).
  if (stick.active && e.pointerId !== stick.id) {
    if (!look.active) beginLook(e);
    return;
  }
  stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.x = e.clientX; stick.y = e.clientY; stick.active = true;
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === stick.id) {
    stick.x = e.clientX;
    stick.y = e.clientY;
  }
  if (e.pointerId === look.id && look.active) {
    const dx = e.clientX - look.lx;
    const dy = e.clientY - look.ly;
    look.lx = e.clientX;
    look.ly = e.clientY;
    // Horizontal drag yaws; vertical is reserved (pitch stays style-driven).
    lookYaw.turn(dx * LOOK_SENS);
    void dy;
  }
});
const endPointer = (e: PointerEvent): void => {
  if (e.pointerId === stick.id) { stick.active = false; stick.id = -1; }
  if (e.pointerId === look.id) { look.active = false; look.id = -1; }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); });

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
  // Camera-relative axes (Homie rule 1): same on-screen push → same world way, every frame.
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
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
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
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4);
  for (const t of [tex.grass, tex.rock, tex.sand]) {
    if (!t) continue;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = aniso;
  }
  applyTerrainSplat(landMesh, tex);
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
const waterMat = waterBuilt.material;
scene.add(water, foamStrip);

/* stylized coastal towns + highway + forest */
const townGroup = new Group();
scene.add(townGroup);
const townBeacons: (Mesh | null)[] = [];
const townHeights: number[] = [];
const lighthouseBeams: Mesh[] = [];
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
    built.root.traverse((o) => {
      if (o.name === 'lighthouseBeam' && (o as Mesh).isMesh) lighthouseBeams.push(o as Mesh);
    });
  }
  scene.add(buildHighway(towns, STYLE_DRAW));
  scene.add(scatterBoulders(heightTiles, STYLE_DRAW, REAL_SHADOWS, 90));
  scene.add(scatterDriftwood(heightTiles, STYLE_DRAW, 36));
  scene.add(buildHorizonSilhouettes(STYLE_DRAW));
}
const treeField = scatterTrees(heightTiles, STYLE_DRAW, REAL_SHADOWS, 260);
scene.add(treeField.canopy, treeField.trunks);

/* Waypoint sky beacon */
const waypointBeacon = new Mesh(
  new CylinderGeometry(0.35, 0.85, 18, 8, 1, true),
  new MeshBasicMaterial({ color: '#f0c56a', transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide }),
);
waypointBeacon.visible = false;
scene.add(waypointBeacon);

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
  h.body.visible = true;
  if (mode === 0) { h.body.position.set(0, 0, 0); return; }
  const accent = mode === 5 ? '#c43c3c' : mode === 4 ? PAL.accent2 : mode === 2 ? PAL.accent : mode === 3 ? LOOK.timber : '#c45c4a';
  const g = makeVehicle(mode, accent);
  // Wake ribbon for watercraft
  if (mode === 3 || mode === 4 || mode === 5) {
    const wake = makeWakeRibbon();
    wake.name = 'wake';
    g.add(wake);
  }
  g.traverse((o) => {
    const mesh = o as Mesh;
    if (mesh.isMesh) { mesh.castShadow = REAL_SHADOWS; stylize(mesh, STYLE_DRAW); }
  });
  h.vehicle = g;
  h.root.add(g);
  if (mode === 1) h.body.position.set(0, 0.55, 0);
  else if (mode === 2) h.body.position.set(0, 0.55, 0);
  else if (mode === 3 || mode === 4) h.body.position.set(0, 0.5, 0);
  else if (mode === 5) h.body.position.set(0, 0.95, 0);
  else h.body.position.set(0, 0, 0);
  void vehicleKey(mode); // keep prop pipeline warm for future GLB drop-ins
}

function poseHero(h: Hero, at: { x: number; y: number; h: number; mode: number }, dt: number, pose: Entity | undefined, tNow: number, isSelf: boolean): void {
  const [x, z] = XZ(at.x, at.y);
  const floor = at.mode === 5 ? Math.max(at.h, 2.5) : Math.max(at.h, at.mode >= 3 ? 0.35 : 0.18);
  h.root.position.set(x, floor, z);
  h.body.visible = true;
  const dx = at.x - h.px; const dy = at.y - h.py;
  const step = Math.hypot(dx, dy);
  const sp = !Number.isFinite(step) || step > 4 || dt <= 0 ? 0 : step / dt;
  h.speed += (Math.min(sp, 22) - h.speed) * Math.min(1, dt * 10);
  const vh = dt > 0 ? (at.h - h.ph) / dt : 0;
  h.px = at.x; h.py = at.y; h.ph = at.h;
  let turnDelta = 0;
  if (pose && (Math.abs(pose.heading.x) + Math.abs(pose.heading.y)) > 0.05) {
    const want = Math.atan2(pose.heading.x, pose.heading.y);
    let d = want - h.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    // Mode-aware facing: walk snaps quickly; vehicles ease so they don't whip with stick noise.
    const turnK = at.mode === 0 ? 12 : at.mode === 2 ? 8 : 5.5;
    turnDelta = d * Math.min(1, dt * turnK);
    h.yaw += turnDelta;
  }
  h.root.rotation.y = h.yaw;
  // Gentle bank from turn rate (bike / boat / plane) — not from world heading.x.
  const lean = Math.max(-0.22, Math.min(0.22, turnDelta * 2.8));
  if (at.mode === 2 || at.mode === 3 || at.mode === 5) h.root.rotation.z = lean;
  else h.root.rotation.z = 0;
  ensureVehicle(h, at.mode);
  // Spin wheels / prop
  if (h.vehicle) {
    h.vehicle.traverse((o) => {
      if (o.name === 'wheel') o.rotation.x += h.speed * dt * 2.2;
      if (o.name === 'prop') o.rotation.x += dt * 28;
      if (o.name === 'wake') {
        o.visible = h.speed > 1.2 && at.mode >= 3;
        const mat = (o as Mesh).material as MeshBasicMaterial;
        if (mat) mat.opacity = Math.min(0.55, 0.2 + h.speed * 0.04);
      }
    });
  }
  // Articulated stand-in animation
  if (h.stand) {
    const figure = h.stand.children[0] as Group | undefined;
    if (figure) animateExplorer(figure, tNow, at.mode === 0 ? h.speed : 0, isSelf && tNow < waveUntil);
  }
  const c = h.char;
  if (!c) return;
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
  // Yaw is player-owned: track look input tightly, never chase body heading.
  let dyaw = want.yaw - view3.yaw;
  while (dyaw > Math.PI) dyaw -= Math.PI * 2;
  while (dyaw < -Math.PI) dyaw += Math.PI * 2;
  view3.yaw += dyaw * Math.min(1, dt * 14);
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

function paper(x: number, y: number, w: number, h: number, r = 12, fill = COL.paper): void {
  ctx.fillStyle = fill;
  ctx.strokeStyle = 'rgba(15,36,56,0.18)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  ctx.fill(); ctx.stroke();
}

function drawPassportDrawer(cw: number, ch: number, phone: boolean): void {
  drawerHits.length = 0;
  const w = Math.min(phone ? cw - 24 : 420, cw - 24);
  const h = Math.min(phone ? ch * 0.72 : 520, ch - 40);
  const x = (cw - w) / 2;
  const y = (ch - h) / 2;
  ctx.fillStyle = 'rgba(15,36,56,0.45)';
  ctx.fillRect(0, 0, cw, ch);
  paper(x, y, w, h, 18, HUD.parchment);
  ctx.fillStyle = HUD.navy;
  ctx.font = `700 ${phone ? 20 : 24}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(t('passport'), x + 20, y + 18);
  // Close
  const cx = x + w - 44; const cy = y + 16;
  paper(cx, cy, 28, 28, 8, '#ffffff');
  ctx.fillStyle = HUD.navy;
  ctx.font = `700 14px ${FONT_BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('✕', cx + 14, cy + 14);
  drawerHits.push({ id: 'close', x: cx, y: cy, w: 28, h: 28, kind: 'close' });

  // Stamp badges row
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.font = `700 13px ${FONT_BODY}`;
  ctx.fillStyle = HUD.muted;
  ctx.fillText(`${me.stamps} ${stampWord(me.stamps)}`, x + 20, y + 52);
  const badgeKeys = ['victoria', 'nanaimo', 'tofino'] as const;
  for (let i = 0; i < badgeKeys.length; i++) {
    const idx = TOWN_NAMES.findIndex((n) => n.toLowerCase() === badgeKeys[i]);
    const bx = x + 20 + i * 72;
    const by = y + 78;
    const earned = stampedTowns.has(idx) || (idx >= 0 && idx < me.stamps);
    const img = idx >= 0 ? townBadgeImgs[idx] : null;
    ctx.globalAlpha = earned ? 1 : 0.35;
    if (img) ctx.drawImage(img, bx, by, 56, 56);
    else {
      ctx.fillStyle = HUD.seafoam;
      ctx.beginPath(); ctx.arc(bx + 28, by + 28, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = HUD.parchment;
      ctx.font = `700 10px ${FONT_BODY}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((TOWN_NAMES[idx] ?? '').slice(0, 8), bx + 28, by + 28);
    }
    ctx.globalAlpha = 1;
  }

  // Travel mode dock
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = HUD.navy;
  ctx.font = `700 13px ${FONT_BODY}`;
  ctx.fillText(t('travel'), x + 20, y + 150);
  const modes = MODE_NAMES;
  for (let i = 0; i < modes.length; i++) {
    const mx = x + 20 + (i % 3) * ((w - 40) / 3);
    const my = y + 175 + Math.floor(i / 3) * 44;
    const active = me.mode === i;
    paper(mx, my, (w - 52) / 3, 36, 10, active ? HUD.cedar : '#ffffff');
    ctx.fillStyle = active ? HUD.navy : HUD.muted;
    ctx.font = `700 12px ${FONT_BODY}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(modeLabel(i), mx + (w - 52) / 6, my + 18);
    drawerHits.push({ id: `mode-${i}`, x: mx, y: my, w: (w - 52) / 3, h: 36, kind: 'mode', mode: i });
  }

  // Live venues / events from EnjoyVancouverIsland
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = HUD.navy;
  ctx.font = `700 13px ${FONT_BODY}`;
  ctx.fillText(t('explorer'), x + 20, y + 275);
  const towns = (mapFile as { spots: { towns: number[][] } }).spots.towns;
  const venues = (worldFeed.venues ?? []).slice(0, phone ? 4 : 6);
  let row = 0;
  if (venues.length === 0) {
    // Fallback: town waypoints
    for (let i = 0; i < Math.min(towns.length, phone ? 4 : 6); i++) {
      const ty = y + 300 + row * 36;
      paper(x + 20, ty, w - 40, 32, 8, '#ffffff');
      ctx.fillStyle = HUD.ink;
      ctx.font = `600 12px ${FONT_BODY}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(TOWN_NAMES[i] ?? 'Town', x + 32, ty + 16);
      ctx.fillStyle = HUD.seafoam;
      ctx.textAlign = 'right';
      ctx.fillText(t('setWaypoint'), x + w - 32, ty + 16);
      drawerHits.push({
        id: `wp-${i}`, x: x + 20, y: ty, w: w - 40, h: 32, kind: 'waypoint',
        wx: towns[i]![0], wy: towns[i]![1], label: TOWN_NAMES[i],
      });
      row += 1;
    }
  } else {
    for (const v of venues) {
      const ty = y + 300 + row * 36;
      if (ty + 32 > y + h - 16) break;
      paper(x + 20, ty, w - 40, 32, 8, '#ffffff');
      ctx.fillStyle = HUD.ink;
      ctx.font = `600 12px ${FONT_BODY}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      const name = (v.name ?? 'Venue').slice(0, phone ? 22 : 32);
      ctx.fillText(name, x + 32, ty + 16);
      // Map venue to nearest town spot for waypoint
      let best = 0; let bestD = Infinity;
      for (let i = 0; i < towns.length; i++) {
        const d = Math.hypot((towns[i]![0] ?? 0) - me.x, (towns[i]![1] ?? 0) - me.y);
        // Prefer town name match
        const townName = (v.town ?? '').toLowerCase();
        if (townName && TOWN_NAMES[i]?.toLowerCase().includes(townName.slice(0, 5))) {
          best = i; bestD = 0; break;
        }
        if (d < bestD) { bestD = d; best = i; }
      }
      ctx.fillStyle = HUD.seafoam;
      ctx.textAlign = 'right';
      ctx.fillText('→', x + w - 32, ty + 16);
      drawerHits.push({
        id: `venue-${row}`, x: x + 20, y: ty, w: w - 40, h: 32, kind: 'waypoint',
        wx: towns[best]![0], wy: towns[best]![1], label: v.name ?? TOWN_NAMES[best],
      });
      row += 1;
    }
  }
}

function drawHud(cw: number, ch: number, phone: boolean, tNow: number): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  const pad = phone ? 12 : 18;
  const safeBottom = phone ? 24 : 14;

  // top-left status — deep navy text on parchment
  paper(pad, pad + (phone ? 8 : 4), phone ? 178 : 220, phone ? 64 : 72, 14);
  ctx.fillStyle = HUD.navy;
  ctx.font = `700 ${phone ? 16 : 20}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(t('title'), pad + 14, pad + (phone ? 16 : 14));
  ctx.font = `600 ${phone ? 13 : 14}px ${FONT_BODY}`;
  ctx.fillStyle = HUD.muted;
  ctx.fillText(`${me.stamps} ${stampWord(me.stamps)} · ${modeLabel(me.mode)}`, pad + 14, pad + (phone ? 40 : 42));

  // Passport book button
  const pbX = pad + (phone ? 186 : 232);
  const pbY = pad + (phone ? 12 : 10);
  paper(pbX, pbY, phone ? 44 : 52, phone ? 36 : 40, 12, HUD.cedar);
  ctx.fillStyle = HUD.navy;
  ctx.font = `700 ${phone ? 11 : 12}px ${FONT_BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('P', pbX + (phone ? 22 : 26), pbY + (phone ? 18 : 20));
  passportHit.x = pbX; passportHit.y = pbY; passportHit.w = phone ? 44 : 52; passportHit.h = phone ? 36 : 40;

  // live feed chip
  if (worldReady) {
    const venues = worldFeed.venues?.length ?? 0;
    const events = worldFeed.events?.length ?? 0;
    const chip = `${venues} ${t('venues')} · ${events} ${t('events')}`;
    ctx.font = `600 ${phone ? 11 : 12}px ${FONT_BODY}`;
    const tw = Math.min(cw * 0.55, ctx.measureText(chip).width + 24);
    paper(pad, pad + (phone ? 80 : 86), tw, 28, 14);
    ctx.fillStyle = HUD.seafoam;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(chip, pad + 12, pad + (phone ? 94 : 100));
  }

  // Single interact prompt — never overlaps mobile Mode button
  if (me.has && (me.nearHost || me.nearTown >= 0) && !passportOpen) {
    const touch = touched || phone;
    const msg = me.nearHost
      ? (touch ? t('nearHostTouch') : t('nearHost'))
      : (touch ? t('nearTownTouch') : t('nearTown'));
    ctx.font = `700 ${phone ? 14 : 16}px ${FONT_BODY}`;
    const tw = ctx.measureText(msg).width + 28;
    // Phone: sit above the mode/jump cluster; desktop: bottom center
    const py = phone ? ch - 210 : ch - 88;
    paper(cw / 2 - tw / 2, py, tw, 36, 18);
    ctx.fillStyle = HUD.navy;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(msg, cw / 2, py + 18);
  }

  // High-contrast stamp toast (navy on parchment — never pale yellow on white)
  if (toast.text && tNow - toast.at < 2400) {
    const u = (tNow - toast.at) / 2400;
    ctx.globalAlpha = u < 0.12 ? u / 0.12 : u > 0.8 ? (1 - u) / 0.2 : 1;
    ctx.font = `700 ${phone ? 18 : 22}px ${FONT_DISPLAY}`;
    const tw = ctx.measureText(toast.text).width + 36;
    const badgeIdx = toast.town >= 0 ? toast.town : me.nearTown;
    const badge = badgeIdx >= 0 ? townBadgeImgs[badgeIdx] : null;
    const badgeSize = badge ? 44 : 0;
    const tx = cw / 2 - (tw + badgeSize) / 2;
    const ty = ch * 0.18;
    paper(tx, ty, tw + badgeSize, 48, 16, HUD.navy);
    if (badge) ctx.drawImage(badge, tx + 6, ty + 6, 36, 36);
    ctx.fillStyle = HUD.parchment;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(toast.text, cw / 2 + badgeSize / 2, ty + 24);
    ctx.globalAlpha = 1;
  }

  // Waypoint compass arrow (screen-edge)
  if (waypoint && me.has && !passportOpen) {
    const ang = Math.atan2(waypoint.y - me.y, waypoint.x - me.x);
    const cx = cw / 2; const cy = ch * 0.12;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang - Math.PI / 2 + view3.yaw);
    ctx.fillStyle = HUD.cedar;
    ctx.beginPath();
    ctx.moveTo(0, -16); ctx.lineTo(10, 10); ctx.lineTo(0, 4); ctx.lineTo(-10, 10);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.font = `700 11px ${FONT_BODY}`;
    ctx.fillStyle = HUD.navy;
    ctx.textAlign = 'center';
    ctx.fillText(waypoint.label.slice(0, 18), cx, cy + 28);
  }

  // lang toggle
  ctx.font = `600 12px ${FONT_BODY}`;
  ctx.fillStyle = 'rgba(15,36,56,0.65)';
  ctx.textAlign = 'right';
  ctx.fillText(lang === 'en' ? 'L · FR' : 'L · EN', cw - pad, ch - safeBottom);

  // minimap
  {
    const size = phone ? 92 : 118;
    const mx = pad;
    const my = ch - pad - size - (phone ? 12 : 4);
    paper(mx, my, size, size, 14, 'rgba(248,244,234,0.92)');
    const towns = (mapFile as { spots: { towns: number[][] } }).spots.towns;
    const sx = (size - 16) / MAP_W;
    const sy = (size - 16) / MAP_H;
    ctx.fillStyle = 'rgba(13,61,92,0.35)';
    ctx.fillRect(mx + 8, my + 8, size - 16, size - 16);
    ctx.fillStyle = 'rgba(47,110,68,0.75)';
    const step = Math.max(1, Math.floor(heightTiles.length / 400));
    for (let i = 0; i < heightTiles.length; i += step) {
      const tile = heightTiles[i]!;
      const avg = ((tile.heights[0] ?? 0) + (tile.heights[2] ?? 0)) * 0.5;
      if (avg < 0.12) continue;
      const px = mx + 8 + (tile.at[0] ?? 0) * sx;
      const py = my + 8 + (tile.at[1] ?? 0) * sy;
      ctx.fillRect(px, py, Math.max(1.1, (tile.size[0] ?? 1) * sx), Math.max(1.1, (tile.size[1] ?? 1) * sy));
    }
    ctx.fillStyle = HUD.cedar;
    for (const twn of towns) {
      ctx.beginPath();
      ctx.arc(mx + 8 + (twn[0] ?? 0) * sx, my + 8 + (twn[1] ?? 0) * sy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (waypoint) {
      ctx.strokeStyle = HUD.cedar;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx + 8 + waypoint.x * sx, my + 8 + waypoint.y * sy, 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (me.has) {
      const px = mx + 8 + me.x * sx;
      const py = my + 8 + me.y * sy;
      // Heading cone
      ctx.fillStyle = HUD.cedar;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(view3.yaw);
      ctx.beginPath();
      ctx.moveTo(0, -7); ctx.lineTo(4, 5); ctx.lineTo(-4, 5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.font = `700 9px ${FONT_BODY}`;
      ctx.fillStyle = HUD.navy;
      ctx.textAlign = 'left';
      let nearest = 0; let nd = Infinity;
      for (let i = 0; i < towns.length; i++) {
        const d = Math.hypot((towns[i]![0] ?? 0) - me.x, (towns[i]![1] ?? 0) - me.y);
        if (d < nd) { nd = d; nearest = i; }
      }
      ctx.fillText(TOWN_NAMES[nearest] ?? '', mx + 10, my + 14);
    }
  }

  // touch controls — well spaced, safe-area aware
  buttons.length = 0;
  if (touched || phone) {
    const r = phone ? 32 : 34;
    const bx = cw - pad - r - 4;
    const by = ch - pad - r - (phone ? 20 : 8);
    const defs: { id: BtnId; label: string; ox: number; oy: number }[] = [
      { id: 'jump', label: t('jump'), ox: 0, oy: 0 },
      { id: 'interact', label: t('interact'), ox: -(r * 2.45), oy: 0 },
      { id: 'mode', label: t('mode'), ox: 0, oy: -(r * 2.35) },
      { id: 'passport', label: 'P', ox: -(r * 2.45), oy: -(r * 2.35) },
    ];
    for (const d of defs) {
      const x = bx + d.ox; const y = by + d.oy;
      buttons.push({ id: d.id, x, y, r, at: 0 });
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = d.id === 'passport' ? HUD.cedar : 'rgba(248,244,234,0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15,36,56,0.22)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = HUD.navy;
      ctx.font = `700 ${phone ? 11 : 12}px ${FONT_BODY}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(d.label, x, y);
    }
    if (stick.active) {
      ctx.beginPath(); ctx.arc(stick.ox, stick.oy, 44, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(248,244,234,0.55)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(stick.x, stick.y, 18, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(248,244,234,0.8)'; ctx.fill();
    }
  }

  // Labels — parchment pills with navy ink (de-overlapped in draw)
  ctx.font = `700 12px ${FONT_BODY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const lb of shownLabels) {
    if (lb.alpha <= 0) continue;
    ctx.globalAlpha = lb.alpha;
    ctx.fillStyle = COL.paper;
    ctx.strokeStyle = 'rgba(15,36,56,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(lb.left - 6, lb.top - 1, lb.right - lb.left + 12, lb.bottom - lb.top + 2, 8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = lb.self ? HUD.seafoam : HUD.navy;
    ctx.fillText(lb.text, lb.cx, lb.cy);
  }
  ctx.globalAlpha = 1;
  if (shownBubbles.length) {
    paintBubbles(ctx, shownBubbles, { font: `600 13px ${FONT_BODY}`, paper: COL.paper, ink: HUD.navy });
  }

  if (passportOpen) drawPassportDrawer(cw, ch, phone);
}

/* ------------------------------------------------------------------ draw loop */
let lastDraw = 0;
function draw(tNow: number, dt: number): void {
  frames += 1;
  const cw = innerWidth; const ch = innerHeight;
  const phone = Math.min(cw, ch) <= 540;
  const upright = phone && ch > cw * 1.15;
  PITCH = upright ? Math.max(0.42, PITCH0 - 0.12) : PITCH0;

  animateWater(waterGeo, waterRest, tNow, foamStrip, waterMat);
  swayTrees(treeField.canopy, treeField.trunks, treeField.bases, tNow);

  // town beacon pulse + rotating lighthouse beams
  for (let i = 0; i < townBeacons.length; i++) {
    const b = townBeacons[i];
    if (!b) continue;
    const hot = me.nearTown === i;
    const pulse = 1 + 0.12 * Math.sin(tNow / 180 + i);
    b.scale.setScalar(hot ? pulse * 1.15 : pulse);
  }
  for (const beam of lighthouseBeams) {
    beam.rotation.y = tNow * 0.0008;
  }
  // Waypoint sky beacon
  if (waypoint) {
    const [wx, wz] = XZ(waypoint.x, waypoint.y);
    const gh = sampleTownHeight(heightTiles, waypoint.x, waypoint.y);
    waypointBeacon.visible = true;
    waypointBeacon.position.set(wx, gh + 9, wz);
    waypointBeacon.rotation.y = tNow * 0.001;
    const mat = waypointBeacon.material as MeshBasicMaterial;
    mat.opacity = 0.28 + 0.12 * Math.sin(tNow * 0.004);
  } else {
    waypointBeacon.visible = false;
  }

  // Camera follows position/distance only. Yaw stays on lookYaw (Homie port/camera
  // rule 2): never re-aim from body.heading while a direction is held — that spun
  // the island whenever a phone stick sat slightly off-center.
  const focus = me.has ? me : null;
  const dist = followDistance(cw, ch, phone, upright, focus?.mode ?? 0);
  const yaw = (lookYaw.yaw * Math.PI) / 180;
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
    poseHero(hero, { x, y, h: hgt, mode }, dt, pose, tNow, own);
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
    // Only self + single closest neighbour — never a stacked pile of pills
    const selfTag = explorerTagCandidates.find((c) => c.own);
    const others = explorerTagCandidates.filter((c) => !c.own).sort((a, b) => a.dist - b.dist);
    const keep = selfTag ? [selfTag, ...others.slice(0, phone ? 0 : 1)] : others.slice(0, 1);
    const nudged = deoverlapLabels(keep.map((c) => ({
      ...c.tag, x: c.tag.x, y: c.tag.y, w: c.tag.w, h: c.tag.h,
    })));
    for (let i = 0; i < keep.length; i++) {
      const c = keep[i]!;
      const n = nudged[i]!;
      tags.push({ ...c.tag, x: n.x, y: n.y });
      if (c.seat !== null && !c.bot) {
        heads.set(String(c.tag.key), { x: n.x, y: n.y - 3, seat: c.seat, mine: c.own });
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
    g.position.set(x, Math.max(e.pos.z, ground) + 0.02, z);
    const dist = Math.hypot(e.pos.x - (focus?.x ?? me.x), e.pos.y - (focus?.y ?? me.y));
    // Face the player gently when nearby; otherwise idle sway
    const toMe = Math.atan2((focus?.x ?? me.x) - e.pos.x, (focus?.y ?? me.y) - e.pos.y);
    g.rotation.y = toMe;
    const figure = g.children[0] as Group | undefined;
    if (figure) animateExplorer(figure, tNow, 0, dist < 4 && tNow < waveUntil);
    const text = hostLabel(town, lang);
    const head = onScreen(e.pos.x, e.pos.y, ground + 2.1, cw, ch);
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
  // Single closest landmark only (town OR host — never both stacked)
  {
    const closest = cullLandmarkTags(landmarkCandidates, 1);
    // Skip landmark if it would sit on the explorer self-tag
    for (const item of closest) {
      const self = tags.find((t) => t.self);
      if (self && Math.hypot(self.x - item.tag.x, self.y - item.tag.y) < 36) continue;
      tags.push(item.tag);
    }
  }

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
    const splash = g.getObjectByName('splash');
    if (splash) {
      splash.visible = breach > 0.4;
      splash.scale.setScalar(0.8 + breach * 0.9);
      const sm = (splash as Mesh).material as MeshBasicMaterial;
      if (sm) sm.opacity = Math.min(0.7, breach * 0.85);
    }
    const fluke = g.getObjectByName('fluke');
    if (fluke) fluke.rotation.x = Math.sin(phase * 2.2) * 0.35;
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
    camera: () => ({
      x: view3.x,
      y: view3.y,
      dist: view3.dist,
      yaw: view3.yaw,
      yawDeg: lookYaw.yaw,
    }),
  },
});

// Soft ambient + island music once a gesture unlocks audio; welcome VO once.
addEventListener('pointerdown', () => {
  audio.loop('audio.ambience.ocean', { volume: 0.26 });
  audio.loop('audio.music.island', { volume: 0.18 });
  audio.voice('voice.guide.welcome', lang);
}, { once: true });
