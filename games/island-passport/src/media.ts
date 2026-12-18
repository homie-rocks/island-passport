/** Optional media slots: try public paths, fall back to procedural / manifest SFX. */
import {
  CanvasTexture, Color, EquirectangularReflectionMapping, RepeatWrapping, SRGBColorSpace,
  TextureLoader, type Scene, type Texture,
} from 'three';
import slotsFile from '../assets/media-slots.json';

export type MediaSlot = {
  id: string; path: string; kind: string; format?: string; fallback?: string;
};

const SLOTS = (slotsFile as { slots: MediaSlot[] }).slots;
const slotById = new Map(SLOTS.map((s) => [s.id, s]));

const texLoader = new TextureLoader();
const texCache = new Map<string, Promise<Texture | null>>();

export function publicUrl(relative: string): string {
  return new URL(relative, new URL('./', document.baseURI)).href;
}

export function slotPath(id: string): string | null {
  return slotById.get(id)?.path ?? null;
}

export async function tryTexture(id: string): Promise<Texture | null> {
  const rel = slotPath(id);
  if (!rel) return null;
  let p = texCache.get(id);
  if (!p) {
    const url = publicUrl(rel);
    p = new Promise((resolve) => {
      texLoader.load(url, (t) => {
        t.colorSpace = SRGBColorSpace;
        resolve(t);
      }, undefined, () => resolve(null));
    });
    texCache.set(id, p);
  }
  return p;
}

export function proceduralSkyTexture(top = '#3d7eb8', mid = '#9ec9e8', horizon = '#f2c9a0'): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 512;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, top);
  gr.addColorStop(0.42, mid);
  gr.addColorStop(0.7, '#d7ebf7');
  gr.addColorStop(0.88, '#f0d8bc');
  gr.addColorStop(1, horizon);
  g.fillStyle = gr;
  g.fillRect(0, 0, 8, 512);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.mapping = EquirectangularReflectionMapping;
  return t;
}

export function seamlessNoiseTexture(size = 256, base = '#3d7a52', accent = '#2f5e3a'): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1200; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 1 + Math.random() * 4;
    g.fillStyle = Math.random() > 0.5 ? accent : base;
    g.globalAlpha = 0.18;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(8, 8);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export async function loadSkyTexture(): Promise<Texture> {
  // Prefer the Fal coast equirect pack, then optional dawn drop-in, then procedural.
  const fromSlot = (await tryTexture('sky.equirect')) ?? (await tryTexture('env-sky-dawn'));
  if (fromSlot) {
    fromSlot.mapping = EquirectangularReflectionMapping;
    return fromSlot;
  }
  return proceduralSkyTexture();
}

/** Town stamp badges from Fal pack (Victoria / Nanaimo / Tofino). */
export async function loadTownBadge(townKey: 'victoria' | 'nanaimo' | 'tofino'): Promise<Texture | null> {
  return tryTexture(`badge.town.${townKey}`);
}

/** Apply equirect sky to the scene when Fal drop-ins land; otherwise procedural gradient. */
export async function applySky(scene: Scene): Promise<Texture> {
  const tex = await loadSkyTexture();
  scene.background = tex;
  return tex;
}

export type TerrainTextures = {
  grass: Texture | null;
  rock: Texture | null;
  sand: Texture | null;
};

export async function loadTerrainTextures(): Promise<TerrainTextures> {
  const [grass, rock, sand] = await Promise.all([
    tryTexture('texture.terrain.grass'),
    tryTexture('texture.terrain.rock'),
    tryTexture('texture.terrain.sand'),
  ]);
  for (const t of [grass, rock, sand]) {
    if (!t) continue;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(24, 40);
  }
  return {
    grass: grass ?? seamlessNoiseTexture(256, '#4f9a62', '#2f6e44'),
    rock: rock ?? seamlessNoiseTexture(256, '#6a6e72', '#4a4e52'),
    sand: sand ?? seamlessNoiseTexture(256, '#d8c49a', '#c4a878'),
  };
}

export function badgeCanvas(label: string, colour = '#2a6e62'): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = colour;
  g.beginPath(); g.arc(64, 64, 58, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#f4e4c8'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#f4e4c8';
  g.font = 'bold 14px system-ui,sans-serif';
  g.textAlign = 'center';
  g.fillText(label.slice(0, 12), 64, 68);
  return c;
}

export function tintHex(hex: string, toward = '#ffffff', k = 0.2): string {
  const a = new Color(hex); const b = new Color(toward);
  return `#${a.lerp(b, k).getHexString()}`;
}
