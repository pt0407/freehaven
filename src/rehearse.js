// The chip's own compiler has its say the first time a thing is drawn: once for
// every pairing of a shader with a shape's layout, and it holds the picture up
// until it is done, however long ago the shader itself was made. So one speck of
// everything there is to draw is put before the camera while the game loads, what
// is hidden with it, and seen at noon, in a wet night and under snow.
import * as THREE from 'three';

const usual = Object.getPrototypeOf(new THREE.MeshBasicMaterial()).customProgramCacheKey;

// three corners at one point, laid out in memory as `geometry` is
function speck(geometry) {
  const g = geometry.isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(), woven = new Map();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    if (a.isInterleavedBufferAttribute) {
      const { data } = a, Woven = data.isInstancedInterleavedBuffer ? THREE.InstancedInterleavedBuffer : THREE.InterleavedBuffer;
      if (!woven.has(data)) woven.set(data, new Woven(new data.array.constructor(data.stride * 3), data.stride));
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(woven.get(data), a.itemSize, a.offset, a.normalized));
      continue;
    }
    const Kind = a.kind || a.array?.constructor;           // (let go of once it was sent: pace.js)
    if (!Kind) return null;
    const own = new Kind(a.itemSize * 3);
    g.setAttribute(name, a.isInstancedBufferAttribute ? new THREE.InstancedBufferAttribute(own, a.itemSize, a.normalized, a.meshPerAttribute) : new THREE.BufferAttribute(own, a.itemSize, a.normalized));
    if (a.gpuType) g.attributes[name].gpuType = a.gpuType;
  }
  if (g.isInstancedBufferGeometry) g.instanceCount = 1;
  if (geometry.index) g.setIndex(new THREE.BufferAttribute(new Uint16Array(3), 1));
  return g;
}

const layout = (g) => Object.entries(g.attributes).map(([name, a]) => `${name}${a.itemSize}${(a.kind || a.array?.constructor)?.name}${a.normalized ? 'n' : ''}${a.isInterleavedBufferAttribute ? `${a.data.stride}+${a.offset}` : ''}`).join();

// what the chip tells one material from another by, as near as can be told from here
const cut = (m) => {
  const own = m.customProgramCacheKey === usual ? '' : m.customProgramCacheKey();
  return [m.type, m.onBeforeCompile + '', own, m.isShaderMaterial ? m.vertexShader.length + m.fragmentShader.length : '', JSON.stringify(m.defines || ''), Object.keys(m).filter((k) => m[k]?.isTexture),
    m.side, m.alphaTest > 0, m.vertexColors, m.transparent, m.blending, m.fog, m.colorWrite, m.flatShading, m.alphaToCoverage, m.clearcoat > 0, m.depthWrite].join('|');
};

export function specks(scene) {
  const out = [], seen = new Set();
  scene.traverse((o) => {
    if (!o.isMesh && !o.isLine && !o.isPoints || !o.geometry.attributes.position) return;        // (or an empty batch)
    const lay = layout(o.geometry), dyed = !!(o.instanceColor || o._colorsTexture);
    for (const m of [o.material].flat()) {
      if (!m) continue;
      const key = [cut(m), lay, o.isSkinnedMesh, o.isInstancedMesh, o.isBatchedMesh, dyed, o.isLineSegments, o.isPoints].join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      const g = speck(o.geometry);
      if (!g) continue;
      let s;
      if (o.isBatchedMesh) {
        s = new THREE.BatchedMesh(1, 3, 3, m);
        s.perObjectFrustumCulled = false;
        s.addInstance(s.addGeometry(g));
        if (dyed) s.setColorAt(0, new THREE.Color(1, 1, 1));
      } else if (o.isInstancedMesh) {
        s = new THREE.InstancedMesh(g, m, 1);
        s.setMatrixAt(0, new THREE.Matrix4());
        if (dyed) s.setColorAt(0, new THREE.Color(1, 1, 1));
      } else if (o.isSkinnedMesh) {
        s = new THREE.SkinnedMesh(g, m);
        s.bind(o.skeleton, o.bindMatrix);
      } else s = o.isPoints ? new THREE.Points(g, m) : o.isLineSegments ? new THREE.LineSegments(g, m) : o.isLine ? new THREE.Line(g, m) : new THREE.Mesh(g, m);
      s.castShadow = !m.isShaderMaterial;     // (people and trees far off cast none, until they are near)
      s.receiveShadow = o.receiveShadow;
      if (o.customDepthMaterial) s.customDepthMaterial = o.customDepthMaterial;
      s.frustumCulled = false;
      out.push(s);
    }
  });
  return out;
}

// once the chip has done all it has been asked to
async function caughtUp(gl) {
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  do await new Promise((go) => setTimeout(go, 2)); while (gl.clientWaitSync(mark, 0, 0) === gl.TIMEOUT_EXPIRED);
  gl.deleteSync(mark);
}

// A few of them at a time, and nothing else in sight. All at once would hold the
// chip up for so long, on a busy machine, that the browser takes it for hung.
const FEW = 4;
async function inTurn(game, group, all, tell) {
  const { scene } = game, gl = game.renderer.getContext(), hidden = scene.children.filter((o) => o !== group && o.visible && !o.isLight && !o.isCamera);
  for (const o of hidden) o.visible = false;
  for (const s of all) s.visible = false;
  for (let i = 0; i < all.length; i += FEW) {
    const now = all.slice(i, i + FEW);
    for (const s of now) s.visible = true;
    game.draw();
    await caughtUp(gl);
    for (const s of now) s.visible = false;
    tell?.(i + FEW, all.length);
  }
  for (const o of [...hidden, ...all]) o.visible = true;
}

const HOURS = [[1380, 'rain'], [780, 'snow'], [780, 'clear']];

export async function rehearse(game, extra, tell) {
  const { scene, camera, weather, clock, look, player } = game, group = new THREE.Group();
  const was = { minutes: clock.minutes, force: weather.force, forced: weather.forced, now: { ...weather.now }, wet: weather.wet, snowed: weather.snowed, ahead: weather.strike };
  group.position.copy(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(6).add(camera.position));
  scene.add(extra);
  const all = specks(scene);
  scene.remove(extra);
  group.add(...all);
  scene.add(group);
  const see = () => { look.hour(clock.hour); weather.update(0, camera); look.update(player.at); };
  // the shaders first, side by side and with the page free to go on
  see();
  await game.renderer.compileAsync(scene, camera);
  await inTurn(game, group, all, tell);
  for (const [minutes, sky] of HOURS) {
    clock.minutes = minutes;
    weather.force = sky;
    weather.forced = null;
    see();
    // the second is where the shadows of what stands still are used again
    for (let i = 0; i < 2; i++) { game.draw(); await caughtUp(game.renderer.getContext()); }
  }
  // and everything round him, behind his back as well: sent to the chip now, not when he turns
  const culled = [];
  scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
  game.draw();
  for (const o of culled) o.frustumCulled = true;
  look.heights.warm(player.at, group);
  look.rooms.warm(player.at);
  scene.remove(group);
  for (const s of all) { s.geometry.dispose(); if (s.isInstancedMesh || s.isBatchedMesh) s.dispose(); }
  clock.minutes = was.minutes;
  Object.assign(weather, { force: was.force, forced: was.forced, wet: was.wet, snowed: was.snowed, strike: was.ahead });
  Object.assign(weather.now, was.now);
  see();
  game.draw();
  return all.length;
}
