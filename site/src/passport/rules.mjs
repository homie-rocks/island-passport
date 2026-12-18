// Passport rules shared by the Worker (authoritative) and the phone (display).
// Points, kinds, badges and quests all derive from the stamp list, so the
// server recomputes them from its own records and never trusts a client total.

export const GEOFENCE_M = 150;      // how close a GPS check-in must be
export const MAX_ACCURACY_M = 120;  // a fix worse than this is refused
export const DAILY_CAP = 12;        // stamps per player per Island day
export const POINTS = { gps: 10, qr: 20, event: 15, quest: 50 };

// Venue category (first EnjoyHere category) -> game kind.
const KIND_OF = {
  'Hotel & Accommodation': 'stay',
  'Tours & Activities': 'adventure', 'Sports & Recreation': 'adventure', 'Hiking': 'adventure', 'Wildlife': 'nature',
  'Park & Nature': 'nature', 'Beach': 'nature',
  'Restaurant': 'eat', 'Cafe': 'eat',
  'Brewery & Winery': 'sip', 'Bar & Pub': 'sip',
  'Museum & Gallery': 'culture', 'Attraction': 'culture', 'Entertainment': 'culture', 'Live Music': 'culture', 'Event Venue': 'culture', 'Community': 'culture', 'Family-Friendly': 'culture',
  'Shopping': 'shop', 'Wellness & Spa': 'shop',
};
export const kindOf = c => KIND_OF[c] || 'culture';
export const KINDS = ['eat', 'sip', 'nature', 'adventure', 'culture', 'shop', 'stay'];

export const REGION_SHORT = { 'southern-vancouver-island': 'south', 'central-vancouver-island': 'central', 'northern-vancouver-island': 'north' };

export function distanceM(a, b) {
  const R = 6371e3, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The Island day (America/Vancouver) a time falls on, as YYYY-MM-DD.
export function islandDay(t = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}

// Quests. `test(stamps)` returns [have, need]. A stamp is
// {venueId, kind, town, region, method, event, at}.
const distinct = (xs, f) => new Set(xs.map(f).filter(Boolean)).size;
const inTowns = towns => s => towns.includes(s.town);
export const QUESTS = [
  { id: 'first-steps', need: 1, test: s => s.length, icon: 'compass' },
  { id: 'pacific-rim', need: 3, test: s => distinct(s.filter(inTowns(['Tofino', 'Ucluelet'])), x => x.venueId), icon: 'wave' },
  { id: 'cowichan-sips', need: 3, test: s => distinct(s.filter(x => x.kind === 'sip' && x.region === 'southern-vancouver-island'), x => x.venueId), icon: 'grape' },
  { id: 'old-town', need: 4, test: s => distinct(s.filter(inTowns(['Victoria'])), x => x.venueId), icon: 'lamp' },
  { id: 'harbour-city', need: 3, test: s => distinct(s.filter(inTowns(['Nanaimo'])), x => x.venueId), icon: 'anchor' },
  { id: 'wild-north', need: 2, test: s => distinct(s.filter(x => x.region === 'northern-vancouver-island'), x => x.venueId), icon: 'orca' },
  { id: 'island-hopper', need: 3, test: s => distinct(s, x => x.region), icon: 'ferry' },
  { id: 'five-towns', need: 5, test: s => distinct(s, x => x.town), icon: 'map' },
  { id: 'night-out', need: 2, test: s => s.filter(x => x.event).length, icon: 'star' },
  { id: 'all-kinds', need: 5, test: s => distinct(s, x => x.kind), icon: 'rainbow' },
];

export const BADGES = [
  { id: 'stamp-1', test: s => s.length >= 1 },
  { id: 'stamp-5', test: s => s.length >= 5 },
  { id: 'stamp-10', test: s => s.length >= 10 },
  { id: 'stamp-25', test: s => s.length >= 25 },
  { id: 'qr-1', test: s => s.some(x => x.method === 'qr') },
  { id: 'event-1', test: s => s.some(x => x.event) },
  ...KINDS.map(k => ({ id: 'kind-' + k, kind: k, test: s => distinct(s.filter(x => x.kind === k), x => x.venueId) >= 3 })),
];

export function progress(stamps) {
  const quests = QUESTS.map(q => { const have = Math.min(q.need, q.test(stamps)); return { id: q.id, icon: q.icon, have, need: q.need, done: have >= q.need }; });
  const badges = BADGES.filter(b => b.test(stamps)).map(b => b.id);
  const points = stamps.reduce((p, s) => p + (s.method === 'qr' ? POINTS.qr : POINTS.gps) + (s.event ? POINTS.event : 0), 0)
    + quests.filter(q => q.done).length * POINTS.quest;
  return { quests, badges, points };
}

// Postcard text: short, no links, no contact details, no obvious abuse.
const BLOCK = /\b(fuck|shit|cunt|bitch|nigg|fag|retard|whore|slut|kill yourself|kys)\w*/i;
export function postcardProblem(text) {
  const t = String(text || '').trim();
  if (t.length < 3) return 'short';
  if (t.length > 160) return 'long';
  if (/https?:|www\.|\.(com|ca|net|org|io)\b/i.test(t)) return 'link';
  if (/[\w.+-]+@[\w-]+\.\w|(\+?\d[\s-]?){9,}/.test(t)) return 'contact';
  if (BLOCK.test(t)) return 'words';
  return null;
}

export const NICK_RE = /^[\p{L}\p{N} ._-]{2,20}$/u;
