// Written by `homie-studio build` from this studio's games. Do not edit: the next build writes it again.
// The rules of games/island-passport, checked and guarded (build 66dae560219be6a7e837cd0addc0c46f).
// games/island-passport/src/rules.ts
import * as __homie2 from "@homie-rocks/studio/rules/guard";
import { defineRules, f } from "@homie-rocks/studio/rules";

// games/island-passport/src/move.ts
import * as __homie from "@homie-rocks/studio/rules/guard";
import { defineMove } from "@homie-rocks/studio/rules";
var MODE_WALK = 0;
var MODE_CAR = 1;
var MODE_BIKE = 2;
var MODE_BOAT = 3;
var MODE_SURF = 4;
var MODE_PLANE = 5;
var SPEEDS = __homie.deepFreeze([5.8, 14, 9.5, 11, 8.5, 22]);
var ACCELS = __homie.deepFreeze([12, 8, 10, 6, 7, 5]);
var FLY_Z = 9;
function slide(body, delta, ctx) {
  __homie.t("games/island-passport/src/move.ts", 17);
  const before = body.pos;
  const hit = __homie.c(ctx.world, "sweep", [body, delta], __homie.l("games/island-passport/src/move.ts", 19));
  if (!hit) return;
  const M = ctx.math;
  const remaining = __homie.c(M, "sub", [delta, __homie.c(M, "sub", [body.pos, before], __homie.l("games/island-passport/src/move.ts", 22))], __homie.l("games/island-passport/src/move.ts", 22));
  const into = __homie.c(M, "dot", [remaining, hit.normal], __homie.l("games/island-passport/src/move.ts", 23));
  if (__homie.p(into, __homie.l("games/island-passport/src/move.ts", 24)) < 0) __homie.c(ctx.world, "sweep", [body, __homie.c(M, "sub", [remaining, __homie.c(M, "scale", [hit.normal, into], __homie.l("games/island-passport/src/move.ts", 24))], __homie.l("games/island-passport/src/move.ts", 24))], __homie.l("games/island-passport/src/move.ts", 24));
}
var move = defineMove({
  explorer(body, input, ctx) {
    __homie.t("games/island-passport/src/move.ts", 28);
    const M = ctx.math;
    const m = body.motion;
    const T = ctx.tune;
    const dt = ctx.dt;
    const mode = Math.max(0, Math.min(5, __homie.p(m.mode, __homie.l("games/island-passport/src/move.ts", 35)) | 0));
    __homie.w(m, __homie.l("games/island-passport/src/move.ts", 36)).speed = __homie.g(SPEEDS, mode, __homie.l("games/island-passport/src/move.ts", 36));
    __homie.w(m, __homie.l("games/island-passport/src/move.ts", 37)).accel = __homie.g(ACCELS, mode, __homie.l("games/island-passport/src/move.ts", 37));
    __homie.w(body, __homie.l("games/island-passport/src/move.ts", 39)).grounded = Boolean(__homie.c(ctx.world, "support", [body], __homie.l("games/island-passport/src/move.ts", 39)));
    const g0 = 2 * __homie.p(T.jumpHeight, __homie.l("games/island-passport/src/move.ts", 40)) / (__homie.p(T.jumpRise, __homie.l("games/island-passport/src/move.ts", 40)) * __homie.p(T.jumpRise, __homie.l("games/island-passport/src/move.ts", 40)));
    let vz = body.vel.z;
    let dz = 0;
    if (mode === MODE_PLANE) {
      const target = input.jump ? FLY_Z + 4 : FLY_Z;
      __homie.w(m, __homie.l("games/island-passport/src/move.ts", 47)).flyZ = m.flyZ || FLY_Z;
      __homie.w(m, __homie.l("games/island-passport/src/move.ts", 48)).flyZ = __homie.p(m.flyZ, __homie.l("games/island-passport/src/move.ts", 48)) + (target - __homie.p(m.flyZ, __homie.l("games/island-passport/src/move.ts", 48))) * Math.min(1, __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 48)) * 1.4);
      dz = __homie.p(m.flyZ, __homie.l("games/island-passport/src/move.ts", 49)) - __homie.p(body.pos.z, __homie.l("games/island-passport/src/move.ts", 49));
      vz = 0;
    } else if (mode === MODE_BOAT || mode === MODE_SURF) {
      dz = 0.15 - __homie.p(body.pos.z, __homie.l("games/island-passport/src/move.ts", 53));
      vz = 0;
      __homie.w(body, __homie.l("games/island-passport/src/move.ts", 55)).grounded = true;
    } else {
      if (input.jump && body.grounded) {
        vz = g0 * __homie.p(T.jumpRise, __homie.l("games/island-passport/src/move.ts", 58));
        __homie.w(m, __homie.l("games/island-passport/src/move.ts", 59)).jumpAt = ctx.tick;
      }
      if (__homie.p(vz, __homie.l("games/island-passport/src/move.ts", 61)) > 0 || !body.grounded) {
        const gravity = g0 * __homie.p(__homie.p(vz, __homie.l("games/island-passport/src/move.ts", 62)) < 0 ? T.fallFaster : 1, __homie.l("games/island-passport/src/move.ts", 62));
        dz = __homie.p(vz, __homie.l("games/island-passport/src/move.ts", 63)) * __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 63)) - gravity * __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 63)) * __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 63)) / 2;
        vz = __homie.p(vz, __homie.l("games/island-passport/src/move.ts", 64)) - gravity * __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 64));
        if (Math.abs(__homie.p(vz, __homie.l("games/island-passport/src/move.ts", 65))) < 1e-3) vz = 0;
      }
    }
    const want = __homie.c(M, "scale", [__homie.c(M, "clampLen", [{
      x: __homie.p(input.ax, __homie.l("games/island-passport/src/move.ts", 69)) / 127,
      y: __homie.p(input.ay, __homie.l("games/island-passport/src/move.ts", 69)) / 127,
      z: 0
    }, 1], __homie.l("games/island-passport/src/move.ts", 69)), m.speed], __homie.l("games/island-passport/src/move.ts", 69));
    const keep = __homie.c(M, "pow", [1 - __homie.p(m.accel, __homie.l("games/island-passport/src/move.ts", 70)) / 60, __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 70)) * 60], __homie.l("games/island-passport/src/move.ts", 70));
    const velocity = __homie.c(M, "add", [want, __homie.c(M, "scale", [__homie.c(M, "sub", [{
      x: body.vel.x,
      y: body.vel.y,
      z: 0
    }, want], __homie.l("games/island-passport/src/move.ts", 71)), keep], __homie.l("games/island-passport/src/move.ts", 71))], __homie.l("games/island-passport/src/move.ts", 71));
    if (__homie.p(__homie.c(M, "len", [velocity], __homie.l("games/island-passport/src/move.ts", 72)), __homie.l("games/island-passport/src/move.ts", 72)) > 0.5) __homie.w(body, __homie.l("games/island-passport/src/move.ts", 72)).heading = __homie.c(M, "norm", [velocity], __homie.l("games/island-passport/src/move.ts", 72));
    const delta = {
      x: __homie.p(velocity.x, __homie.l("games/island-passport/src/move.ts", 73)) * __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 73)),
      y: __homie.p(velocity.y, __homie.l("games/island-passport/src/move.ts", 73)) * __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 73)),
      z: dz
    };
    if (mode === MODE_PLANE || mode === MODE_BOAT || mode === MODE_SURF) {
      const before = {
        ...__homie.sp(body.pos, __homie.l("games/island-passport/src/move.ts", 76))
      };
      __homie.c(ctx.world, "sweep", [body, {
        x: delta.x,
        y: delta.y,
        z: 0
      }], __homie.l("games/island-passport/src/move.ts", 77));
      __homie.w(body, __homie.l("games/island-passport/src/move.ts", 78)).pos = {
        x: body.pos.x,
        y: body.pos.y,
        z: __homie.p(before.z, __homie.l("games/island-passport/src/move.ts", 78)) + dz
      };
    } else {
      slide(body, delta, ctx);
      if (__homie.p(body.pos.z, __homie.l("games/island-passport/src/move.ts", 82)) < 0.15) {
        __homie.w(body, __homie.l("games/island-passport/src/move.ts", 83)).pos = {
          x: body.pos.x,
          y: body.pos.y,
          z: 0.15
        };
        vz = 0;
        __homie.w(body, __homie.l("games/island-passport/src/move.ts", 85)).grounded = true;
      }
    }
    __homie.w(body, __homie.l("games/island-passport/src/move.ts", 88)).vel = {
      x: __homie.p(delta.x, __homie.l("games/island-passport/src/move.ts", 89)) / __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 89)),
      y: __homie.p(delta.y, __homie.l("games/island-passport/src/move.ts", 90)) / __homie.p(dt, __homie.l("games/island-passport/src/move.ts", 90)),
      z: mode === MODE_PLANE || mode === MODE_BOAT || mode === MODE_SURF ? 0 : body.grounded ? 0 : vz
    };
  }
});

