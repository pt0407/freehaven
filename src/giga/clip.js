// a line of [x, z] points cut to a square: the lengths of it that lie inside
export function clip(pts, x0, z0, size) {
  const out = [], put = (run) => { if (run.length > 1) out.push(run); };
  let run = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    let t0 = 0, t1 = 1;
    for (const m of [0, 1]) {
      const lo = m ? z0 : x0, d = b[m] - a[m];
      if (Math.abs(d) < 1e-9) { if (a[m] < lo || a[m] >= lo + size) t1 = -1; } else { const p = (lo - a[m]) / d, q = (lo + size - a[m]) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    }
    if (t1 <= t0) { put(run); run = []; continue; }
    const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    if (t0 > 0 || !run.length) { put(run); run = [at(t0)]; }
    run.push(at(t1));
    if (t1 < 1) { put(run); run = []; }
  }
  put(run);
  return out;
}
