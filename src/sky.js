// The sky: one dome, painted by the pixel, right for any minute of the day. The
// clouds are out of a photograph with the blue taken away (tools/sky_clouds.py),
// so the same clouds are white at noon, pink at dusk and lit from below at night.
// It also keeps the small picture of itself that everything reflects.
import * as THREE from 'three';
import { AIR, SHARED, SKY_GLSL, NOISE_GLSL } from './shade.js';

const RAD = Math.PI / 180, LATITUDE = 40.7 * RAD, SEASON = 9 * RAD;   // late April

// where the sun is at that hour, over New York: x east, z south
export function sunAt(hour, out) {
  const turn = (hour - 12.4) * 15 * RAD;
  const up = Math.sin(LATITUDE) * Math.sin(SEASON) + Math.cos(LATITUDE) * Math.cos(SEASON) * Math.cos(turn);
  const east = -Math.cos(SEASON) * Math.sin(turn);
  const south = Math.sin(LATITUDE) * Math.cos(SEASON) * Math.cos(turn) - Math.cos(LATITUDE) * Math.sin(SEASON);
  return out.set(east, up, south).normalize();
}

// by the height of the sun in degrees: overhead, skyline, the glow round the sun,
// the sun itself, light on the clouds, and the shade side of them
const KEYS = [
  [-18, [0.0035, 0.0055, 0.014], [0.026, 0.021, 0.024], [0, 0, 0], [0, 0, 0], [0.012, 0.010, 0.010], [0.020, 0.016, 0.016]],
  [-10, [0.008, 0.015, 0.042], [0.050, 0.044, 0.066], [0.05, 0.022, 0.016], [0, 0, 0], [0.03, 0.022, 0.03], [0.026, 0.024, 0.036]],
  [-5, [0.030, 0.055, 0.135], [0.150, 0.125, 0.165], [0.60, 0.24, 0.12], [0, 0, 0], [0.30, 0.13, 0.12], [0.075, 0.075, 0.115]],
  [-1, [0.060, 0.110, 0.245], [0.330, 0.250, 0.275], [1.50, 0.56, 0.22], [0.25, 0.06, 0.012], [1.00, 0.38, 0.20], [0.150, 0.140, 0.200]],
  [2.5, [0.090, 0.165, 0.350], [0.480, 0.385, 0.375], [1.90, 0.88, 0.36], [2.0, 0.86, 0.30], [1.55, 0.78, 0.42], [0.210, 0.205, 0.275]],
  [8, [0.120, 0.230, 0.500], [0.580, 0.560, 0.560], [1.50, 0.98, 0.54], [3.4, 2.15, 1.18], [1.65, 1.22, 0.86], [0.285, 0.310, 0.385]],
  [18, [0.135, 0.275, 0.600], [0.570, 0.665, 0.770], [1.05, 0.88, 0.62], [4.0, 3.42, 2.72], [1.45, 1.28, 1.08], [0.330, 0.375, 0.455]],
  [35, [0.135, 0.290, 0.660], [0.540, 0.690, 0.860], [0.80, 0.74, 0.60], [4.1, 3.86, 3.5], [1.30, 1.22, 1.12], [0.350, 0.400, 0.490]],
  [60, [0.130, 0.285, 0.670], [0.520, 0.685, 0.880], [0.72, 0.68, 0.58], [4.2, 4.04, 3.78], [1.26, 1.20, 1.13], [0.360, 0.410, 0.500]],
].map(([at, ...rows]) => [at, rows.map((c) => new THREE.Color(...c))]);
const NAMES = ['zenith', 'horizon', 'glow', 'sun', 'lit', 'dim'];

export function palette(height, out) {
  let i = 0;
  while (i < KEYS.length - 2 && height >= KEYS[i + 1][0]) i++;
  const [from, a] = KEYS[i], [to, b] = KEYS[i + 1];
  const k = Math.max(0, Math.min(1, (height - from) / (to - from)));
  NAMES.forEach((name, n) => (out[name] ||= new THREE.Color()).copy(a[n]).lerp(b[n], k));
  return out;
}

