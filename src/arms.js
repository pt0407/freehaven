// What the player's arms are doing with whatever is selected: drawing it,
// carrying it, bringing it up, firing, loading and swinging. holds.js does the
// placing; this decides where to. Also the same holds for other people's guns.
import * as THREE from 'three';
import * as H from './holds.js';
import { damp, clamp } from './util.js';
import { WEAPONS, isGun } from './arsenal.js';

const { V, local, GRIPS, GUN, HOLSTER, STANCE, CARRY, SWINGS } = H;
const DRAW = 0.42;           // seconds to get one out
const smooth = (x) => x * x * (3 - 2 * x);
const span = (x, a, b) => smooth(clamp((x - a) / (b - a), 0, 1));
// up from a to b, held, and down from c to d
const hump = (x, a, b, c, d) => span(x, a, b) * (1 - span(x, c, d));

const X = V(1, 0, 0), qa = new THREE.Quaternion();
const holsterOf = (w) => (w.id === 'pistol' ? HOLSTER.hip : w.kind === 'gun' || w.two ? HOLSTER.back : HOLSTER.side);

// ---- loading: where the gun goes and where the free hand goes ----

const lp = (p, d, e, more) => ({
  p: local(p), q: H.facing(true, local(d), local(e)), r: local(more.r), l: local([-0.3, -0.7, -0.8]), twist: more.twist, lean: 0.08,
});
const LOADING = {
  pistol: lp([0.33, 0.04, -0.06], [0.86, -0.2, 0.46], [0, -0.55, 0.83], { r: [-0.2, 0.9, -0.6], twist: 0.1 }),
  rifle: lp([0.26, 0.13, -0.08], [0.88, -0.2, 0.42], [0, -0.45, 0.9], { r: [-0.3, 1, -0.5], twist: 0.5 }),
  shotgun: lp([0.24, 0.13, -0.1], [0.9, -0.14, 0.42], [0, 0.7, 0.72], { r: [-0.3, 1, -0.5], twist: 0.55 }),
};
// the free hand's places: on the gun, in its own space, or on the body
const spot = (at, thumb, fingers) => ({ at: V(...at), thumb: V(...thumb).normalize(), fingers: V(...fingers).normalize() });
const PLACES = {
  pistol: { well: spot([0, -0.085, 0.03], [0, 0, -1], [1, 0.35, 0]), rack: spot([0.004, 0.082, 0.012], [0, 0, 1], [1, -0.15, 0]), back: 0.045 },
  rifle: { well: spot([0, -0.01, -0.15], [0, 0, -1], [1, 0.3, 0]), out: spot([0, -0.16, -0.19], [0, 0, -1], [1, 0.3, 0]), rack: spot([0.028, 0.1, -0.09], [0, 1, 0], [0.4, -0.2, -1]), back: 0.08 },
  shotgun: { well: spot([0, -0.012, -0.17], [0, 0, -1], [1, 0.45, 0]), out: spot([0, -0.08, -0.17], [0, 0, -1], [1, 0.45, 0]) },
};
const BELT = { a: [0.12, -0.17, -0.5], fingers: [0.8, 0.3, -0.45], palm: [0.1, 0.4, 0.9] };
const RELOADS = {
  pistol: [[0, 'fore'], [0.14, 'fore'], [0.34, 'belt'], [0.42, 'belt'], [0.6, 'well'], [0.67, 'well'], [0.78, 'rack'], [0.87, 'racked'], [1, 'fore']],
  rifle: [[0, 'fore'], [0.12, 'well'], [0.24, 'out'], [0.38, 'belt'], [0.46, 'belt'], [0.64, 'out'], [0.73, 'well'], [0.82, 'rack'], [0.9, 'racked'], [1, 'fore']],
};
// a shell at a time, then the pump
function shellTrack(count) {
  const keys = [[0, 'fore']], each = 0.62 / count;
  for (let i = 0; i < count; i++) {
    const t = 0.14 + i * each;
    keys.push([t, 'belt'], [t + each * 0.55, 'out'], [t + each * 0.8, 'well']);
  }
  keys.push([0.82, 'fore'], [0.9, 'pumped'], [1, 'fore']);
  return keys;
}
// when something fresh is in the free hand
const CARRYING = { pistol: [0.38, 0.66], rifle: [0.42, 0.73] };

