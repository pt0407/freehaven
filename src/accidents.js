// Accidents are not crimes. Somebody in the road who is knocked down by a driver
// going at a town speed is an accident: he is expected to stop. If he does, that
// is the end of it; if he drives off it is a hit and run, and one after another,
// or up on the pavement, is no accident at all.

const FAST = 20;                 // m/s: past 45 mph nobody calls it an accident
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Accidents {
  constructor(game) {
    this.game = game;
    this.open = null;            // the one he has not stopped for yet
    this.last = -99;             // when he last knocked somebody down
    this.warned = new Map();     // officer -> when they were last jostled
  }

  // the car he is driving has hit someone at `speed`
  struck(ped, killed, speed) {
    const { police, hud, kerbs, time } = this.game;
    const again = time - this.last < 40;
    this.last = time;
    const accident = !again && !police.level && speed < FAST && kerbs.surface(ped.pos.x, ped.pos.z) === 1;
    if (!accident) { this.#charge(ped, killed); return; }
    if (speed < 5.5 && !killed) { hud.toast(ped.cop ? '“Watch where you’re going!”' : 'An accident: they are shaken, not hurt'); return; }
    this.open = { ped, killed, at: ped.pos.clone(), left: 14, stood: 0 };
    hud.toast(killed ? 'An accident. Stop, or it is a hit and run' : 'An accident. Stop and check on them, or it is a hit and run');
  }

  #charge(ped, killed, at = null) {
    this.game.police.offence(ped.cop ? (killed ? 'copkill' : 'cop') : killed ? 'manslaughter' : 'hitrun', { victim: ped, at });
  }

  // walked or drove into an officer without flooring them: once is a mistake
  jostled(cop, speed, driving) {
    const { police, hud, time } = this.game, hits = (this.warned.get(cop) || []).filter((t) => time - t < 45);
    hits.push(time);
    this.warned.set(cop, hits);
    if (this.warned.size > 12) this.warned.delete(this.warned.keys().next().value);
    if (hits.length === 1) { hud.toast(driving ? '“Back up! Watch it!”' : '“Hey! Watch where you’re walking!”'); return; }
    if (hits.length === 2) { hud.toast('“Last warning. Step back!”'); return; }
    police.offence('cop', { victim: cop });
  }

  update(dt) {
    const o = this.open;
    if (!o) return;
    const { player: p, police, hud } = this.game;
    if (p.dead || police.level) { this.open = null; return; }
    const far = flat(p.at, o.at), still = !p.car || p.car.speed < 1.5;
    if (far < 26 && still) {
      if ((o.stood += dt) > 2.5) { this.open = null; hud.toast('You stopped. Nobody blames you'); }
      return;
    }
    if ((o.left -= dt) > 0 && far < 75) return;
    this.open = null;
    hud.toast('You left the scene');
    this.#charge(o.ped, o.killed, o.at);
  }
}
