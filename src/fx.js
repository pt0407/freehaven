// Fire, smoke, dust and sparks as two clouds of points; bullet tracers; and a
// few lights kept in the scene so a flash never rebuilds a shader.
import * as THREE from 'three';

function puffTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, r = (i % 7) * 5;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    const grad = g.createRadialGradient(x, y, 0, x, y, 30);
    grad.addColorStop(0, 'rgba(255,255,255,0.28)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}

// scorch on the road and the ring of the shock, a few of each, reused
function blastMarks(scene) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 126);
  grad.addColorStop(0, 'rgba(4,3,2,0.95)'); grad.addColorStop(0.4, 'rgba(10,8,6,0.8)'); grad.addColorStop(1, 'rgba(20,16,12,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, far = 40 + (i * 37) % 70;
    g.strokeStyle = 'rgba(6,5,4,0.5)';
    g.lineWidth = 2 + (i % 4) * 2;
    g.beginPath();
    g.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20);
    g.lineTo(128 + Math.cos(a) * far, 128 + Math.sin(a) * far);
    g.stroke();
  }
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const scorch = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const ring = new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2);
  const slots = Array.from({ length: 6 }, () => {
    const mark = new THREE.Mesh(flat, scorch);
    const shock = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: 0xffd9a8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    mark.visible = shock.visible = false;
    mark.scale.set(9, 1, 9);
    scene.add(mark, shock);
    return { mark, shock, at: new THREE.Vector3(), age: 99 };
  });
  let next = 0;
  return {
    mark(at) {
      const s = slots[next++ % slots.length];
      s.age = 0;
      s.at.copy(at);
      s.mark.position.set(at.x, at.y - 0.76, at.z);
      s.mark.rotation.y = Math.random() * 6.3;
      s.shock.position.set(at.x, at.y - 0.5, at.z);
      s.mark.visible = s.shock.visible = true;
    },
    update(dt, smoulder) {
      for (const s of slots) {
        if (s.age > 90) { s.mark.visible = false; continue; }
        s.age += dt;
        const k = s.age / 0.45;
        s.shock.visible = k < 1;
        s.shock.scale.setScalar(1 + k * 17);
        s.shock.material.opacity = 0.55 * Math.max(0, 1 - k);
        if (s.age < 9) smoulder(s.at, 1 - s.age / 9);
      }
    },
  };
}

