// The passport's own HTTP API under /api/custom/*: world, check-ins, passport,
// leaderboard, postcards (moderated), sponsors and the owner's moderation queue.
// Every number a player sees is recomputed here from the studio's own D1.
import { isOwner, requireSameOrigin } from '@homie-rocks/studio/worker';
import { GEOFENCE_M, MAX_ACCURACY_M, DAILY_CAP, kindOf, distanceM, islandDay, progress, postcardProblem, NICK_RE } from './rules.mjs';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pp_players (id TEXT PRIMARY KEY, nick TEXT, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pp_stamps (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, venue TEXT NOT NULL, day TEXT NOT NULL, method TEXT NOT NULL, event TEXT, at INTEGER NOT NULL, UNIQUE(player, venue, day))`,
  `CREATE INDEX IF NOT EXISTS pp_stamps_player ON pp_stamps(player)`,
  `CREATE INDEX IF NOT EXISTS pp_stamps_at ON pp_stamps(at)`,
  `CREATE TABLE IF NOT EXISTS pp_postcards (id TEXT PRIMARY KEY, player TEXT NOT NULL, venue TEXT NOT NULL, text TEXT NOT NULL, lang TEXT, status TEXT NOT NULL, at INTEGER NOT NULL, reviewed INTEGER)`,
  `CREATE INDEX IF NOT EXISTS pp_postcards_venue ON pp_postcards(venue, status)`,
  `CREATE TABLE IF NOT EXISTS pp_sponsors (id TEXT PRIMARY KEY, venue TEXT NOT NULL, tier TEXT NOT NULL, starts INTEGER NOT NULL, ends INTEGER NOT NULL, order_ref TEXT UNIQUE, status TEXT NOT NULL, mode TEXT NOT NULL)`,
];
let ready = null;
const init = env => (ready ??= env.DB.batch(SCHEMA.map(s => env.DB.prepare(s))).catch(e => { ready = null; throw e; }));

// The world: a snapshot shaped exactly like EnjoyHere's GET /api/public/world.
// Live EnjoyHere world feed, fetched server-side (no CORS needed). WORLD_URL overrides it ('off' disables); the bundled snapshot is the fallback.
let world = null, worldAt = 0;
async function loadWorld(env, origin) {
  if (world && Date.now() - worldAt < 15 * 60e3) return world;
  let w = null;
  const src = env.WORLD_URL || 'https://www.enjoyvancouverisland.com/api/public/world';
  if (src !== 'off') {
    try { const r = await fetch(src, { headers: { accept: 'application/json' }, cf: { cacheTtl: 900 }, signal: AbortSignal.timeout(6000) }); if (r.ok) { const j = await r.json(); if (Array.isArray(j?.venues) && j.venues.length > 100 && Array.isArray(j.events)) w = j; } } catch { /* fall back to the bundled snapshot */ }
  }
  if (!w) w = await (await env.ASSETS.fetch(new Request(origin + '/data/world.json'))).json();
  const byId = new Map(w.venues.map(v => [v.id, v]));
  const events = w.events || [];
  world = { raw: w, byId, events }; worldAt = Date.now();
  return world;
}

const json = (body, init = {}) => new Response(JSON.stringify(body), { ...init, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(init.headers || {}) } });
const bad = (error, status = 400, extra = {}) => json({ error, ...extra }, { status });

const COOKIE = 'pp_id';
function readCookie(req) { const m = (req.headers.get('cookie') || '').match(/(?:^|;\s*)pp_id=([A-Za-z0-9_-]{22,64})/); return m ? m[1] : null; }
function newId(n = 16) { const b = crypto.getRandomValues(new Uint8Array(n)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
const setCookie = (id, secure) => `${COOKIE}=${id}; Path=/api/custom; Max-Age=31536000; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;

async function player(req, env, create) {
  let id = readCookie(req), fresh = false;
  if (id) { const row = await env.DB.prepare('SELECT id, nick FROM pp_players WHERE id=?').bind(id).first(); if (row) return { id, nick: row.nick, fresh }; }
  if (!create) return null;
  id = newId(); fresh = true;
  await env.DB.prepare('INSERT INTO pp_players (id, nick, created) VALUES (?, NULL, ?)').bind(id, Date.now()).run();
  return { id, nick: null, fresh };
}

async function stampsOf(env, w, pid) {
  const { results } = await env.DB.prepare('SELECT venue, day, method, event, at FROM pp_stamps WHERE player=? ORDER BY at').bind(pid).all();
  return results.map(r => { const v = w.byId.get(r.venue); return { venueId: r.venue, name: v?.name ?? '', kind: kindOf(v?.category), town: v?.town ?? null, region: v?.region ?? null, method: r.method, event: r.event || null, day: r.day, at: r.at }; });
}

async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('venue:' + msg)));
  return btoa(String.fromCharCode(...s)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '').slice(0, 22);
}
const sameToken = (a, b) => { if (typeof a !== 'string' || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

// An event at this venue that is on now (or starts within 2 h / ended under 1 h ago).
function liveEventAt(w, venueId, now) {
  return w.events.find(e => e.venueId === venueId && Date.parse(e.start) - 2 * 36e5 <= now && (e.end ? Date.parse(e.end) : Date.parse(e.start) + 3 * 36e5) + 36e5 >= now) || null;
}

async function body(req, max = 2048) {
  const t = await req.text(); if (t.length > max) throw new Error('too big');
  try { return JSON.parse(t || '{}'); } catch { return {}; }
}

async function me(env, w, p) {
  const stamps = await stampsOf(env, w, p.id);
  const pr = progress(stamps);
  const today = islandDay();
  return { nick: p.nick, stamps, ...pr, today: stamps.filter(s => s.day === today).length, cap: DAILY_CAP };
}

function weekStart(now = Date.now()) {
  const today = islandDay(now), dow = new Date(today + 'T12:00:00Z').getUTCDay();
  return Date.parse(today + 'T08:00:00Z') - ((dow + 6) % 7) * 864e5; // Monday, Island time (PST)
}

export async function passportRoute(req, env, ctx) {
  const url = new URL(req.url), path = url.pathname;
  if (!path.startsWith('/api/custom/')) return null;
  const secure = url.protocol === 'https:';
  const route = path.slice('/api/custom/'.length);

  if (route === 'world' && req.method === 'GET') {
    const w = await loadWorld(env, url.origin);
    const etag = `"w${w.raw.generatedAt?.replace(/\D/g, '') || '0'}-${w.raw.venues.length}-${w.raw.events.length}"`;
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { etag } });
    return new Response(JSON.stringify(w.raw), { headers: { 'content-type': 'application/json; charset=utf-8', etag, 'cache-control': 'public, max-age=300' } });
  }

  if (!env.DB) return bad('unavailable', 503);
  await init(env);
  const w = await loadWorld(env, url.origin);

  if (route === 'sponsors' && req.method === 'GET') {
    const { results } = await env.DB.prepare("SELECT venue, tier, ends, mode FROM pp_sponsors WHERE status='active' AND starts<=?1 AND ends>?1").bind(Date.now()).all();
    return json({ sponsors: results.filter(r => w.byId.has(r.venue)) }, { headers: { 'cache-control': 'public, max-age=60' } });
  }

  if (route === 'me' && req.method === 'GET') {
    const p = await player(req, env, true);
    return json(await me(env, w, p), { headers: p.fresh ? { 'set-cookie': setCookie(p.id, secure) } : {} });
  }

  if (route === 'board' && req.method === 'GET') {
    const since = weekStart();
    const { results } = await env.DB.prepare(`SELECT s.player, p.nick, SUM(CASE s.method WHEN 'qr' THEN 20 ELSE 10 END + CASE WHEN s.event IS NULL THEN 0 ELSE 15 END) pts, COUNT(*) n
      FROM pp_stamps s JOIN pp_players p ON p.id=s.player WHERE s.at>=? GROUP BY s.player ORDER BY pts DESC, MIN(s.at) LIMIT 100`).bind(since).all();
    const mine = readCookie(req);
    // One row per display name (keeps the highest); always keep the caller's own row.
    const seen = new Set(); const rows = [];
    for (const r of results) {
      const key = (r.nick || '').toLowerCase() || r.player;
      const you = r.player === mine;
      if (!you && seen.has(key)) continue;
      seen.add(key);
      rows.push({ rank: 0, nick: r.nick || null, points: r.pts, stamps: r.n, you });
      if (rows.length >= 25) break;
    }
    rows.forEach((r, i) => { r.rank = i + 1; });
    return json({ since, rows });
  }

  if (route === 'postcards' && req.method === 'GET') {
    const venue = url.searchParams.get('venue');
    const q = venue
      ? env.DB.prepare("SELECT c.id, c.venue, c.text, c.lang, c.at, p.nick FROM pp_postcards c LEFT JOIN pp_players p ON p.id=c.player WHERE c.venue=? AND c.status='approved' ORDER BY c.at DESC LIMIT 20").bind(venue)
      : env.DB.prepare("SELECT c.id, c.venue, c.text, c.lang, c.at, p.nick FROM pp_postcards c LEFT JOIN pp_players p ON p.id=c.player WHERE c.status='approved' ORDER BY c.at DESC LIMIT 30");
    const { results } = await q.all();
    return json({ postcards: results.map(r => ({ ...r, venueName: w.byId.get(r.venue)?.name ?? null, town: w.byId.get(r.venue)?.town ?? null })) });
  }

  // ---- owner: moderation and QR posters ----
  if (route === 'mod') {
    if (!(await isOwner(req, env))) return bad('owner only', 401);
    if (req.method === 'GET') {
      const { results } = await env.DB.prepare("SELECT c.id, c.venue, c.text, c.lang, c.status, c.at, p.nick FROM pp_postcards c LEFT JOIN pp_players p ON p.id=c.player WHERE c.status='pending' ORDER BY c.at LIMIT 100").all();
      return json({ pending: results.map(r => ({ ...r, venueName: w.byId.get(r.venue)?.name ?? null })) });
    }
    if (req.method === 'POST') {
      const refused = requireSameOrigin(req); if (refused) return refused;
      const b = await body(req);
      if (typeof b.id !== 'string' || !['approved', 'rejected'].includes(b.status)) return bad('id and status');
      await env.DB.prepare("UPDATE pp_postcards SET status=?, reviewed=? WHERE id=? AND status='pending'").bind(b.status, Date.now(), b.id).run();
      return json({ ok: true });
    }
  }
  if (route === 'qr' && req.method === 'GET') {
    if (!(await isOwner(req, env))) return bad('owner only', 401);
    const v = w.byId.get(url.searchParams.get('venue') || '');
    if (!v || !env.QR_SECRET) return bad(!v ? 'unknown venue' : 'qr not configured', 404);
    return json({ venue: v.id, url: `${url.origin}/?v=${encodeURIComponent(v.id)}&q=${await hmac(env.QR_SECRET, v.id)}` });
  }


  if (route === 'sponsor-grant' && req.method === 'POST') {
    if (!(await isOwner(req, env))) return bad('owner only', 401);
    const refused = requireSameOrigin(req); if (refused) return refused;
    const b = await body(req);
    const venue = String(b.venue || ''), tier = String(b.tier || '');
    if (!w.byId.has(venue) || !['featured', 'stamp', 'event', 'quest', 'billboard'].includes(tier)) return bad('venue or tier');
    const days = { featured: 30, stamp: 30, event: 7, quest: 7, billboard: 7 }[tier];
    const now = Date.now(), id = String(b.eventId || b.order || newId()).slice(0, 40);
    await env.DB.prepare(`INSERT INTO pp_sponsors (id, venue, tier, starts, ends, order_ref, status, mode)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?) ON CONFLICT(order_ref) DO NOTHING`)
      .bind(id, venue, tier, now, now + days * 864e5, String(b.order || id), b.mode === 'live' ? 'live' : 'test').run();
    return json({ ok: true, venue, tier, ends: now + days * 864e5 });
  }

  // ---- player writes ----
  if (req.method !== 'POST') return null;
  const refused = requireSameOrigin(req); if (refused) return refused;
  const p = await player(req, env, false);
  if (!p) return bad('no passport', 401);
  let b; try { b = await body(req); } catch { return bad('too big', 413); }

  if (route === 'nick') {
    const nick = String(b.nick || '').trim();
    if (!NICK_RE.test(nick) || postcardProblem(nick + ' ok') === 'words') return bad('nick');
    await env.DB.prepare('UPDATE pp_players SET nick=? WHERE id=?').bind(nick, p.id).run();
    return json({ ok: true, nick });
  }

  if (route === 'checkin') {
    const v = w.byId.get(String(b.venueId || ''));
    if (!v) return bad('unknown venue', 404);
    const now = Date.now(), day = islandDay(now);
    let method;
    if (b.qr != null) {
      if (!env.QR_SECRET || !sameToken(b.qr, await hmac(env.QR_SECRET, v.id))) return bad('qr', 403);
      method = 'qr';
    } else {
      const lat = +b.lat, lng = +b.lng, acc = +b.accuracy;
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(acc)) return bad('location');
      if (acc > MAX_ACCURACY_M) return bad('accuracy', 422, { accuracy: Math.round(acc) });
      const d = distanceM({ lat, lng }, v);
      if (d > GEOFENCE_M + Math.min(acc, 50)) return bad('far', 422, { distance: Math.round(d) });
      method = 'gps';
    }
    const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM pp_stamps WHERE player=? AND day=?').bind(p.id, day).first();
    if (n >= DAILY_CAP) return bad('cap', 429, { cap: DAILY_CAP });
    const ev = liveEventAt(w, v.id, now);
    const before = progress(await stampsOf(env, w, p.id));
    const r = await env.DB.prepare('INSERT OR IGNORE INTO pp_stamps (player, venue, day, method, event, at) VALUES (?,?,?,?,?,?)').bind(p.id, v.id, day, method, ev?.id ?? null, now).run();
    if (!r.meta.changes) return bad('already', 409);
    const after = await me(env, w, p);
    const newQuests = after.quests.filter(q => q.done && !before.quests.find(o => o.id === q.id)?.done).map(q => q.id);
    const newBadges = after.badges.filter(x => !before.badges.includes(x));
    return json({ ok: true, stamp: after.stamps.at(-1), gained: after.points - before.points, newQuests, newBadges, me: after });
  }

  if (route === 'postcards') {
    const v = w.byId.get(String(b.venueId || ''));
    if (!v) return bad('unknown venue', 404);
    const has = await env.DB.prepare('SELECT 1 FROM pp_stamps WHERE player=? AND venue=? LIMIT 1').bind(p.id, v.id).first();
    if (!has) return bad('stamp first', 403);
    const problem = postcardProblem(b.text);
    if (problem) return bad('postcard', 422, { problem });
    const { n } = await env.DB.prepare('SELECT COUNT(*) n FROM pp_postcards WHERE player=? AND at>?').bind(p.id, Date.now() - 864e5).first();
    if (n >= 5) return bad('cap', 429);
    const id = newId(12);
    await env.DB.prepare("INSERT INTO pp_postcards (id, player, venue, text, lang, status, at) VALUES (?,?,?,?,?,'pending',?)").bind(id, p.id, v.id, String(b.text).trim(), b.lang === 'fr' ? 'fr' : 'en', Date.now()).run();
    return json({ ok: true, id, status: 'pending' });
  }
  return null;
}
