// One layer of light laid over every material in the game, so nothing has to be
// told about it: haze the colour of the sky behind it, shadows from buildings too
// far off for the shadow map, the dark at the foot of a tall street, every lamp
// and headlight there is, and rain and snow on whatever faces up.
//
// three builds its shaders out of named pieces. The ones changed here are changed
// once, before anything is compiled, and what they read is one shared set of
// numbers and three pictures seen from above (field.js draws those).
import * as THREE from 'three';

const N = 13;
export const AIR = new Float32Array(N * 4);
export const set = (row, x, y, z, w) => { const i = row * 4; AIR[i] = x; AIR[i + 1] = y; AIR[i + 2] = z; if (w !== undefined) AIR[i + 3] = w; };
export const put = (row, k, v) => { AIR[row * 4 + k] = v; };
// 0  way to the sun or moon        how much the lamps count
// 1  sky overhead                  how wet it is
// 2  sky at the skyline            how fast one turns to the other
// 3  glow round the sun            how tight it is
// 4  light thrown back off walls   one over how far one can see
// 5  snow, puddles, rain falling   how deep the haze lies
// 6  time, ground height, shadow reach, 1 if the height picture is ready
// 7  lamps: corner of the near picture, one over its size, one over the far one's
// 8  heights: corner of the picture, one over its size
// 9  middle of the sun's shadow map, corner of the far lamps
// 10 a room: its corner, one over its size across and along
// 11 a room: how high, then how many points its light was measured at (0 outdoors)
// 12 a room: where its reflections were taken from, one over its usual light
set(6, 0, 0, 50, 0);
set(4, 0, 0, 0, 1 / 2400);
put(5, 3, 400);
put(2, 3, 3.5);
put(3, 3, 60);

export const SHARED = {
  air: { value: AIR },
  shadeMap: { value: null },
  glowMap: { value: null },
  glowWay: { value: null },
};

// every built-in material's numbers are copied from a list: hand each copy ours
const copy = THREE.UniformsUtils.clone;
THREE.UniformsUtils.clone = (from) => {
  const to = copy(from);
  if (from.fogColor) for (const name in SHARED) to[name] = SHARED[name];
  return to;
};

export const SKY_GLSL = `
uniform vec4 air[${N}];
vec3 airAt(vec3 d) {
  float up = max(d.y, 0.0), s = max(dot(d, air[0].xyz), 0.0), s2 = s * s;
  vec3 c = mix(air[2].rgb, air[1].rgb, 1.0 - exp(-up * air[2].w));
  return c + air[3].rgb * (s2 * s2 * 0.24 * exp(-up * 4.5) + pow(s, air[3].w) * 0.55);
}`;

export const NOISE_GLSL = `
float shHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float shNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(shHash(i), shHash(i + vec2(1.0, 0.0)), f.x), mix(shHash(i + vec2(0.0, 1.0)), shHash(i + vec2(1.0, 1.0)), f.x), f.y);
}`;

const chunk = THREE.ShaderChunk;
const swap = (name, from, to) => {
  if (!chunk[name].includes(from)) throw new Error(`three has changed: ${name}`);
  chunk[name] = chunk[name].replace(from, () => to);
};

// ---- haze ----

chunk.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vRay;\n#endif';
chunk.fog_vertex = '#ifdef USE_FOG\n vRay = mvPosition.xyz * mat3( viewMatrix );\n#endif';
chunk.fog_pars_fragment = `#ifdef USE_FOG
varying vec3 vRay;
${SKY_GLSL}
uniform sampler2D shadeMap;
uniform sampler2D glowMap;
uniform sampler2D glowWay;
${NOISE_GLSL}
// the light at a point in a room, on a surface looking the way n does: roomlight.js
vec3 roomLight(vec3 at, vec3 n) {
  vec2 many = air[11].zw, flat2 = clamp((at.xz - air[10].xy) * air[10].zw, 0.5 / many, 1.0 - 0.5 / many);
  float layers = air[11].y, up = clamp((at.y - air[6].y) / air[11].x * layers - 0.5, 0.0, layers - 1.0), low = floor(up), high = min(low + 1.0, layers - 1.0);
  vec3 share = n * n, got = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float side = float(k) * 2.0 + (n[k] < 0.0 ? 1.0 : 0.0), v = (side + flat2.y) / 6.0;
    vec4 c = mix(textureLod(shadeMap, vec2((low + flat2.x) / layers, v), 0.0), textureLod(shadeMap, vec2((high + flat2.x) / layers, v), 0.0), up - low);
    got += share[k] * c.rgb / max(c.a, 1e-4);
  }
  return got;
}
void hazeOver(inout vec3 c) {
  if (air[11].y > 0.5) return;
  float far = length(vRay);
  float k = far * air[4].w;
  if (k < 0.004) return;
  vec3 way = vRay / far;
  float mid = max(0.0, cameraPosition.y - air[6].y + vRay.y * 0.5);
  float haze = 1.0 - exp(-k * sqrt(k) * exp(-mid / air[5].w));
  #ifdef LANDMARK
    haze = min(haze, mix(1.0, 0.8, smoothstep(1100.0, 2200.0, 1.0 / air[4].w)));
  #endif
  c = mix(c, airAt(vec3(way.x, max(way.y, 0.0), way.z)), haze);
}
#endif`;
// in the light, not on the finished picture, so it is the same with Ultra on or off
chunk.fog_fragment = '';
chunk.tonemapping_fragment = `#ifdef USE_FOG\n hazeOver( gl_FragColor.rgb );\n#endif\n${chunk.tonemapping_fragment}`;

