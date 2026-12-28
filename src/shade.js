// One layer of light laid over every material in the game, so nothing has to be
// told about it: haze the colour of the sky behind it, shadows from buildings too
// far off for the shadow map, the dark at the foot of a tall street, every lamp
// and headlight there is, and rain and snow on whatever faces up.
//
// three builds its shaders out of named pieces. The ones changed here are changed
// once, before anything is compiled, and what they read is one shared set of
// numbers and three pictures seen from above (field.js draws those).
import * as THREE from 'three';

const N = 15;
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
// 13 what sunlit streets and walls send back, 1 when it is known where they are
// 14 the look of it: how much colour, contrast, warmth in the lights, cold in the darks
set(6, 0, 0, 50, 0);
set(4, 0, 0, 0, 1 / 2400);
put(5, 3, 400);
put(2, 3, 3.5);
put(3, 3, 60);
set(14, 1, 0, 0, 0);

// chance, looked up rather than worked out: one number for every square of a
// 256 by 256 board, which then comes round again. A sum of sines costs several
// times what reading this does, and the ground asks for some thirty a pixel.
const board = new Uint8Array(65536);
for (let i = 0, h = 9176; i < board.length; i++) { h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; board[i] = (h ^ (h >>> 13)) & 255; }
const grain = new THREE.DataTexture(board, 256, 256, THREE.RedFormat);
grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
grain.magFilter = grain.minFilter = THREE.LinearFilter;
grain.needsUpdate = true;

