/** Optional media slots: try public paths, fall back to procedural / manifest SFX. */
import {
  CanvasTexture, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture,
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

export function proceduralSkyTexture(top = '#5a9fd4', mid = '#b8d4ec', horizon = '#f0c9a0'): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, top);
  gr.addColorStop(0.45, mid);
  gr.addColorStop(0.72, '#d4e8f5');
  gr.addColorStop(1, horizon);
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function seamlessNoiseTexture(size = 256, base = '#3d7a52', accent = '#2f5e3a'): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 800; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 1 + Math.random() * 3;
    g.fillStyle = Math.random() > 0.5 ? accent : base;
    g.globalAlpha = 0.15;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

export async function loadSkyTexture(): Promise<Texture> {
  return (await tryTexture('env-sky-dawn'))
    ?? (await tryTexture('sky.equirect'))
    ?? proceduralSkyTexture();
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