// ---- rain and snow on what faces up ----

chunk.lights_physical_fragment = `
float shPool = 0.0;
#ifdef USE_FOG
if (air[1].w > 0.01 || air[5].x > 0.01) {
  vec3 upN = normalize(nonPerturbedNormal * mat3(viewMatrix)), wp = cameraPosition + vRay;
  float faces = smoothstep(0.5, 0.95, upN.y), near = 1.0 - smoothstep(30.0, 90.0, length(vRay));
  float wet = air[1].w * mix(0.3, 1.0, faces);
  #ifdef USE_SKINNING
    wet *= 0.6;
  #endif
  // water fills the grain: darker, and shinier
  diffuseColor.rgb *= 1.0 - 0.46 * wet * roughnessFactor * (1.0 - metalnessFactor);
  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.12 + roughnessFactor * 0.32), wet);
  #if !defined(USE_SKINNING) && !defined(USE_CLEARCOAT)
  if (upN.y > 0.97 && air[5].y > 0.01) {
    float low = shNoise(wp.xz * 0.21) * 0.62 + shNoise(wp.xz * 0.83 + 9.0) * 0.28 + shNoise(wp.xz * 3.7) * 0.1;
    shPool = smoothstep(1.0 - air[5].y, 1.05 - air[5].y, low);
    vec3 flatN = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
    vec2 lean = vec2(0.0);
    if (air[5].z > 0.02 && near > 0.0) {
      // rings from the drops
      for (int k = 0; k < 2; k++) {
        vec2 g = wp.xz * (2.6 + float(k) * 1.3) + float(k) * 17.0, id = floor(g), f = fract(g) - 0.5;
        float r1 = shHash(id), age = fract(air[6].x * (1.1 + r1 * 0.6) + r1 * 7.0), d = length(f);
        lean += f / max(d, 0.02) * sin((d - age * 0.5) * 40.0) * smoothstep(0.09, 0.0, abs(d - age * 0.5)) * (1.0 - age) * step(shHash(id + floor(air[6].x * (1.1 + r1 * 0.6) + r1 * 7.0)), air[5].z);
      }
    }
    normal = normalize(mix(normal, flatN, shPool * 0.94) + mat3(viewMatrix) * vec3(lean.x, 0.0, lean.y) * 0.22 * near * (0.25 + 0.75 * shPool));
    roughnessFactor = mix(roughnessFactor, 0.09, shPool);
    diffuseColor.rgb *= 1.0 - shPool * 0.45;
  }
  #endif
  if (air[5].x > 0.01) {
    float grain = shNoise(wp.xz * 1.1) * 0.45 + shNoise(wp.xz * 5.3) * 0.33 + shNoise(wp.xz * 23.0) * 0.22;
    float lies = smoothstep(0.42, 0.8, upN.y + (grain - 0.5) * 0.35) * smoothstep(0.0, 0.22, air[5].x * 1.25 - grain);
    #ifdef TARMAC
      // traffic has worn most of it to slush: some is left between, grey and broken
      if (TARMAC) lies = lies * 0.16 + 0.62 * smoothstep(0.02, 0.2, air[5].x * 0.95 - 0.42 * shNoise(wp.xz * 0.27) - 1.3 * grain + 0.12);
    #endif
    #ifdef USE_SKINNING
      lies *= 0.35;
    #endif
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.84, 0.9) * (0.9 + grain * 0.12), lies);
    roughnessFactor = mix(roughnessFactor, 0.82, lies);
    metalnessFactor *= 1.0 - lies;
  }
}
#endif
${chunk.lights_physical_fragment}`;

// ---- far shadows, the depth of the street, and the lamps ----

