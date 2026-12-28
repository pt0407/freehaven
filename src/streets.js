// The streets by name: where a spot is, in words, and the green blades on a post
// at the corners.
import { WIDE } from './scale.js';
import * as THREE from 'three';
import { once } from './pace.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const short = (name) => name.replace(/\bStreet\b/, 'St').replace(/\bAvenue\b/, 'Ave').replace(/\bEast\b/, 'E').replace(/\bWest\b/, 'W').replace(/\bPlace\b/, 'Pl').replace(/\bSquare\b/, 'Sq');
const real = (road) => road.name && road.name !== 'Connector' && !/Loop/.test(road.name);

export class Streets {
  constructor(streets) {
    this.pieces = [];
    this.cells = new Map();
    for (const road of streets.roads) {
      if (!real(road)) continue;
      for (let i = 1; i < road.points.length; i++) {
        const [ax, az] = road.points[i - 1], [bx, bz] = road.points[i];
        const piece = { ax, az, bx, bz, name: road.name };
        for (let x = Math.floor(Math.min(ax, bx) / 60) - 1; x <= Math.floor(Math.max(ax, bx) / 60) + 1; x++) {
          for (let z = Math.floor(Math.min(az, bz) / 60) - 1; z <= Math.floor(Math.max(az, bz) / 60) + 1; z++) {
            const key = `${x}|${z}`;
            if (!this.cells.has(key)) this.cells.set(key, []);
            this.cells.get(key).push(piece);
          }
        }
      }
    }
    this.data = streets;
  }

  // "E 7th St", or "Ave A & E 7th St" at a corner
  at(x, z) {
    const near = new Map();
    for (const p of this.cells.get(`${Math.floor(x / 60)}|${Math.floor(z / 60)}`) || []) {
      const dx = p.bx - p.ax, dz = p.bz - p.az;
      const k = Math.max(0, Math.min(1, ((x - p.ax) * dx + (z - p.az) * dz) / (dx * dx + dz * dz || 1)));
      const gap = Math.hypot(x - p.ax - dx * k, z - p.az - dz * k);
      if (gap < (near.get(p.name) ?? 60)) near.set(p.name, gap);
    }
    const found = [...near].sort((a, b) => a[1] - b[1]);
    if (!found.length) return '';
    if (found.length > 1 && found[1][1] < 17) return `${short(found[0][0])} & ${short(found[1][0])}`;
    return short(found[0][0]);
  }

  // one post at a corner of each crossing, a blade for each street along it
  signs(world) {
    const corners = this.data.nodes.map(() => new Map());
    for (const road of this.data.roads) {
      if (!real(road) || road.points.length < 2) continue;
      for (const [node, one, two] of [[road.a, road.points[0], road.points[1]], [road.b, road.points[road.points.length - 1], road.points[road.points.length - 2]]]) {
        const dx = two[0] - one[0], dz = two[1] - one[1], len = Math.hypot(dx, dz) || 1;
        if (corners[node] && !corners[node].has(road.name)) corners[node].set(road.name, { x: dx / len, z: dz / len, width: road.width });
      }
    }
    const names = [], posts = [], blades = { pos: [], uv: [] }, placed = [];
    const rows = (name) => {
      let i = names.indexOf(name);
      if (i < 0) i = names.push(name) - 1;
      return i;
    };
    const todo = [];
    corners.forEach((streets, node) => {
      if (streets.size < 2) return;
      const [x, z] = this.data.nodes[node];
      if (Math.abs(x) > 700 * WIDE || Math.abs(z) > 700 * WIDE || placed.some(([px, pz]) => Math.hypot(px - x, pz - z) < 30)) return;
      const [[n1, a], [n2, b]] = [...streets];
      if (Math.abs(a.x * b.x + a.z * b.z) > 0.8) return;
      // out along both streets as far as the other one is wide
      const cx = x + a.x * (b.width / 2 + 1) + b.x * (a.width / 2 + 1);
      const cz = z + a.z * (b.width / 2 + 1) + b.z * (a.width / 2 + 1);
      if (world.inBuilding(cx, cz)) return;
      placed.push([x, z]);
      todo.push({ x: cx, z: cz, blades: [[rows(n1), a, 3.05], [rows(n2), b, 3.3]] });
    });
    const COLS = 3, W = 384, H = 64;
    const canvas = document.createElement('canvas');
    canvas.width = W * COLS;
    canvas.height = H * Math.max(1, Math.ceil(names.length / COLS));
    const g = canvas.getContext('2d');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    names.forEach((name, i) => {
      const x = (i % COLS) * W, y = Math.floor(i / COLS) * H;
      g.fillStyle = '#0b6b3a';
      g.fillRect(x, y, W, H);
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.strokeRect(x + 4, y + 4, W - 8, H - 8);
      g.fillStyle = '#fff';
      g.font = '700 38px "Arial Narrow", Arial, sans-serif';
      g.fillText(short(name), x + W / 2, y + H / 2 + 2, W - 24);
    });
    for (const post of todo) {
      const y = world.heightAt(post.x, post.z);
      const pole = new THREE.CylinderGeometry(0.035, 0.045, 3.05, 8);
      pole.translate(post.x, y + 1.525, post.z);
      posts.push(pole);
      world.addWall?.(post.x - 0.05, post.z, post.x + 0.05, post.z, 3.4);
      for (const [row, way, high] of post.blades) {
        const u0 = (row % COLS) / COLS, u1 = u0 + 1 / COLS;
        const v1 = 1 - Math.floor(row / COLS) * H / canvas.height, v0 = v1 - H / canvas.height;
        for (const side of [1, -1]) {
          const tx = way.x * 0.62 * side, tz = way.z * 0.62 * side;
          const nx = -way.z * 0.012 * side, nz = way.x * 0.012 * side;
          const p = [[post.x - tx + nx, y + high, post.z - tz + nz], [post.x + tx + nx, y + high, post.z + tz + nz], [post.x + tx + nx, y + high + 0.22, post.z + tz + nz], [post.x - tx + nx, y + high + 0.22, post.z - tz + nz]];
          const t = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
          // wound to face the side the blade is pushed out to
          for (const k of [0, 1, 2, 0, 2, 3]) { blades.pos.push(...p[k]); blades.uv.push(...t[k]); }
        }
      }
    }
    const group = new THREE.Group();
    if (!posts.length) return group;
    const pole = new THREE.Mesh(mergeGeometries(posts), new THREE.MeshStandardMaterial({ color: 0x51565b, roughness: 0.45, metalness: 0.7 }));
    const map = once(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(blades.pos, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(blades.uv, 2));
    geometry.computeVertexNormals();
    const plate = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.4, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 }));
    pole.castShadow = plate.castShadow = true;
    group.add(pole, plate);
    for (const p of posts) p.dispose();
    this.count = posts.length;
    return group;
  }
}
