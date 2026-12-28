// The people with somewhere to be: staff at the counters, a crew at work behind
// their cones, a guard on a door, people sitting on benches, medics who go to
// whoever is down, and officers on foot who join in when the player is wanted.
import * as THREE from 'three';
import { pick } from './util.js';
import { reach } from './ragdoll.js';

const BENCHES = 8;                 // sitting at once
const VENDOR = { 'DEE’S COUNTER': 'male_adult_08', PHARMACY: 'medical_female_01', BODEGA: 'male_adult_04', 'HOT DOG CART': 'delivery_male_01' };
const COUNTER_CLIPS = ['waiting', 'listen', 'look_around', 'phone', 'waiting'];
const CREWS = [['convoy', 10], ['garage', 9], ['gym', 12], ['square', 9]];
const WORKERS = [['construction_male_01', -1.7, ['work_mid', 'work_mid', 'work_table']],
  ['construction_male_03', 0.2, ['work_mid', 'work_table', 'drink', 'scratch_head']],
  ['construction_female_01', 2.1, ['documents', 'waiting', 'talk', 'look_around']]];

export class Life {
  constructor(game, places) {
    this.game = game;
    this.slots = [];
    this.clock = 0;
    this.seats = new Map();        // bench -> who is on it
    this.items = [];
    const { story, pickups, world } = game;
    // facing the road from a spot on the pavement
    const stand = (place, along, out) => {
      const at = story.spotAt(place, along, out), road = story.spotAt(place, along, out + 1);
      return { x: at.x, z: at.z, yaw: Math.atan2(road.x - at.x, road.z - at.z), fx: at.fx, fz: at.fz };
    };
    const behind = (place, along, out) => {
      const at = stand(place, along, out);
      return world.inBuilding(at.x, at.z, 0.35) ? stand(place, along, out * 0.45) : at;
    };
    for (const c of pickups.counters) {
      this.slot(VENDOR[c.name], behind(c.place, c.along, c.cart ? -1.6 : -1.35), COUNTER_CLIPS);
      if (c.name === 'HOT DOG CART') { this.#cart(stand(c.place, c.along, -0.8)); }
    }
    if (places.tower) this.slot('security_male_01', behind('tower', 4, -1.4), ['waiting', 'look_around', 'loaf']);
    for (const [place, near] of CREWS) {
      if (!places[place]) continue;
      // the first stretch of pavement near the place that is all pavement
      const clear = (along) => [-3.7, -1.7, 0.2, 2.1, 3.7].every((step) => [0.7, 1.8].every((out) => {
        const at = stand(place, along + step, out);
        return !world.onRoad(at.x, at.z) && !world.inBuilding(at.x, at.z, 0.3);
      }));
      const along = [0, 6, -6, 12, -12, 18, -18, 24, -24, 30].map((d) => near + d).find(clear);
      if (along === undefined) continue;
      for (const [name, step, clips] of WORKERS) this.slot(name, stand(place, along + step, 0.7), clips);
      this.#cones(stand, place, along);
    }
  }

  slot(name, at, clips) {
    this.slots.push({ name, at, clips, ped: null, ready: true, first: true });
  }

  // what they stand among, handed to the street once there is one (main.js)
  #item(kind, at, o = {}) { this.items.push({ kind, x: at.x, y: this.game.world.floorAt(at.x, at.z), z: at.z, yaw: Math.atan2(at.fx, at.fz), ...o }); }

  #cones(stand, place, along) {
    for (let k = -3; k <= 3; k += 1.5) this.#item('cone', stand(place, along + k, 1.8), { words: 'one', few: 1 });
    for (const end of [-3.7, 3.7]) this.#item('barricade', stand(place, along + end, 0.8), { few: 2 });
  }

  #cart(at) { this.#item('foodcart', at, { yaw: at.yaw, words: 'HOT DOGS', few: 1 }); }

