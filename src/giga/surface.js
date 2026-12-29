// What the generated country is covered with: grass, straw, soil, rock and sand
// close to, all from the colour of the map; and the surface of its water.
import * as THREE from 'three';
import { once } from '../pace.js';

// four grey patterns that repeat, one in each channel: grass, gravel, rock, ripples
let made = null;
function patterns() {
  if (made) return made;
  const n = 512, d = new Uint8Array(n * n * 4), h = (x, y, s) => { const v = Math.sin(((x + n) % n) * 127.1 + ((y + n) % n) * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
  const soft = (x, y, p, s) => { const fx = x / n * p, fy = y / n * p, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, q = (a, b) => h((a + p) % p, (b + p) % p, s + p), a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b; };
  const grass = new Float32Array(n * n).fill(0.36);
  // blades, thousands, lying every way, lighter the later they were laid
  for (let k = 0; k < 26000; k++) {
    let x = h(k, 1, 1) * n, y = h(k, 2, 2) * n, a = h(k, 3, 3) * 6.283;
    const long = 7 + h(k, 4, 4) * 13, tone = 0.3 + 0.55 * h(k, 5, 5) + 0.25 * (k / 26000), curl = (h(k, 6, 6) - 0.5) * 0.12;
    for (let s = 0; s < long; s++) { x += Math.cos(a); y += Math.sin(a); a += curl; grass[(((y | 0) + n) % n) * n + (((x | 0) + n) % n)] = tone * (0.7 + 0.3 * s / long); }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, k = y * n + x;
    d[i] = 255 * Math.min(1, grass[k] * 0.86 + 0.14 * soft(x, y, 16, 1));
    d[i + 1] = 255 * (0.25 + 0.3 * h(x >> 1, y >> 1, 9) + 0.25 * soft(x, y, 90, 3) + 0.2 * soft(x, y, 12, 4));
    const crack = Math.abs(soft(x, y, 9, 5) - soft(x, y, 13, 6)); d[i + 2] = 255 * Math.min(1, 0.2 + 0.42 * Math.min(1, crack * 7) + 0.3 * soft(x, y, 40, 7) + 0.08 * h(x, y, 8));
    d[i + 3] = 255 * (0.4 * soft(x, y, 14, 10) + 0.35 * soft(x, y, 31, 11) + 0.25 * soft(x, y, 64, 12));
  }
  made = new THREE.DataTexture(d, n, n);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter; made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true; made.anisotropy = 8; made.needsUpdate = true;
  return once(made);
}

// the map's own colour, given grain by what it is the colour of
export function groundMaterial(map, woods, size) {
  const mask = new THREE.DataTexture(woods, Math.sqrt(woods.length), Math.sqrt(woods.length), THREE.RedFormat);
  mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true; once(mask);
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.96 });
  m.userData.extra = [mask];
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { grainMap: { value: patterns() }, woodMap: { value: mask }, across: { value: size } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;\nuniform sampler2D woodMap;\nuniform float across;\nfloat bumpy;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 at = vMapUv * across;
  vec3 c = diffuseColor.rgb;
  float light = dot(c, vec3(0.3, 0.6, 0.1)) + 1e-3;
  float green = clamp((c.g - max(c.r * 0.86, c.b)) / light * 3.2, 0.0, 1.0);
  float grey = 1.0 - clamp((max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))) / light * 1.6, 0.0, 1.0);
  float wood = texture2D(woodMap, vMapUv).r;
  vec4 fine = texture2D(grainMap, at / 1.55), wide = texture2D(grainMap, at.yx / 11.3 + 0.37), broad = texture2D(grainMap, at / 57.0);
  float far = clamp(length(vViewPosition) / 90.0, 0.0, 1.0);
  float turf = mix(fine.r, wide.r, 0.35), soil = mix(fine.g, wide.g, 0.4), stone = mix(wide.b, texture2D(grainMap, at / 4.1).b, 0.5);
  float grain = mix(mix(soil, turf, max(green, 0.35 * (1.0 - grey))), stone, grey * 0.8);
  // bare earth shows through the grass here and there, and leaves lie under trees
  float worn = smoothstep(0.58, 0.72, broad.a * 0.6 + wide.a * 0.4) * (1.0 - grey);
  c = mix(c, vec3(0.15, 0.115, 0.075), worn * 0.45);
  c = mix(c, mix(vec3(0.088, 0.066, 0.038), vec3(0.05, 0.062, 0.022), smoothstep(0.4, 0.7, wide.a)) * (0.6 + 0.9 * fine.g), smoothstep(0.35, 0.8, wood) * 0.8);
  // from far off the woods are the tops of the trees
  float canopy = smoothstep(620.0, 1050.0, length(vViewPosition)) * smoothstep(0.18, 0.6, wood);
  c = mix(c, vec3(0.028, 0.052, 0.018) * (0.55 + 1.0 * fine.g * wide.a + 0.6 * texture2D(grainMap, at / 21.0).g), canopy);
  c *= mix(0.42 + 1.12 * grain, 0.92 + 0.16 * broad.a, far * 0.75);
  c *= 0.84 + 0.32 * broad.a;
  diffuseColor.rgb = c;
  bumpy = grain * (1.0 - far);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 px = dFdx(vViewPosition), pz = dFdy(vViewPosition), n0 = normal;
  float hx = dFdx(bumpy) * 0.05, hz = dFdy(bumpy) * 0.05;
  vec3 r1 = cross(pz, n0), r2 = cross(n0, px);
  float det = dot(px, r1);
  normal = normalize(abs(det) * n0 - sign(det) * (hx * r1 + hz * r2) * -1.0);
}`);
  };
  m.customProgramCacheKey = () => 'giga-ground';
  return m;
}

// the land kilometres off: slopes, rock and treetops, where the map itself is a smear
export function farMaterial(map, size) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.96 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { grainMap: { value: patterns() }, across: { value: size } });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;\nuniform float across;\nfloat bumpy;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec2 at = vMapUv * across;
  vec3 c = diffuseColor.rgb;
  float light = dot(c, vec3(0.3, 0.6, 0.1)) + 1e-3, green = clamp((c.g - max(c.r * 0.86, c.b)) / light * 3.2, 0.0, 1.0);
  vec4 a = texture2D(grainMap, at / 620.0), b = texture2D(grainMap, at.yx / 2300.0 + 0.3), d = texture2D(grainMap, at / 170.0);
  float trees = green * smoothstep(0.12, 0.05, light), crags = 1.0 - green;
  float rough = mix(0.5 * a.a + 0.5 * b.a, mix(0.5 * a.b + 0.3 * b.b + 0.2 * d.b, 0.5 * d.g + 0.5 * a.g, trees), max(trees, crags * 0.7));
  diffuseColor.rgb = c * (0.55 + 0.9 * rough);
  bumpy = rough * mix(26.0, 60.0, crags);
}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  vec3 px = dFdx(vViewPosition), pz = dFdy(vViewPosition), n0 = normal, r1 = cross(pz, n0), r2 = cross(n0, px);
  float hx = dFdx(bumpy), hz = dFdy(bumpy), det = dot(px, r1);
  normal = normalize(abs(det) * n0 + sign(det) * (hx * r1 + hz * r2) * 0.6);
}`);
  };
  m.customProgramCacheKey = () => 'giga-far';
  return m;
}

