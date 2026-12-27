// What goes on in the yard whether or not he is there to see it: the cranes
// slew, the forklift does its round, and now and then something happens that
// can be used. Machinery covers the sound of him; a dip in the power covers
// the sight of him; a radio call roots one man to the spot.
import { FORKLIFT, YARD } from './shipyard.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class YardActivity {
  constructor(game, room) {
    this.game = game;
    this.room = room;
    this.cranes = [['craneYard', 2.1, 4.2], ['craneQuay', -0.15, 1.5]].map(([name, from, to], i) => {
      const mesh = room.movers[name];
      mesh.rotation.y = from;
      return { mesh, from, to, aim: to, rest: 3 + i * 5, turning: false };
    });
    this.lift = { mesh: room.movers.forklift, leg: 1, rest: 0, yaw: Math.PI / 2, beep: 0 };
    this.lamps = room.lamps.map((l) => l.w);
    this.horn = this.dip = 0;
    this.next = 18;
    this.last = null;
    this.time = 0;
  }

  // how much of a sound made near `at` gets through
  cover(at) {
    if (this.horn > 0) return 0.25;
    const lift = this.lift.mesh.position;
    if (Math.hypot(at.x - lift.x, at.z - lift.z) < 13) return 0.4;
    return this.cranes.some((c) => c.turning && Math.hypot(at.x - c.mesh.position.x, at.z - c.mesh.position.z) < 22) ? 0.55 : 1;
  }

  // how far they can see, against an ordinary night
  get sight() { return this.dip > 0 ? 0.45 : 1; }

  update(dt, job) {
    this.time += dt;
    const p = this.game.player, near = Math.hypot(p.pos.x - YARD.x - 90, p.pos.z - YARD.z) < 130;
    for (const c of this.cranes) this.#slew(c, dt, near);
    this.#drive(dt, near);
    this.horn = Math.max(0, this.horn - dt);
    if (this.dip > 0) {
      this.dip -= dt;
      // it stutters going and coming back
      const on = this.dip <= 0 ? 1 : this.dip > 7 || this.dip < 0.8 ? (Math.sin(this.time * 34) > 0 ? 1 : 0.25) : 0.25;
      this.room.lamps.forEach((l, i) => { l.w = this.lamps[i] * on; });
    }
    if (job && job.room === this.room && !job.alarm && (this.next -= dt) <= 0) {
      this.next = 28 + Math.random() * 22;
      this.#happen(job);
    }
  }

  #slew(c, dt, near) {
    c.turning = c.rest <= 0;
    if (!c.turning) { c.rest -= dt; return; }
    const step = Math.sign(c.aim - c.mesh.rotation.y) * dt * 0.09;
    c.mesh.rotation.y += step;
    if (Math.abs(c.aim - c.mesh.rotation.y) < 0.02) {
      c.aim = c.aim === c.to ? c.from : c.to;
      c.rest = 7 + Math.random() * 8;
      if (near) this.game.sound.burst(0.3, 0.12, 500, 120);
    }
    if (near && (c.hum = (c.hum || 0) - dt) <= 0) {
      c.hum = 0.9;
      const d = Math.hypot(this.game.player.pos.x - c.mesh.position.x, this.game.player.pos.z - c.mesh.position.z);
      if (d < 40) this.game.sound.tone(62, 0.95, 0.09 * (1 - d / 40), 66);
    }
  }

  #drive(dt, near) {
    const f = this.lift, m = f.mesh.position, p = this.game.player;
    const [u, v] = FORKLIFT[f.leg], x = this.room.cx + u, z = this.room.cz + v;
    const dx = x - m.x, dz = z - m.z, far = Math.hypot(dx, dz);
    const turn = wrap(Math.atan2(dx, dz) - f.yaw);
    f.yaw += turn * Math.min(1, dt * 3);
    f.mesh.rotation.y = f.yaw;
    // it waits for a man in its way
    const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
    const px = p.pos.x - m.x, pz = p.pos.z - m.z, ahead = px * fx + pz * fz, aside = Math.abs(px * fz - pz * fx);
    const blocked = !p.car && ahead > 0 && ahead < 3.6 && aside < 1.3;
    if (f.rest > 0) f.rest -= dt;
    else if (!blocked) {
      const step = Math.min(far, dt * (Math.abs(turn) > 0.5 ? 0.9 : 2.3));
      if (far > 0.01) { m.x += dx / far * step; m.z += dz / far * step; }
      if (far < 0.4) {
        f.rest = f.leg % 2 ? 2 : 7;
        f.leg = (f.leg + 1) % FORKLIFT.length;
      }
    }
    // and is solid to him
    const d = Math.hypot(px, pz);
    if (!p.car && d < 1.35 && d > 0.01) { p.pos.x = m.x + px / d * 1.35; p.pos.z = m.z + pz / d * 1.35; }
    if (near && (f.beep -= dt) <= 0) {
      f.beep = blocked ? 0.6 : 1.4;
      const gap = Math.hypot(px, pz);
      if (gap < 30 && (blocked || f.rest <= 0)) this.game.sound.tone(blocked ? 420 : 1150, 0.16, 0.1 * (1 - gap / 34));
    }
  }

  #happen(job) {
    const g = this.game;
    const calm = job.guards.filter((gd) => gd.state === 'round' && gd.ped.fighting && !gd.ped.ragdoll && !gd.held);
    const events = ['horn', 'dip', 'radio'].filter((e) => e !== this.last && (e !== 'radio' || calm.length));
    const what = (this.last = events[Math.floor(Math.random() * events.length)]);
    if (what === 'horn') {
      this.horn = 7;
      for (const [at, long] of [[0, 2.6], [3.2, 3.4]]) g.sound.tone(98, long, 0.4, 92, at);
      g.hud.toast('A ship’s horn on the river: nobody can hear a thing');
    } else if (what === 'dip') {
      this.dip = 8;
      g.sound.burst(0.4, 0.25, 180, 60);
      g.hud.toast('The yard lights dip: they cannot see far');
    } else {
      // the one nearest him, so that it is worth something
      const gd = calm.sort((a, b) => a.ped.pos.distanceTo(g.player.pos) - b.ped.pos.distanceTo(g.player.pos))[0];
      gd.hold = 9;
      for (let i = 0; i < 3; i++) g.sound.tone(1600, 0.06, 0.08, 1100, i * 0.14);
      g.hud.toast('Radio check: one of them has stopped to answer');
    }
  }
}
