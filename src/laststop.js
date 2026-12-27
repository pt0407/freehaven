// Mission one, "Last Stop". Rafa comes in at Astor Place and rides or walks to
// East 7th, where the movers are already carrying a neighbour's things out to
// their van. Crane drives up, the bat is behind the door, and on the way to
// Dee's two of his men pull out after him.
import * as THREE from 'three';
import { setHand, curl } from './holds.js';
import { hipsOf, seatOf, seatPose } from './occupants.js';
import { wrap } from './util.js';

const GREEN = 0x2f6b4a;
const BAT = 4;
const face = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const CARDBOARD = new THREE.MeshStandardMaterial({ color: 0xa47c4e, roughness: 0.92 });
const BOX = new THREE.BoxGeometry(0.48, 0.36, 0.4);
const GRIP = [0.2, 0.3, 0.35, 0.35, 0.4];

// the street's middle line moved over to the driver's own side of it
function lane(route, side) {
  const pts = route.map(([x, z]) => ({ x, z }));
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return { x: p.x - dz / l * side, z: p.z + dx / l * side };
  });
}

// move a car the story drives one step toward a point, at about `want`
function steer(g, car, to, want, dt, mindOthers = true) {
  const turn = wrap(Math.atan2(to.x - car.pos.x, to.z - car.pos.z) - car.yaw);
  if (car.pace > 0.3 || want > 0.3) car.yaw += turn * Math.min(1, dt * 3.6);
  if (Math.abs(turn) > 0.35) want = Math.min(want, 5);
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  if (mindOthers) {
    for (const other of g.fleet.cars) {
      if (other === car) continue;
      const dx = other.pos.x - car.pos.x, dz = other.pos.z - car.pos.z;
      const along = dx * fx + dz * fz;
      if (along > 0 && along < car.halfL + other.halfL + 7 && Math.abs(dx * fz - dz * fx) < car.halfW + 0.8) {
        want = Math.min(want, Math.max(0, (along - car.halfL - other.halfL - 1) * 1.3));
      }
    }
    // never sit behind something for good
    car.stuck = want < 0.6 ? (car.stuck || 0) + dt : 0;
    if (car.stuck > 6) want = 3;
  }
  car.pace += Math.max(-10 * dt, Math.min(4 * dt, want - car.pace));
  car.vel.set(fx * car.pace, fz * car.pace);
  car.pos.x += car.vel.x * dt;
  car.pos.z += car.vel.y * dt;
  car.pos.y = g.world.floorAt(car.pos.x, car.pos.z, car.pos.y);
}

// drive a route to its end and stop there
export function cruise(g, car, route, { top = 11, side = 2, mind = true } = {}) {
  const path = lane(route, side);
  const last = path[path.length - 1];
  const drive = { done: false, end: last };
  let i = 0;
  car.type = 'script';
  car.pace = 0;
  car.ai = (dt) => {
    const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
    while (i < path.length - 1) {
      const dx = path[i].x - car.pos.x, dz = path[i].z - car.pos.z, d = Math.hypot(dx, dz);
      if (d < 5 || (d < 14 && dx * fx + dz * fz < 0)) i++;
      else break;
    }
    const left = flat(car.pos, last);
    if (i >= path.length - 1 && (left < 2.5 || (left < 9 && (last.x - car.pos.x) * fx + (last.z - car.pos.z) * fz < 0))) drive.done = true;
    steer(g, car, path[i], drive.done ? 0 : Math.min(top, 1.5 + left * 0.7), dt, mind);
  };
  return drive;
}

// hold a box to the chest, a hand under each side
function carry(ped, box) {
  const fx = Math.sin(ped.yaw), fz = Math.cos(ped.yaw), rx = -fz, rz = fx;
  box.position.set(ped.pos.x + fx * 0.37, ped.pos.y + 1.1, ped.pos.z + fz * 0.37);
  box.rotation.set(0, ped.yaw, 0);
  const fingers = new THREE.Vector3(fx, 0, fz);
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const out = new THREE.Vector3(rx * s, 0, rz * s);
    const wrist = box.position.clone().addScaledVector(out, 0.27).addScaledVector(fingers, -0.07);
    wrist.y -= 0.1;
    setHand(ped.person, side, wrist, fingers, out.clone().negate(), out.clone().setY(-1), 1);
    curl(ped.person, side, GRIP);
  }
}

