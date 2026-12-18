// Island Passport: joyful non-combat sandbox — walk, drive, bike, boat, surf, fly;
 // wildlife + venue hosts; discoveries and stamps. Read RULES.md before changing.
import { defineRules, f, type GameWorld } from '@homie-rocks/studio/rules';
import { move, MODE_WALK, MODE_CAR, MODE_BIKE } from './move';

const TOWNS = [
  'Victoria', 'Nanaimo', 'Tofino', 'Campbell River', 'Courtenay',
  'Comox', 'Port Alberni', 'Parksville', 'Duncan', 'Ucluelet',
] as const;

const MODE_COUNT = 6;

function flatDist(world: Pick<GameWorld, 'math'>, a: { x: number; y: number }, b: { x: number; y: number }) {
  return world.math.len({ x: a.x - b.x, y: a.y - b.y, z: 0 });
}

function sparkPoint(world: Pick<GameWorld, 'random' | 'map' | 'math'>) {
  const towns = world.map.spots('towns');
  if (towns.length) {
    const t = towns[Math.floor(world.random() * towns.length)]!;
    const a = world.random() * world.math.PI * 2;
    const d = 2 + world.random() * 5;
    return { x: t.x + world.math.cos(a) * d, y: t.y + world.math.sin(a) * d, z: 0 };
  }
  return { x: 20 + world.random() * 80, y: 30 + world.random() * 140, z: 0 };
}