export const SHARED = {
  shGrain: { value: grain },
  air: { value: AIR },
  shadeMap: { value: null },
  glowMap: { value: null },
  glowWay: { value: null },
  // the one lamp that throws shadows, in Ultra: lantern.js
  oneMap: { value: null },
  oneWay: { value: new THREE.Matrix4() },
  one: { value: new Float32Array(16) },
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

// a number for a square, and the same smoothed from one square to the next
export const NOISE_GLSL = `
uniform sampler2D shGrain;
float shHash(vec2 p) { return texelFetch(shGrain, ivec2(floor(p)) & 255, 0).r; }
float shNoise(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return textureLod(shGrain, (i + f + 0.5) * 0.00390625, 0.0).r;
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
#ifndef TONE_MAPPING
uniform sampler2DShadow oneMap;
uniform mat4 oneWay;
uniform vec4 one[4];
#endif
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
  if (k < 0.02) return;               // under one part in 350: less than a screen can show
  vec3 way = vRay / far;
  float mid = max(0.0, cameraPosition.y - air[6].y + vRay.y * 0.5);
  float haze = 1.0 - exp(-k * sqrt(k) * exp(-mid / air[5].w));
  #ifdef LANDMARK
    haze = min(haze, mix(1.0, 0.8, smoothstep(1100.0, 2200.0, 1.0 / air[4].w)));
  #endif
  c = mix(c, airAt(vec3(way.x, max(way.y, 0.0), way.z)), haze);
}
#endif`;
// a lamp in wet road or polished paint is a bright spot, not a hole burnt in the picture
const GLINT = `{
        vec3 shWas = reflectedLight.directSpecular;
        #ifdef USE_CLEARCOAT
          vec3 shCoat = clearcoatSpecularDirect;
        #endif
        RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
        shWas = reflectedLight.directSpecular - shWas;
        reflectedLight.directSpecular -= shWas * (1.0 - 1.0 / (1.0 + max(shWas.r, max(shWas.g, shWas.b)) * 0.8));
        #ifdef USE_CLEARCOAT
          shCoat = clearcoatSpecularDirect - shCoat;
          clearcoatSpecularDirect -= shCoat * (1.0 - 1.0 / (1.0 + max(shCoat.r, max(shCoat.g, shCoat.b)) * 0.35));
        #endif
      }`;
// in the light, not on the finished picture, so it is the same with Ultra on or off
chunk.fog_fragment = '';
// And a picture in its full range, with the very shaders the screen is drawn
// with: an exposure below nothing asks for the light itself, packed into what the
// screen can hold (roomlight.js unpacks it). three would build every shader in
// sight a second time for that, which stops the game for many seconds.
export const PACK = { most: 64, fine: 64 };
const packed = (PACK.most * PACK.fine + 1).toFixed(1);
export const UNPACK_GLSL = `vec3 unpacked(vec3 c) { return (exp2(c * log2(${packed})) - 1.0) / ${PACK.fine.toFixed(1)}; }`;
chunk.tonemapping_fragment = `#ifdef USE_FOG
 hazeOver( gl_FragColor.rgb );
#endif
#if defined( TONE_MAPPING )
 if (toneMappingExposure < 0.0) gl_FragColor.rgb = log2(1.0 + ${PACK.fine.toFixed(1)} * clamp(gl_FragColor.rgb, 0.0, ${PACK.most.toFixed(1)})) / log2(${packed});
 else gl_FragColor.rgb = toneMapping( gl_FragColor.rgb );
#endif
`;
chunk.colorspace_fragment = `#if defined( TONE_MAPPING )
 if (toneMappingExposure >= 0.0)
#endif
 ${chunk.colorspace_fragment.trim()}
#if defined( TONE_MAPPING ) && ( defined( USE_FOG ) || defined( SKY_DOME ) )
 // the grade: Ultra has its own, over the finished picture (look.js)
 if (toneMappingExposure >= 0.0) {
  vec3 gc = gl_FragColor.rgb;
  float gl = dot(gc, vec3(0.2126, 0.7152, 0.0722));
  gc = mix(vec3(gl), gc, air[14].x);
  gc = clamp(gc, 0.0, 1.0);
  gc = mix(gc, gc * gc * (3.0 - 2.0 * gc), air[14].y);
  gl_FragColor.rgb = gc + vec3(1.0, 0.35, -0.9) * air[14].z * gl + vec3(-0.6, 0.0, 1.0) * air[14].w * (1.0 - gl) * (1.0 - gl);
 }
#endif
`;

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
vec3 shBounce = vec3(0.0);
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
    vec4 f = texture2D(shadeMap, vec2(fuv.x * 0.5, fuv.y));
    // inside the shadow map's reach only what stands outside it is asked for
    float past = smoothstep(air[6].z * 0.72, air[6].z * 0.95, length(shAt.xz - air[9].xy));
    float over = mix(f.a, f.r, past) + air[6].y;
    sunShade = mix(1.0, smoothstep(-2.0, 2.6, shAt.y - over), within);
    float climbed = clamp((shAt.y - air[6].y) / max(f.b, 5.0), 0.0, 1.0);
    openSky = mix(1.0, mix(0.34 + 0.66 * sqrt(f.g), 1.0, climbed * climbed), within);
    // light off the sunny side of the street and the ground in front of it, on whatever looks that way
    vec4 off = texture2D(shadeMap, vec2(fuv.x * 0.5 + 0.5, fuv.y));
    shBounce = air[13].rgb * within * (off.z * (0.5 - 0.5 * shN.y) * exp2(-max(shAt.y - air[6].y, 0.0) * 0.04)
      + max(off.w * 0.3 + dot(off.xy, shN.xz), 0.0) * (1.0 - climbed * climbed));
  }
}
#endif
`);
// a face turned from the sun, or in a far building's shade, needs neither the
// shadow map nor the shine worked out: half the walls of any street
{
  const from = chunk.lights_fragment_begin.indexOf('getDirectionalLightInfo( directionalLight, directLight );');
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const to = chunk.lights_fragment_begin.indexOf(call, from);
  if (from < 0 || to < 0) throw new Error('three has changed: the sun');
  const c = chunk.lights_fragment_begin, info = 'getDirectionalLightInfo( directionalLight, directLight );';
  chunk.lights_fragment_begin = `${c.slice(0, from)}${info}
		directLight.color *= sunShade;
		if ( sunShade > 0.002 && max( dot( geometryNormal, directLight.direction ), dot( geometryClearcoatNormal, directLight.direction ) ) > 0.0 ) {
${c.slice(from + info.length, to)}${call}
		}${c.slice(to + call.length)}`;
}

// the same five soft samples, their places worked out once and only turned; the
// outer three settle it wherever they agree, which is nearly everywhere
{
  const c = chunk.shadowmap_pars_fragment, from = c.indexOf('float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;'), last = ') * 0.2;', to = c.indexOf(last, from);
  if (from < 0 || to < 0) throw new Error('three has changed: shadows');
  const spots = [0, 1, 2, 3, 4].map((i) => { const r = Math.sqrt((i + 0.5) / 5), a = i * 2.399963229728653; return `vec2( ${(Math.cos(a) * r).toFixed(6)}, ${(Math.sin(a) * r).toFixed(6)} )`; });
  const tap = (i) => `texture( shadowMap, vec3( shadowCoord.xy + turned * ${spots[i]}, shadowCoord.z ) )`;
  chunk.shadowmap_pars_fragment = `${c.slice(0, from)}float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
				vec2 way = vec2( cos( phi ), sin( phi ) );
				mat2 turned = mat2( way.x * radius.x, way.y * radius.y, - way.y * radius.x, way.x * radius.y );
				shadow = ${tap(2)} + ${tap(3)} + ${tap(4)};
				if ( shadow > 0.001 && shadow < 2.999 ) shadow = ( shadow + ${tap(0)} + ${tap(1)} ) * 0.2;
				else shadow *= 0.333333;${c.slice(to + last.length)}`;
}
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
      // a street lamp's hood keeps its light off what is level with it
      float hood = way.z > way.w * 3.0 ? smoothstep(0.04, 0.42, to.y / sqrt(flat2 + to.y * to.y + 0.01)) : smoothstep(-1.1, 0.5, to.y);
      // (a headlight is so low that the road would hardly catch it)
      directLight.direction = normalize(mat3(viewMatrix) * vec3(to.x, to.y + (way.z < way.w * 1.3 ? 0.26 * sqrt(flat2) : 0.0), to.z));
      vec3 lamp = texture2D(glowMap, guv).rgb;
      // a street full of headlights dazzles, it does not turn white
      lamp /= 1.0 + 0.4 * max(lamp.r, max(lamp.g, lamp.b));
      // and the lit road lights what is over and beside it
      shBounce += lamp * air[0].w * (0.11 - 0.085 * (geometryNormal * mat3(viewMatrix)).y);
      directLight.color = lamp * nearer * hood * air[0].w * (1.0 - smoothstep(0.46, 0.495, edge) * step(0.25, part));
      directLight.visible = true;
      ${GLINT}
    }
  }
}
#ifndef TONE_MAPPING
// the one that throws shadows (lantern.js): shaped as the rest are, or it would show
if (one[3].x > 0.5) {
  vec3 to = one[0].xyz - shAt;
  float off2 = dot(to.xz, to.xz), k1 = off2 / (one[0].w * one[0].w);
  if (k1 < 1.0) {
    float e = (1.0 - k1) * (1.0 - k1), lift = 0.0;
    if (one[1].w > 0.5) {
      float ahead = -dot(to.xz, one[1].xz), aside = dot(to.xz, vec2(-one[1].z, one[1].x)), spread = 0.6 + max(ahead, 0.0) * 0.2;
      vec2 two = vec2(aside - 0.6, aside + 0.6) / spread;
      two = exp(-two * two);
      // low beams stop short at the height they are set to
      e *= smoothstep(-0.3, 2.6, ahead) * (two.x + two.y) * 0.62 * (0.35 + 1.0 / (1.0 + ahead * ahead * 0.012)) * (1.0 - 0.86 * smoothstep(0.0, 0.25 + ahead * 0.02, -to.y - ahead * 0.012));
      lift = 0.26 * sqrt(off2);
    } else {
      float high2 = one[2].w * one[2].w, q = high2 / (off2 + high2);
      e *= (0.25 * q + 0.75 * pow(q, 0.55)) * min((off2 + high2) / (off2 + to.y * to.y + 0.4), 5.0) * smoothstep(0.04, 0.42, to.y / sqrt(off2 + to.y * to.y + 0.01));
    }
    vec3 lamp = one[2].rgb * e;
    float most = max(lamp.r, max(lamp.g, lamp.b));
    if (most > 0.003) {
      lamp /= 1.0 + 0.4 * most;
      vec3 oneN = normalize(geometryNormal * mat3(viewMatrix));
      vec4 at1 = oneWay * vec4(shAt + oneN * (0.03 + 0.004 * sqrt(off2)), 1.0);
      at1.xyz /= at1.w;
      if (at1.w > 0.0 && all(greaterThan(at1.xyz, vec3(0.0))) && all(lessThan(at1.xyz, vec3(1.0)))) {
        float phi1 = interleavedGradientNoise( gl_FragCoord.xy ) * 6.2831853;
        vec2 t1 = vec2(cos(phi1), sin(phi1)) * (0.0011 + 0.0011 * k1), t2 = vec2(-t1.y, t1.x) * 0.55;
        lamp *= (texture(oneMap, vec3(at1.xy + t1, at1.z)) + texture(oneMap, vec3(at1.xy - t1, at1.z)) + texture(oneMap, vec3(at1.xy + t2, at1.z)) + texture(oneMap, vec3(at1.xy - t2, at1.z))) * 0.25;
      }
      directLight.direction = normalize(mat3(viewMatrix) * vec3(to.x, to.y + lift, to.z));
      directLight.color = lamp;
      directLight.visible = true;
      ${GLINT}
      shBounce += lamp * (0.11 - 0.085 * oneN.y);
    }
  }
}
#endif
#endif
#if ( NUM_RECT_AREA_LIGHTS > 0 )`);