export function* lastStop(story) {
  const g = story.game, p = g.player, run = story.run;
  const stoop = story.spotAt('walkup', 0);
  const rafa = story.spotAt('walkup', 4.6), from = story.spotAt('arrive');
  const along = Math.atan2(stoop.fx, stoop.fz);
  const beside = (down, out) => story.spotAt('walkup', down, out);
  const kerbside = (place, s) => {
    const at = g.nav.point(place.edge, 1, place.s + s, place.kerb - 1.2);
    return { x: at.x, z: at.z };
  };
  const stage = story.stage || 0;
  const cast = [];
  const person = (model, at, yaw, how) => {
    const ped = story.person(model, at.x, at.z, yaw, how);
    cast.push(ped);
    return ped;
  };
  const prop = (mesh) => {
    mesh.castShadow = true;
    g.scene.add(mesh);
    story.props.push(mesh);
    return mesh;
  };
  const stacked = (at, y, yaw) => {
    const box = prop(new THREE.Mesh(BOX, CARDBOARD));
    box.position.set(at.x, g.world.floorAt(at.x, at.z) + 0.18 + y, at.z);
    box.rotation.y = yaw;
    return box;
  };
  // failed: nobody from the last try is left standing about
  run.after = () => {
    if (story.done > 0) return;
    for (const ped of cast) if (g.crowd.peds.includes(ped)) g.crowd.remove(ped);
    for (const car of story.cars) if (car !== p.car && g.fleet.cars.includes(car)) g.fleet.remove(car);
  };
  // tried again from the stoop: the scene is set behind a black card
  if (stage > 0) {
    story.cut('CHAPTER ONE', 'East 7th Street');
    yield story.wait(0.5);
  }

  // ---- what is happening on East 7th, set out before he gets there ----
  const marisol = person('female_adult_11', stoop, along + Math.PI);
  run.watch = () => (!marisol.alive ? 'Marisol was hurt' : null);
  const parked = kerbside(stoop, -9);
  const lent = story.car('sentinel', parked.x, parked.z, along, { paint_color: 'blue' });
  lent.taken = true;
  let kurt = null, donnie = null, van = null, crate = null;
  if (stage < 2) {
    const k = { x: stoop.x + stoop.fx * 1.7, z: stoop.z + stoop.fz * 1.7 };
    kurt = person('male_adult_11', k, face(k, stoop), { tint: GREEN, hp: 80 });
    marisol.yaw = face(stoop, k);
    const at = kerbside(stoop, 8);
    van = story.car('hauler', at.x, at.z, along, { paint_color: 'green' });
    const door = beside(-4, -1.5);
    const tail = { x: van.pos.x - stoop.fx * (van.halfL + 0.7), z: van.pos.z - stoop.fz * (van.halfL + 0.7) };
    donnie = person('male_adult_05', door, face(door, tail), { tint: GREEN, hp: 80 });
    crate = prop(new THREE.Mesh(BOX, CARDBOARD));
    // to the van with a box, back for the next
    let to = 'van', wait = 0.4, loaded = 0;
    donnie.brain = (ped, dt) => {
      const goal = to === 'van' ? tail : door;
      if (wait > 0) {
        wait -= dt;
        ped.walkTo(ped.pos.x, ped.pos.z, 0, dt, g.world);
        ped.yaw += wrap((to === 'van' ? face(ped.pos, goal) : ped.yaw) - ped.yaw) * Math.min(1, dt * 6);
        return;
      }
      if (ped.walkTo(goal.x, goal.z, 1.15, dt, g.world) > 0.55) return;
      if (to === 'van') {
        crate.visible = false;
        if (loaded < 4) stacked({ x: tail.x + stoop.fx * 0.45, z: tail.z + stoop.fz * 0.45 }, (loaded % 2) * 0.37, along + loaded++ * 0.2);
        to = 'door';
      } else {
        crate.visible = true;
        to = 'van';
      }
      wait = 1.1;
    };
    donnie.after = () => { if (crate.visible) carry(donnie, crate); };
    // Mrs. Vega, and what is already out on the pavement
    const v = beside(-2.4, -0.4);
    person('female_adult_01', v, face(v, stoop));
    for (const [a, o, y, t] of [[-1.4, -0.9, 0, 0.2], [-1.9, -0.8, 0, 1.1], [-1.65, -0.85, 0.37, 0.5], [3.2, -1.1, 0, 0.9]]) stacked(beside(a, o), y, along + t);
    for (const [a, o, model] of [[7, -1.3, 'female_adult_03'], [-7, -1.2, 'male_adult_08']]) {
      const spot = beside(a, o);
      person(model, spot, face(spot, stoop));
    }
  }
  const pawn = story.spotAt('pawn');
  const dee = person('female_adult_09', pawn, face(pawn, story.spotAt('pawn', 0, 4)));

  if (stage === 0) {
    yield* arrive(story, { from, rafa, stoop });
    // ---- the stoop ----
    story.objective('Get to Marisol’s building');
    yield story.reach(rafa, 26);
  }

  if (stage < 2) {
    story.stage = 1;
    if (stage > 0) story.uncut();
    story.objective('Get to Marisol’s building');
    story.say(['marisol', 'That was her mother’s chair. You put it down.'],
      ['donnie', 'Take it up with the office, lady.']);
    // seeing him coming, the one with the box comes to stand by the other
    const close = story.reach(stoop, 8);
    const back = beside(-0.4, 1.9);
    let coming = false;
    yield () => {
      if (!coming && flat(p.at, stoop) < 20) {
        coming = true;
        donnie.brain = (ped, dt) => {
          if (ped.walkTo(back.x, back.z, flat(ped.pos, back) > 0.45 ? 1.35 : 0, dt, g.world) < 0.5) ped.yaw += wrap(face(ped.pos, p.pos) - ped.yaw) * Math.min(1, dt * 6);
        };
      }
      return !p.car && !g.boarding.busy && close();
    };
    donnie.brain = donnie.idle;
    story.destination = null;
    story.objective('');
    p.yaw = p.camYaw = face(p.pos, kurt.pos);
    kurt.yaw = face(kurt.pos, p.pos);
    story.cinema(true, { marisol, kurt, donnie });
    yield story.say(['marisol', 'I told you. Mrs. Vega has a lease. You do not touch her things.'],
      ['kurt', 'Lease was with the old owner. Box goes in the van.'],
      ['rafa', 'Put it down.'],
      ['kurt', 'Who’s this? The help?'],
      ['marisol', 'My nephew. Rafa, do not...'],
      ['donnie', 'Yeah, Rafa. Do not.']);
    story.cinema(false);

    // Donnie drops what he is holding
    if (crate.visible) {
      crate.position.y = g.world.floorAt(crate.position.x, crate.position.z) + 0.18;
      crate.rotation.z = 0.3;
    }
    donnie.after = null;
    story.fighting = true;
    story.provoke(kurt);
    story.provoke(donnie);
    story.objective('Run the movers off the stoop');
    g.hud.toast('Left click to hit.  X rolls out of the way');
    yield () => !kurt.fighting && !donnie.fighting;

    story.fighting = false;
    story.objective('');

    // ---- Crane ----
    // he comes up with the traffic and leaves his car in the lane
    const laneSide = (s) => {
      const at = g.nav.point(stoop.edge, 1, stoop.s + s, stoop.kerb - 3.7);
      return { x: at.x, z: at.z };
    };
    const far = laneSide(-55), near = laneSide(1.5);
    const sedan = story.car('outrider', far.x, far.z, along, { paint_color: 'black' });
    sedan.riders = [{ seat: 'driver', name: 'male_adult_01', tint: GREEN, person: null, stays: true },
      { seat: 'passenger', name: 'male_adult_09', tint: 0x23232a, person: null, stays: true }];
    const pulling = cruise(g, sedan, [[far.x, far.z], [near.x, near.z]], { top: 9, side: 0, mind: false });
    story.say(['marisol', 'That is his car. That is Crane.']);
    let waited = 0;
    yield (dt) => pulling.done || (waited += dt) > 12;
    sedan.vel.set(0, 0);
    sedan.pace = 0;
    sedan.ai = null;
    const step = (seat, hp) => {
      const ped = g.occupants.climbOut(sedan, seat, 'flee');
      if (!ped) return null;
      ped.keep = true;
      ped.hp = hp;
      cast.push(ped);
      story.people.push(ped);
      ped.idle = (q, dt) => q.walkTo(q.pos.x, q.pos.z, 0, dt, g.world);
      ped.brain = ped.idle;
      return ped;
    };
    const crane = step('passenger', 400), brick = step('driver', 170);
    yield story.wait(1.8);
    // Crane at the front where he can be seen, his man a step back and wide
    const by = beside(5, 1.8), by2 = beside(3.8, 0.3);
    for (const [ped, spot] of [[brick, by], [crane, by2]]) ped.brain = (q, dt) => {
      if (q.walkTo(spot.x, spot.z, flat(q.pos, spot) > 0.4 ? 1.4 : 0, dt, g.world) < 0.5) q.yaw += wrap(face(q.pos, p.pos) - q.yaw) * Math.min(1, dt * 6);
    };
    let walked = 0;
    yield (dt) => (flat(brick.pos, by) < 0.8 && flat(crane.pos, by2) < 0.8) || (walked += dt) > 9;
    p.yaw = p.camYaw = face(p.pos, crane.pos);
    story.cinema(true, { crane, brick, marisol });
    yield story.say(['crane', 'Two of mine, on a public sidewalk. Rafa Ortega. Four years, and you’re already expensive again.'],
      ['rafa', 'Take your van and go.'],
      ['crane', 'Brick. Explain the neighborhood to them.'],
      ['marisol', 'Rafa! Lou keeps a bat behind the door. Take it!']);
    story.cinema(false);

    // the bat is by the door; Brick does not wait for him to get it
    const spot = beside(-0.6, -1.6);
    const bat = prop(g.arsenal.models.bat.clone(true));
    bat.visible = true;
    bat.position.set(spot.x, g.world.floorAt(spot.x, spot.z) + 0.55, spot.z);
    bat.rotation.set(Math.PI / 2 - 0.18, along, 0);
    const taken = () => { bat.removeFromParent(); p.select(BAT); };
    const offer = story.offer(spot, 1.9, 'Take Lou’s bat', taken);
    story.objective('Put Brick down. Lou’s bat is by the door');
    story.destination = { x: spot.x, z: spot.z };
    story.fighting = true;
    let lead = 2.2;
    yield (dt) => {
      if (p.weapon === BAT && story.destination) story.destination = null;
      if (lead > 0 && (lead -= dt) <= 0) story.provoke(brick);
      return lead <= 0 && !brick.fighting;
    };
    story.withdraw(offer);
    bat.removeFromParent();
    story.destination = null;
    story.fighting = false;
    story.objective('');
    p.select(0);

    // Crane walks back to his own car and drives it away
    story.cinema(true, { crane, marisol });
    crane.yaw = face(crane.pos, p.pos);
    yield story.say(['crane', 'This block is sold, Rafa. You’re only the last one to hear.']);
    story.cinema(false);
    const wheel = g.occupants.beside(sedan, 'driver', 0.6);
    let slow = 0, gone = false;
    const leave = () => {
      if (gone) return;
      gone = true;
      if (g.crowd.peds.includes(crane)) g.crowd.remove(crane);
      sedan.riders = [{ seat: 'driver', name: 'male_adult_09', tint: 0x23232a, person: null, stays: true }];
      const off = laneSide(95);
      cruise(g, sedan, [[sedan.pos.x, sedan.pos.z], [off.x, off.z]], { top: 12, side: 0, mind: false });
    };
    crane.brain = (q, dt) => {
      if (q.walkTo(wheel.x, wheel.z, 1.6, dt, g.world) < 0.7 || (slow += dt) > 8) leave();
    };
    yield story.say(['marisol', 'You fight like your mother. Badly, but all the way to the end.'],
      ['rafa', 'He’ll be back with more.'],
      ['marisol', 'He wants my books. Forty years of rent, every name. With those, nobody here can be put out.'],
      ['marisol', 'Dee Ellison on Avenue B owes me. Go see her. Take my car, the keys are in it.'],
      ['rafa', 'You’re giving me the car?'],
      ['marisol', 'Lending. Bring it back with all its doors.']);
    story.stage = 2;
  } else story.uncut();

  // ---- the drive to Dee's, with company ----
  const door = { x: pawn.x, z: pawn.z };
  story.objective('Take Marisol’s car to Dee’s on Avenue B');
  story.destination = { x: lent.pos.x, z: lent.pos.z };
  yield () => !!p.car;
  story.destination = { ...door };
  const start = { x: p.car.pos.x, z: p.car.pos.z };
  yield () => flat(p.at, start) > 22 || flat(p.at, door) < 45;
  yield* tail(story, cast, start);

  story.objective('Get out and talk to Dee');
  story.destination = { ...door };
  yield () => !p.car && flat(p.pos, dee.pos) < 3.2;
  story.destination = null;
  story.objective('');
  dee.yaw = face(dee.pos, p.pos);
  p.yaw = p.camYaw = face(p.pos, dee.pos);
  story.cinema(true, { dee });
  yield story.say(['dee', 'So you’re the nephew. Smaller than she made you sound.'],
    ['rafa', 'She says you owe her.'],
    ['dee', 'Everybody on Seventh owes everybody. Here’s mine: three-fifty, and my counter’s open to you.'],
    ['dee', 'Crane does not forget a face. Buy something before you need it.']);
  story.cinema(false);
  story.stage = 0;
  story.pass(350);
}

