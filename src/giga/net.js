// The roads of one square as traffic sees them: interstates as two carriageways,
// cut and joined wherever something meets them, with the ramps between. What comes
// back is [drive, width, oneway, name, [x, z...], pavement, main, more], where `more`
// says which corner each end belongs to, and what sort of road it is.
import { clip } from './clip.js';
import { beside, ramps, exitName, SIDE, CARRIAGE, RAMP, RUN } from './junctions.js';
import { Decks, downs, edges, aloft, upAt, FLAT } from './decks.js';

export const PACE = { quick: 30, ramp: 14, highway: 23, country: 19 };       // metres a second

const near2 = (p, q, d) => Math.abs(p[0] - q[0]) < d && Math.abs(p[1] - q[1]) < d;

// how far along a line the nearest spot to `p` is, and how far off
function project(pts, p) {
  let best = 1e9, at = 0, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, l = Math.hypot(dx, dz) || 1e-6, t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (l * l))), d = Math.hypot(p[0] - ax - dx * t, p[1] - az - dz * t);
    if (d < best) { best = d; at = run + l * t; }
    run += l;
  }
  return { off: best, s: at, long: run };
}

// a line cut at the lengths `cuts` along it, each { s, join }
function sever(pts, cuts, a, b) {
  const out = []; cuts = cuts.sort((p, q) => p.s - q.s).filter((c, i, l) => !i || c.s - l[i - 1].s > 1.5);
  let run = [pts[0]], s = 0, join = a, n = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    while (n < cuts.length && cuts[n].s <= s + l + 1e-6) { const c = cuts[n++], t = l ? Math.min(1, Math.max(0, (c.s - s) / l)) : 0, m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; if (!near2(run.at(-1), m, 0.02)) run.push(m); if (run.length > 1) out.push({ pts: run, a: join, b: c.join, cut: [out.length > 0, true] }); run = [m]; join = c.join; }
    if (!near2(run.at(-1), q, 0.02)) run.push(q);
    s += l;
  }
  if (run.length > 1) out.push({ pts: run, a: join, b, cut: [out.length > 0, false] });
  return out;
}

