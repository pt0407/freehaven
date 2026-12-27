// Weather that changes through the day: clear, overcast, rain and fog. It dims
// and greys what the hour has set, and rain falls round the camera on the card.
import * as THREE from 'three';

export const SKIES = {
  clear: { name: 'Clear', sun: 1, fog: 1, rain: 0, cover: 0, snow: 0 },
  cloudy: { name: 'Overcast', sun: 0.22, fog: 0.7, rain: 0, cover: 0.86, snow: 0 },
  rain: { name: 'Rain', sun: 0.08, fog: 0.3, rain: 1, cover: 1, snow: 0 },
  storm: { name: 'Thunderstorm', sun: 0.04, fog: 0.22, rain: 1.6, cover: 1, snow: 0 },
  snow: { name: 'Snow', sun: 0.12, fog: 0.2, rain: 0, cover: 1, snow: 1 },
  fog: { name: 'Fog', sun: 0.3, fog: 0.055, rain: 0, cover: 0.6, snow: 0 },
};
const DROPS = 2600;

export class Weather {
  constructor(game) {
    this.game = game;
    this.now = { ...SKIES.clear };
    this.force = null;
    this.wet = 0;             // what has fallen and not yet dried
    this.snowed = 0;
    this.flash = 0;           // lightning
    this.strike = 6;
    const pos = new Float32Array(DROPS * 6), end = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const x = Math.random() * 34, y = Math.random() * 18, z = Math.random() * 34;
      pos.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geometry.setAttribute('end', new THREE.BufferAttribute(end, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, amount: { value: 0 }, snow: { value: 0 }, shine: { value: new THREE.Color(0.7, 0.78, 0.86) } },
      vertexShader: `attribute float end; uniform float time, snow; uniform vec3 eye; varying float fade;
        void main() {
          vec3 p = position;
          float seed = p.x * 7.1 + p.z * 3.7;
          p.y = mod(p.y - time * mix(17.0, 1.5 + fract(seed) * 0.9, snow) - p.x * 3.1, 18.0);
          // flakes wander as they come down
          p.x += snow * sin(time * 0.9 + seed) * 0.7;
          p.z += snow * cos(time * 0.7 + seed * 1.7) * 0.7;
          // the box of drops is carried with the camera without them moving with it
          p.x = mod(p.x - eye.x + 17.0, 34.0) - 17.0 + eye.x + end * mix(0.035, 0.028, snow);
          p.z = mod(p.z - eye.z + 17.0, 34.0) - 17.0 + eye.z;
          p.y += eye.y - 7.0 + end * mix(0.42, 0.028, snow);
          vec4 v = viewMatrix * vec4(p, 1.0);
          fade = smoothstep(0.6, 2.5, -v.z) * (1.0 - smoothstep(9.0, 17.0, -v.z));
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `uniform float amount, snow; uniform vec3 shine; varying float fade;
        void main() { gl_FragColor = vec4(shine * mix(1.0, 1.25, snow), min(1.0, mix(0.34, 0.9, snow) * amount * fade)); }`,
      transparent: true,
      depthWrite: false,
    });
    this.rain = new THREE.LineSegments(geometry, this.material);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    game.scene.add(this.rain);
  }

  // the same every time for a given stretch of a given day, so it can be forecast
  kindAt(day, hour) {
    const block = day * 8 + Math.floor(hour / 3);
    const h = Math.abs(Math.sin(block * 127.1 + 31.7) * 43758.5453) % 1;
    if (hour >= 4 && hour < 9 && h < 0.22) return 'fog';
    if (day % 9 === 6 && h > 0.45) return 'snow';       // a cold snap
    return h < 0.55 ? 'clear' : h < 0.78 ? 'cloudy' : h < 0.95 ? 'rain' : 'storm';
  }

  get kind() { return this.force || (this.game.clock.day === 0 ? 'clear' : this.kindAt(this.game.clock.day, this.game.clock.hour)); }

  forecast() {
    const { day, hour } = this.game.clock;
    return [3, 6, 9, 12].map((ahead) => {
      const h = hour + ahead, d = day + Math.floor(h / 24);
      return { hour: Math.floor(h % 24 / 3) * 3, name: SKIES[d === 0 ? 'clear' : this.kindAt(d, h % 24)].name };
    });
  }

  // call after the hour has set sun and fog, every frame
  update(dt, camera, outside = true) {
    const want = SKIES[this.kind], k = Math.min(1, dt * 0.25);
    // changed by hand, it changes at once
    const jump = this.force && this.force !== this.forced;
    for (const key in SKIES.clear) if (key !== 'name') this.now[key] += (want[key] - this.now[key]) * (jump ? 1 : k);
    if (jump) { this.wet = Math.min(1, want.rain); this.snowed = want.snow; }
    this.forced = this.force;
    // it soaks in within the half minute, and takes a few to dry; sun is quicker
    const { rain, snow } = this.now;
    this.wet = rain > 0.05 ? Math.min(1, this.wet + dt * rain / 22) : Math.max(0, this.wet - dt * (0.004 + 0.008 * this.now.sun));
    this.snowed = snow > 0.05 ? Math.min(1, this.snowed + dt * snow / 60) : Math.max(0, this.snowed - dt * (rain > 0.05 ? 0.03 : 0.004));
    if (this.snowed > 0 && snow < 0.05) this.wet = Math.max(this.wet, Math.min(0.7, this.snowed * 2));
    this.#thunder(dt, outside);
    this.material.uniforms.amount.value = Math.max(rain, snow);
    this.material.uniforms.snow.value = snow > rain ? 1 : 0;
    this.splash(dt, outside);
    this.material.uniforms.time.value = (this.material.uniforms.time.value + dt) % 600;
    this.material.uniforms.eye.value.copy(camera.position);
    this.rain.visible = outside && Math.max(rain, snow) > 0.03;
    this.sound(outside ? rain : rain * 0.3);
  }

  // a flash, a stutter, and the sound of it some seconds behind
  #thunder(dt, outside) {
    this.flash = Math.max(0, this.flash - dt * 7);
    if (this.kind !== 'storm' && !this.after) return;
    if (this.after && (this.after.wait -= dt) <= 0) {
      const { gap } = this.after;
      this.after = null;
      this.game.sound.thunder?.(gap, outside);
    }
    if (this.kind !== 'storm') return;
    if ((this.strike -= dt) <= 0) {
      const gap = 0.6 + Math.random() * 4;
      this.strike = 7 + Math.random() * 16;
      this.flash = outside ? 0.5 + 0.9 / gap : 0;
      this.again = 0.09 + Math.random() * 0.1;
      this.after = { wait: gap, gap };
    }
    if (this.again > 0 && (this.again -= dt) <= 0) this.flash = Math.max(this.flash, outside ? 0.7 : 0);
  }

  // drops breaking on the ground round him
  splash(dt, outside) {
    const { fx, camera, world } = this.game;
    if (!outside || this.now.rain < 0.1 || !fx) return;
    this.owed = Math.min(12, (this.owed || 0) + dt * 90 * this.now.rain);
    while (this.owed >= 1) {
      this.owed--;
      const a = Math.random() * 6.283, r = 1.5 + Math.sqrt(Math.random()) * 11;
      const x = camera.position.x + Math.cos(a) * r, z = camera.position.z + Math.sin(a) * r, y = world.floorAt(x, z);
      if (y > camera.position.y || world.inBuilding(x, z)) continue;
      fx.smoke.emit(x, y + 0.03, z, { vy: 0.7, life: 0.16, size: 0.05, grow: 0.45, color: 0xc4ced8, alpha: 0.32, gravity: -6 });
    }
  }

  sound(amount) {
    const s = this.game.sound;
    if (!s.ctx || !s.noise) return;
    if (!this.hiss) {
      const src = s.ctx.createBufferSource(), filter = s.ctx.createBiquadFilter();
      this.hiss = s.ctx.createGain();
      this.hiss.gain.value = 0;
      src.buffer = s.noise;
      src.loop = true;
      filter.type = 'bandpass';
      filter.frequency.value = 3200;
      filter.Q.value = 0.4;
      src.connect(filter).connect(this.hiss).connect(s.out);
      src.start();
    }
    this.hiss.gain.setTargetAtTime(amount * 0.14, s.ctx.currentTime, 0.4);
  }
}