// ---- in from Astor Place ----

function* arrive(story, { from, rafa, stoop }) {
  const g = story.game, p = g.player;
  const drop = story.spotAt('walkup', 30);
  const kerb = (place, s) => {
    const at = g.nav.point(place.edge, 1, place.s + s, place.kerb - 1.2);
    return { x: at.x, z: at.z };
  };
  const wait = kerb(from, 3.5);
  const cab = story.car('taxi', wait.x, wait.z, Math.atan2(from.fx, from.fz), { paint_color: 'yellow' });
  cab.riders = [{ seat: 'driver', name: 'male_adult_04', tint: null, person: null, stays: true }];

  story.place(from.x, from.z, face(from, wait));
  g.hud.banner('CHAPTER ONE: HOLDOUTS', 'Astor Place, New York. Four years away.', '#ffcf3f', 5);
  const heard = story.said;
  story.said = false;
  if (heard) yield story.wait(1);
  story.uncut();
  yield story.say(...(heard ? [] : [['voicemail', 'Rafa. It’s your aunt. Listen. Don’t send money this time.'],
    ['voicemail', 'Come. East Seventh, same door. And don’t tell me you’re busy.']]),
  ['rafa', 'Four years, and she still hangs up without saying goodbye.']);

  let riding = false;
  const offer = story.offer(g.occupants.beside(cab, 'rear1', 0.6), 2.4, 'Take the cab to East 7th ($12)', () => {
    if (g.money < 12) { g.hud.toast('Not enough for the fare'); return; }
    g.earn(-12, 'Cab');
    riding = true;
  });
  story.objective('Get to East 7th Street. The cab at the kerb, or on foot');
  const there = story.reach(rafa, 60);
  yield () => riding || there();
  story.withdraw(offer);
  if (!riding) return;

  // ---- the ride ----
  const person = p.person, root = person.root;
  const route = g.nav.route(cab.pos, drop, undefined, { legal: true });
  const to = g.nav.point(drop.edge, 1, drop.s, 2);
  route.push([to.x, to.z]);
  const drive = cruise(g, cab, route, { top: 12, side: 2 });
  p.riding = cab;
  cab.rig.body.add(root);
  person.halt();
  person.play('idle', 0);
  story.destination = null;
  story.objective('');
  story.cinema(true, {});
  story.follow = cab;
  g.hud.toast('Enter skips a line.  Backspace skips the ride');
  story.say(['cabbie', 'Seventh Street? Moving in or moving out? Everybody down there is doing one or the other.'],
    ['rafa', 'Visiting.'],
    ['cabbie', 'Sable Holdings. Green vans. They take your sofa and leave you a leaflet.'],
    ['rafa', 'Who lets them?'],
    ['cabbie', 'Who stops them?'],
    ['rafa', 'She never asks for anything. Now she asks.']);
  const seat = seatOf(cab, 'rear1');
  story.skipped = false;
  let held = 0;
  yield (dt) => {
    root.position.set(seat.x, seat.y - hipsOf(person), seat.z);
    root.rotation.set(0, 0, 0);
    root.visible = true;
    person.tick(dt);
    seatPose(person, cab, seat);
    p.pos.copy(cab.pos);
    p.yaw = p.camYaw = cab.yaw;
    held += dt;
    if (story.skipped && !story.dark) {
      story.cut('', '');
      held = 0;
    } else if (story.skipped && held > 0.45) {
      // under the card: there
      const end = drive.end, before = route[route.length - 2];
      cab.place(end.x, end.z, face({ x: before[0], z: before[1] }, end), g.world);
      return true;
    }
    return drive.done && !story.line;
  };
  // out on to the kerb
  story.quiet();
  story.follow = null;
  story.cinema(false);
  p.riding = null;
  g.boarding.unseat();
  const out = g.occupants.beside(cab, 'rear1', 0.8);
  p.pos.set(out.x, g.world.floorAt(out.x, out.z), out.z);
  p.yaw = p.camYaw = face(p.pos, stoop);
  root.position.copy(p.pos);
  root.rotation.set(0, p.yaw, 0);
  p.eyeY = null;
  cab.swing('door3', 1, 0.8);
  story.uncut();
  const off = kerb(stoop, 140);
  cruise(g, cab, [[cab.pos.x, cab.pos.z], [off.x, off.z]], { top: 10, side: 2 });
}