const DOME = {
  vertexShader: `varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 1000.0, 1.0);
#ifdef USE_REVERSED_DEPTH_BUFFER
  gl_Position.z = 0.0;
#else
  gl_Position.z = gl_Position.w;
#endif
}`,
  fragmentShader: `#define SKY_DOME
varying vec3 vWay;
uniform sampler2D clouds;
uniform vec3 sunTint, lit, dim, ground, moonWay, veil;
uniform float amount, cover, stars, drift, phase, discs, flash;
${SKY_GLSL}
${NOISE_GLSL}
vec2 cloudAt(vec3 d, float turn, float stretch) {
  vec2 at = vec2(atan(d.z, d.x) / 6.2831853 * stretch + turn, 1.0 - asin(clamp(d.y, 0.0, 1.0)) / 1.5707963);
  vec2 t = textureGrad(clouds, at, vec2(0.0), vec2(0.0)).rg;
  return vec2(t.r, t.g * t.g);
}
void main() {
  vec3 d = normalize(vWay);
  vec3 c = airAt(d);
  if (d.y < 0.0) c = mix(airAt(vec3(d.x, 0.0, d.z)), ground, smoothstep(0.0, -0.1, d.y));
  else {
    float sunward = max(dot(d, air[0].xyz), 0.0);
    if (stars > 0.01) {
      vec3 p = d * 190.0, cell = floor(p);
      float r = shHash(cell.xy + cell.z * 17.3), s = shHash(cell.yz + cell.x * 3.1);
      float point = smoothstep(0.42, 0.0, length(fract(p) - 0.5)) * step(0.985, r);
      c += vec3(0.75, 0.85, 1.0) * point * s * s * stars * smoothstep(0.08, 0.5, d.y) * (0.75 + 0.25 * sin(air[6].x * (2.0 + s * 4.0) + r * 90.0));
      // the moon, as much of it as is lit tonight
      float m = dot(d, moonWay);
      if (m > 0.9996 && discs > 0.0) {
        vec3 side = normalize(cross(moonWay, vec3(0.0, 1.0, 0.0))), over = cross(side, moonWay);
        vec2 q = vec2(dot(d, side), dot(d, over)) / 0.0135;
        float r2 = dot(q, q);
        if (r2 < 1.0) {
          vec3 n = vec3(q, sqrt(1.0 - r2));
          float day = smoothstep(-0.05, 0.12, dot(n, vec3(sin(phase), 0.0, -cos(phase))));
          float seas = 0.72 + 0.28 * smoothstep(0.35, 0.62, shNoise(q * 2.3 + 4.0) * 0.7 + shNoise(q * 6.0) * 0.3);
          c = mix(c, vec3(1.0, 0.95, 0.86) * 1.5 * seas, day * smoothstep(1.0, 0.88, r2) * stars);
        }
      }
      c += vec3(0.10, 0.12, 0.17) * pow(max(m, 0.0), 260.0) * stars * 0.8;
    }
    c += sunTint * discs * (smoothstep(0.99982, 0.99993, sunward) * 26.0);
    vec2 t = cloudAt(d, drift, 1.0);
    float a = t.x * amount;
    vec3 cloud = dim + lit * t.y * (1.0 + 1.4 * pow(sunward, 9.0) * (1.0 - t.x * 0.6));
    c = mix(c, cloud + flash, a);
    if (cover > 0.01) {
      // a low lid with no photograph in it: rolls of grey, folded over themselves
      vec3 low = normalize(vec3(d.x, d.y * 1.7 + 0.12, d.z));
      vec2 w = low.xz / (low.y + 0.18) * 1.3 + drift * 40.0;
      w += vec2(shNoise(w * 0.9 + 3.0), shNoise(w * 0.9 + 11.0)) * 1.3;
      float body = shNoise(w) * 0.48 + shNoise(w * 2.1 + 5.0) * 0.27 + shNoise(w * 4.4 + 1.0) * 0.16 + shNoise(w * 9.1) * 0.09;
      // the bellies hang darker, with paler rifts between them
      float light = 0.58 + 0.75 * smoothstep(0.18, 0.86, body);
      c = mix(c, veil * light + flash * (0.4 + body), cover * (0.9 + 0.1 * body));
    }
    c = mix(c, airAt(vec3(d.x, 0.0, d.z)), exp(-d.y * 17.0) * 0.85);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};

// two greys in one picture, one over the other: kept as two channels
async function cloudTexture(url) {
  const image = await createImageBitmap(await (await fetch(url)).blob());
  const w = image.width, h = image.height / 2;
  const c = new OffscreenCanvas(w, image.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  image.close();
  const px = g.getImageData(0, 0, w, h * 2).data, out = new Uint8Array(w * h * 2);
  for (let i = 0, n = w * h; i < n; i++) { out[i * 2] = px[i * 4]; out[i * 2 + 1] = px[(i + n) * 4]; }
  const map = new THREE.DataTexture(out, w, h, THREE.RGFormat);
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  map.onUpdate = () => { map.onUpdate = null; map.image.data = null; };
  return map;
}

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    const u = (this.uniforms = {
      air: { value: AIR }, shGrain: SHARED.shGrain, clouds: { value: null }, sunTint: { value: new THREE.Color() }, lit: { value: new THREE.Color() }, dim: { value: new THREE.Color() },
      ground: { value: new THREE.Color() }, veil: { value: new THREE.Color() }, moonWay: { value: new THREE.Vector3(0, 1, 0) },
      amount: { value: 1 }, cover: { value: 0 }, stars: { value: 0 }, drift: { value: 0 }, phase: { value: 2 }, discs: { value: 1 }, flash: { value: 0 },
    });
    const make = (extra) => new THREE.ShaderMaterial({ ...DOME, uniforms: { ...u, ...extra }, side: THREE.BackSide, depthWrite: false, fog: false, depthTest: false });
    this.dome = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), make());
    this.dome.frustumCulled = false;
    // first, not last: the chip works out for itself what is hidden before it paints
    // anything, and a last thing drawn over the whole screen spoils that
    this.dome.renderOrder = -1000;
    this.dome.layers.enable(1);        // and in the puddles
    scene.add(this.dome);

    // the picture that is reflected: no sun or moon in it, as they light things themselves
    this.small = new THREE.Scene();
    const inside = new THREE.Mesh(this.dome.geometry, make({ discs: { value: 0 } }));
    inside.frustumCulled = false;
    this.small.add(inside);
    this.cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false });
    this.eye = new THREE.CubeCamera(0.1, 2000, this.cube);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.env = null;
    this.seen = new Float32Array(14);
    this.wait = 0;
  }

  async load(url) { this.uniforms.clouds.value = await cloudTexture(url); }

  // take the small picture again if the light has moved on enough to notice
  reflect(dt, force = false) {
    this.wait -= dt;
    if (this.wait > 0 && !force) return;
    const u = this.uniforms, now = this.seen, was = [...now];
    now.set([AIR[4], AIR[5], AIR[6], AIR[8], AIR[9], AIR[10], AIR[12], AIR[13], AIR[14], u.cover.value, u.lit.value.r, u.veil.value.g, AIR[0] * 0.4, AIR[2] * 0.4]);
    let moved = 0;
    for (let i = 0; i < now.length; i++) moved = Math.max(moved, Math.abs(now[i] - was[i]) / (0.02 + Math.abs(now[i]) + Math.abs(was[i])));
    if (moved < 0.045 && !force && this.env) { now.set(was); return; }
    this.wait = 1.5;
    const { renderer } = this, shadows = renderer.shadowMap.autoUpdate, was2 = renderer.toneMapping;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.NoToneMapping;
    const flash = u.flash.value;
    u.flash.value = 0;
    this.eye.update(renderer, this.small);
    this.env = this.pmrem.fromCubemap(this.cube.texture, this.env);
    u.flash.value = flash;
    renderer.toneMapping = was2;
    renderer.shadowMap.autoUpdate = shadows;
    this.scene.environment = this.env.texture;
  }
}