swap('lights_fragment_begin', 'IncidentLight directLight;', `IncidentLight directLight;
float openSky = 1.0, sunShade = 1.0;
#ifdef USE_FOG
vec3 shAt = cameraPosition + vRay;
if (air[11].y > 0.5) {
  shRoom = true;
  shHere = shAt; shLow = vec3(air[10].x, air[6].y, air[10].y) - 0.02;
  shHigh = shLow + 0.04 + vec3(1.0 / air[10].z, air[11].x, 1.0 / air[10].w); shMid = air[12].xyz;
}
if (air[6].w > 0.5) {
  vec3 shN = normalize(geometryNormal * mat3(viewMatrix));
  vec2 fuv = (shAt.xz + shN.xz * 3.4 - air[8].xy) * air[8].z, rim = abs(fuv - 0.5);
  float within = 1.0 - smoothstep(0.42, 0.495, max(rim.x, rim.y));
  if (within > 0.0) {
    vec4 f = texture2D(shadeMap, fuv);
    // inside the shadow map's reach only what stands outside it is asked for
    float past = smoothstep(air[6].z * 0.72, air[6].z * 0.95, length(shAt.xz - air[9].xy));
    float over = mix(f.a, f.r, past) + air[6].y;
    sunShade = mix(1.0, smoothstep(-2.0, 2.6, shAt.y - over), within);
    float climbed = clamp((shAt.y - air[6].y) / max(f.b, 5.0), 0.0, 1.0);
    openSky = mix(1.0, mix(0.34 + 0.66 * sqrt(f.g), 1.0, climbed * climbed), within);
  }
}
#endif
`);
swap('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= sunShade;');
swap('lights_fragment_begin', '#if ( NUM_RECT_AREA_LIGHTS > 0 )', `
#if defined( USE_FOG ) && defined( RE_Direct )
if (air[0].w > 0.004) {
  vec2 guv = (shAt.xz - air[7].xy) * air[7].z, rim = abs(guv - 0.5);
  float edge = max(rim.x, rim.y), part = 0.0;
  if (edge > 0.47) {
    guv = (shAt.xz - air[9].zw) * air[7].w;
    rim = abs(guv - 0.5);
    edge = max(rim.x, rim.y);
    part = 0.5;
  }
  if (edge < 0.495) {
    guv.x = guv.x * 0.5 + part;
    vec4 way = texture2D(glowWay, guv);
    if (way.w > 0.0005) {
      // what comes from many lamps at once is taken as coming from between them
      vec3 to = vec3(way.x, way.z, way.y) / way.w;
      float flat2 = dot(to.xz, to.xz), was = flat2 + to.y * to.y;
      to.y -= shAt.y - air[6].y;
      float nearer = min(was / (flat2 + to.y * to.y + 0.4), 5.0);
      directLight.direction = normalize(mat3(viewMatrix) * to);
      vec3 lamp = texture2D(glowMap, guv).rgb;
      // a street full of headlights dazzles, it does not turn white
      lamp /= 1.0 + 0.4 * max(lamp.r, max(lamp.g, lamp.b));
      directLight.color = lamp * nearer * smoothstep(-1.1, 0.5, to.y) * air[0].w * (1.0 - smoothstep(0.46, 0.495, edge) * step(0.25, part));
      directLight.visible = true;
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
  }
}
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 )`);

// a room lit by its own probes (indoor.js) is not lit again by the picture round it
swap('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', `
#if NUM_LIGHT_PROBE_GRIDS > 0
  if ( probeGrid < 0 )
#endif
iblIrradiance += getIBLIrradiance( geometryNormal );`);
chunk.lights_fragment_maps += `
#ifdef USE_FOG
  if (air[11].y > 0.5) {
    #if defined( RE_IndirectDiffuse )
      vec3 roomN = normalize(geometryNormal * mat3(viewMatrix)), there = roomLight(shAt + roomN * 0.16, roomN);
      iblIrradiance = there;
      irradiance = vec3(0.0);
      // nothing under a table mirrors the lamps as if it stood in the open
      #if defined( RE_IndirectSpecular )
        float seen = clamp(dot(there, vec3(0.333)) * air[12].w, 0.12, 1.25);
        radiance *= seen;
        clearcoatRadiance *= seen;
      #endif
    #endif
  } else {
  #if defined( RE_IndirectDiffuse )
    // the eye takes most of the blue out of shade
    iblIrradiance = mix(vec3(dot(iblIrradiance, vec3(0.2126, 0.7152, 0.0722))), iblIrradiance, 0.5) * openSky;
    irradiance = irradiance * openSky + air[4].rgb * (1.0 - openSky);
  #endif
  #if defined( RE_IndirectSpecular )
    float shown = mix(0.3, 1.0, openSky);
    radiance *= shown;
    clearcoatRadiance *= shown;
  #endif
  }
#endif`;

// ---- in a room ----

// a mirror on the floor shows the lamp that is really over it: the way it looks
// is bent to where it meets the wall, seen from where the picture was taken
chunk.common += `
bool shRoom = false;
vec3 shHere, shLow, shHigh, shMid;
vec3 shBoxed(vec3 v) {
  vec3 a = (shHigh - shHere) / v, b = (shLow - shHere) / v, far = max(a, b);
  return shHere + v * max(min(far.x, min(far.y, far.z)), 0.0) - shMid;
}`;
swap('envmap_physical_pars_fragment', 'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );',
  'if ( shRoom ) reflectVec = shBoxed( reflectVec );\n\t\t\tvec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );');
