import { defineFunction } from '@homie-rocks/studio/functions';

/** When a sponsorship is paid, activate it on the Island (stars + Island picks). */
export default defineFunction<{ order: string; amount?: number; currency?: string; mode?: string; reference?: string | null; app?: string | null }>({
  name: 'sponsor-grant',
  event: 'order.paid',
  async handler(event, ctx) {
    const ref = typeof event.data.reference === 'string' ? event.data.reference : '';
    // reference form: "venue:<id>|tier:<featured|stamp|event|quest|billboard>"
    const m = /^venue:([^|]+)\|tier:(featured|stamp|event|quest|billboard)$/.exec(ref);
    if (!m) return;
    const venue = m[1], tier = m[2];
    const r = await ctx.fetchSelf('/api/custom/sponsor-grant', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ order: event.data.order, venue, tier, mode: event.data.mode === 'live' ? 'live' : 'test', eventId: event.id }),
    });
    if (!r.ok) throw new Error(`sponsor-grant ${r.status}`);
  },
});