function place(id, name, body, gun) {
  if (name === 'belt') return { at: body.point(local(BELT.a)), fingers: body.way(local(BELT.fingers)), palm: body.way(local(BELT.palm)) };
  const extra = PLACES[id];
  let s = GRIPS[id].left, back = 0;
  if (name === 'well' || name === 'out') s = extra[name];
  else if (name === 'rack' || name === 'racked') { s = extra.rack; back = name === 'racked' ? extra.back : 0; }
  else if (name === 'pumped') back = 0.09;
  const fingers = s.fingers.clone().applyQuaternion(gun.quaternion), thumb = s.thumb.clone().applyQuaternion(gun.quaternion);
  const palm = V().crossVectors(fingers, thumb);          // left hand
  const at = V(s.at.x, s.at.y, s.at.z + back).applyQuaternion(gun.quaternion).add(gun.position);
  return { at: at.addScaledVector(fingers, -0.072).addScaledVector(palm, -0.028), fingers, palm };
}

// sights: how far ahead of the eye the grip is held, how far the sight line is
// above it, where the rear sight is along the gun, and the eye's distance behind it
export const SIGHTS = {
  pistol: { ahead: 0.36, high: 0.088, rear: 0.02, relief: 0.5, fov: 44 },
  rifle: { ahead: 0.24, high: 0.171, rear: -0.02, relief: 0.22, fov: 42 },
  shotgun: { ahead: 0.23, high: 0.105, rear: -0.05, relief: 0.18, fov: 50 },
};

// where the eye is, from the head
export function eyeOf(person, yaw, out) {
  person.bones.Head.updateWorldMatrix(true, false);
  person.bones.Head.getWorldPosition(out);
  out.x += Math.sin(yaw) * 0.09;
  out.z += Math.cos(yaw) * 0.09;
  out.y += 0.07;
  return out;
}

// ---- the player ----