// games/island-passport/src/rules.ts
var TOWNS = __homie2.deepFreeze(["Victoria", "Nanaimo", "Tofino", "Campbell River", "Courtenay", "Comox", "Port Alberni", "Parksville", "Duncan", "Ucluelet"]);
var MODE_COUNT = 6;
function flatDist(world, a, b) {
  __homie2.t("games/island-passport/src/rules.ts", 13);
  return __homie2.c(world.math, "len", [{
    x: __homie2.p(a.x, __homie2.l("games/island-passport/src/rules.ts", 14)) - __homie2.p(b.x, __homie2.l("games/island-passport/src/rules.ts", 14)),
    y: __homie2.p(a.y, __homie2.l("games/island-passport/src/rules.ts", 14)) - __homie2.p(b.y, __homie2.l("games/island-passport/src/rules.ts", 14)),
    z: 0
  }], __homie2.l("games/island-passport/src/rules.ts", 14));
}
function sparkPoint(world) {
  __homie2.t("games/island-passport/src/rules.ts", 17);
  const towns = __homie2.c(__homie2.rd(world, "map", __homie2.l("games/island-passport/src/rules.ts", 18)), "spots", ["towns"], __homie2.l("games/island-passport/src/rules.ts", 18));
  if (towns.length) {
    const t3 = __homie2.g(towns, Math.floor(__homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 20)), __homie2.l("games/island-passport/src/rules.ts", 20)) * __homie2.p(towns.length, __homie2.l("games/island-passport/src/rules.ts", 20))), __homie2.l("games/island-passport/src/rules.ts", 20));
    const a = __homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 21)), __homie2.l("games/island-passport/src/rules.ts", 21)) * __homie2.p(world.math.PI, __homie2.l("games/island-passport/src/rules.ts", 21)) * 2;
    const d = 2 + __homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 22)), __homie2.l("games/island-passport/src/rules.ts", 22)) * 5;
    return {
      x: __homie2.p(t3.x, __homie2.l("games/island-passport/src/rules.ts", 23)) + __homie2.p(__homie2.c(world.math, "cos", [a], __homie2.l("games/island-passport/src/rules.ts", 23)), __homie2.l("games/island-passport/src/rules.ts", 23)) * d,
      y: __homie2.p(t3.y, __homie2.l("games/island-passport/src/rules.ts", 23)) + __homie2.p(__homie2.c(world.math, "sin", [a], __homie2.l("games/island-passport/src/rules.ts", 23)), __homie2.l("games/island-passport/src/rules.ts", 23)) * d,
      z: 0
    };
  }
  return {
    x: 20 + __homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 25)), __homie2.l("games/island-passport/src/rules.ts", 25)) * 80,
    y: 30 + __homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 25)), __homie2.l("games/island-passport/src/rules.ts", 25)) * 140,
    z: 0
  };
}
var rules_default = defineRules({
  contract: 2,
  space: {
    dims: 3
  },
  move,
  shapes: {
    events: {
      discover: {
        by: f.ref(),
        town: f.u8()
      },
      visit: {
        town: f.u8()
      },
      mode: {
        value: f.u8()
      },
      greet: {
        by: f.ref(),
        role: f.u8()
      },
      whale: {},
      hop: {}
    },
    effects: {
      jump: {},
      sparkle: {
        town: f.u8()
      },
      board: {
        mode: f.u8()
      },
      splash: {},
      hello: {
        by: f.ref(),
        role: f.u8()
      },
      breach: {}
    }
  },
  shared: {
    visits: f.u32(),
    sparkSeq: f.u32(),
    townPulse: f.u8(),
    liveGlow: f.u8()
  },
  entities: {
    explorer: {
      player: {
        away: "think",
        leave: "bot"
      },
      fields: {
        stamps: f.u16({
          score: true
        }),
        discoveries: f.u16(),
        target: f.vec3(),
        noticed: f.tick(),
        wanderTown: f.u8(),
        interactReady: f.tick(),
        modeReady: f.tick(),
        nearHost: f.ref()
      },
      motion: {
        jumpAt: f.tick(),
        speed: f.fix({
          init: 5.8
        }),
        accel: f.fix({
          init: 12
        }),
        mode: f.u8({
          init: MODE_WALK
        }),
        flyZ: f.fix({
          init: 9
        })
      },
      input: {
        ax: f.i8(),
        ay: f.i8(),
        jump: f.press(),
        interact: f.press(),
        mode: f.press()
      },
      body: {
        shape: "capsule",
        radius: 0.44,
        height: 1.7,
        maxSpeed: 22
      },
      tick(world, self) {
        __homie2.t("games/island-passport/src/rules.ts", 83);
        if (__homie2.eq(self.motion.jumpAt, world.tick)) __homie2.c(world, "emit", ["jump", self.id, {}], __homie2.l("games/island-passport/src/rules.ts", 84));
        if (self.input.mode && __homie2.p(world.tick, __homie2.l("games/island-passport/src/rules.ts", 86)) >= __homie2.p(self.modeReady, __homie2.l("games/island-passport/src/rules.ts", 86))) {
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 87)).modeReady = __homie2.add(world.tick, __homie2.c(world, "ticks", [0.45], __homie2.l("games/island-passport/src/rules.ts", 87)), __homie2.l("games/island-passport/src/rules.ts", 87));
          __homie2.w(self.motion, __homie2.l("games/island-passport/src/rules.ts", 88)).mode = __homie2.p(__homie2.p(self.motion.mode, __homie2.l("games/island-passport/src/rules.ts", 88)) + 1, __homie2.l("games/island-passport/src/rules.ts", 88)) % MODE_COUNT;
          __homie2.c(world, "emit", ["board", self.id, {
            mode: self.motion.mode
          }], __homie2.l("games/island-passport/src/rules.ts", 89));
          __homie2.c(world, "send", [self.id, "mode", {
            value: self.motion.mode
          }], __homie2.l("games/island-passport/src/rules.ts", 90));
        }
        const towns = __homie2.c(__homie2.rd(world, "map", __homie2.l("games/island-passport/src/rules.ts", 93)), "spots", ["towns"], __homie2.l("games/island-passport/src/rules.ts", 93));
        __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 94)).nearHost = "";
        for (const host of __homie2.c(world, "near", [self.pos, 6, "host"], __homie2.l("games/island-passport/src/rules.ts", 95))) {
          __homie2.t("games/island-passport/src/rules.ts", 95);
          if (__homie2.p(flatDist(world, self.pos, host.pos), __homie2.l("games/island-passport/src/rules.ts", 96)) < 3.2) {
            __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 97)).nearHost = host.id;
            break;
          }
        }
        for (let ti = 0; ti < __homie2.p(towns.length, __homie2.l("games/island-passport/src/rules.ts", 102)); ti++) {
          __homie2.t("games/island-passport/src/rules.ts", 102);
          if (__homie2.p(flatDist(world, self.pos, __homie2.g(towns, ti, __homie2.l("games/island-passport/src/rules.ts", 103))), __homie2.l("games/island-passport/src/rules.ts", 103)) < 5.5) {
            if (self.input.interact && __homie2.p(world.tick, __homie2.l("games/island-passport/src/rules.ts", 104)) >= __homie2.p(self.interactReady, __homie2.l("games/island-passport/src/rules.ts", 104))) {
              __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 105)).interactReady = __homie2.add(world.tick, __homie2.c(world, "ticks", [1.5], __homie2.l("games/island-passport/src/rules.ts", 105)), __homie2.l("games/island-passport/src/rules.ts", 105));
              if (self.nearHost) {
                __homie2.c(world, "send", [self.nearHost, "greet", {
                  by: self.id,
                  role: 0
                }], __homie2.l("games/island-passport/src/rules.ts", 107));
              } else {
                __homie2.c(world, "emit", ["sparkle", self.pos, {
                  town: ti
                }], __homie2.l("games/island-passport/src/rules.ts", 109));
                __homie2.c(world, "send", [self.id, "discover", {
                  by: self.id,
                  town: ti
                }], __homie2.l("games/island-passport/src/rules.ts", 110));
              }
            }
          }
        }
        for (const spark of __homie2.c(world, "near", [self.pos, 2.2, "spark"], __homie2.l("games/island-passport/src/rules.ts", 116))) {
          __homie2.t("games/island-passport/src/rules.ts", 116);
          if (__homie2.p(flatDist(world, self.pos, spark.pos), __homie2.l("games/island-passport/src/rules.ts", 117)) < 0.85) {
            __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 118)).discoveries = __homie2.p(self.discoveries, __homie2.l("games/island-passport/src/rules.ts", 118)) + 1;
            __homie2.c(world, "send", [self.id, "discover", {
              by: self.id,
              town: Number(__homie2.p(spark.town, __homie2.l("games/island-passport/src/rules.ts", 119)))
            }], __homie2.l("games/island-passport/src/rules.ts", 119));
            __homie2.c(world, "send", [spark.id, "hop", {}], __homie2.l("games/island-passport/src/rules.ts", 120));
          }
        }
      },
      think(world, self) {
        __homie2.t("games/island-passport/src/rules.ts", 124);
        const M = world.math;
        const towns = __homie2.c(__homie2.rd(world, "map", __homie2.l("games/island-passport/src/rules.ts", 126)), "spots", ["towns"], __homie2.l("games/island-passport/src/rules.ts", 126));
        if (!towns.length) return {
          ax: 0,
          ay: 0
        };
        if (self.noticed === 0 || __homie2.p(world.tick, __homie2.l("games/island-passport/src/rules.ts", 128)) - __homie2.p(self.noticed, __homie2.l("games/island-passport/src/rules.ts", 128)) > __homie2.p(__homie2.c(world, "ticks", [5 + __homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 128)), __homie2.l("games/island-passport/src/rules.ts", 128)) * 8], __homie2.l("games/island-passport/src/rules.ts", 128)), __homie2.l("games/island-passport/src/rules.ts", 128))) {
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 129)).wanderTown = Math.floor(__homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 129)), __homie2.l("games/island-passport/src/rules.ts", 129)) * __homie2.p(towns.length, __homie2.l("games/island-passport/src/rules.ts", 129))) % __homie2.p(towns.length, __homie2.l("games/island-passport/src/rules.ts", 129));
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 130)).target = __homie2.g(towns, self.wanderTown, __homie2.l("games/island-passport/src/rules.ts", 130));
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 131)).noticed = world.tick;
          const roll = __homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 132));
          __homie2.w(self.motion, __homie2.l("games/island-passport/src/rules.ts", 133)).mode = __homie2.p(roll, __homie2.l("games/island-passport/src/rules.ts", 133)) > 0.72 ? MODE_CAR : __homie2.p(roll, __homie2.l("games/island-passport/src/rules.ts", 133)) > 0.45 ? MODE_BIKE : MODE_WALK;
        }
        const v = __homie2.c(M, "sub", [self.target, {
          x: self.pos.x,
          y: self.pos.y,
          z: 0
        }], __homie2.l("games/island-passport/src/rules.ts", 135));
        const d = __homie2.c(M, "len", [v], __homie2.l("games/island-passport/src/rules.ts", 136));
        if (__homie2.p(d, __homie2.l("games/island-passport/src/rules.ts", 137)) < 1.2) return {
          ax: 0,
          ay: 0,
          interact: __homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 137)), __homie2.l("games/island-passport/src/rules.ts", 137)) < 0.012
        };
        const n = __homie2.c(M, "norm", [v], __homie2.l("games/island-passport/src/rules.ts", 138));
        return {
          ax: Math.round(__homie2.p(n.x, __homie2.l("games/island-passport/src/rules.ts", 139)) * 127),
          ay: Math.round(__homie2.p(n.y, __homie2.l("games/island-passport/src/rules.ts", 139)) * 127)
        };
      },
      on: {
        discover(world, self, e) {
          __homie2.t("games/island-passport/src/rules.ts", 142);
          if (!__homie2.eq(e.by, self.id)) return;
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 144)).stamps = __homie2.p(self.stamps, __homie2.l("games/island-passport/src/rules.ts", 144)) + 1;
        },
        mode(world, self, e) {
          __homie2.t("games/island-passport/src/rules.ts", 146);
          __homie2.w(self.motion, __homie2.l("games/island-passport/src/rules.ts", 147)).mode = e.value;
        },
        takeover(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 149);
          __homie2.w(self.motion, __homie2.l("games/island-passport/src/rules.ts", 150)).mode = MODE_WALK;
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 151)).vel = {
            x: 0,
            y: 0,
            z: 0
          };
        },
        arrive(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 153);
          const spots = __homie2.c(__homie2.rd(world, "map", __homie2.l("games/island-passport/src/rules.ts", 154)), "spots", ["start"], __homie2.l("games/island-passport/src/rules.ts", 154));
          if (spots.length) __homie2.c(world, "place", [self, __homie2.g(spots, __homie2.p(self.seat, __homie2.l("games/island-passport/src/rules.ts", 155)) % __homie2.p(spots.length, __homie2.l("games/island-passport/src/rules.ts", 155)), __homie2.l("games/island-passport/src/rules.ts", 155))], __homie2.l("games/island-passport/src/rules.ts", 155));
        }
      },
      onRoom: {
        roundStart(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 159);
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 160)).stamps = 0;
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 161)).discoveries = 0;
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 162)).interactReady = 0;
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 163)).modeReady = 0;
          __homie2.w(self.motion, __homie2.l("games/island-passport/src/rules.ts", 164)).mode = MODE_WALK;
          const spots = __homie2.c(__homie2.rd(world, "map", __homie2.l("games/island-passport/src/rules.ts", 165)), "spots", ["start"], __homie2.l("games/island-passport/src/rules.ts", 165));
          __homie2.c(world, "place", [self, __homie2.g(spots, __homie2.p(self.seat, __homie2.l("games/island-passport/src/rules.ts", 166)) % __homie2.p(spots.length, __homie2.l("games/island-passport/src/rules.ts", 166)), __homie2.l("games/island-passport/src/rules.ts", 166))], __homie2.l("games/island-passport/src/rules.ts", 166));
        }
      }
    },
    spark: {
      fields: {
        town: f.u8()
      },
      on: {
        hop(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 174);
          __homie2.c(world, "place", [self, sparkPoint(world)], __homie2.l("games/island-passport/src/rules.ts", 175));
        }
      },
      onRoom: {
        roundOver(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 178);
          __homie2.c(world, "despawn", [self], __homie2.l("games/island-passport/src/rules.ts", 178));
        }
      }
    },
    host: {
      fields: {
        role: f.u8(),
        town: f.u8(),
        line: f.u8(),
        cool: f.tick()
      },
      body: {
        shape: "capsule",
        radius: 0.4,
        height: 1.65,
        maxSpeed: 0
      },
      on: {
        greet(world, self, e) {
          __homie2.t("games/island-passport/src/rules.ts", 191);
          if (__homie2.p(world.tick, __homie2.l("games/island-passport/src/rules.ts", 192)) < __homie2.p(self.cool, __homie2.l("games/island-passport/src/rules.ts", 192))) return;
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 193)).cool = __homie2.add(world.tick, __homie2.c(world, "ticks", [2], __homie2.l("games/island-passport/src/rules.ts", 193)), __homie2.l("games/island-passport/src/rules.ts", 193));
          __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 194)).line = __homie2.p(__homie2.p(self.line, __homie2.l("games/island-passport/src/rules.ts", 194)) + 1, __homie2.l("games/island-passport/src/rules.ts", 194)) % 6;
          __homie2.c(world, "emit", ["hello", self.pos, {
            by: e.by,
            role: self.role
          }], __homie2.l("games/island-passport/src/rules.ts", 195));
          __homie2.c(world, "send", [e.by, "discover", {
            by: e.by,
            town: self.town
          }], __homie2.l("games/island-passport/src/rules.ts", 197));
        }
      }
    },
    whale: {
      fields: {
        homeX: f.fix(),
        homeY: f.fix(),
        phase: f.fix()
      },
      body: {
        shape: "capsule",
        radius: 1.2,
        height: 2.8,
        maxSpeed: 4
      },
      tick(world, self) {
        __homie2.t("games/island-passport/src/rules.ts", 205);
        __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 206)).phase = __homie2.p(self.phase, __homie2.l("games/island-passport/src/rules.ts", 206)) + __homie2.p(world.dt, __homie2.l("games/island-passport/src/rules.ts", 206)) * 0.28;
        const a = self.phase;
        const breach = __homie2.p(__homie2.c(world.math, "sin", [__homie2.p(a, __homie2.l("games/island-passport/src/rules.ts", 208)) * 1.7], __homie2.l("games/island-passport/src/rules.ts", 208)), __homie2.l("games/island-passport/src/rules.ts", 208)) > 0.88;
        __homie2.c(world, "place", [self, {
          x: __homie2.p(self.homeX, __homie2.l("games/island-passport/src/rules.ts", 210)) + __homie2.p(__homie2.c(world.math, "cos", [a], __homie2.l("games/island-passport/src/rules.ts", 210)), __homie2.l("games/island-passport/src/rules.ts", 210)) * 10,
          y: __homie2.p(self.homeY, __homie2.l("games/island-passport/src/rules.ts", 211)) + __homie2.p(__homie2.c(world.math, "sin", [a], __homie2.l("games/island-passport/src/rules.ts", 211)), __homie2.l("games/island-passport/src/rules.ts", 211)) * 7,
          z: breach ? 2.2 : 0.3
        }], __homie2.l("games/island-passport/src/rules.ts", 209));
        if (breach && __homie2.p(__homie2.c(world.math, "sin", [__homie2.p(a, __homie2.l("games/island-passport/src/rules.ts", 214)) * 1.7], __homie2.l("games/island-passport/src/rules.ts", 214)), __homie2.l("games/island-passport/src/rules.ts", 214)) > 0.97) __homie2.c(world, "emit", ["breach", self.pos, {}], __homie2.l("games/island-passport/src/rules.ts", 214));
      },
      onRoom: {
        roundOver(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 216);
          __homie2.c(world, "despawn", [self], __homie2.l("games/island-passport/src/rules.ts", 216));
        }
      }
    },
    critter: {
      fields: {
        species: f.u8(),
        homeX: f.fix(),
        homeY: f.fix(),
        phase: f.fix()
      },
      body: {
        shape: "capsule",
        radius: 0.35,
        height: 0.9,
        maxSpeed: 3
      },
      tick(world, self) {
        __homie2.t("games/island-passport/src/rules.ts", 227);
        __homie2.w(self, __homie2.l("games/island-passport/src/rules.ts", 228)).phase = __homie2.p(self.phase, __homie2.l("games/island-passport/src/rules.ts", 228)) + __homie2.p(world.dt, __homie2.l("games/island-passport/src/rules.ts", 228)) * (0.45 + __homie2.p(self.species, __homie2.l("games/island-passport/src/rules.ts", 228)) * 0.08);
        const a = self.phase;
        const water = self.species === 2;
        const r = water ? 14 : 3.5 + __homie2.p(self.species, __homie2.l("games/island-passport/src/rules.ts", 231));
        __homie2.c(world, "place", [self, {
          x: __homie2.p(self.homeX, __homie2.l("games/island-passport/src/rules.ts", 233)) + __homie2.p(__homie2.c(world.math, "cos", [a], __homie2.l("games/island-passport/src/rules.ts", 233)), __homie2.l("games/island-passport/src/rules.ts", 233)) * __homie2.p(r, __homie2.l("games/island-passport/src/rules.ts", 233)),
          y: __homie2.p(self.homeY, __homie2.l("games/island-passport/src/rules.ts", 234)) + __homie2.p(__homie2.c(world.math, "sin", [a], __homie2.l("games/island-passport/src/rules.ts", 234)), __homie2.l("games/island-passport/src/rules.ts", 234)) * __homie2.p(r, __homie2.l("games/island-passport/src/rules.ts", 234)),
          z: water ? 0.25 : 0
        }], __homie2.l("games/island-passport/src/rules.ts", 232));
      },
      onRoom: {
        roundOver(world, self) {
          __homie2.t("games/island-passport/src/rules.ts", 238);
          __homie2.c(world, "despawn", [self], __homie2.l("games/island-passport/src/rules.ts", 238));
        }
      }
    }
  },
  room: {
    rounds: {
      seconds: 0,
      breakSeconds: 0
    },
    bots: {
      keep: 5
    },
    join(ctx, player) {
      __homie2.t("games/island-passport/src/rules.ts", 244);
      const spots = __homie2.c(__homie2.rd(ctx, "map", __homie2.l("games/island-passport/src/rules.ts", 245)), "spots", ["start"], __homie2.l("games/island-passport/src/rules.ts", 245));
      return {
        kind: "explorer",
        at: __homie2.g(spots, __homie2.p(player.seat, __homie2.l("games/island-passport/src/rules.ts", 246)) % __homie2.p(spots.length, __homie2.l("games/island-passport/src/rules.ts", 246)), __homie2.l("games/island-passport/src/rules.ts", 246))
      };
    },
    on: {
      roundStart(world) {
        __homie2.t("games/island-passport/src/rules.ts", 249);
        __homie2.w(world.shared, __homie2.l("games/island-passport/src/rules.ts", 250)).liveGlow = 1 + Math.floor(__homie2.p(__homie2.c(world, "random", [], __homie2.l("games/island-passport/src/rules.ts", 250)), __homie2.l("games/island-passport/src/rules.ts", 250)) * __homie2.p(TOWNS.length, __homie2.l("games/island-passport/src/rules.ts", 250)));
        for (let i = 0; i < 20; i++) {
          __homie2.t("games/island-passport/src/rules.ts", 251);
          __homie2.w(world.shared, __homie2.l("games/island-passport/src/rules.ts", 252)).sparkSeq = __homie2.p(world.shared.sparkSeq, __homie2.l("games/island-passport/src/rules.ts", 252)) + 1;
          __homie2.c(world, "spawn", ["spark", sparkPoint(world), {
            town: i % __homie2.p(TOWNS.length, __homie2.l("games/island-passport/src/rules.ts", 253))
          }], __homie2.l("games/island-passport/src/rules.ts", 253));
        }
        const towns = __homie2.c(__homie2.rd(world, "map", __homie2.l("games/island-passport/src/rules.ts", 255)), "spots", ["towns"], __homie2.l("games/island-passport/src/rules.ts", 255));
        for (let ti = 0; ti < __homie2.p(towns.length, __homie2.l("games/island-passport/src/rules.ts", 256)); ti++) {
          __homie2.t("games/island-passport/src/rules.ts", 256);
          const t3 = __homie2.g(towns, ti, __homie2.l("games/island-passport/src/rules.ts", 257));
          __homie2.c(world, "spawn", ["host", {
            x: __homie2.p(t3.x, __homie2.l("games/island-passport/src/rules.ts", 259)) + 0.4,
            y: __homie2.p(t3.y, __homie2.l("games/island-passport/src/rules.ts", 259)) + 2.4,
            z: 0
          }, {
            role: ti % 4,
            town: ti,
            line: 0
          }], __homie2.l("games/island-passport/src/rules.ts", 259));
        }
        const whaleHomes = [{
          x: 105,
          y: 128
        }, {
          x: 88,
          y: 145
        }, {
          x: 42,
          y: 95
        }, {
          x: 28,
          y: 55
        }, {
          x: 55,
          y: 170
        }];
        for (let w3 = 0; w3 < __homie2.p(whaleHomes.length, __homie2.l("games/island-passport/src/rules.ts", 273)); w3++) {
          __homie2.t("games/island-passport/src/rules.ts", 273);
          const home = __homie2.g(whaleHomes, w3, __homie2.l("games/island-passport/src/rules.ts", 274));
          __homie2.c(world, "spawn", ["whale", {
            x: home.x,
            y: home.y,
            z: 0.35
          }, {
            homeX: home.x,
            homeY: home.y,
            phase: w3 * 1.7
          }], __homie2.l("games/island-passport/src/rules.ts", 275));
        }
        for (let c3 = 0; c3 < 8; c3++) {
          __homie2.t("games/island-passport/src/rules.ts", 279);
          const t3 = __homie2.g(towns, c3 % Math.max(1, __homie2.p(towns.length, __homie2.l("games/island-passport/src/rules.ts", 280))), __homie2.l("games/island-passport/src/rules.ts", 280)) || {
            x: 80,
            y: 100,
            z: 0
          };
          const species = c3 % 3;
          const hx = __homie2.p(t3.x, __homie2.l("games/island-passport/src/rules.ts", 282)) + (species === 2 ? -18 : 3);
          const hy = __homie2.p(t3.y, __homie2.l("games/island-passport/src/rules.ts", 283)) + (species === 2 ? 8 : -4);
          __homie2.c(world, "spawn", ["critter", {
            x: hx,
            y: hy,
            z: 0
          }, {
            species,
            homeX: hx,
            homeY: hy,
            phase: c3 * 0.9
          }], __homie2.l("games/island-passport/src/rules.ts", 284));
        }
      }
    }
  },
  map: "./map"
});
export {
  rules_default as default
};
