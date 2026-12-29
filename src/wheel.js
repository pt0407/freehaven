// The weapon wheel: hold Tab, push the mouse toward one, let go.
import { WEAPONS } from './arsenal.js';

export class Wheel {
  constructor(game) {
    this.game = game;
    this.open = false;
    this.x = this.y = 0;
    this.el = document.getElementById('wheel');
    this.slots = WEAPONS.map((w, i) => {
      const at = i / WEAPONS.length * Math.PI * 2 - Math.PI / 2;
      const slot = document.createElement('div');
      slot.style.left = `${50 + Math.cos(at) * 39}%`;
      slot.style.top = `${50 + Math.sin(at) * 39}%`;
      slot.innerHTML = `<b>${w.name}</b><span></span>`;
      this.el.append(slot);
      return slot;
    });
    this.name = document.createElement('p');
    this.el.append(this.name);
    this.why = document.createElement('small');
    this.el.append(this.why);
  }

  show() {
    if (this.open) return;
    this.open = true;
    this.x = this.y = 0;
    this.pick = this.game.player.weapon;
    this.el.hidden = false;
    // a picture of each, once it has been taken
    this.slots.forEach((slot, i) => { if (!i || slot.querySelector('canvas')) return; const pic = this.game.stills.copy(WEAPONS[i].id); if (pic) slot.prepend(pic); });
    this.#draw();
  }

  move(dx, dy) {
    this.x += dx;
    this.y += dy;
    const d = Math.hypot(this.x, this.y);
    if (d > 120) { this.x *= 120 / d; this.y *= 120 / d; }
    if (d > 25) {
      const turn = (Math.atan2(this.y, this.x) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
      this.pick = Math.round(turn / (Math.PI * 2) * WEAPONS.length) % WEAPONS.length;
      this.#draw();
    }
  }

  #draw() {
    const p = this.game.player;
    this.slots.forEach((slot, i) => {
      const w = WEAPONS[i], off = !!p.locked(i);
      slot.className = `${i === this.pick ? 'on' : ''} ${off ? 'off' : ''}`;
      slot.lastChild.textContent = off ? 'locked' : w.mag ? `${p.mags[i]} / ${p.ammo[i]}` : w.kind === 'throw' ? `× ${this.game.arsenal.counts}` : '';
    });
    const why = p.locked(this.pick);
    this.name.textContent = WEAPONS[this.pick].name;
    this.why.textContent = why || '';
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    this.game.player.select(this.pick);
  }
}