export default defineRules({
  contract: 2,
  space: { dims: 3 },
  move,
  shapes: {
    events: {
      discover: { by: f.ref(), town: f.u8() },
      visit: { town: f.u8() },
      mode: { value: f.u8() },
      greet: { by: f.ref(), role: f.u8() },
      whale: {},
      hop: {},
    },
    effects: {
      jump: {},
      sparkle: { town: f.u8() },
      board: { mode: f.u8() },
      splash: {},
      hello: { by: f.ref(), role: f.u8() },
      breach: {},
    },
  },
  shared: {
    visits: f.u32(),
    sparkSeq: f.u32(),
    townPulse: f.u8(),
    liveGlow: f.u8(),
  },
  entities: {
    explorer: {
      player: { away: 'think', leave: 'bot' },
      fields: {
        stamps: f.u16({ score: true }),
        discoveries: f.u16(),
        target: f.vec3(),
        noticed: f.tick(),
        wanderTown: f.u8(),
        interactReady: f.tick(),
        modeReady: f.tick(),
        nearHost: f.ref(),
      },
      motion: {
        jumpAt: f.tick(),
        speed: f.fix({ init: 5.8 }),
        accel: f.fix({ init: 12 }),
        mode: f.u8({ init: MODE_WALK }),
        flyZ: f.fix({ init: 9 }),
      },
      input: {
        ax: f.i8(), ay: f.i8(),
        jump: f.press(),
        interact: f.press(),
        mode: f.press(),
      },
      body: { shape: 'capsule', radius: 0.44, height: 1.7, maxSpeed: 22 },
      tick(world, self) {
        if (self.motion.jumpAt === world.tick) world.emit('jump', self.id, {});

        if (self.input.mode && world.tick >= self.modeReady) {
          self.modeReady = world.tick + world.ticks(0.45);
          self.motion.mode = (self.motion.mode + 1) % MODE_COUNT;
          world.emit('board', self.id, { mode: self.motion.mode });
          world.send(self.id, 'mode', { value: self.motion.mode });
        }

        const towns = world.map.spots('towns');
        self.nearHost = '';
        for (const host of world.near(self.pos, 6, 'host')) {
          if (flatDist(world, self.pos, host.pos) < 3.2) {
            self.nearHost = host.id;
            break;
          }
        }

        for (let ti = 0; ti < towns.length; ti++) {
          if (flatDist(world, self.pos, towns[ti]!) < 5.5) {
            if (self.input.interact && world.tick >= self.interactReady) {
              self.interactReady = world.tick + world.ticks(1.5);
              if (self.nearHost) {
                world.send(self.nearHost, 'greet', { by: self.id, role: 0 });
              } else {
                world.emit('sparkle', self.pos, { town: ti });
                world.send(self.id, 'discover', { by: self.id, town: ti });
              }
            }
          }
        }

        for (const spark of world.near(self.pos, 2.2, 'spark')) {
          if (flatDist(world, self.pos, spark.pos) < 0.85) {
            self.discoveries += 1;
            world.send(self.id, 'discover', { by: self.id, town: Number(spark.town) });
            world.send(spark.id, 'hop', {});
          }
        }
      },
      think(world, self) {
        const M = world.math;
        const towns = world.map.spots('towns');
        if (!towns.length) return { ax: 0, ay: 0 };
        if (self.noticed === 0 || world.tick - self.noticed > world.ticks(5 + world.random() * 8)) {
          self.wanderTown = Math.floor(world.random() * towns.length) % towns.length;
          self.target = towns[self.wanderTown]!;
          self.noticed = world.tick;
          const roll = world.random();
          self.motion.mode = roll > 0.72 ? MODE_CAR : roll > 0.45 ? MODE_BIKE : MODE_WALK;
        }
        const v = M.sub(self.target, { x: self.pos.x, y: self.pos.y, z: 0 });
        const d = M.len(v);
        if (d < 1.2) return { ax: 0, ay: 0, interact: world.random() < 0.012 };
        const n = M.norm(v);
        return { ax: Math.round(n.x * 127), ay: Math.round(n.y * 127) };
      },
      on: {
        discover(world, self, e) {
          if (e.by !== self.id) return;
          self.stamps += 1;
        },
        mode(world, self, e) {
          self.motion.mode = e.value;
        },
        takeover(world, self) {
          self.motion.mode = MODE_WALK;
          self.vel = { x: 0, y: 0, z: 0 };
        },
        arrive(world, self) {
          const spots = world.map.spots('start');
          if (spots.length) world.place(self, spots[self.seat % spots.length]);
        },
      },
      onRoom: {
        roundStart(world, self) {
          self.stamps = 0;
          self.discoveries = 0;
          self.interactReady = 0;
          self.modeReady = 0;
          self.motion.mode = MODE_WALK;
          const spots = world.map.spots('start');
          world.place(self, spots[self.seat % spots.length]);
        },
      },
    },

    spark: {
      fields: { town: f.u8() },
      on: {
        hop(world, self) {
          world.place(self, sparkPoint(world));
        },
      },
      onRoom: { roundOver(world, self) { world.despawn(self); } },
    },

    // Venue host: shopkeeper / barista / guide / event host at each town.
    host: {
      fields: {
        role: f.u8(),
        town: f.u8(),
        line: f.u8(),
        cool: f.tick(),
      },
      body: { shape: 'capsule', radius: 0.4, height: 1.65, maxSpeed: 0 },
      on: {
        greet(world, self, e) {
          if (world.tick < self.cool) return;
          self.cool = world.tick + world.ticks(2);
          self.line = (self.line + 1) % 6;
          world.emit('hello', self.pos, { by: e.by, role: self.role });
          // Stamp is awarded on the explorer via a next-tick discover event.
          world.send(e.by, 'discover', { by: e.by, town: self.town });
        },
      },
    },

    whale: {
      fields: { homeX: f.fix(), homeY: f.fix(), phase: f.fix() },
      body: { shape: 'capsule', radius: 1.2, height: 2.8, maxSpeed: 4 },
      tick(world, self) {
        self.phase += world.dt * 0.28;
        const a = self.phase;
        const breach = world.math.sin(a * 1.7) > 0.88;
        world.place(self, {
          x: self.homeX + world.math.cos(a) * 10,
          y: self.homeY + world.math.sin(a) * 7,
          z: breach ? 2.2 : 0.3,
        });
        if (breach && world.math.sin(a * 1.7) > 0.97) world.emit('breach', self.pos, {});
      },
      onRoom: { roundOver(world, self) { world.despawn(self); } },
    },

    critter: {
      fields: {
        species: f.u8(), // 0 deer · 1 fox · 2 fish/seal
        homeX: f.fix(),
        homeY: f.fix(),
        phase: f.fix(),
      },
      body: { shape: 'capsule', radius: 0.35, height: 0.9, maxSpeed: 3 },
      tick(world, self) {
        self.phase += world.dt * (0.45 + self.species * 0.08);
        const a = self.phase;
        const water = self.species === 2;
        const r = water ? 14 : (3.5 + self.species);
        world.place(self, {
          x: self.homeX + world.math.cos(a) * r,
          y: self.homeY + world.math.sin(a) * r,
          z: water ? 0.25 : 0,
        });
      },
      onRoom: { roundOver(world, self) { world.despawn(self); } },
    },
  },
  room: {
    rounds: { seconds: 0, breakSeconds: 0 },
    bots: { keep: 5 },
    join(ctx, player) {
      const spots = ctx.map.spots('start');
      return { kind: 'explorer', at: spots[player.seat % spots.length] };
    },
    on: {
      roundStart(world) {
        world.shared.liveGlow = 1 + Math.floor(world.random() * TOWNS.length);
        for (let i = 0; i < 20; i++) {
          world.shared.sparkSeq += 1;
          world.spawn('spark', sparkPoint(world), { town: i % TOWNS.length });
        }
        const towns = world.map.spots('towns');
        for (let ti = 0; ti < towns.length; ti++) {
          const t = towns[ti]!;
          // Stand on the harbour apron (south of the building row) — never inside footprints
          world.spawn('host', { x: t.x + 0.4, y: t.y + 2.4, z: 0 }, {
            role: ti % 4,
            town: ti,
            line: 0,
          });
        }
        // Whales off the coasts — include a pair near Victoria so boat/surf players see orcas.
        const whaleHomes = [
          { x: 105, y: 128 }, // south of Victoria harbour
          { x: 88, y: 145 },
          { x: 42, y: 95 },   // west coast
          { x: 28, y: 55 },
          { x: 55, y: 170 },  // north
        ];
        for (let w = 0; w < whaleHomes.length; w++) {
          const home = whaleHomes[w]!;
          world.spawn('whale', { x: home.x, y: home.y, z: 0.35 }, {
            homeX: home.x, homeY: home.y, phase: w * 1.7,
          });
        }
        for (let c = 0; c < 8; c++) {
          const t = towns[c % Math.max(1, towns.length)] || { x: 80, y: 100, z: 0 };
          const species = c % 3;
          const hx = t.x + (species === 2 ? -18 : 3);
          const hy = t.y + (species === 2 ? 8 : -4);
          world.spawn('critter', { x: hx, y: hy, z: 0 }, { species, homeX: hx, homeY: hy, phase: c * 0.9 });
        }
      },
    },
  },
  map: './map',
});