export const TIDE = { value: 0 }, TROPIC = { value: 0 };
export function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x16323f, roughness: 0.07, metalness: 0.0, envMapIntensity: 1.15, transparent: true, depthWrite: true });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { grainMap: { value: patterns() }, tide: TIDE, tropic: TROPIC });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float deep;\nvarying float vDeep;\nvarying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDeep = deep;\nvSpot = position + modelMatrix[3].xyz * vec3(1.0, 0.0, 1.0) - floor(modelMatrix[3].xyz * vec3(1.0, 0.0, 1.0) / 4096.0) * 4096.0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grainMap;\nuniform float tide;\nuniform float tropic;\nvarying float vDeep;\nvarying vec3 vSpot;')
      .replace('#include <map_fragment>', `float shore = smoothstep(0.0, mix(5.0, 11.0, tropic), vDeep);
diffuseColor.rgb = mix(mix(vec3(0.075, 0.115, 0.1), vec3(0.012, 0.04, 0.058), shore), mix(vec3(0.03, 0.165, 0.15), vec3(0.003, 0.045, 0.085), shore), tropic);
float lap = sin(vDeep * 9.0 - tide * 1.3 + texture2D(grainMap, vSpot.xz / 23.0).a * 9.0);
float inland = smoothstep(1.2, 2.5, vSpot.y);      // no surf on a lake, and a swamp's water is brown as tea
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.007, 0.0055, 0.003), inland * (1.0 - shore) * 0.94);
float foam = (1.0 - inland) * smoothstep(0.75, 0.05, vDeep) * smoothstep(0.35, 0.95, lap) * texture2D(grainMap, vSpot.xz / 3.0).g * 1.5;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), clamp(foam, 0.0, 0.8));
diffuseColor.a = clamp(mix(mix(0.35, 0.86, inland), 0.98, smoothstep(0.0, mix(mix(2.6, 3.4, tropic), 0.9, inland), vDeep)) + foam, 0.0, 1.0) * smoothstep(-0.02, 0.06, vDeep);`)
      .replace('#include <normal_fragment_maps>', `{
  vec2 p = vSpot.xz;
  float away = length(vViewPosition), calm = (1.0 - 0.72 * smoothstep(1.2, 2.5, vSpot.y) * smoothstep(5.0, 1.0, vDeep)) / (1.0 + away / 260.0);      // still water in a swamp
  vec2 e = vec2(0.012, 0.0);
  vec2 a = p / 9.0 + vec2(tide * 0.035, tide * 0.02), b = p.yx / 23.0 - vec2(tide * 0.017, tide * 0.026), c = p / 3.1 + vec2(-tide * 0.06, tide * 0.05);
  #define HIGH(o) (texture2D(grainMap, a + o).a + texture2D(grainMap, b + o * 0.4).a * 1.7 + texture2D(grainMap, c + o * 2.6).a * 0.35)
  float h = HIGH(vec2(0.0)), hx = HIGH(e.xy), hz = HIGH(e.yx);
  vec3 up = normalize(vec3((h - hx) * 1.5 * calm, 1.0, (h - hz) * 1.5 * calm));
  normal = normalize((viewMatrix * vec4(up, 0.0)).xyz);
}`);
  };
  // trees stand all round a swamp, so there is less sky in it
  { const was = m.onBeforeCompile; m.onBeforeCompile = (shader) => { was(shader); shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= 1.0 - 0.5 * inland * (1.0 - shore);'); }; }
  m.customProgramCacheKey = () => 'giga-water6';
  return m;
}