export class Arms {
  constructor(arsenal) {
    this.arsenal = arsenal;
    this.game = arsenal.game;
    this.#ahead();
    this.state = H.blank();
    this.want = H.blank();
    this.tmp = H.blank();
    this.reset();

    const dark = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, metalness: 0.7, roughness: 0.45 });
    const red = new THREE.MeshStandardMaterial({ color: 0x8e1f1b, roughness: 0.55 });
    this.spares = {
      pistol: new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.105, 0.032), dark),
      rifle: new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.18, 0.062), dark),
      shotgun: new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.066, 8), red),
    };
    for (const m of Object.values(this.spares)) { m.visible = false; this.game.scene.add(m); }
    this.spent = new THREE.Mesh(this.spares.pistol.geometry, dark);
    this.spent.visible = false;
    this.game.scene.add(this.spent);
  }

  reset() {
    this.wr = 0; this.wl = 0;
    this.id = null; this.prev = null;
    this.draw = 1;
    this.guard = 0;
    this.hot = 0;
    this.raised = 0;
    this.fall = null;
  }

  hide() {
    for (const m of Object.values(this.spares || {})) m.visible = false;
  }

  update(dt, w, gunUp) {
    const p = this.game.player, person = p.person;
    this.hide();
    this.#drop(dt);
    if (this.id !== w.id) {
      this.prev = this.id;
      this.draw = this.id ? 0 : 1;
      this.id = w.id;
      this.hot = 0;
      this.guard = 0;
    }
    this.draw = Math.min(1, this.draw + dt / DRAW);
    const swing = this.arsenal.swing?.w === w ? this.arsenal.swing : null;
    if (swing) this.guard = 1.8;
    this.guard = Math.max(0, this.guard - dt);
    this.hot = Math.max(0, this.hot - dt);
    // the hands are busy with a bandage or a sandwich
    if (p.using) { this.wr = this.wl = 0; return; }

    // the old one goes away before the new one comes out
    const stowing = this.draw < 0.45 && this.prev;
    const shown = stowing ? WEAPONS.find((x) => x.id === this.prev) : w;
    if (shown.kind === 'fists') this.#fists(dt, swing);
    else if (this.draw < 1) this.#drawing(dt, shown, stowing);
    else if (isGun(w)) this.#gun(dt, w, gunUp);
    else this.#melee(dt, w, swing);
  }

  // move toward the pose wanted, and toward taking hold of it
  #settle(dt, want, right, left, rate) {
    const engage = (now, to) => now + (to - now) * damp(to > now ? 18 : 9, dt);
    if (this.wr < 0.05 && this.wl < 0.05) H.mix(want, want, 0, this.state);
    else H.mix(this.state, want, damp(rate, dt), this.state);
    this.wr = engage(this.wr, right);
    this.wl = engage(this.wl, left);
    return this.state;
  }

  // the frame his hands work in; through his own eyes it rides up into view
  #frame(yaw, pitch = 0) {
    const p = this.game.player, body = H.frame(p.person, yaw, pitch);
    if (p.first) body.origin.add(V(Math.sin(p.camYaw) * 0.14, 0.24, Math.cos(p.camYaw) * 0.14));
    return body;
  }

  // trunk first, since the frame hangs from the shoulders
  #trunk(st, weight, pitch = 0) {
    const p = this.game.player, person = p.person;
    const side = V(-Math.cos(p.yaw), 0, Math.sin(p.yaw));
    H.twist(person, st.twist * weight);
    person.lean('Spine1', side, (pitch * 0.45 - st.lean) * weight);
  }

  // take the weapon in the hands as `st` says, curled and in contact
  #take(w, st, body) {
    const person = this.game.player.person, model = this.arsenal.models[w.id], spec = GRIPS[w.id];
    model.visible = true;
    if (this.wr > 0.001) {
      const q = body.turn.clone().multiply(st.q);
      const at = body.point(st.p).sub(spec.right.at.clone().applyQuaternion(q));
      H.onGrip(person, 'R', spec.right, at, q, body.way(st.r), this.wr);
    }
    const trigger = spec.gun && this.game.player.shooting > 1.32;
    H.curl(person, 'R', trigger ? H.WRAP : spec.curlR);
    H.inHand(person, w.id, model);
    return model;
  }

  #support(w, st, body, model) {
    const person = this.game.player.person, spec = GRIPS[w.id];
    if (!spec.left || this.wl <= 0.001) return;
    H.onGrip(person, 'L', spec.left, model.position, model.quaternion, body.way(st.l), this.wl);
    H.curl(person, 'L', spec.curlL, this.wl);
  }

  #drawing(dt, w, stowing) {
    const p = this.game.player;
    const k = stowing ? this.draw / 0.45 : (this.draw - (this.prev ? 0.45 : 0)) / (this.prev ? 0.55 : 1);
    const home = holsterOf(w), ready = isGun(w) ? GUN[w.id].ready : STANCE[w.id];
    const out = H.mix(home, ready, smooth(stowing ? 1 - k : k), this.tmp);
    const st = this.#settle(dt, out, 1, stowing || k < 0.6 || !GRIPS[w.id].left ? 0 : 1, 26);
    this.#trunk(st, this.wr);
    const body = this.#frame(p.yaw);
    this.#support(w, st, body, this.#take(w, st, body));
  }

  #gun(dt, w, gunUp) {
    const p = this.game.player, person = p.person;
    const load = p.reloading ? clamp(1 - p.reloading / w.reload, 0, 1) : 0;
    const up = gunUp || load > 0;
    if (up) this.hot = 2.6;
    this.raised += ((up ? 1 : 0) - this.raised) * damp(14, dt);
    const long = w.id !== 'pistol', speed = Math.hypot(p.vel.x, p.vel.z);
    const set = GUN[w.id];
    const kick = p.kick || 0;
    let want, right = 1, left = 1, rate = 14;
    if (up) want = set.aim;
    else if (long) { want = speed > 4.4 ? set.run : set.ready; rate = 9; } else {
      want = set.ready;
      right = left = this.hot > 0 || p.first ? 1 : 0;
      rate = 9;
    }
    const out = H.mix(want, want, 0, this.tmp);
    if (load > 0) {
      H.mix(out, LOADING[w.id], hump(load, 0, 0.14, 0.86, 1), out);
      if (this.was < 0.66 && load >= 0.66 && w.id !== 'shotgun') this.game.sound.tone(900, 0.04, 0.08, 600);
      rate = 22;
    }
    // the kick: back into him, muzzle up
    if (kick > 0 && up) {
      const k = kick * kick;
      out.p.z += k * (w.id === 'shotgun' ? 0.09 : w.id === 'rifle' ? 0.035 : 0.05);
      out.p.y += k * (w.id === 'pistol' ? 0.025 : 0.008);
      out.q.premultiply(qa.setFromAxisAngle(X, k * (w.id === 'shotgun' ? 0.3 : w.id === 'rifle' ? 0.06 : 0.3)));
      out.lean -= k * (w.id === 'shotgun' ? 0.16 : 0.03);
      rate = 38;
    }
    const st = this.#settle(dt, out, right, left, rate);
    const aim = V().copy(p.aimPoint).sub(V(p.pos.x, p.pos.y + (p.low ? 1.0 : 1.42), p.pos.z)).normalize();
    const pitch = Math.asin(clamp(aim.y, -0.9, 0.9)) * this.raised;
    this.#trunk(st, this.wr, pitch);
    // the cheek comes down to a long gun
    if (long && up) person.lean('Neck', V(-Math.cos(p.yaw), 0, Math.sin(p.yaw)), -0.14 * this.raised);
    const off = Math.atan2(aim.x, aim.z) - p.yaw;
    const yaw = p.yaw + clamp(Math.atan2(Math.sin(off), Math.cos(off)), -0.5, 0.5) * this.raised;
    const body = this.#frame(yaw, pitch);
    let held = st;
    if (load === 0 && p.first && speed < 5) held = this.#carried(w, st, body, kick * kick);
    if (load === 0 && p.sightK > 0.001) held = this.#sighted(w, held, body, kick * kick);
    // down the sights the shoulders sink out of frame, so the arms rise from below
    if (p.sightK > 0.001) this.#lower(p.sightK);
    const model = this.#take(w, held, body);

    if (load > 0) this.#loading(w, load, st, body, model);
    else if (w.id === 'shotgun') {
      // work the pump between shots
      const since = w.rate - p.cooldown, pump = p.shooting > 0 && p.cooldown > 0 ? hump(since, 0.2, 0.34, 0.38, 0.52) : 0;
      if (pump > 0 && this.wl > 0.5) {
        const s = GRIPS.shotgun.left;
        H.onGrip(person, 'L', { at: V(s.at.x, s.at.y, s.at.z + 0.09 * pump), thumb: s.thumb, fingers: s.fingers }, model.position, model.quaternion, body.way(st.l), this.wl);
        H.curl(person, 'L', GRIPS.shotgun.curlL, this.wl);
      } else this.#support(w, st, body, model);
    } else this.#support(w, st, body, model);
    this.was = load;
  }

  // down the sights the gun is drawn over his own sleeves, not buried in them
  #ahead() {
    const { game } = this, renderer = game.renderer, gl = renderer.getContext();
    const [near, far] = renderer.capabilities.reversedDepthBuffer ? [0.98, 1] : [0, 0.02];
    const on = () => { if (game.player.sightK > 0.5) gl.depthRange(near, far); };
    const off = () => gl.depthRange(0, 1);
    for (const model of Object.values(this.arsenal.models)) {
      model.traverse((o) => { if (o.isMesh) { o.onBeforeRender = on; o.onAfterRender = off; } });
    }
  }

  #lower(k) {
    const p = this.game.player;
    for (const [name, out] of [['R_UpperArm', 1], ['L_UpperArm', -1]]) {
      const by = V(Math.sin(p.camYaw) * 0.09 - Math.cos(p.camYaw) * 0.03 * out, -0.17, Math.cos(p.camYaw) * 0.09 + Math.sin(p.camYaw) * 0.03 * out);
      p.person.shift(name, by.multiplyScalar(k));
    }
  }

  // through his own eyes a gun not yet raised sits low and to the right
  #carried(w, st, body, kick) {
    const [ahead, right, down] = w.id === 'pistol' ? [0.44, 0.11, 0.17] : [0.31, 0.13, 0.2];
    return this.#onView(st, body, kick, ahead, right, -down, 1);
  }

  // bring the sights up to the eye: the gun is set on the line of sight itself
  #sighted(w, st, body, kick) {
    const s = SIGHTS[w.id];
    const out = this.#onView(st, body, kick, s.ahead, 0, -s.high, this.game.player.sightK);
    // elbows down and out of the picture
    out.r.lerp(H.local([-0.1, 0.45, -1]), this.game.player.sightK);
    out.l.lerp(H.local([-0.1, -0.45, -1]), this.game.player.sightK);
    return out;
  }

  // the grip placed by where he is looking: so far ahead, right and up
  #onView(st, body, kick, ahead, right, up, k) {
    const p = this.game.player;
    const eye = eyeOf(p.person, p.camYaw, V());
    const flat = Math.cos(p.camPitch);
    const dir = V(Math.sin(p.camYaw) * flat, -Math.sin(p.camPitch), Math.cos(p.camYaw) * flat);
    const top = V(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
    const grip = eye.addScaledVector(dir, ahead - kick * 0.05).addScaledVector(top, up + kick * 0.012)
      .addScaledVector(V(-Math.cos(p.camYaw), 0, Math.sin(p.camYaw)), right);
    const back = body.turn.clone().invert();
    const out = H.mix(st, st, 0, this.tmp);
    out.p.lerp(grip.sub(body.origin).applyQuaternion(back), k);
    out.q.slerp(back.multiply(H.facing(true, dir, top)).multiply(qa.setFromAxisAngle(X, kick * 0.12)), k);
    return out;
  }

  #loading(w, load, st, body, model) {
    const p = this.game.player, person = p.person, id = w.id;
    const i = p.weapon;
    const track = id === 'shotgun' ? shellTrack(clamp(Math.min(w.mag - p.mags[i], p.ammo[i]), 1, 4)) : RELOADS[id];
    let n = 1;
    while (n < track.length - 1 && load > track[n][0]) n++;
    const [t0, from] = track[n - 1], [t1, to] = track[n];
    const k = span(load, t0, t1);
    const a = place(id, from, body, model), b = place(id, to, body, model);
    a.at.lerp(b.at, k);
    a.fingers.lerp(b.fingers, k).normalize();
    a.palm.lerp(b.palm, k).normalize();
    H.setHand(person, 'L', a.at, a.fingers, a.palm, body.way(st.l), 1);
    H.curl(person, 'L', from === 'rack' || to === 'racked' ? H.FIST : [0.4, 0.6, 0.7, 0.75, 0.8]);
    this.wl = 1;
    // a look down at what the hands are doing
    person.lean('Neck', V(-Math.cos(p.yaw), 0, Math.sin(p.yaw)), -0.22 * hump(load, 0.05, 0.2, 0.75, 0.95));

    const fresh = id === 'shotgun' ? (to === 'out' || (to === 'well' && from === 'out')) : load > CARRYING[id][0] && load < CARRYING[id][1];
    const spare = this.spares[id];
    if (fresh) {
      const hand = H.handNow(person, 'L');
      spare.visible = true;
      spare.position.copy(hand.wrist).addScaledVector(hand.fingers, 0.075).addScaledVector(hand.palm, 0.03);
      spare.quaternion.copy(model.quaternion);
      if (id === 'shotgun') spare.rotateX(Math.PI / 2);
    }
    // the empty one falls out
    const at = id === 'pistol' ? 0.14 : 0.24;
    if (id !== 'shotgun' && this.was < at && load >= at) {
      this.spent.geometry = spare.geometry;
      this.spent.position.copy(place(id, id === 'pistol' ? 'well' : 'out', body, model).at);
      this.spent.quaternion.copy(model.quaternion);
      this.spent.visible = true;
      this.fall = { vy: 0, t: 0 };
    }
  }

  #drop(dt) {
    const fall = this.fall;
    if (!fall) return;
    const m = this.spent;
    fall.t += dt;
    if (fall.t > 4) { m.visible = false; this.fall = null; return; }
    const floor = this.game.world.floorAt(m.position.x, m.position.z) + 0.02;
    if (m.position.y <= floor) return;
    fall.vy -= 10 * dt;
    m.position.y = Math.max(floor, m.position.y + fall.vy * dt);
    m.rotateX(dt * 7);
    if (m.position.y === floor) { m.rotation.set(Math.PI / 2, 0, 0); this.game.sound.tone(1900, 0.03, 0.06); }
  }

  #melee(dt, w, swing) {
    const p = this.game.player, person = p.person;
    const thrown = w.kind === 'throw' && (this.arsenal.counts <= 0 || (swing && swing.done));
    let want, right = 1, left = 0, rate = 12;
    if (swing) {
      const keys = SWINGS[w.two ? `${swing.type}2` : swing.type];
      want = H.along(keys, swing.t, STANCE[w.id], this.want);
      left = w.two ? 1 : 0;
      rate = 60;
    } else if (this.guard > 0 && !thrown) {
      want = STANCE[w.id];
      left = w.two && this.guard > 0.3 ? 1 : 0;
    } else if (p.first) {
      // through his own eyes it is held up, where it can be seen
      want = STANCE[w.id];
      left = w.two ? 1 : 0;
    } else if (w.two) {
      want = CARRY[w.id];
    } else {
      want = STANCE[w.id];
      right = 0;
    }
    if (w.kind === 'throw' && this.arsenal.counts <= 0 && !swing) { this.wr = 0; return; }
    const st = this.#settle(dt, want, right, left, rate);
    this.#trunk(st, this.wr);
    const body = this.#frame(p.yaw);
    const model = this.#take(w, st, body);
    this.#support(w, st, body, model);
    if (thrown) model.visible = false;
    if (swing?.type === 'hurl') {
      // the free arm points the way, then drags back through
      const out = hump(swing.t, 0.05, 0.28, 0.4, 0.62);
      H.fist(person, body, 'L', [0.52, -0.16, 0.02], [1, 0, 0], [0, 0, -1], [0, -0.6, -1], out);
      H.curl(person, 'L', H.OPEN, out);
    }
  }

  #fists(dt, swing) {
    const p = this.game.player, person = p.person;
    const on = !!swing || this.guard > 0 && this.arsenal.finger < 0.05;
    this.wr += ((on ? 1 : 0) - this.wr) * damp(on ? 22 : 8, dt);
    this.wl = this.wr;
    if (this.wr < 0.01) return;
    const t = swing ? swing.t : 1, side = swing?.left ? -1 : 1;
    if (swing && this.swung !== swing) {
      this.swung = swing;
      this.count = (this.count || 0) + 1;
    }
    const hook = swing && this.count % 3 === 0;
    const load = hump(t, 0, 0.2, 0.2, 0.34), ext = hump(t, 0.2, 0.46, 0.56, 0.92);
    H.twist(person, (side > 0 ? -0.6 : 0.4) * ext * this.wr + side * load * 0.2);
    person.lean('Spine1', V(-Math.cos(p.yaw), 0, Math.sin(p.yaw)), -0.13 * ext);
    const body = this.#frame(p.yaw);
    for (const [arm, s] of [['R', 1], ['L', -1]]) {
      const mine = swing && s === side;
      const guard = s > 0 ? [0.25, 0.11, 0.02] : [0.3, -0.1, 0.05];
      let at = guard, fingers = [0.5, -0.12 * s, 0.85], palm = [0, -s, 0], pole = [0, 0.55 * s, -1];
      if (mine) {
        const back = hook ? [0.2, 0.36 * s, 0.02] : [0.16, 0.17 * s, -0.03];
        const hit = hook ? [0.44, -0.04 * s, 0.07] : [0.6, 0.02 * s, 0.05];
        at = guard.map((g, i) => g + (back[i] - g) * load + (hit[i] - g) * ext);
        // a hook swings out round the side on the way
        if (hook) at[1] += s * 0.24 * Math.sin(clamp((t - 0.2) / 0.36, 0, 1) * Math.PI);
        fingers = fingers.map((g, i) => g + ((hook ? [0.35, -s, 0] : [1, 0, 0.04])[i] - g) * ext);
        palm = palm.map((g, i) => g + ([0, 0, -1][i] - g) * ext);
        if (hook) pole = pole.map((g, i) => g + ([0, s, 0.1][i] - g) * ext);
      }
      H.fist(person, body, arm, at, fingers, palm, pole, this.wr);
    }
  }
}

// ---- other people ----

// two hands on a pistol, pointed along `aim`; `k` 0..1 as it comes up
export function aimPistol(person, model, aim, k = 1, kick = 0) {
  if (k <= 0) return;
  const yaw = Math.atan2(aim.x, aim.z), pitch = Math.asin(clamp(aim.y, -0.8, 0.8));
  const st = GUN.pistol.aim, spec = GRIPS.pistol;
  H.twist(person, st.twist * k);
  const body = H.frame(person, yaw, pitch);
  const out = st.p.clone();
  out.z += kick * 0.05;
  const q = body.turn.clone().multiply(qa.setFromAxisAngle(X, kick * 0.3)).multiply(st.q);
  const at = body.point(out).sub(spec.right.at.clone().applyQuaternion(q));
  H.onGrip(person, 'R', spec.right, at, q, body.way(st.r), k);
  H.curl(person, 'R', H.TRIGGER);
  H.inHand(person, 'pistol', model);
  H.onGrip(person, 'L', spec.left, model.position, model.quaternion, body.way(st.l), k);
  H.curl(person, 'L', H.WRAP, k);
}
