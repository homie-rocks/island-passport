// node_modules/@homie-rocks/studio/functions/functions.ts
function defineFunction(definition) {
  return definition;
}

// functions/sponsor-grant.ts
var sponsor_grant_default = defineFunction({
  name: "sponsor-grant",
  event: "order.paid",
  async handler(event, ctx) {
    const ref = typeof event.data.reference === "string" ? event.data.reference : "";
    const m = /^venue:([^|]+)\|tier:(featured|stamp|event|quest|billboard)$/.exec(ref);
    if (!m) return;
    const venue = m[1], tier = m[2];
    const r = await ctx.fetchSelf("/api/custom/sponsor-grant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ order: event.data.order, venue, tier, mode: event.data.mode === "live" ? "live" : "test", eventId: event.id })
    });
    if (!r.ok) throw new Error(`sponsor-grant ${r.status}`);
  }
});

// <stdin>
var stdin_default = [sponsor_grant_default];
export {
  stdin_default as default
};