  #fill(px, pz) {
    const { crowd } = this.game;
    for (const s of this.slots) {
      const d = Math.hypot(s.at.x - px, s.at.z - pz);
      if (s.ped && !crowd.peds.includes(s.ped)) s.ped = null;
      // only back once the player has been well away, and never in front of them
      if (d > 80) s.ready = true;
      if (s.ped || !s.ready || d > 70 || (d < 18 && !s.first)) continue;
      // the crews knock off at five and the counters shut at night
      const hour = this.game.clock.hour, hours = s.name.startsWith('construction') ? [7, 17] : s.name.startsWith('security') ? [0, 24] : [7, 23];
      if (hour < hours[0] || hour >= hours[1]) continue;
      const ped = crowd.add(crowd.named(s.name), s.at.x, s.at.z);
      ped.yaw = s.at.yaw;
      ped.post = { x: s.at.x, z: s.at.z, yaw: s.at.yaw, clips: s.clips };
      ped.cop = ped.role === 'police';
      s.ped = ped;
      s.ready = s.first = false;
    }
  }

  #sit(px, pz) {
    const { crowd, world } = this.game;
    for (const [bench, ped] of this.seats) {
      const d = Math.hypot(bench.x - px, bench.z - pz);
      if (!crowd.peds.includes(ped) && d > 80) this.seats.delete(bench);
      else if (bench.gone && ped.post?.seat) { ped.post = null; ped.state = 'flee'; ped.timer = 5; ped.threat.set(bench.x, 0, bench.z); }
    }
    let sitting = 0;
    for (const ped of this.seats.values()) if (crowd.peds.includes(ped)) sitting++;
    for (const bench of world.props) {
      if (sitting >= BENCHES) return;
      if (bench.kind !== 'bench' || bench.gone || this.seats.has(bench)) continue;
      const d = Math.hypot(bench.x - px, bench.z - pz);
      // some benches are empty, and always the same ones
      if (d > 65 || (d < 15 && this.seats.size) || Math.abs(Math.sin(bench.x * 12.9 + bench.z * 78.2) * 43758) % 1 > 0.55) continue;
      const person = crowd.somebody();
      const ped = crowd.add(person, bench.x, bench.z + 0.06);
      const clip = pick(['sit', 'sit', 'sit_b', 'sit_look']);
      person.play(clip, 0);
      person.tick(Math.random() * 6);
      person.root.updateWorldMatrix(true, true);
      const hips = person.bones.Pelvis.getWorldPosition(new THREE.Vector3()).y - person.root.position.y;
      ped.pos.y = world.heightAt(bench.x, bench.z) + 0.6 - hips;
      ped.yaw = 0;
      ped.post = { x: ped.pos.x, z: ped.pos.z, yaw: 0, clips: [clip], seat: true };
      ped.cop = ped.role === 'police';
      this.seats.set(bench, ped);
      sitting++;
    }
  }

  // a medic goes to whoever is down, kneels by them and does what can be done
  #medics(dt) {
    const { crowd } = this.game;
    for (const medic of crowd.peds) {
      if (medic.role !== 'medic' || medic.brain || medic.state !== 'walk' || medic.ragdoll || medic.rising) continue;
      let post = medic.post;
      if (post && !post.patient) continue;
      if (!post) {
        const patient = crowd.peds.find((q) => q !== medic && q.ragdoll && !q.treated && !q.medic && (q.health.down || q.state === 'down')
          && Math.hypot(q.ragdoll.at.x - medic.pos.x, q.ragdoll.at.z - medic.pos.z) < 26);
        if (!patient) continue;
        patient.medic = medic;
        medic.chat = medic.act = null;
        post = medic.post = { patient, x: 0, z: 0, yaw: 0, clips: ['crouch'], speed: 3.4, close: 0.85, work: 0 };
      }
      const patient = post.patient, at = patient.ragdoll?.at;
      if (!at || !crowd.peds.includes(patient)) { patient.medic = null; medic.post = null; medic.after = null; medic.edge = null; continue; }
      post.x = at.x;
      post.z = at.z;
      post.yaw = Math.atan2(at.x - medic.pos.x, at.z - medic.pos.z);
      if (Math.hypot(at.x - medic.pos.x, at.z - medic.pos.z) > 1.1) { medic.after = null; continue; }
      post.clip = 'crouch';
      post.next = 1;
      medic.after = (m) => {
        const work = Math.sin(performance.now() * 0.009) * 0.05;
        const spot = at.clone();
        spot.y += 0.12 + work;
        const right = new THREE.Vector3(-Math.cos(m.yaw), 0, Math.sin(m.yaw));
        m.person.root.updateWorldMatrix(true, true);
        reach(m.person, 'R_UpperArm', 'R_Forearm', 'R_Hand', spot.clone().addScaledVector(right, 0.09), right.clone().setY(-0.6));
        reach(m.person, 'L_UpperArm', 'L_Forearm', 'L_Hand', spot.clone().addScaledVector(right, -0.09), right.clone().negate().setY(-0.6));
      };
      if ((post.work += dt) < 7) continue;
      patient.treated = true;
      patient.medic = null;
      if (patient.state !== 'down') {
        const health = patient.health;
        health.bleeding = 0;
        health.outCold = 0;
        // someone missing a piece stays where they are
        if (!patient.person.severed) { health.down = false; health.hp = Math.max(health.hp, 50); }
      }
      medic.post = null;
      medic.after = null;
      medic.edge = null;
      medic.act = { clip: patient.state === 'down' ? 'shrug' : 'talk', left: 3 };
    }
  }

  update(dt) {
    const { player, police, crowd } = this.game;
    this.#medics(dt);
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.6;
    const at = player.at;
    this.#fill(at.x, at.z);
    this.#sit(at.x, at.z);
    // officers on foot do not stand by while the player is wanted
    if (police.state === 'chase') {
      for (const ped of crowd.peds) {
        if (!ped.cop || ped.brain || !ped.fighting || Math.hypot(ped.pos.x - at.x, ped.pos.z - at.z) > 40) continue;
        ped.post = ped.chat = ped.act = null;
        police.join(ped);
      }
    }
  }
}
