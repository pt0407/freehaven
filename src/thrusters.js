// A car that can leave the road: cold air out of the nozzles its model carries
// (cargen/rocket.js). Behind for speed, below to hop and climb, in front to stop.
// All of it comes out of one bottle, which a pump fills again on the road.
//
// `Flight` is what it does to one car, and is stepped from Car.drive; `Plumes`
// is what is seen and heard of it, for the car he is in.
import * as THREE from 'three';
import { NIGHT } from './world.js';
import { clamp, damp, lerp, wrap } from './util.js';

const PUSH = 28, TOP = 104;            // m/s² behind it, and where that is spent
const HOP = 7.4, CLIMB = 9, ROOF = 13; // m/s off the road, m/s held, and no higher over the ground than this
const LONG = { back: 5, front: 5, lift: 3.4 };   // seconds a full bottle lasts
const MID = 0.52;                      // it turns about its middle, not its wheels
const G = 12;                          // the same pull as in cars.js

export class Flight {
  constructor(car) {
    this.car = car;
    this.gas = 1;
    this.idle = 9;                     // seconds since any was used
    this.roll = 0; this.rolling = 0;   // right side down is positive
    this.pitch = 0;                    // nose down is positive
    this.want = { back: false, lift: false, front: false };
    this.show = { back: 0, front: 0, fl: 0, fr: 0, bl: 0, br: 0 };
    this.up = false;
    this.over = 0;                     // metres of air under it
    this.turned = 0;                   // how far round it has gone since it left the road
    this.done = 0;                     // whole turns, for whoever keeps the score
  }

  // off the road in one go; from its roof too
  hop() {
    const { car } = this, over = Math.abs(car.tip.a) > 0.7;
    if (this.gas < 0.06 || (this.up && !over)) return false;
    if (over) { this.roll = car.tip.a; this.rolling = 0; }
    car.tip.a = car.tip.v = 0;
    this.gas = Math.max(0, this.gas - 0.07);
    this.idle = 0;
    this.kick = 0.22;
    car.vy = Math.max(car.vy, 0) + HOP * (over ? 0.8 : 1);
    car.pos.y += 0.1;
    car.airborne = Math.max(car.airborne, 0.06);
    this.up = true;
    this.turned = 0;
    return true;
  }

  // one step of the car's own, before the tyres have their say
  step(dt, input, world) {
    const { car, want, show } = this, up = car.airborne > 0.05, steer = input?.steer || 0, pedal = input?.throttle || 0;
    const floor = world.floorAt(car.pos.x, car.pos.z, car.pos.y);
    this.over = car.pos.y - floor;
    const have = this.gas > 0.004, use = (t) => { this.gas = Math.max(0, this.gas - dt / t); this.idle = 0; };
    for (const k in show) show[k] = 0;
    const flat = Math.cos(this.roll), fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), ahead = car.vel.x * fx + car.vel.y * fz;
    if (up && !this.up) { this.up = true; this.turned = 0; }

    // behind: on along the nose, wherever that points
    if (want.back && have && !(pedal < 0 && !up)) {
      const a = PUSH * clamp(1 - (Math.max(0, ahead) / TOP) ** 3, 0, 1) * dt, level = Math.cos(this.pitch);
      car.vel.x += fx * level * a;
      car.vel.y += fz * level * a;
      if (up) car.vy -= Math.sin(this.pitch) * a * 1.15;
      use(LONG.back);
      show.back = 1;
    }
    // in front: with the brakes on, against the way it is going
    want.front = want.back && pedal < 0 && !up && ahead > 4;
    if (want.front && have) {
      const a = Math.min(ahead, 26 * dt);
      car.vel.x -= fx * a;
      car.vel.y -= fz * a;
      use(LONG.front);
      show.front = 1;
    }

    if (up) this.#air(dt, floor, steer, pedal, have, use, flat);
    else if (this.up) this.#down(input);
    else {
      this.pitch = car.mesh.rotation.x;
      this.roll += (0 - this.roll) * damp(18, dt);
      if (Math.abs(this.roll) < 0.002) this.roll = 0;
    }
    if (this.kick > 0) { this.kick -= dt; for (const k of ['fl', 'fr', 'bl', 'br']) show[k] = 1; }

