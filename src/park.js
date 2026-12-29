// Parallel parking, done the way it is done: past the space, level with the car
// in front of it, then back on one full lock and the other. The two arcs come out
// of how far over the space is and how tightly a car turns.
import { clamp, damp, wrap } from './util.js';

const TIGHT = 5.4;                       // metres, at the back axle

// how far past the space he has to start
export const lead = (over) => { const c = Math.acos(clamp(1 - over / (2 * TIGHT), -1, 1)); return 2 * TIGHT * Math.sin(c); };

// is anything standing in a space, as far as the kerb knows
export const empty = (s) => s.id == null && !s.car && !s.gone && !s.busy;

// put `car` into `to` { x, z, yaw }. `right`: 1 if the kerb is on its right, -1 on its left
export function backIn(g, car, to, right = 1) {
  const fx = Math.sin(to.yaw), fz = Math.cos(to.yaw), rx = -fz * right, rz = fx * right, wb = car.wheelbase || 2.7;
  const out = { done: false, phase: 'level', wait: 0.35 };
  let u = 0, over = 0, turn = 0, long = 0, v = Math.max(0, car.forward || car.pace || 0), t = 0, look = 0, held = false, waited = 0;
  car.type = 'script';
  car.berth = null;
  car.blink = right > 0 ? 2 : 1;
  const still = () => { car.pace = 0; car.vel.set(0, 0); };
  car.ai = (dt) => {
    t += dt;
    car.blink = right > 0 ? 2 : 1;
    if (out.done) { still(); return; }
    if (out.wait > 0 && out.phase !== 'level') { out.wait -= dt; car.steer += ((out.phase === 'in' ? right : 0) - car.steer) * damp(9, dt); still(); return; }
    if (out.phase === 'level') {
      const dx = car.pos.x - to.x, dz = car.pos.z - to.z, a = dx * fx + dz * fz;
      over = Math.max(0.05, -(dx * rx + dz * rz));
      const left = lead(over) - a, off = wrap(to.yaw - car.yaw);
      // somebody in the way behind or in front: he waits for them
      v += clamp(clamp(left * 0.9, -1.6, 5) - v, -7 * dt, 3 * dt);
      car.yaw += off * Math.min(1, dt * (0.6 + Math.abs(v)));
      car.steer += (clamp(-off * 1.5, -0.6, 0.6) - car.steer) * damp(5, dt);
      car.pace = v;
      car.vel.set(Math.sin(car.yaw) * v, Math.cos(car.yaw) * v);
      car.pos.x += car.vel.x * dt; car.pos.z += car.vel.y * dt;
      if (Math.abs(left) < 0.22 && Math.abs(v) < 0.5 && Math.abs(off) < 0.05 || t > 14) {
        out.phase = 'in'; out.wait = 0.45; v = 0;
        turn = Math.acos(clamp(1 - over / (2 * TIGHT), -1, 1));
        long = 2 * TIGHT * turn;
      }
    } else {
      // round the first arc and out of the second, on the back axle
      // he lets anybody by who is coming past or walking behind
      if ((look -= dt) <= 0) {
        look = 0.2;
        const by = (x, z, r) => { const ax = x - car.pos.x, az = z - car.pos.z, along = ax * hx0 + az * hz0, wide = Math.abs(ax * hz0 - az * hx0); return along < 1 && along > -car.halfL - r - 1.6 && wide < car.halfW + 0.7; };
        const hx0 = Math.sin(car.yaw), hz0 = Math.cos(car.yaw);
        held = waited < 8 && (g.fleet.cars.some((o) => o !== car && o.speed > 0.6 && Math.hypot(o.pos.x - car.pos.x, o.pos.z - car.pos.z) < car.halfL + o.halfL + 3.5 && (o.pos.x - car.pos.x) * hx0 + (o.pos.z - car.pos.z) * hz0 < 4)
          || g.crowd.peds.some((q) => q.alive && by(q.pos.x, q.pos.z, 0.3)));
      }
      waited += held ? dt : 0;
      v = held ? Math.max(0, v - dt * 5) : Math.min(1.75, v + dt * 1.6, 0.35 + (long - u) * 1.1);
      u = Math.min(long, u + v * dt);
      const first = u < long / 2, psi = first ? u / TIGHT : (long - u) / TIGHT, X = 2 * TIGHT * Math.sin(turn);
      const l = first ? -over + TIGHT * (1 - Math.cos(psi)) : -TIGHT * (1 - Math.cos(psi)), a = first ? X - TIGHT * Math.sin(psi) : TIGHT * Math.sin(psi);
      const hx = fx * Math.cos(psi) - rx * Math.sin(psi), hz = fz * Math.cos(psi) - rz * Math.sin(psi);
      car.yaw = Math.atan2(hx, hz);
      car.pos.x = to.x - fx * wb / 2 + fx * a + rx * l + hx * wb / 2;
      car.pos.z = to.z - fz * wb / 2 + fz * a + rz * l + hz * wb / 2;
      car.steer += ((first ? right : -right) * clamp((long - u) * 3, 0, 1) - car.steer) * damp(7, dt);
      car.pace = -v;
      car.vel.set(-hx * v, -hz * v);
      if (u >= long - 0.01) { out.done = true; car.steer = 0; car.yaw = to.yaw; still(); }
    }
    car.pos.y = g.world.floorAt(car.pos.x, car.pos.z, car.pos.y);
  };
  return out;
}