// a room lit by its own probes (indoor.js) is not lit again by the picture round it
swap('lights_fragment_maps', 'iblIrradiance += getIBLIrradiance( geometryNormal );', `
#if NUM_LIGHT_PROBE_GRIDS > 0
  if ( probeGrid < 0 )
#endif
iblIrradiance += getIBLIrradiance( geometryNormal );`);
// what is as dull as brick mirrors only the sky at large, which is already known
swap('lights_fragment_maps', 'vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', `vec3 iblRadiance;
		if ( material.roughness > 0.9 && ! shRoom ) iblRadiance = iblIrradiance * RECIPROCAL_PI;
		else iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );`);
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
    irradiance = irradiance * openSky + air[4].rgb * (1.0 - openSky) + shBounce;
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
${NOISE_GLSL}
bool shRoom = false;
vec3 shHere, shLow, shHigh, shMid;
vec3 shBoxed(vec3 v) {
  vec3 a = (shHigh - shHere) / v, b = (shLow - shHere) / v, far = max(a, b);
  return shHere + v * max(min(far.x, min(far.y, far.z)), 0.0) - shMid;
}`;
swap('envmap_physical_pars_fragment', 'vec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );',
  'if ( shRoom ) reflectVec = shBoxed( reflectVec );\n\t\t\tvec4 envMapColor = textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) );');