    this.idle += dt / 1;
    if (this.idle > 0.7) this.gas = Math.min(1, this.gas + dt / (up ? 40 : 13));
    if (!car.tip.a && !car.tip.v) {
      const { hull } = car.rig;
      hull.rotation.z = this.roll;
      hull.position.x = MID * Math.sin(this.roll);
      hull.position.y = MID - MID * Math.cos(this.roll);
    } else car.rig.hull.position.x = 0;
  }

  #air(dt, floor, steer, pedal, have, use, flat) {
    const { car, want, show } = this, lift = want.lift && have && !(this.kick > 0.1);
    if (lift) {
      // it holds itself up along its own roof, so leaning over slides it across
      const cap = clamp((ROOF - this.over) / 4, 0, 1) * CLIMB, a = clamp((cap - car.vy) * 6, 0, 30) + G * clamp(1 - (this.over - ROOF) / 3, 0, 1);
      car.vy += a * Math.max(0, flat) * dt;
      const side = Math.sin(this.roll) * a * dt;
      car.vel.x += -Math.cos(car.yaw) * side;
      car.vel.y += Math.sin(car.yaw) * side;
      use(LONG.lift);
      for (const k of ['fl', 'fr', 'bl', 'br']) show[k] = 0.75;
    }
    // about to come down hard, with air to spare: it catches itself
    else if (have && car.vy < -5.5 && flat > 0.5 && this.over < (car.vy * car.vy - 20) / 58 + 0.25) {
      car.vy += 42 * dt;
      use(LONG.lift);
      for (const k of ['fl', 'fr', 'bl', 'br']) show[k] = 1;
    }
    const hold = have ? 1 : 0.35;
    // the wheel rolls it; holding itself up, the wheel turns it round instead
    const lean = want.lift ? steer * 0.24 : 0;
    if (steer && !want.lift) {
      this.rolling += (steer * 7.2 * hold - this.rolling) * damp(7, dt);
      const s = steer > 0 ? ['fl', 'bl'] : ['fr', 'br'];
      if (have) { for (const k of s) show[k] = Math.max(show[k], 0.5); this.gas = Math.max(0, this.gas - dt / 14); this.idle = 0; }
    } else {
      // let go, it finds its feet: the short way round, unless it is still going over
      let off = wrap(lean - this.roll);
      if (Math.abs(off) > 2.1 && Math.abs(this.rolling) > 2 && Math.sign(off) !== Math.sign(this.rolling)) off += Math.sign(this.rolling) * Math.PI * 2;
      this.rolling += (off * 46 * hold - this.rolling * 11.5) * dt;
      if (have && Math.abs(off) > 0.35) for (const k of off > 0 ? ['fl', 'bl'] : ['fr', 'br']) show[k] = Math.max(show[k], 0.35);
    }
    const d = this.rolling * dt;
    this.roll = wrap(this.roll + d);
    this.turned += d;
    car.yawRate += ((want.lift ? -steer * 1.5 : 0) - car.yawRate) * damp(3, dt);
    car.yaw += car.yawRate * dt;
    const nose = pedal > 0 ? 0.05 : pedal < 0 ? -0.62 : clamp(-car.vy * 0.018, -0.16, 0.2);
    this.pitch += (nose - this.pitch) * damp((pedal < 0 ? 2.6 : 3.4) * hold, dt);
  }

  // on the road again, on whichever side
  #down() {
    const { car } = this;
    this.up = false;
    this.done = Math.abs(car.tip.a) > 0.7 ? 0 : Math.round(Math.abs(this.turned) / (Math.PI * 2));
    if (Math.abs(this.roll) > 0.95) {
      this.done = 0;
      car.tip.a = this.roll;
      car.tip.v = clamp(this.rolling, -4, 4);
      car.impact = Math.max(car.impact, 6);
      this.roll = 0;
    } else if (Math.abs(this.roll) > 0.3) car.sway.roll[1] += this.roll * 1.2;
    this.rolling = 0;
  }

  // back to an ordinary car when he gets out
  rest() { this.want.back = this.want.lift = this.want.front = false; for (const k in this.show) this.show[k] = 0; }
}

// ---- what is seen and heard ----

const SETS = ['back', 'front', 'fl', 'fr', 'bl', 'br'];