// ---- somewhere to go, driven as traffic ----

// a car becomes part of the traffic from wherever it stands
export function join(g, car, edge, dir, s) {
  const { nav } = g, at = nav.point(edge, dir, s, 0), across = (car.pos.z - at.z) * at.fx - (car.pos.x - at.x) * at.fz, lanes = nav.lanes(edge);
  let lane = 0;
  for (let i = 1; i < lanes; i++) if (Math.abs(nav.laneAt(edge, i) - across) < Math.abs(nav.laneAt(edge, lane) - across)) lane = i;
  Object.assign(car, { type: 'traffic', ai: null, edge, dir, s, lane, cruise: car.cruise || 10, held: 0, still: 0, blocked: 0, off: null, ahead: null, bend: null, round: null, passing: null,
    berth: null, pulled: false, slide: across - nav.laneAt(edge, lane), slideTo: 0, pace: Math.max(0, car.pace || 0), blink: 0 });
}

// `stop`: { edge, dir, s, lateral, x, z, yaw, slot, right }. It keeps to the lanes,
// the lights and the queues on the way, and is done once it stands there
export function errand(g, car, stop, { top = 11 } = {}) {
  const { nav } = g, out = { done: false, lost: false, end: { x: stop.x, z: stop.z }, route: [[stop.x, stop.z]] };
  const plan = (onward) => {
    const on = onward && car.edge && nav.edges.has(car.edge);
    const route = nav.route(car.pos, stop, (e) => e.drive, { legal: true, yaw: car.yaw, turn: 2500, arrive: stop.dir });
    if (route.lost || !route.steps) { out.lost = true; return; }
    const first = route.steps[0];
    if (on && first.edge === car.edge && first.dir === car.dir) { car.type = 'traffic'; car.ahead = car.bend = null; } else {
      join(g, car, first.edge, first.dir, first.dir > 0 ? route.from.s : first.edge.len - route.from.s);
    }
    car.cruise = top;
    car.plan = route.steps;
    car.astray = false;
    route.push([stop.x, stop.z]);
    out.route = route;
  };
  // a car that is under way in traffic keeps its place in its lane
  plan(car.type === 'traffic');
  const to = stop.slot ? stop.s + lead(Math.abs(stop.lateral - nav.laneAt(stop.edge, stop.right > 0 ? nav.lanes(stop.edge) - 1 : 0))) : stop.s;
  let shaken = 0;
  out.tick = (dt) => {
    if (out.done || out.lost) return;
    // knocked about: he collects himself and goes on
    if (car.type !== 'traffic') { if (car.type === 'loose' && car.speed < 0.6 && (shaken += dt) > 2.5) { shaken = 0; plan(false); } return; }
    if (car.astray || !nav.edges.has(stop.edge)) { plan(true); return; }
    if (car.edge !== stop.edge || car.dir !== stop.dir || car.round != null) return;
    if (!car.berth) {
      if (car.s > to + 2) { plan(true); return; }
      // into the lane by the kerb it wants, then up to it
      if (to - car.s < 70) car.berth = { s: to, lateral: stop.slot ? nav.laneAt(stop.edge, car.lane || 0) : stop.lateral, slot: stop.slot };
    } else if (car.pace < 0.25 && car.berth.s - car.s < 0.9) { out.done = true; car.plan = car.berth = null; car.type = 'script'; car.pace = 0; car.vel.set(0, 0); car.ai = () => { car.pace = 0; car.vel.set(0, 0); }; }
  };
  return out;
}

// done with it: it drives on like anybody else
export function release(g, car) {
  car.plan = null;
  const at = g.nav.nearest(car.pos.x, car.pos.z, (e) => e.drive);
  if (!at) return;
  const dir = at.edge.oneway || Math.sin(car.yaw) * at.fx + Math.cos(car.yaw) * at.fz >= 0 ? 1 : -1;
  join(g, car, at.edge, dir, dir > 0 ? at.s : at.edge.len - at.s);
  car.cruise = 8.5 + Math.random() * 3;
}
