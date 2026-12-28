// The eye getting used to the light. A meter, one dot big, reads the two pictures
// from above (field.js) where he is looking: how much of the street ahead lies in
// the sun, how much sky there is over it, what the lamps give. The exposure then
// follows, quickly into the light and slowly into the dark, and only so far, so
// that shade stays shade and a dark street never turns grey.
import * as THREE from 'three';
import { AIR, SHARED } from './shade.js';

const LEAST = 0.74, MOST = 1.55;               // of what the hour alone would ask for
const mix = (a, b, k) => a + (b - a) * k, clamp = THREE.MathUtils.clamp;

const METER = new THREE.ShaderMaterial({
  uniforms: { air: { value: AIR }, shadeMap: SHARED.shadeMap, glowMap: SHARED.glowMap, from: { value: new THREE.Vector3() }, way: { value: new THREE.Vector2(0, 1) }, light: { value: new THREE.Vector3() } },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: `uniform vec4 air[15]; uniform sampler2D shadeMap, glowMap; uniform vec3 from, light; uniform vec2 way;
void main() {
  float sum = 0.0, all = 0.0;
  for (int i = 0; i < 5; i++) for (int k = 0; k < 5; k++) {
    float r = i == 0 ? 0.0 : i == 1 ? 7.0 : i == 2 ? 15.0 : i == 3 ? 28.0 : 48.0, a = (float(k) - 2.0) * 0.27;
    vec2 d = vec2(way.x * cos(a) - way.y * sin(a), way.y * cos(a) + way.x * sin(a)), p = from.xz + d * r;
    vec2 uv = (p - air[8].xy) * air[8].z;
    float lit = 1.0, open = 1.0, back = 0.0;
    if (max(abs(uv.x - 0.5), abs(uv.y - 0.5)) < 0.49) {
      vec4 f = texture2D(shadeMap, vec2(uv.x * 0.5, uv.y)), off = texture2D(shadeMap, vec2(uv.x * 0.5 + 0.5, uv.y));
      lit = smoothstep(-2.0, 2.6, from.y - f.r - air[6].y);
      open = 0.34 + 0.66 * sqrt(f.g);
      back = off.z * 0.5 + off.w;
    }
    float e = light.x * lit + light.y * open + light.x * back * 0.4 + light.z;
    vec2 guv = (p - air[7].xy) * air[7].z;
    if (air[0].w > 0.004 && max(abs(guv.x - 0.5), abs(guv.y - 0.5)) < 0.47) { float g = dot(texture2D(glowMap, vec2(guv.x * 0.5, guv.y)).rgb, vec3(0.3, 0.5, 0.2)) * air[0].w; e += g / (1.0 + 0.4 * g); }
    float w = (i == 0 ? 2.0 : 1.0) * (k == 2 ? 1.5 : 1.0);
    sum += log2(e + 0.02) * w;
    all += w;
  }
  gl_FragColor = vec4(sum / all, 0.0, 0.0, 1.0);
}`,
  depthTest: false, depthWrite: false,
});
const quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), METER);
quad.frustumCulled = false;
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), look = new THREE.Vector3();

export class Eye {
  constructor(game) {
    this.game = game;
    this.k = 1;                           // what the exposure is multiplied by
    this.want = 1;
    this.wait = 0;
    this.asked = false;
    this.dot = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false });
    this.read = new Float32Array(4);
    this.at = new THREE.Vector3(1e9, 0, 0);
    this.fresh = this.settle = 0;
  }

  // through a door: what he was used to is still in his eyes
  through(into) {
    const day = 1 - this.game.look.night;
    this.k = into ? mix(1.25, 0.5, day) : mix(0.8, 1.9, day);
    this.want = 1;
    this.fresh = into ? 0 : 1;            // seconds in which being elsewhere is no surprise
    this.settle = 0;
  }

  // something solid close over the street: the railway, a bridge
  #under(p) {
    const { game } = this, line = game.elevated?.over?.(p.x, p.z, p.y);
    return line ? 0.5 : 1;
  }

  #meter(p, camera) {
    const { game } = this, { renderer, sun, scene } = game, u = METER.uniforms;
    camera.getWorldDirection(look);
    const l = Math.hypot(look.x, look.z) || 1;
    u.from.value.set(p.x, p.y + 0.3, p.z);
    u.way.value.set(look.x / l, look.z / l);
    const up = Math.max(0.05, game.look.light.y), sky = (AIR[5] + AIR[9]) * 0.5 * 3.14 * scene.environmentIntensity, cover = this.#under(p);
    u.light.value.set(sun.intensity * up * cover, sky * mix(0.55, 1, cover), 0.05);
    // what the same meter would say in the middle of a wide street at this hour
    this.usual = Math.log2(0.02 + 0.05 + mix(sun.intensity * up * 0.62 + sky * 0.72, 0.85, game.look.night));
    const was = [renderer.getRenderTarget(), renderer.autoClear, renderer.shadowMap.autoUpdate, renderer.shadowMap.needsUpdate];
    renderer.autoClear = renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(this.dot);
    renderer.render(quad, flat);
    renderer.setRenderTarget(was[0]);
    [, renderer.autoClear, renderer.shadowMap.autoUpdate, renderer.shadowMap.needsUpdate] = was;
    this.asked = true;
    // under trees by day the sun is never far off: open wide there and every crown bleaches
    const s = game.state, wild = (s?.fx || s?.fz) && !s.town(p.x, p.z)?.city, most = wild ? mix(1.12, MOST, game.look.night) : MOST;
    const usual = this.usual, much = mix(0.42, 0.3, game.look.night);
    // read when the chip has got round to it, not waited for
    renderer.readRenderTargetPixelsAsync(this.dot, 0, 0, 1, 1, this.read).then(() => {
      this.asked = false;
      this.level = this.read[0];
      if (Number.isFinite(this.level)) this.want = clamp(2 ** ((usual - this.level) * much), LEAST, most);
    }, () => { this.asked = false; });
  }

  update(dt, p, camera, inside) {
    if (inside) this.want = 1;
    else {
      const far = Math.hypot(p.x - this.at.x, p.z - this.at.z);
      this.at.copy(p);
      if ((this.wait -= dt) <= 0 && !this.asked && AIR[27] > 0.5) { this.wait = 0.12; this.#meter(p, camera); }
      // somewhere else altogether: used to it already
      if (far > 200 && !(this.fresh > 0)) this.settle = 0.5;
      this.fresh -= dt;
      if (this.settle > 0) { this.settle -= dt; this.k = this.want; return this.k; }
    }
    const step = 1 - Math.exp(-dt / (this.want < this.k ? 0.55 : 1.9));
    this.k += (this.want - this.k) * step;
    return this.k;
  }
}
