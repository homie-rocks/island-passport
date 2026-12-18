/** Game audio: media slot paths with procedural / manifest fallbacks. */
import { publicUrl, slotPath } from './media.ts';

type Bus = 'sfx' | 'music' | 'voice';

export type GameAudio = {
  play(id: string, opts?: { volume?: number; pitch?: number }): void;
  loop(id: string, opts?: { volume?: number }): void;
  stopLoops(): void;
  voice(id: string, lang: 'en' | 'fr'): void;
};

export function createGameAudio(): GameAudio {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  const ctx = AC ? new AC({ latencyHint: 'interactive' }) : null;
  const buffers = new Map<string, AudioBuffer | null>();
  const loops: AudioBufferSourceNode[] = [];
  const failed = new Set<string>();
  const manifestSfx: Record<string, string[][]> = {
    coin: [['core/coin-1.ogg'], ['core/coin-2.ogg']],
    powerup: [['core/powerup-1.ogg']],
    land: [['core/land-1.ogg']],
    thud: [['core/thud-1.ogg']],
  };

  const unlock = (): void => {
    if (!ctx) return;
    void ctx.resume();
    try {
      const b = ctx.createBuffer(1, 1, 22050);
      const s = ctx.createBufferSource();
      s.buffer = b; s.connect(ctx.destination); s.start(0);
    } catch { /* */ }
  };
  for (const ev of ['pointerdown', 'keydown', 'click']) {
    window.addEventListener(ev, unlock, { capture: true, passive: true });
  }

  async function decode(url: string): Promise<AudioBuffer | null> {
    if (!ctx) return null;
    if (failed.has(url)) return null;
    if (buffers.has(url)) return buffers.get(url) ?? null;
    try {
      const r = await fetch(url);
      if (!r.ok) { failed.add(url); buffers.set(url, null); return null; }
      const ab = await r.arrayBuffer();
      const buf = await ctx.decodeAudioData(ab.slice(0));
      buffers.set(url, buf);
      return buf;
    } catch {
      failed.add(url);
      buffers.set(url, null);
      return null;
    }
  }

  async function resolveBuffer(id: string): Promise<AudioBuffer | null> {
    if (failed.has(`id:${id}`)) return null;
    const rel = slotPath(id);
    if (rel) {
      const b = await decode(publicUrl(rel));
      if (b) return b;
    }
    const fb = slotByFallback(id);
    if (fb === 'manifest-coin') return pickManifest('coin');
    if (fb === 'manifest-powerup') return pickManifest('powerup');
    if (fb === 'procedural-thud') return synthThud();
    if (fb === 'procedural-horn') return synthHorn();
    if (fb === 'none' || !fb) failed.add(`id:${id}`);
    return null;
  }

  function slotByFallback(id: string): string | null {
    try {
      // lazy: ids map to fallbacks in media-slots.json — coin/thud use built-ins
      if (id === 'audio.sfx.discovery') return 'manifest-coin';
      if (id === 'audio.sfx.fanfare') return 'manifest-powerup';
      if (id === 'audio.sfx.stamp') return 'procedural-thud';
      if (id === 'audio.sfx.ferry') return 'procedural-horn';
    } catch { /* */ }
    return null;
  }

  async function pickManifest(name: string): Promise<AudioBuffer | null> {
    const variants = manifestSfx[name];
    if (!variants?.length) return null;
    const pick = variants[Math.floor(Math.random() * variants.length)]![0]!;
    return decode(publicUrl(`sfx/${pick}`));
  }

  function synthThud(): AudioBuffer | null {
    if (!ctx) return null;
    const sr = ctx.sampleRate, n = Math.floor(sr * 0.12);
    const b = ctx.createBuffer(1, n, sr);
    const d = b.getChannelData(0)!;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 40) * 0.35 + Math.sin(2 * Math.PI * 80 * t) * Math.exp(-t * 25) * 0.2;
    }
    buffers.set('__thud', b);
    return b;
  }

  function synthHorn(): AudioBuffer | null {
    if (!ctx) return null;
    const sr = ctx.sampleRate, n = Math.floor(sr * 1.2);
    const b = ctx.createBuffer(1, n, sr);
    const d = b.getChannelData(0)!;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const env = Math.min(1, t * 4) * Math.exp(-t * 1.2);
      d[i] = Math.sin(2 * Math.PI * (220 + t * 40) * t) * env * 0.25;
    }
    buffers.set('__horn', b);
    return b;
  }

  function playBuf(buf: AudioBuffer | null, bus: Bus, opts: { volume?: number; pitch?: number; loop?: boolean } = {}): void {
    if (!ctx || !buf) return;
    const g = ctx.createGain();
    g.gain.value = opts.volume ?? 1;
    g.connect(ctx.destination);
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = opts.pitch ?? 1;
    s.loop = Boolean(opts.loop);
    s.connect(g);
    s.start();
    if (s.loop) loops.push(s);
  }

  return {
    play(id, opts) {
      void resolveBuffer(id).then((b) => playBuf(b, 'sfx', { volume: opts?.volume ?? 0.85, pitch: opts?.pitch ?? 1 }));
    },
    loop(id, opts) {
      void resolveBuffer(id).then((b) => playBuf(b, 'music', { volume: opts?.volume ?? 0.35, loop: true }));
    },
    stopLoops() {
      for (const s of loops) try { s.stop(); } catch { /* */ }
      loops.length = 0;
    },
    voice(id, lang) {
      const suff = lang === 'fr' ? '.fr' : '.en';
      const key = id.includes('welcome') ? `voice.guide.welcome.${lang}` : `voice.guide.stamp.${lang}`;
      void resolveBuffer(key).then((b) => playBuf(b, 'voice', { volume: 0.9 }));
      void suff; // path encodes lang in slot id
    },
  };
}