const none = new Decks();
// `drops`: the exits in towns near by, `decks`: where an interstate is up in the air (decks.js)
export function net({ towns, roads, streets, over, drops = [], decks = none, x0, z0, size, fx, fz }) {
  const out = [], heavy = [], light = streets.map((s) => ({ pts: [[s.a.x, s.a.z], [s.b.x, s.b.z]], s, cuts: [] }));
  const put = (pts, width, oneway, name, walk, main, more) => { if (pts.length > 1) out.push([1, +width.toFixed(1), oneway, name.toUpperCase(), pts.flatMap(([x, z]) => [x - fx, z - fz]), walk, main, more && { ...more, a: more.a && [more.a[0] - fx, more.a[1] - fz], b: more.b && [more.b[0] - fx, more.b[1] - fz] }]); };

  const lines = new Map(roads.map((r) => [r, decks.line(r)]));
  for (const r of roads) for (const run of clip(r.pts, x0, z0, size)) {
    const { road, i } = r, deck = lines.get(r), h = { road, i, pts: run, cuts: [], a: null, b: null, deck }; heavy.push(h);
    const cut = (p, join) => { const { off, s, long } = project(run, p); if (off < 3 && s > 0.5 && s < long - 0.5) h.cuts.push({ s, join }); };
    if (deck) for (const p of edges(deck)) cut(p, null);
    for (const j of drops) if (Math.abs(j.x - run[0][0]) < 2600 && Math.abs(j.z - run[0][1]) < 2600) { if (road.id === j.big) { downs(j, towns); for (const p of j.spots) cut(p, null); } else if (road.id === j.small) for (const p of [j.right, j.left]) cut(p, p); }
    // which way the road is heading at its own marks: the same from both sides of them
    const f = road.flat, n = f.length / 2, mark = (k) => [f[k * 2], f[k * 2 + 1]], head = (k) => { const p = mark(Math.max(0, k - 1)), q = mark(Math.min(n - 1, k + 1)), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
    h.first = near2(run[0], mark(i), 0.5) && head(i); h.last = near2(run.at(-1), mark(i + 1), 0.5) && head(i + 1);
    if (!road.kind) { if (h.first && towns.forks.has(mark(i).join())) h.a = mark(i); if (h.last && towns.forks.has(mark(i + 1).join())) h.b = mark(i + 1); }
    for (const j of over) {
      if (Math.abs(j.x - run[0][0]) > 2600 || Math.abs(j.z - run[0][1]) > 2600) continue;
      const spots = road.id === j.big ? [j.lo, j.hi] : road.id === j.small ? [RUN, -RUN].map((d) => [j.x + j.gx * d, j.z + j.gz * d]) : [];
      for (const p of spots) { const { off, s, long } = project(run, p); if (off < 3 && s > 0.5 && s < long - 0.5) h.cuts.push({ s, join: null }); }
    }
  }

  // the avenues, where ramps come down to them
  for (const j of drops) if (j.small < 0) for (const p of [j.right, j.left]) for (const l of light) { const [[ax, az], [bx, bz]] = l.pts; if (Math.min(ax, bx) > p[0] + 3 || Math.max(ax, bx) < p[0] - 3 || Math.min(az, bz) > p[1] + 3 || Math.max(az, bz) < p[1] - 3) continue; const { off, s, long } = project(l.pts, p); if (off < 1.5 && s > 1 && s < long - 1) l.cuts.push({ s, join: p }); }

  // where they cross on the level
  const corners = new Map(), cell = (x, z) => Math.floor(x / 60) * 65536 + Math.floor(z / 60);
  for (const { s } of light) for (const c of [s.a, s.b]) corners.set(cell(c.x, c.z), [...(corners.get(cell(c.x, c.z)) || []), c]);
  const corner = (x, z) => { let best = null, far = 22; for (const a of [-60, 0, 60]) for (const b of [-60, 0, 60]) for (const c of corners.get(cell(x + a, z + b)) || []) { const d = Math.hypot(c.x - x, c.z - z); if (d < far) { far = d; best = c; } } return best; };
  const box = (l) => { let a = 1e12, b = 1e12, c = -1e12, d = -1e12; for (const [x, z] of l.pts) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } l.box = [a, b, c, d]; }; heavy.forEach(box); light.forEach(box);
  const meet = (h, l) => {
    if (h.box[0] > l.box[2] || h.box[2] < l.box[0] || h.box[1] > l.box[3] || h.box[3] < l.box[1]) return;
    let s = 0;
    for (let i = 1; i < h.pts.length; i++) {
      const [ax, az] = h.pts[i - 1], rx = h.pts[i][0] - ax, rz = h.pts[i][1] - az, lr = Math.hypot(rx, rz); let t2 = 0;
      for (let k = 1; k < l.pts.length; k++) {
        const [cx, cz] = l.pts[k - 1], sx = l.pts[k][0] - cx, sz = l.pts[k][1] - cz, ls = Math.hypot(sx, sz), q = rx * sz - rz * sx;
        if (Math.abs(q) > 0.25 * lr * ls) {
          const t = ((cx - ax) * sz - (cz - az) * sx) / q, u = ((cx - ax) * rz - (cz - az) * rx) / q;
          if (t >= 0 && t < 1 && u >= 0 && u < 1) {
            const x = ax + rx * t, z = az + rz * t;
            // one goes under the other
            if ((h.deck && (l.s || l.road.kind) && upAt(h.deck, x, z).up > 0.6) || (l.deck && h.road.kind && upAt(l.deck, x, z).up > 0.6)) { t2 += ls; continue; }
            if (!over.some((j) => Math.hypot(j.x - x, j.z - z) < 60)) {
              const at = l.s && corner(x, z), join = at ? [at.x, at.z] : [x, z];
              h.cuts.push({ s: s + lr * t, join });
              if (!at) l.cuts.push({ s: t2 + ls * u, join });
            }
          }
        }
        t2 += ls;
      }
      s += lr;
    }
  };
  for (let i = 0; i < heavy.length; i++) { for (let k = i + 1; k < heavy.length; k++) if (heavy[k].road.id !== heavy[i].road.id && !(heavy[i].road.kind === 0 && heavy[k].road.kind === 0 && heavy[i].i === heavy[k].i && near2(heavy[i].pts[0], heavy[k].pts[0], 1))) meet(heavy[i], heavy[k]); for (const l of light) meet(heavy[i], l); }

  for (const h of heavy) {
    const { road } = h, pieces = sever(h.pts, h.cuts, h.a, h.b);
    for (const p of pieces) {
      if (road.kind) {
        const m = p.pts[p.pts.length >> 1], q = p.pts[(p.pts.length >> 1) - 1], air = over.some((j) => j.small === road.id && Math.hypot(j.x - (m[0] + q[0]) / 2, j.z - (m[1] + q[1]) / 2) < RUN - 12);
        put(p.pts, road.width, 0, road.name, 0, 1, { a: p.a, b: p.b, air, pace: road.kind === 1 ? PACE.highway : PACE.country });
        continue;
      }
      for (const way of [1, -1]) {
        const line = beside(p.pts, SIDE * way);
        if (h.first && !p.cut[0]) line[0] = [p.pts[0][0] - h.first[1] * SIDE * way, p.pts[0][1] + h.first[0] * SIDE * way];
        if (h.last && !p.cut[1]) line[line.length - 1] = [p.pts.at(-1)[0] - h.last[1] * SIDE * way, p.pts.at(-1)[1] + h.last[0] * SIDE * way];
        if (way < 0) line.reverse();
        const n = p.pts.length >> 1, air = !!h.deck && aloft(h.deck, (p.pts[n][0] + p.pts[n - 1][0]) / 2, (p.pts[n][1] + p.pts[n - 1][1]) / 2);
        put(line, CARRIAGE, 1, road.name, 0, 1, { a: way > 0 ? p.a : p.b, b: way > 0 ? p.b : p.a, air, quick: true, pace: PACE.quick });
      }
    }
  }
  for (const l of light) for (const p of sever(l.pts, l.cuts, null, null)) put(p.pts, l.s.width, 0, l.s.name, l.s.walk, l.s.main ? 1 : 0, p.a || p.b ? { a: p.a, b: p.b } : undefined);
  // the ramps go with the square their bridge is in
  for (const j of over) if (j.x >= x0 && j.x < x0 + size && j.z >= z0 && j.z < z0 + size) for (const r of ramps(j)) put(r.pts, RAMP, 1, exitName(j), 0, 0, { a: r.from, b: r.to, ramp: true, pace: PACE.ramp });
  // and where the interstate is the one that is up: as far as the ground, and then along it
  for (const j of drops) if (j.x >= x0 && j.x < x0 + size && j.z >= z0 && j.z < z0 + size) for (const r of downs(j, towns)) {
    const n = r.list.findIndex((p) => p.u === FLAT), more = (a, b, air) => ({ a, b, air, ramp: true, pace: PACE.ramp }), name = exitName(j);
    put(r.pts.slice(0, n + 1), RAMP, 1, name, 0, 0, more(r.from, null, r.off)); put(r.pts.slice(n), RAMP, 1, name, 0, 0, more(null, r.to, !r.off));
  }
  return out;
}

// an interstate where New York's own streets are: `from` is the street it starts out of
export const carriages = (run, name, from) => [1, -1].map((way) => {
  const line = beside(run, SIDE * way); if (way < 0) line.reverse();
  return [1, CARRIAGE, 1, name, line.flat(), 0, 1, { [way > 0 ? 'a' : 'b']: from || undefined, quick: true, pace: PACE.quick }];
});