// one tapering sleeve of air per nozzle, two deep, all in one mesh
function sleeves(jets) {
  const p = [], out = [], at = [], set = [], index = [], AROUND = 12, ALONG = 7;
  const all = [...jets.back.map((j) => [j, 'back']), ...jets.front.map((j) => [j, 'front']), ...jets.down.map((j) => [j, (j.end > 0 ? 'f' : 'b') + (j.side > 0 ? 'l' : 'r')])];
  const d = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  for (const [jet, name] of all) for (const deep of [1, 0.5]) {
    d.set(...jet.d).normalize();
    u.set(Math.abs(d.y) > 0.8 ? 1 : 0, Math.abs(d.y) > 0.8 ? 0 : 1, 0).cross(d).normalize();
    v.crossVectors(d, u);
    const first = p.length / 3;
    for (let i = 0; i <= ALONG; i++) for (let k = 0; k <= AROUND; k++) {
      const a = k / AROUND * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      p.push(...jet.p);
      out.push(u.x * c + v.x * s, u.y * c + v.y * s, u.z * c + v.z * s);
      at.push(i / ALONG, jet.r * (deep === 1 ? 0.95 : 0.6), deep, k / AROUND);
      set.push(d.x, d.y, d.z, SETS.indexOf(name));
      if (i < ALONG && k < AROUND) { const q = first + i * (AROUND + 1) + k, r = q + AROUND + 1; index.push(q, r, q + 1, q + 1, r, r + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('at', new THREE.Float32BufferAttribute(at, 4));
  g.setAttribute('jet', new THREE.Float32BufferAttribute(set, 4));
  g.setIndex(index);
  return g;
}

const plume = () => new THREE.ShaderMaterial({
  uniforms: { level: { value: new Float32Array(6) }, time: { value: 0 }, air: { value: new THREE.Color(1, 1, 1) }, gap: { value: 9 } },
  vertexShader: `attribute vec4 at; attribute vec4 jet; uniform float level[6]; uniform float time; uniform float gap;
    varying vec4 a; varying float on; varying vec3 n; varying vec3 eye;
    void main() {
      int s = int(jet.w + 0.5);
      on = level[s];
      float down = step(2.0, jet.w), far = (jet.w < 0.5 ? 3.4 : down > 0.5 ? min(2.6, gap + 0.35) : 1.7) * mix(0.35, 1.0, on) * mix(0.75, 1.0, at.z);
      far *= 0.94 + 0.06 * sin(time * 61.0 + jet.w * 2.1 + position.x * 9.0);
      float t = at.x, wide = at.y * (1.0 + t * 2.6 + t * t * 2.2) * mix(1.0, 1.5, down * t);
      // it hits the road and goes out along it
      float low = down * smoothstep(gap - 0.25, gap + 0.3, t * far);
      wide += low * (0.5 + 0.35 * on);
      vec3 q = position + jet.xyz * t * far + normal * wide * smoothstep(0.0, 0.02, on);
      vec4 m = modelViewMatrix * vec4(q, 1.0);
      a = vec4(t, at.z, at.w, t * far); n = normalize(normalMatrix * normal); eye = normalize(-m.xyz);
      gl_Position = projectionMatrix * m;
    }`,
  fragmentShader: `uniform float time; uniform vec3 air; varying vec4 a; varying float on; varying vec3 n; varying vec3 eye;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
    float grain(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    void main() {
      if (on < 0.01) discard;
      float round6 = a.z * 6.0, wisp = grain(vec2(round6, a.w * 3.5 - time * 26.0)) * 0.6 + grain(vec2(round6 * 2.0, a.w * 9.0 - time * 44.0)) * 0.4;
      // see-through at the rim, so it has no edge; and the bright knots of air leaving faster than sound
      float rim = pow(abs(dot(n, eye)), 1.4), knots = 1.0 + 0.55 * exp(-a.x * 6.0) * cos(a.w * 26.0);
      float fade = pow(1.0 - a.x, 1.35) * mix(1.0, 0.55 + 0.75 * wisp, smoothstep(0.02, 0.3, a.x));
      float seen = clamp(on * fade * rim * knots * (a.y > 0.7 ? 0.5 : 0.8), 0.0, 1.0);
      if (seen < 0.004) discard;
      gl_FragColor = vec4(air * mix(1.0, 0.86, a.x), seen);
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
});

export class Plumes {
  constructor(game) {
    this.game = game;
    this.material = plume();
    this.level = new Float32Array(6);
    this.meshes = new Map();           // one sleeve set per model
    this.mesh = null;
    this.car = null;
  }

  // something for the loading screen to draw, so the first use does not stall
  sample(jets) {
    const m = new THREE.Mesh(sleeves(jets), this.material);
    m.frustumCulled = false;
    return m;
  }

  #on(car) {
    this.mesh?.removeFromParent();
    this.car = car;
    this.mesh = null;
    this.level.fill(0);
    const jets = car?.rig.t.jets;
    if (!jets) return;
    let geometry = this.meshes.get(car.kind);
    if (!geometry) this.meshes.set(car.kind, geometry = sleeves(jets));
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
    car.rig.hull.add(this.mesh);
  }

  update(dt, car, flight) {
    if (car !== this.car) this.#on(flight ? car : null);
    const { fx, sound, player } = this.game;
    if (!flight || !this.mesh) { if (this.loud) { sound.hiss(0, 0); this.loud = 0; } return; }
    let most = 0;
    SETS.forEach((s, i) => {
      const to = flight.show[s];
      this.level[i] += (to - this.level[i]) * damp(to > this.level[i] ? 34 : 15, dt);
      if (this.level[i] < 0.01) this.level[i] = 0;
      most = Math.max(most, this.level[i]);
    });
    this.mesh.visible = most > 0;
    sound.hiss(this.loud = most, this.level[0]);
    if (!most) return;
    const u = this.material.uniforms, dark = NIGHT.value;
    u.level.value.set(this.level);
    u.time.value = (u.time.value + dt) % 64;
    u.gap.value = Math.max(0.06, flight.over + 0.06);
    u.air.value.setRGB(lerp(0.94, 0.3, dark), lerp(0.97, 0.36, dark), lerp(1, 0.46, dark));
    this.#cloud(dt, car, flight, dark);
    if (car === player.car) player.shake = Math.max(player.shake, this.level[0] * 0.42);
  }

  // what is left hanging behind it, and what it lifts off the road
  #cloud(dt, car, flight, dark) {
    const { fx } = this.game, { jets } = car.rig.t, l = this.level, r = () => Math.random() - 0.5;
    const at = this.at ||= new THREE.Vector3(), way = this.way ||= new THREE.Vector3(), white = dark > 0.5 ? 0x6b7480 : 0xe9eef2;
    const puff = (jet, speed, o) => {
      at.set(...jet.p).addScaledVector(way.set(...jet.d), 0.25);
      car.rig.hull.localToWorld(at);
      way.set(...jet.d).transformDirection(car.rig.hull.matrixWorld);
      fx.smoke.emit(at.x, at.y, at.z, { vx: car.vel.x * 0.55 + way.x * speed + r() * 2, vy: car.vy * 0.4 + way.y * speed + r(), vz: car.vel.y * 0.55 + way.z * speed + r() * 2, color: white, drag: 2.4, ...o });
    };
    if (l[0] > 0.2) for (const jet of jets.back) if (Math.random() < dt * 16) puff(jet, 15, { life: 0.5 + Math.random() * 0.5, size: 0.35, grow: 3.4, alpha: 0.2 });
    if (l[1] > 0.2) for (const jet of jets.front) if (Math.random() < dt * 14) puff(jet, 12, { life: 0.4, size: 0.25, grow: 3, alpha: 0.2 });
    jets.down.forEach((jet) => {
      const k = l[SETS.indexOf((jet.end > 0 ? 'f' : 'b') + (jet.side > 0 ? 'l' : 'r'))];
      if (k < 0.15 || Math.random() > dt * 22 * k) return;
      if (flight.over > 1.6) { puff(jet, 11, { life: 0.45, size: 0.22, grow: 2.6, alpha: 0.18 }); return; }
      // along the road, away from the car
      at.set(...jet.p);
      car.rig.hull.localToWorld(at);
      const a = Math.atan2(at.x - car.pos.x, at.z - car.pos.z) + r() * 1.6, v = 5 + Math.random() * 6;
      fx.smoke.emit(at.x, car.pos.y - flight.over + 0.3, at.z, { vx: car.vel.x * 0.4 + Math.sin(a) * v, vy: 1.1 + Math.random() * 0.9, vz: car.vel.y * 0.4 + Math.cos(a) * v, life: 0.8 + Math.random() * 0.6, size: 0.3, grow: 1.9, color: Math.random() < 0.6 ? white : 0xa79c8b, alpha: 0.22, drag: 2.6 });
    });
  }
}