// ---- two of Crane's men on his bumper ----

function* tail(story, cast, start) {
  const g = story.game, p = g.player;
  const car0 = p.car;
  // they pull out from behind where he set off
  const yaw = car0 ? car0.yaw : p.yaw;
  const at = { x: start.x - Math.sin(yaw) * 8, z: start.z - Math.cos(yaw) * 8 };
  const chaser = story.car('atlas', at.x, at.z, yaw, { paint_color: 'black' });
  chaser.type = 'script';
  chaser.pace = 0;
  const men = ['male_adult_11', 'male_adult_01'];
  chaser.riders = men.map((name, i) => ({ seat: i ? 'passenger' : 'driver', name, tint: GREEN, person: null, stays: true }));
  const trail = [{ x: start.x, z: start.z }];
  chaser.ai = (dt) => {
    const me = p.car ? p.car.pos : p.pos;
    const last = trail[trail.length - 1];
    if (!last || flat(me, last) > 2.5) trail.push({ x: me.x, z: me.z });
    while (trail.length > 1 && flat(trail[0], chaser.pos) < 5) trail.shift();
    const gap = flat(me, chaser.pos);
    // close enough, they hit him; far behind, they push harder
    const speed = p.car ? p.car.speed : 0;
    const want = !p.car && gap < 14 ? 0 : gap < 9 ? speed + 3 : Math.min(17, 9 + gap * 0.3);
    steer(g, chaser, trail[0] || me, want, dt, false);
  };
  story.hunter = chaser;
  story.say(['rafa', 'That black car pulled out when I did.'],
    ['rafa', 'Not to Dee’s. Not with them behind me.']);
  story.objective('Two of Crane’s men are on your tail. Lose them');

  let lost = 0, out = null, age = 0;
  const eye = new THREE.Vector3(), way = new THREE.Vector3();
  yield (dt) => {
    age += dt;
    const me = p.at;
    if (out) {
      story.note = `${out.filter((m) => m.fighting).length} left`;
      return out.every((m) => !m.fighting);
    }
    const gap = flat(me, chaser.pos);
    // on foot and they are on him: out they get
    if (!p.car && gap < 15 && chaser.pace < 1.5 && !g.boarding.busy) {
      chaser.ai = null;
      chaser.vel.set(0, 0);
      chaser.pace = 0;
      story.hunter = null;
      out = ['driver', 'passenger'].map((seat) => g.occupants.climbOut(chaser, seat, 'fight')).filter(Boolean);
      for (const man of out) {
        man.keep = true;
        man.hp = 90;
        cast.push(man);
        story.people.push(man);
        story.provoke(man);
      }
      story.fighting = true;
      story.objective('Put them down');
      return false;
    }
    // out of their sight: too far, or a corner between
    eye.set(chaser.pos.x, chaser.pos.y + 1.3, chaser.pos.z);
    way.set(me.x - eye.x, 0, me.z - eye.z).normalize();
    const hidden = gap > 26 && g.world.rayWalls(eye, way, gap) < gap - 2;
    const losing = age > 4 && (gap > 55 || hidden);
    lost = losing ? lost + dt : Math.max(0, lost - dt * 2);
    const bars = Math.min(5, Math.floor(lost));
    story.note = `${Math.round(gap)} m    ${losing ? 'losing them ' : 'they see you '}${'▮'.repeat(bars)}${'▯'.repeat(5 - bars)}`;
    return lost >= 5 || chaser.type === 'wreck' || chaser.hurt >= 240;
  };
  story.fighting = false;
  story.hunter = null;
  story.note = '';
  if (chaser.type === 'script') {
    chaser.ai = null;
    chaser.pace = 0;
    chaser.vel.set(0, 0);
    chaser.type = 'parked';
  }
  g.hud.toast(out ? 'They are done' : 'Lost them');
  g.sound.ping();
}
