// The prologue: the last night, four years before Chapter One. Rafa drives out
// with Teo to lift a box for a man called Crane, finds paper in it instead of
// money, and is on the morning bus. It teaches what the chapter then expects of
// him: walking, driving, going unseen, a takedown and losing the police.
import { YARD } from './shipyard.js';

const TEO = 'male_adult_05';
const face = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);

export function* prologue(story) {
  const g = story.game, p = g.player, run = story.run, alley = g.backlot;
  const stoop = story.spotAt('walkup', 0);
  const along = Math.atan2(stoop.fx, stoop.fz);
  const kerbAt = (s) => {
    const at = g.nav.point(stoop.edge, 1, stoop.s + s, stoop.kerb - 1.2);
    return { x: at.x, z: at.z, yaw: along };
  };
  // the cut in the yard's wire, and where Teo leaves the car short of it
  const gate = { x: YARD.x - 1.5, z: YARD.z + YARD.cut };
  const park = { x: YARD.x - 11, z: YARD.z + 17, yaw: Math.PI / 2 };
  const outside = { x: YARD.x - 4, z: YARD.z + YARD.cut };

  g.weather.force = 'rain';
  if (g.clock.hour > 4 && g.clock.hour < 22) g.clock.until(23);
  let car = null;
  const teoCar = (where) => {
    car = story.car('sora', where.x, where.z, where.yaw, { paint_color: 'black' });
    car.taken = true;                          // lent, not lifted
    return car;
  };
  const teoRides = () => { car.riders = [{ seat: 'passenger', name: TEO, tint: null, person: null, stays: true }]; };
  run.watch = () => (car && car.type === 'wreck' ? 'Teo’s car is gone' : null);

  // ---- the alley ----
  if (story.checkpoint === 0) {
    story.cut('FOUR YEARS AGO', 'Behind East 10th Street, by the river, New York');
    yield story.wait(0.6);
    alley.stage(story);
    const start = alley.at(0, 5);
    story.place(start.x, start.z, alley.yaw);
    const put = (model, u, v) => {
      const spot = alley.at(u, v);
      return story.person(model, spot.x, spot.z, face(spot, p.pos));
    };
    const teo = put(TEO, 0.3, 10.2);
    teoCar(alley.kerb());
    p.yaw = p.camYaw = face(p.pos, teo.pos);
    yield story.wait(2.2);
    story.uncut();
    story.cinema(true, { teo });
    yield story.say(['teo', 'There you are. You coming, or waiting for the rain to stop?'],
      ['rafa', 'Tell me again.'],
      ['teo', 'Man called Crane. One box, out of the bonded store at Harbor Point. Two thousand, split.'],
      ['rafa', 'Two thousand for one box.'],
      ['teo', 'Don’t think about it. Rent’s Friday.']);
    // she comes out of the back door of the kitchen where she works nights
    const marisol = put('female_adult_11', -alley.half + 0.9, 9.6);
    teo.yaw = face(teo.pos, marisol.pos);
    p.yaw = face(p.pos, marisol.pos);
    story.actors.marisol = marisol;
    yield story.say(['marisol', 'I take one break and find you behind my kitchen. Where are you going in that jacket?'],
      ['rafa', 'Work.'],
      ['marisol', 'Work does not wait in an alley with its lights off.'],
      ['rafa', 'The rent’s short. I’m fixing it.'],
      ['marisol', 'I did not ask you to fix it.'],
      ['rafa', 'You never ask. Finish your shift, tía.']);
    story.cinema(false);
    p.yaw = p.camYaw = alley.yaw;
    // he walks on ahead, out to the street and round to his own door
    const door = () => {
      for (const s of [1, -1]) {
        const x = car.pos.x + Math.cos(car.yaw) * s * (car.halfW + 0.55), z = car.pos.z - Math.sin(car.yaw) * s * (car.halfW + 0.55);
        if (car.local(x, z).x < 0) return { x, z };
      }
      return car.pos;
    };
    const way = [alley.at(0, alley.depth - 2), alley.at(0, alley.depth + 1.5), door()];
    let leg = 0, seated = false, late = 0;
    const sit = () => {
      if (seated) return;
      seated = true;
      if (g.crowd.peds.includes(teo)) g.crowd.remove(teo);
      teoRides();
    };
    teo.brain = (ped, dt) => {
      const to = way[leg];
      const left = Math.hypot(to.x - ped.pos.x, to.z - ped.pos.z);
      if (left < (leg === 2 ? 1 : 0.6) && leg < 2) leg++;
      else if (leg === 2 && (left < 1 || (late += dt) > 9)) sit();
      ped.walkTo(to.x, to.z, left > 0.3 ? 1.7 : 0, dt, g.world);
    };
    story.objective('Follow Teo out to the car');
    story.destination = { x: car.pos.x, z: car.pos.z };
    g.hud.toast('E beside a car gets in.  W A S D to drive');
    yield () => p.car === car || g.boarding.busy;
    sit();
    yield () => p.car === car;
    story.objective('Drive to Harbor Point Shipyard');
    story.say(['teo', 'Follow the yellow line. The far end of Tenth Street, on the river.'],
      ['rafa', 'Who’s on the gate?'],
      ['teo', 'A guard in a hut, and a camera. We don’t use the gate. There’s a cut in the wire, south end.'],
      ['teo', 'Night manager’s called Kessler. Yellow vest, sits in the office with the light on. The key’s on his belt.'],
      ['rafa', 'And the rest of them?'],
      ['teo', 'Hired guards. Couple of welders. One of them sees you, drop him before he gets on the radio.']);
    yield story.reach(park, 22);
    story.checkpoint = 1;
    g.ops.storyYard(story);
    story.objective('Get out and slip in through the cut wire');
    story.destination = { ...gate };
    yield () => !p.car;
    story.say(['teo', 'Here. Take it. No guns, you hear? One shot and the whole river comes.'],
      ['rafa', 'You brought a knife.'],
      ['teo', 'I brought you a knife.']);
    p.select(6);
    yield () => p.pos.x > YARD.x + 0.5;
    story.destination = null;
  } else if (story.checkpoint === 1) {
    // caught last time: back outside the wire, with the watch as they were
    alley.unstage();
    story.place(outside.x, outside.z, face(outside, { x: YARD.x + 10, z: outside.z }));
    teoCar(park);
    teoRides();
    g.ops.storyYard(story);
    p.select(6);
  }

  // ---- the yard ----
  if (story.checkpoint === 1) {
    story.boxTaken = story.gotOut = false;
    story.objective('Find Kessler in the night office and take the store key');
    g.hud.toast('C to crouch. Spotted? Knock him out before the red ring runs down');
    story.say(['rafa', 'Night office is south side, past security. Look for the light.']);
    yield () => g.ops.job?.have.key;
    story.objective('Unlock the bonded store, down by the water');
    yield () => g.ops.job && !g.ops.job.spots.some((s) => s.door === 'cage');
    story.objective('Open the lockbox');
    yield () => story.boxTaken;
    story.objective('');
    yield story.say(['rafa', 'Teo. There’s no money in this.'],
      ['teo', 'What do you mean, no money?'],
      ['rafa', 'Paper. Deeds. Every one of them says Sable.'],
      ['teo', 'Doesn’t matter what it says. Bring it.']);
    g.ops.storyAlarm();
    story.objective('They have seen you. Get out of the shipyard');
    story.destination = { ...gate };
    yield () => story.gotOut;
    story.destination = null;
    story.checkpoint = 2;
  }

  // ---- losing them ----
  if (story.checkpoint === 2) {
    if (!car) {
      story.place(outside.x, outside.z, face(outside, park));
      teoCar(park);
      teoRides();
    }
    g.police.report({ kind: 'theft', id: ++g.police.event, at: g.player.at.clone(), seen: g.police.describe(8), police: true });
    story.objective('Lose the police');
    g.hud.toast('Get out of the blue ring and stay out of sight until the star goes');
    story.say(['teo', 'Somebody called it in. Go. Go!']);
    yield story.wait(1.5);
    yield () => !g.police.level;
    story.checkpoint = 3;
  }

  // ---- home ----
  if (!car) {
    const near = story.spotAt('walkup', 40);
    story.place(near.x, near.z, face(near, stoop));
    teoCar(kerbAt(40));
    teoRides();
  }
  const kerb = kerbAt(-7);
  const van = story.car('hauler', kerb.x, kerb.z, along, { paint_color: 'green' });
  const c = story.spotAt('walkup', -3.6, 0.9);
  const crane = story.person('male_adult_09', c.x, c.z, along, { tint: 0x23232a, hp: 400 });
  const marisol = story.person('female_adult_11', stoop.x, stoop.z, face(stoop, c), { hp: 400 });
  story.objective('Drive back to East 7th Street');
  yield story.reach(stoop, 11);
  story.objective('');
  // the card covers him getting out and crossing to the step
  story.cut('', '');
  yield story.wait(0.7);
  const here = story.spotAt('walkup', -1.6, 0.9);
  story.place(here.x, here.z, face(here, c));
  const t = story.spotAt('walkup', 0.4, 1.6);
  g.occupants.clear(car);
  const teo = story.person(TEO, t.x, t.z, face(t, c));
  crane.yaw = face(c, here);
  story.uncut();
  story.cinema(true, { crane, marisol, teo });
  yield story.say(['crane', 'There’s my delivery.'],
    ['rafa', 'You said money.'],
    ['crane', 'I said two thousand. Your half comes in the morning.'],
    ['teo', 'Come on, man. That’s not what we—'],
    ['crane', 'There’s a camera on that door, kid. It got one red jacket. Just the one. Shame.']);
  story.cinema(false);
  // he takes the box and goes
  g.crowd.remove(crane);
  van.type = 'script';
  let gone = 0;
  van.ai = (dt) => {
    gone += dt;
    van.pace = Math.min(12, gone * 3);
    van.pos.x += stoop.fx * van.pace * dt;
    van.pos.z += stoop.fz * van.pace * dt;
    van.pos.y = g.world.floorAt(van.pos.x, van.pos.z);
    if (gone > 7) g.fleet.remove(van);
  };
  yield story.wait(1.6);
  marisol.yaw = face(stoop, p.pos);
  p.yaw = face(p.pos, stoop);
  story.cinema(true, { marisol, teo });
  yield story.say(['marisol', 'What did you carry tonight?'],
    ['rafa', 'Paper. With a name on it. Sable.'],
    ['marisol', 'Then it is worse than money.'],
    ['marisol', 'They will come here for that jacket. There is a bus at six. Take this.'],
    ['rafa', 'I’m not leaving you with these people.'],
    ['marisol', 'You are not leaving me. I am sending you. Do not come back until I ask.'],
    ['rafa', 'And if you never ask?'],
    ['marisol', 'Then you will be safe.']);
  story.cinema(false);

  // ---- four years ----
  story.cut('FOUR YEARS LATER', '');
  yield story.wait(2.8);
  yield story.say(['voicemail', 'Rafa. It’s your aunt. Listen. Don’t send money this time.'],
    ['voicemail', 'Come. I am asking. East Seventh, same door. And don’t tell me you are busy.']);
  story.finishPrologue();
}