class Cloud {
  constructor(scene, map, max, additive) {
    this.max = max;
    this.next = 0;
    this.items = Array.from({ length: max }, () => ({ life: 0 }));
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.look = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('look', new THREE.BufferAttribute(this.look, 4));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, scale: { value: 800 } },
      vertexShader: `attribute vec4 look; attribute float size; uniform float scale; varying vec4 v;
        void main() { v = look; vec4 p = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = min(900.0, size * scale / max(0.3, -p.z)); gl_Position = projectionMatrix * p;
          // judged as if it stood half its width nearer, so the road does not slice it off flat
          vec4 q = projectionMatrix * vec4(p.xy, min(p.z + size * 0.55, -0.35), 1.0);
          gl_Position.z = q.z / q.w * gl_Position.w; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 v;
        void main() { float a = texture2D(map, gl_PointCoord).a * v.a; if (a < 0.01) discard; gl_FragColor = vec4(v.rgb, a); }`,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 11 : 10;
    scene.add(this.points);
  }

  emit(x, y, z, o) {
    const item = this.items[this.next];
    this.next = (this.next + 1) % this.max;
    const c = new THREE.Color(o.color);
    Object.assign(item, { x, y, z, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, life: o.life, max: o.life, size: o.size,
      grow: o.grow || 0, r: c.r, g: c.g, b: c.b, a: o.alpha ?? 1, gravity: o.gravity || 0, drag: o.drag || 0 });
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.items[i];
      if (p.life > 0) {
        p.life -= dt;
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        p.size += p.grow * dt;
      }
      const t = p.life > 0 ? p.life / p.max : 0;
      this.pos[i * 3] = p.x || 0; this.pos[i * 3 + 1] = p.y || 0; this.pos[i * 3 + 2] = p.z || 0;
      this.look[i * 4] = p.r || 0; this.look[i * 4 + 1] = p.g || 0; this.look[i * 4 + 2] = p.b || 0;
      this.look[i * 4 + 3] = t > 0 ? p.a * Math.min(1, t * 2.2) : 0;
      this.size[i] = t > 0 ? p.size : 0;
    }
    for (const a of Object.values(this.geo.attributes)) a.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    const map = puffTexture();
    this.fire = new Cloud(scene, map, 800, true);
    this.smoke = new Cloud(scene, map, 800, false);
    this.blasts = blastMarks(scene);
    this.lights = [];           // flashes still fading: look.js lays them on the street
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
    this.tracers = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.8 }));
    this.tracers.frustumCulled = false;
    this.shots = [];
    scene.add(this.tracers);
  }

  scale(height, fov) {
    this.fire.material.uniforms.scale.value = this.smoke.material.uniforms.scale.value = height / (2 * Math.tan(fov * Math.PI / 360));
  }

  flash(at, power, color = 0xff9a40) {
    if (this.lights.length > 12) this.lights.shift();
    this.lights.push({ x: at.x, y: at.y, z: at.z, color: new THREE.Color(color), power, left: power, fade: power * (power > 100 ? 2.2 : 9) });
  }

  tracer(a, b) {
    this.shots.push({ a: a.clone(), b: b.clone(), life: 0.06 });
  }

  explosion(at) {
    const r = () => Math.random() - 0.5;
    // the white heart, then the ball of fire rolling up
    for (let i = 0; i < 8; i++) this.fire.emit(at.x + r(), at.y + r(), at.z + r(), { life: 0.09 + Math.random() * 0.06, size: 6, grow: 26, color: 0xfff1cf, alpha: 0.9 });
    for (let i = 0; i < 90; i++) {
      this.fire.emit(at.x + r() * 1.6, at.y + r() * 1.2, at.z + r() * 1.6, { vx: r() * 19, vy: Math.random() * 12, vz: r() * 19, life: 0.4 + Math.random() * 0.75,
        size: 2 + Math.random() * 2.6, grow: 3.4, color: i % 4 === 0 ? 0xffc45a : i % 4 === 1 ? 0xc9280a : 0xff6a14, alpha: 0.75, drag: 3, gravity: 4 });
    }
    for (let i = 0; i < 50; i++) {
      this.smoke.emit(at.x + r() * 3, at.y + Math.random() * 1.5, at.z + r() * 3, { vx: r() * 8, vy: 1.5 + Math.random() * 5, vz: r() * 8,
        life: 2.6 + Math.random() * 3, size: 2.4, grow: 2.1, color: i % 5 ? 0x191716 : 0x4a413a, alpha: 0.78, drag: 1.2, gravity: 0.5 });
    }
    // the shock throws the dust of the street outward in a ring
    for (let i = 0; i < 56; i++) {
      const a = (i / 56) * Math.PI * 2, speed = 20 + Math.random() * 9;
      this.smoke.emit(at.x, at.y - 0.55, at.z, { vx: Math.cos(a) * speed, vy: 0.3, vz: Math.sin(a) * speed, life: 0.7 + Math.random() * 0.5, size: 0.8, grow: 4.5, color: 0x8a8178, alpha: 0.5, drag: 3.6 });
    }
    // embers that sail and burn out, and hot bits that rain down
    for (let i = 0; i < 110; i++) {
      const hot = i < 70;
      this.fire.emit(at.x, at.y, at.z, { vx: r() * (hot ? 34 : 12), vy: Math.random() * (hot ? 19 : 14), vz: r() * (hot ? 34 : 12), life: hot ? 0.5 + Math.random() : 1.4 + Math.random() * 2,
        size: hot ? 0.16 : 0.07, color: hot ? 0xffd27a : 0xff8a2a, gravity: hot ? -18 : -6, drag: hot ? 0.3 : 1.4 });
    }
    this.flash(at, 420);
    this.flash(at.clone().setY(at.y + 2.5), 160, 0xffb060);
    this.blasts.mark(at);
  }

  burning(x, y, z, dt) {
    const r = () => Math.random() - 0.5;
    if (Math.random() < dt * 30) this.fire.emit(x + r(), y, z + r(), { vy: 1.6 + Math.random(), life: 0.5, size: 0.9, grow: -0.6, color: 0xff7a1c, alpha: 0.85 });
    if (Math.random() < dt * 8) this.smoke.emit(x + r(), y + 0.6, z + r(), { vx: 0.4, vy: 1.6, life: 2.6, size: 0.9, grow: 1.1, color: 0x141312, alpha: 0.6 });
  }

  dust(x, y, z, color = 0x8a8378, n = 5) {
    const r = () => Math.random() - 0.5;
    for (let i = 0; i < n; i++) this.smoke.emit(x, y, z, { vx: r() * 3, vy: Math.random() * 1.5, vz: r() * 3, life: 0.5 + Math.random() * 0.4, size: 0.35, grow: 1.4, color, alpha: 0.45, drag: 2 });
  }

  sparks(x, y, z, n = 8) {
    const r = () => Math.random() - 0.5;
    for (let i = 0; i < n; i++) this.fire.emit(x, y, z, { vx: r() * 8, vy: Math.random() * 5, vz: r() * 8, life: 0.2 + Math.random() * 0.3, size: 0.09, color: 0xffd27a, gravity: -14 });
  }

  blood(x, y, z) {
    const r = () => Math.random() - 0.5;
    for (let i = 0; i < 9; i++) this.smoke.emit(x, y, z, { vx: r() * 2.4, vy: Math.random() * 1.6, vz: r() * 2.4, life: 0.35, size: 0.13, grow: 0.3, color: 0xbb1010, alpha: 0.9, gravity: -7 });
  }

  update(dt) {
    const r = () => Math.random() - 0.5;
    this.blasts.update(dt, (p, left) => {
      // a column of smoke, and small fires, where it went off
      if (Math.random() < dt * 14) this.smoke.emit(p.x + r(), p.y, p.z + r(), { vx: 0.5 + r(), vy: 2.4 + Math.random() * 1.6, vz: r(), life: 3.5, size: 1.4, grow: 1.6, color: 0x161413, alpha: 0.6 * left, drag: 0.25 });
      if (Math.random() < dt * 22 * left) this.fire.emit(p.x + r() * 4, p.y - 0.6, p.z + r() * 4, { vy: 1.2 + Math.random(), life: 0.45, size: 0.7, grow: -0.7, color: 0xff7a1c, alpha: 0.8 });
    });
    this.fire.update(dt);
    this.smoke.update(dt);
    for (const s of this.lights) s.left -= s.fade * dt;
    this.lights = this.lights.filter((s) => s.left > 0);
    const p = this.tracers.geometry.attributes.position;
    this.shots = this.shots.filter((s) => (s.life -= dt) > 0).slice(-64);
    this.shots.forEach((s, i) => { p.setXYZ(i * 2, s.a.x, s.a.y, s.a.z); p.setXYZ(i * 2 + 1, s.b.x, s.b.y, s.b.z); });
    this.tracers.geometry.setDrawRange(0, this.shots.length * 2);
    p.needsUpdate = true;
  }
}
