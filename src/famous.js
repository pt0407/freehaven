// The famous places, stood up when the player is near: a front built against
// the real building on the corner, its name over it, shutters down when it is
// shut, a line outside the ones people queue for, and a way in.
import * as THREE from 'three';
import { front, materials, SHAPE, SMALL, OUT } from './fronts.js';
import { SPOTS } from './spots.js';
import { isOpen } from './day.js';
import { Line } from './routines.js';

const SHOW = 170, DROP = 210;

export class Famous {
  constructor(game) {
    this.game = game;
    this.sites = new Map();      // where each front was found to go
    this.built = new Map();
    this.wait = 0.5;
  }

  // the stretch of building wall nearest the corner that is wide enough
  #find(spot, w) {
    const { nav, world } = this.game;
    const out = new THREE.Vector3(), from = new THREE.Vector3(), tries = [];
    for (const edge of nav.around(spot.x, spot.z, 125, true)) {
      for (let s = w / 2 + 1; s < edge.len - w / 2 - 1; s += 3) {
        const q = nav.point(edge, 1, s, 0, {});
        const d = Math.hypot(q.x - spot.x, q.z - spot.z);
        if (d < 140) for (const side of [-1, 1]) tries.push({ edge, s, side, d, q });
      }
    }
    // nearest first, and done as soon as nothing further off could beat it
    tries.sort((a, b) => a.d - b.d);
    let best = null, score = 1e9;
    for (const { edge, s, side, d, q } of tries) {
      if (d >= score) break;
      out.set(-q.fz * side, 0, q.fx * side);
      const reach = edge.width / 2 + 0.8;
      let least = 99, most = 0;
      for (const o of [0, -w / 2, w / 2, -w / 4, w / 4]) {
        const a = nav.point(edge, 1, s + o, side * reach, {});
        const t = world.rayWalls(from.set(a.x, 3.2, a.z), out, 15);
        least = Math.min(least, t);
        most = Math.max(most, t);
        if (t >= 15 || most - least > 1.1) break;
      }
      if (most >= 15 || most - least > 1.1 || least < 2.6) continue;
      const total = d + (most - least) * 12 + least * 0.5;
      if (total >= score) continue;
      const p = nav.point(edge, 1, s, side * (reach + least), {});
      if ([...this.sites.values()].some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 16)) continue;
      score = total;
      best = { x: p.x, z: p.z, nx: -out.x, nz: -out.z, deep: 0 };
    }
    return best;
  }

  // no wall wide enough: stand it on its own beside the pavement
  #stand(spot) {
    const { nav } = this.game;
    const n = nav.nearest(spot.x, spot.z, (e) => e.drive && e.len > 25);
    if (!n) return null;
    const s = Math.max(12, Math.min(n.edge.len - 12, n.s + 16));
    const p = nav.point(n.edge, 1, s, n.edge.width / 2 + 7.5);
    return { x: p.x, z: p.z, nx: p.fz, nz: -p.fx, deep: 5 };
  }

  #build(spot) {
    const { world, scene, density } = this.game;
    let site = this.sites.get(spot.id);
    if (!site) {
      const at = this.game.player.at;
      const d = Math.hypot(spot.x - at.x, spot.z - at.z);
      // walls are only there to be found close to
      if (d > 135 || !this.game.nav.around(spot.x, spot.z, 125, true).length) return;
      const [w, h] = SHAPE[spot.kind] || SMALL;
      // as wide as it should be, or a narrower one, or on its own
      let wide = w;
      site = this.#find(spot, w);
      if (!site && w > 9) site = this.#find(spot, wide = Math.max(9, w * 0.62));
      if (!site && d < 90) site = this.#stand(spot);
      if (!site) return;
      Object.assign(site, { w: wide, h });
      // the map points at its door from now on
      spot.x = site.x + site.nx * 3;
      spot.z = site.z + site.nz * 3;
      this.sites.set(spot.id, site);
    }
    const made = front(spot, site.deep, site.w, site.h);
    const y = world.floorAt(site.x + site.nx, site.z + site.nz);
    made.group.position.set(site.x, y, site.z);
    made.group.rotation.y = Math.atan2(site.nx, site.nz);
    scene.add(made.group);
    // it stops whoever walks into it, back to the wall behind
    const tx = -site.nz, tz = site.nx, h = site.w / 2, back = site.deep || 0;
    const corner = (across, out) => [site.x + tx * across + site.nx * out, site.z + tz * across + site.nz * out];
    const a = corner(h, OUT), b = corner(-h, OUT), c = corner(h, -back), e = corner(-h, -back);
    world.addWalls(`spot:${spot.id}`, [...a, ...b, made.h, ...a, ...c, made.h, ...b, ...e, made.h, ...(back ? [...c, ...e, made.h] : [])]);
    density.vacate(site.x + site.nx * 4, site.z + site.nz * 4, made.w / 2);
    const x = site.x + site.nx * (OUT + 0.8), z = site.z + site.nz * (OUT + 0.8);
    // the door, as the town knows doors
    made.door = { id: 900000 + spot.n, x, z, nx: site.nx, nz: site.nz, len: made.w, out: OUT + 0.8,
      place: { id: 'spot', name: spot.name, room: roomFor(spot.kind), kind: spot.kind, hours: spot.hours } };
    made.site = site;
    this.built.set(spot.id, made);
  }

  #drop(id) {
    const made = this.built.get(id);
    made.line?.remove();
    made.group.removeFromParent();
    made.group.traverse((o) => o.geometry?.dispose());
    made.board.material.map.dispose();
    made.board.material.dispose();
    this.game.world.dropWalls(`spot:${id}`);
    this.built.delete(id);
  }

  // while he is indoors nobody waits outside
  hush() {
    for (const made of this.built.values()) { made.line?.remove(); made.line = null; }
  }

  update(dt) {
    const g = this.game, p = g.player.at;
    for (const made of this.built.values()) made.line?.update(dt);
    if ((this.wait -= dt) > 0) return;
    this.wait = 0.6;
    const hour = g.clock.minutes / 60;
    // lit rooms stand out after dark and sink back at noon
    const dark = hour < 6 || hour > 19 ? 1 : hour < 8 ? (8 - hour) / 2 : hour > 17 ? (hour - 17) / 2 : 0;
    materials().glass.color.setScalar(0.62 + dark * 0.5);
    for (const spot of SPOTS) {
      const d = Math.hypot(spot.x - p.x, spot.z - p.z);
      const made = this.built.get(spot.id);
      if (!made) { if (d < SHOW) this.#build(spot); continue; }
      if (d > DROP) { this.#drop(spot.id); continue; }
      const open = isOpen(spot.hours, hour);
      made.shutters.visible = !open;
      made.glass.material = open ? materials().glass : materials().dim;
      made.group.visible = d < SHOW;
      const queue = spot.line && open && d < 65 && !g.police.level;
      if (queue && !made.line) {
        const s = made.site, tx = -s.nz, tz = s.nx;
        // along the front, clear of the door
        made.line = new Line(g, (i) => ({ x: s.x + s.nx * (OUT + 1.5) + tx * (1.4 + i * 0.95), z: s.z + s.nz * (OUT + 1.5) + tz * (1.4 + i * 0.95), yaw: Math.atan2(-tx, -tz) }), 3 + (spot.n % 3));
      } else if (!queue && made.line && d > 80) { made.line.remove(); made.line = null; }
    }
  }

  // the way in he is standing at
  doorAt(pos) {
    for (const made of this.built.values()) if (Math.hypot(made.door.x - pos.x, made.door.z - pos.z) < 1.8) return made.door;
    return null;
  }
}

const roomFor = (kind) => ({ mall: 'mall', store: 'store', arena: 'show', show: 'show', books: 'books', tech: 'tech', luxury: 'gems', toys: 'toys',
  deli: 'deli', diner: 'diner', pizza: 'pizza', sweets: 'sweets', grocer: 'market' }[kind] || 'market');
