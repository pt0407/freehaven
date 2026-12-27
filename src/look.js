// How the picture looks: the time of day off the clock, and Ultra (U), which adds ambient
// occlusion, bloom, colour grading, finer shadows and more pixels.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { AIR, set, put } from './shade.js';
import { sunAt, palette } from './sky.js';
import { Heights } from './field.js';
import { RoomLight } from './roomlight.js';
import { NIGHT } from './world.js';
import { settings } from './settings.js';

const RAD = Math.PI / 180;
const smooth = (a, b, v) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const CLEAR = { sun: 1, fog: 1, sky: 1, rain: 0, cover: 0, snow: 0 };
const p3 = new THREE.Vector3(), p4 = new THREE.Vector3(), grey = new THREE.Color(), p3c = new THREE.Color();
export const LAMPS = { street: [4.4, 3.25, 1.95] };
const SIGNAL = { red: [1, 0.1, 0.05], amber: [1, 0.55, 0.06], green: [0.08, 1, 0.42] };
const SHOPS = [[1.5, 1.15, 0.72], [1.25, 1.2, 1.05], [1.6, 1.0, 0.55], [1.1, 1.2, 1.3], [1.5, 1.2, 0.8]];

const GRADE = {
  uniforms: { tDiffuse: { value: null }, texel: { value: new THREE.Vector2() }, time: { value: 0 }, sun: { value: new THREE.Vector3() } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 texel; uniform float time; uniform vec3 sun; varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  vec3 near = (texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb
    + texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb) * 0.25;
  c += clamp(c - near, -0.08, 0.08) * 0.55;                       // sharpen
  if (sun.z > 0.001) {                                            // shafts of light from the sun's side
    vec2 to = (sun.xy - vUv) / 28.0, at = vUv + to * fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
    float shaft = 0.0, weight = 1.0;
    for (int i = 0; i < 28; i++) {
      at += to;
      vec3 s = texture2D(tDiffuse, clamp(at, 0.0, 1.0)).rgb;
      shaft += smoothstep(0.62, 0.95, dot(s, vec3(0.2126, 0.7152, 0.0722))) * weight;
      weight *= 0.93;
    }
    c += vec3(1.0, 0.82, 0.55) * shaft / 14.0 * sun.z * (1.0 - smoothstep(0.1, 1.1, distance(vUv, sun.xy)));
  }
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.1);                                       // a little more colour
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.18);                      // and contrast
  c += vec3(0.012, 0.004, -0.012) * smoothstep(0.35, 1.0, l) + vec3(-0.008, 0.0, 0.014) * (1.0 - smoothstep(0.0, 0.4, l));
  vec2 d = vUv - 0.5;
  c *= 1.0 - dot(d, d) * 0.42;                                    // darker corners
  c += (fract(sin(dot(vUv * 913.0 + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
  gl_FragColor = vec4(c, 1.0);
}`,
};

export class Look {
  constructor(game) {
    this.game = game;
    const { scene, sun } = game;
    this.hemi = scene.children.find((o) => o.isHemisphereLight);
    this.sky = game.sky;
    this.way = new THREE.Vector3();          // to the sun
    this.moon = new THREE.Vector3();
    this.light = new THREE.Vector3(0, 1, 0); // to whichever of them is lighting things
    this.tone = {};
    this.night = 0;
    this.inside = false;
    this.last = performance.now();
    sun.shadow.radius = 2.5;
    this.ultra = false;
    this.heights = new Heights(game);
    this.lamps = game.lamps;
    this.rooms = new RoomLight(game);
    this.#stand();
    this.hour(game.clock.hour);
    if (settings.values.ultra) this.setUltra(true);
  }

  // the lamps that are always there: over the kerbs, and what falls out of shop windows
  #stand() {
    const { world } = this.game;
    for (const l of world.lamps) {
      const x = l.x + Math.cos(l.yaw) * 1.2, z = l.z - Math.sin(l.yaw) * 1.2;
      const lamp = this.lamps.add('street', x, world.heightAt(x, z) + 6.15, z, 30, LAMPS.street, 0.62);
      l.light = lamp;
    }
    for (const s of world.buildings.shops) {
      const tint = SHOPS[(Math.abs(Math.round(s.x * 7 + s.z * 3)) % SHOPS.length)];
      this.lamps.add('shops', s.x + s.nx * 0.7, 2.6, s.z + s.nz * 0.7, 4.5 + Math.min(4, s.len * 0.5), tint, 0, null, 2.4, Math.min(3, s.len * 0.32));
    }
  }

  // 0 between the towers of a city, 1 under a wide sky
  #open() {
    const { state, player } = this.game, p = player?.at;
    if (!state?.giga || !p) return (this.wide = 0);
    const size = state.sizes[0], town = state.town(p.x, p.z), want = state.surveyed(Math.floor(p.x / size), Math.floor(p.z / size)) ? 0 : town?.city ? smooth(0.1, 0.34, town.share) : 1;
    const jump = !this.wideAt || Math.abs(p.x - this.wideAt[0]) + Math.abs(p.z - this.wideAt[1]) > 300;
    this.wideAt = [p.x, p.z];
    return (this.wide = jump ? want : this.wide + (want - this.wide) * 0.03);
  }

  // the light at any minute of the day, under whatever weather there is
  hour(h) {
    const { scene, sun, renderer } = this.game, w = { ...CLEAR, ...this.game.weather?.now }, u = this.sky.uniforms;
    this.inside = false;
    this.sky.dome.visible = true;
    sunAt(h, this.way);
    const up = Math.asin(this.way.y) / RAD, t = palette(up, this.tone);
    const night = (this.night = 1 - smooth(-8, 5, up)), lid = w.cover;
    // under cloud there is no blue and no glow, only an even grey
    grey.copy(t.zenith).lerp(t.horizon, 0.55);
    const l = grey.r * 0.2126 + grey.g * 0.7152 + grey.b * 0.0722;
    grey.lerp(p3c.setRGB(l * 0.96, l, l * 1.07), 0.75).multiplyScalar(0.72);
    u.veil.value.copy(grey).multiplyScalar(1.25);
    t.zenith.lerp(p3c.copy(grey).multiplyScalar(0.95), lid);
    t.horizon.lerp(p3c.copy(grey).multiplyScalar(1.12), lid);
    t.glow.multiplyScalar((1 - lid) ** 1.5);
    if (night > 0 && lid > 0) {
      const under = 0.024 * night * lid;
      for (const c of [t.zenith, t.horizon, u.veil.value]) { c.r += under * 1.12; c.g += under * 0.86; c.b += under * 0.7; }
    }
    set(0, this.way.x, this.way.y, this.way.z);
    set(1, t.zenith.r, t.zenith.g, t.zenith.b);
    set(2, t.horizon.r, t.horizon.g, t.horizon.b);
    set(3, t.glow.r, t.glow.g, t.glow.b, mix(90, 28, smooth(12, 0, up)));

    // the sun until it is under, then the moon, with a moment of neither between
    sunAt((h + 12.8) % 24, this.moon);
    const age = (this.game.clock.day + 11) % 29.5 / 29.5, full = 0.5 - 0.5 * Math.cos(age * Math.PI * 2);
    const moonlit = smooth(-5.5, -11, up);
    const most = Math.max(t.sun.r, t.sun.g, t.sun.b);
    if (moonlit > 0) {
      this.light.copy(this.moon);
      if (this.light.y < 0.45) { this.light.y = 0.45; this.light.normalize(); }
      sun.color.setRGB(0.62, 0.74, 1);
      sun.intensity = (0.22 + 0.4 * full) * moonlit * (1 - lid * 0.75);
    } else {
      this.light.copy(this.way);
      if (this.light.y < 0.035) { this.light.y = 0.035; this.light.normalize(); }
      if (most > 0) sun.color.copy(t.sun).multiplyScalar(1 / most);
      sun.intensity = most * w.sun;
    }
    this.moonlit = moonlit;
    u.moonWay.value.copy(this.moon);
    u.phase.value = age * Math.PI * 2;
    u.stars.value = smooth(-5, -12, up) * (1 - lid);
    u.sunTint.value.copy(t.sun).multiplyScalar(1 - lid);
    u.lit.value.copy(t.lit).multiplyScalar(1 - lid * 0.7);
    u.dim.value.copy(t.dim).multiplyScalar(1 - lid * 0.25);
    u.cover.value = lid;
    u.amount.value = 1;
    // the clouds go round about once in two days
    u.drift.value = (this.game.clock.total / 2880) % 1;
    u.ground.value.copy(t.horizon).multiplyScalar(0.34);

    // the streets throw some of it back up
    const flat = Math.max(this.light.y, 0.12) * sun.intensity * 0.34;
    set(4, sun.color.r * flat + 0.115 * night, sun.color.g * flat + 0.088 * night, sun.color.b * flat + 0.066 * night,
      1 / (mix(2700, 1700, night) * settings.values.view * w.fog));
    put(5, 3, w.fog < 0.2 ? 60 : mix(420, 150, lid));
    this.hemi.color.copy(t.zenith).lerp(t.horizon, 0.5);
    this.hemi.groundColor.setRGB(0.16, 0.14, 0.12).multiplyScalar(0.4 + 0.6 * (1 - night));
    const tall = Math.max(this.hemi.color.r, this.hemi.color.g, this.hemi.color.b);
    this.hemi.color.multiplyScalar(1 / tall);
    this.hemi.intensity = mix(0.24, 0.13, night);
    // a street of towers lives off the light of the sky; out in the open the sun does the work
    const open = this.#open();
    if (moonlit <= 0) sun.intensity *= 1 + 0.16 * open;
    scene.environmentIntensity = mix(mix(1.75, 1.08, open), 1.25, night);
    scene.fog.color.copy(t.horizon);
    renderer.toneMappingExposure = mix(1.12, 1.75, night ** 1.4) * mix(1, 1.22, lid * (1 - night)) * settings.values.brightness;
    NIGHT.value = night;
    this.game.world.lampGlass.emissiveIntensity = 0.3 + night * 9;
    this.#bloom();
  }

  // between high walls at night: hardly any sky gets down there
  alley(k = 1) {
    const { sun, scene, renderer } = this.game;
    sun.intensity *= 1 - 0.7 * k;
    this.hemi.intensity *= 1 - 0.6 * k;
    scene.environmentIntensity *= 1 - 0.55 * k;
    renderer.toneMappingExposure *= 1 - 0.1 * k;
  }

  // ---- rooms ----

  // the street as it looks from this door, kept for the windows inside
  glimpse(door, high) { this.rooms.outside(door, high); }

  enter(room, door = null) {
    if (!room.parts) return;
    this.room = room;
    this.rooms.enter(room, door);
    if (room.view) {
      room.view.material.map = this.rooms.street.texture;
      room.view.material.needsUpdate = true;
    }
    this.frame();
    this.lit = this.game.clock.total;
    this.indoors();
    this.update(this.game.player.at);
    this.rooms.reflect();
  }

  // the shadow map drawn in to the size of the room
  frame() {
    const { sun } = this.game, { room } = this, reach = Math.hypot(room.w, room.d) / 2 + 0.6;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    sun.shadow.camera.updateProjectionMatrix();
    (this.middle ||= new THREE.Vector3()).set(room.cx, 0, room.cz + room.d / 2);
  }

  leave() {
    if (!this.room) return;
    this.room = null;
    this.rooms.leave();
    this.game.graphics();
    this.hour(this.game.clock.hour);
    this.sky.reflect(0, true);
  }

  flick() {
    const { room } = this;
    if (!room) return;
    room.lit = !room.lit;
    this.relight = true;
  }

  // the sun cannot see into a room, so the room lights itself
  indoors() {
    const { scene, sun, renderer } = this.game, { room } = this;
    this.inside = true;
    this.sky.dome.visible = false;
    if (room) {
      const { clock } = this.game;
      // an hour gone, or the switch: the light is worked out again
      if (this.relight || (room.view && Math.abs(clock.total - this.lit) > 75)) {
        this.relight = false;
        this.lit = clock.total;
        this.rooms.again();
      }
      const beam = this.rooms.sun, most = beam ? Math.max(beam.r, beam.g, beam.b) : 0;
      if (beam) {
        this.light.copy(beam);
        sun.color.setRGB(beam.r / most, beam.g / most, beam.b / most);
        sun.intensity = Math.min(7, most * 0.85);
      } else {
        this.light.set(0.16, 0.95, -0.26).normalize();
        sun.color.set(0xfff1dc);
        sun.intensity = room.lit ? 0.55 : 0;
      }
      for (const m of room.solid || []) m.castShadow = !!beam;
      if (room.glow) room.glow.color.setScalar(room.lit ? 1.35 : 0.5);
      if (room.view) room.view.material.color.setScalar(mix(3.4, 1.3, this.night) * Math.min(1.6, Math.max(0.7, this.rooms.gain)));
      this.hemi.intensity = 0;
      scene.environmentIntensity = 1;
      set(0, this.light.x, this.light.y, this.light.z);
      set(4, 0, 0, 0, 1e-5);
      put(1, 3, 0);
      set(5, 0, 0, 0);
      renderer.toneMappingExposure = 0.92 * settings.values.brightness;
      NIGHT.value = 0;
      return;
    }
    sun.color.set(0xfff1dc);
    sun.intensity = 0.9;
    this.light.set(0.18, 0.93, -0.32);
    this.hemi.color.set(0xfff4e4);
    this.hemi.groundColor.set(0x8a7560);
    this.hemi.intensity = 1.5;
    scene.environmentIntensity = 0.3;
    set(4, 0, 0, 0, 1e-5);
    put(1, 3, 0);
    set(5, 0, 0, 0);
    renderer.toneMappingExposure = settings.values.brightness;
    NIGHT.value = 0;
  }

  #bloom() {
    if (!this.bloom) return;
    const n = this.night;
    Object.assign(this.bloom, { strength: mix(0.16, 0.62, n), radius: mix(0.35, 0.55, n), threshold: mix(1.6, 0.8, n) });
  }

  #compose() {
    const { renderer, scene, camera } = this.game;
    const composer = (this.composer = new EffectComposer(renderer));
    composer.addPass(new RenderPass(scene, camera));
    // occlusion at half size: the dearest pass here
    const ao = new GTAOPass(scene, camera, 2, 2);
    const size = ao.setSize.bind(ao);
    ao.setSize = (w, h) => size(Math.ceil(w / 2), Math.ceil(h / 2));
    ao.updateGtaoMaterial({ radius: 0.7, distanceExponent: 1.5, thickness: 1.2, scale: 1.2, samples: 12 });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    ao.blendIntensity = 0.85;
    // it reads the depth the picture was drawn with, rather than drawing the
    // whole street a second time for itself
    for (const target of [composer.renderTarget1, composer.renderTarget2]) target.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType);
    composer.setSize(innerWidth, innerHeight);
    ao.setGBuffer(composer.renderTarget1.depthTexture);
    const occlude = ao.render.bind(ao);
    ao.render = (r, write, read, ...rest) => {
      // the composer swaps its two buffers, so follow whichever was just drawn
      for (const m of [ao.gtaoMaterial, ao.pdMaterial, ao.depthRenderMaterial]) m.uniforms.tDepth.value = read.depthTexture;
      occlude(r, write, read, ...rest);
    };
    composer.addPass(ao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.2, 0.4, 1.4);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE);
    composer.addPass(this.grade);
    composer.addPass(new SMAAPass());
    this.#bloom();
  }

  setUltra(on) {
    this.ultra = on;
    if (on && !this.composer) this.#compose();
    settings.set('ultra', on);
    this.resize();
    this.game.extra?.set(on);
    return on;
  }

  resize() {
    if (!this.composer) return;
    this.composer.setPixelRatio(this.game.ratio);
    this.composer.setSize(innerWidth, innerHeight);
    this.grade.uniforms.texel.value.set(1 / (innerWidth * this.game.ratio), 1 / (innerHeight * this.game.ratio));
  }

  // last thing before the picture is drawn: the pictures from above, and the sky's own
  update(at) {
    const { sun, camera, weather } = this.game;
    if (this.inside && this.room) at = this.middle;
    const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    // the shadow map moves by whole dots, or every edge in it would crawl
    const reach = sun.shadow.camera.right, dot = reach * 2 / sun.shadow.mapSize.x;
    p3.set(0, 1, 0).cross(this.light).normalize();
    p4.copy(this.light).cross(p3);
    const a = at.dot(p3), b = at.dot(p4);
    sun.target.position.copy(at).addScaledVector(p3, Math.round(a / dot) * dot - a).addScaledVector(p4, Math.round(b / dot) * dot - b);
    sun.position.copy(sun.target.position).addScaledVector(this.light, 170);
    put(6, 0, (AIR[24] + dt) % 600);
    put(6, 2, reach);
    put(9, 0, at.x);
    put(9, 1, at.z);
    if (this.inside) {
      this.heights.off();
      put(6, 1, 0);
      this.blasts();
      this.lamps.update(dt, at, camera, 0, 0, false);
      return;
    }
    if (weather) {
      put(1, 3, weather.wet);
      set(5, weather.snowed, weather.wet * weather.wet * 0.44, weather.now.rain);
      this.sky.uniforms.flash.value = weather.flash;
      this.hemi.intensity += weather.flash * 2.5;
    }
    this.lights(dt);
    this.heights.update(dt, at, this.light, reach);
    this.lamps.update(dt, at, camera, smooth(0.12, 0.6, this.night), AIR[25]);
    this.sky.reflect(dt);
  }

  // shots, blasts and fires, day or night, in the street or in a room
  blasts() {
    const { fx, burning } = this.game;
    for (const f of fx?.lights || []) {
      const k = Math.min(9, f.left * 0.05 + 0.6), wide = Math.min(32, 5 + Math.sqrt(f.power) * 1.3);
      this.lamps.flash(f.x, f.y + 0.4, f.z, wide, f.color.r * k, f.color.g * k, f.color.b * k, f.power > 100 ? 5 : 0.5);
    }
    for (const b of burning || []) {
      const k = 1.6 + Math.random() * 0.9;
      this.lamps.flash(b.car.pos.x, b.car.pos.y + 1.6, b.car.pos.z, 13, k * 1.9, k * 0.85, k * 0.25, 1.6);
    }
  }

  // what is lit and moving: headlights, tail lights and sirens
  lights(dt) {
    const { fleet, camera, player } = this.game, { lamps } = this;
    const dark = smooth(0.12, 0.5, this.night), gloom = Math.max(dark, (this.game.weather?.now.rain || 0) * 0.6);
    this.beat = (this.beat || 0) + dt;
    this.blasts();
    // the signals throw their colour down on the crossing
    const { signals } = this.game;
    if (gloom > 0) {
      for (const h of signals.heads) {
        const c = SIGNAL[signals.state(h.axis)], k = gloom * 2.4;
        lamps.flash(h.x, h.y, h.z, 9, c[0] * k, c[1] * k, c[2] * k, 0.36, h.fx, h.fz, -1, 5.6);
      }
    }
    for (const car of fleet.cars) {
      if (car.type === 'wreck') continue;
      const gap = car.pos.distanceTo(camera.position);
      if (gap > 260) continue;
      const sin = Math.sin(car.yaw), cos = Math.cos(car.yaw), y = car.pos.y;
      if (car.trick?.siren || car.type === 'police' && car.siren !== false && (this.game.police?.level > 0 || car.chasing)) {
        const red = Math.floor(this.beat * 5) % 2, flash = 3.4 * (0.5 + 0.5 * Math.sin(this.beat * 34) ** 2);
        lamps.flash(car.pos.x, y + 1.9, car.pos.z, 17, red ? flash : 0, 0.05, red ? 0 : flash * 1.35, 1.1);
      }
      if (car.type === 'parked' || !gloom || (car === player.car && car.dark)) continue;
      const lit = gap < 170;
      for (const side of [-1, 1]) {
        const x = car.pos.x + sin * car.halfL + cos * car.halfW * 0.72 * side, z = car.pos.z + cos * car.halfL - sin * car.halfW * 0.72 * side;
        if (lit && side > 0) lamps.flash(car.pos.x + sin * car.halfL, y + 0.95, car.pos.z + cos * car.halfL, 34, 1.7 * gloom, 1.6 * gloom, 1.4 * gloom, 0, sin, cos, 0.2);
        lamps.flash(x, y + 0.68, z, 0, 3.4 * gloom, 3.25 * gloom, 2.9 * gloom, 0.36, sin, cos, 0.2);
        const bx = car.pos.x - sin * car.halfL + cos * car.halfW * 0.74 * side, bz = car.pos.z - cos * car.halfL - sin * car.halfW * 0.74 * side;
        const stop = car.braking ? 2.6 : 1;
        lamps.flash(bx, y + 0.8, bz, 0, 1.5 * stop * gloom, 0.05, 0.03, 0.2 + 0.06 * stop, -sin, -cos, -1);
        if (lit && side > 0) lamps.flash(car.pos.x - sin * (car.halfL + 0.3), y + 0.8, car.pos.z - cos * (car.halfL + 0.3), 4.6, 0.62 * stop * gloom, 0.03, 0.02, 0);
      }
    }
  }

  // where the sun sits on the screen, and how strongly it streams: most when low
  #shafts() {
    const { camera, sun, town } = this.game;
    const out = this.grade.uniforms.sun.value;
    const way = p3.copy(sun.position).sub(sun.target.position).normalize();
    const facing = camera.getWorldDirection(p4).dot(way);
    const night = NIGHT.value;
    out.z = 0;
    if (town.room || facing < 0.2 || night > 0.6) return;
    p3.multiplyScalar(500).add(camera.position).project(camera);
    out.x = (p3.x + 1) / 2;
    out.y = (p3.y + 1) / 2;
    out.z = Math.min(1, (facing - 0.2) * 1.8) * (0.14 + 0.3 * Math.min(1, night * 4)) * (1 - night);
  }

  render(dt) {
    const { renderer, scene, camera } = this.game;
    if (!this.ultra) { renderer.render(scene, camera); return; }
    this.grade.uniforms.time.value = (this.grade.uniforms.time.value + dt) % 10;
    this.#shafts();
    this.game.extra?.reflect();
    this.composer.render(dt);
  }
}
