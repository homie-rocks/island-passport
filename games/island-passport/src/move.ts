// Shared movement: walk, drive, bike, boat, surf, and seaplane — same step on server + prediction.
import { defineMove, type Vec3 } from '@homie-rocks/studio/rules';
import type { MoveBody, MoveContext } from '@homie-rocks/studio/rules/types';

/** 0 walk · 1 car · 2 bike · 3 boat · 4 surf · 5 plane */
export const MODE_WALK = 0;
export const MODE_CAR = 1;
export const MODE_BIKE = 2;
export const MODE_BOAT = 3;
export const MODE_SURF = 4;
export const MODE_PLANE = 5;

const SPEEDS = [5.8, 14, 9.5, 11, 8.5, 22];
const ACCELS = [12, 8, 10, 6, 7, 5];
const FLY_Z = 9;

function slide<M>(body: MoveBody<M>, delta: Vec3, ctx: MoveContext<unknown, M>) {
  const before = body.pos;
  const hit = ctx.world.sweep(body, delta);
  if (!hit) return;
  const M = ctx.math;
  const remaining = M.sub(delta, M.sub(body.pos, before));
  const into = M.dot(remaining, hit.normal);
  if (into < 0) ctx.world.sweep(body, M.sub(remaining, M.scale(hit.normal, into)));
}

export const move = defineMove({
  explorer(body, input, ctx) {
    const M = ctx.math;
    const m = body.motion as {
      jumpAt: number; speed: number; accel: number; mode: number; flyZ: number;
    };
    const T = ctx.tune as { jumpHeight: number; jumpRise: number; fallFaster: number };
    const dt = ctx.dt;
    const mode = Math.max(0, Math.min(5, m.mode | 0));
    m.speed = SPEEDS[mode]!;
    m.accel = ACCELS[mode]!;

    body.grounded = Boolean(ctx.world.support(body));
    const g0 = 2 * T.jumpHeight / (T.jumpRise * T.jumpRise);
    let vz = body.vel.z;
    let dz = 0;

    if (mode === MODE_PLANE) {
      // Seaplane / glide: hold a cruise height, gentle climb/dive with jump.
      const target = input.jump ? FLY_Z + 4 : FLY_Z;
      m.flyZ = m.flyZ || FLY_Z;
      m.flyZ += (target - m.flyZ) * Math.min(1, dt * 1.4);
      dz = m.flyZ - body.pos.z;
      vz = 0;
    } else if (mode === MODE_BOAT || mode === MODE_SURF) {
      // Stay on the water plane (z≈0.15); no land jump.
      dz = 0.15 - body.pos.z;
      vz = 0;
      body.grounded = true;
    } else {
      if (input.jump && body.grounded) {
        vz = g0 * T.jumpRise;
        m.jumpAt = ctx.tick;
      }
      if (vz > 0 || !body.grounded) {
        const gravity = g0 * (vz < 0 ? T.fallFaster : 1);
        dz = vz * dt - gravity * dt * dt / 2;
        vz -= gravity * dt;
        if (Math.abs(vz) < 0.001) vz = 0;
      }
    }

    const want = M.scale(M.clampLen({ x: input.ax / 127, y: input.ay / 127, z: 0 }, 1), m.speed);
    const keep = M.pow(1 - m.accel / 60, dt * 60);
    const velocity = M.add(want, M.scale(M.sub({ x: body.vel.x, y: body.vel.y, z: 0 }, want), keep));
    if (M.len(velocity) > 0.5) body.heading = M.norm(velocity);
    const delta = { x: velocity.x * dt, y: velocity.y * dt, z: dz };
    if (mode === MODE_PLANE || mode === MODE_BOAT || mode === MODE_SURF) {
      // Soft travel: still sweep XY so island rocks stop cars/boats, but allow water.
      const before = { ...body.pos };
      ctx.world.sweep(body, { x: delta.x, y: delta.y, z: 0 });
      body.pos = { x: body.pos.x, y: body.pos.y, z: before.z + dz };
    } else {
      slide(body, delta, ctx);
      // Wade: never sink under the water plane when leaving height tiles (open ocean).
      if (body.pos.z < 0.15) {
        body.pos = { x: body.pos.x, y: body.pos.y, z: 0.15 };
        vz = 0;
        body.grounded = true;
      }
    }
    body.vel = {
      x: delta.x / dt,
      y: delta.y / dt,
      z: mode === MODE_PLANE || mode === MODE_BOAT || mode === MODE_SURF ? 0 : (body.grounded ? 0 : vz),
    };
  },
});
