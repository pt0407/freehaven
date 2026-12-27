// Keeps frames even. Work that can wait (building what is coming up, dressing a
// passer-by, inking the map) asks here how long it may take: what this frame has
// left of its share, more when the machine is ahead and a sliver when it is not.
// Big jobs are generators, taken a step at a time.
export class Pace {
  constructor() {
    this.target = 1000 / 120;
    this.start = 0;
    this.used = 0;             // spent by jobs so far this frame
    this.usual = 3;            // what a frame costs without them, smoothed
    this.late = 0;             // how far behind the screen the last frames were
    this.jobs = [];            // { name, work, urgent }
    this.worst = new Map();    // name -> longest single step, for looking into stutters
  }

  // `gap` is the time since the frame before, in milliseconds
  begin(ultra, gap = 0) {
    this.target = 1000 / (ultra ? 60 : 120);
    this.start = performance.now();
    this.used = 0;
    this.late += (Math.max(0, Math.min(3, gap / this.target - 1)) - this.late) * 0.1;
  }

  end() {
    const own = performance.now() - this.start - this.used;
    this.usual += (Math.min(own, 30) - this.usual) * 0.1;
  }

  // milliseconds a job may take now
  left(most = 4) {
    const room = this.target * 0.7 - this.usual - this.used;
    return Math.max(0.5, Math.min(most, this.late > 0.35 ? room * 0.5 : room));
  }

  // runs `work` and remembers how long it took
  timed(name, work) {
    const t = performance.now(), out = work(), took = performance.now() - t;
    this.used += took;
    if (took > (this.worst.get(name) || 0)) this.worst.set(name, took);
    return out;
  }

  // one at a time, first come first served; a second under the same name replaces it
  queue(name, work) {
    const i = this.jobs.findIndex((j) => j.name === name);
    if (i >= 0) this.jobs[i].work = work;
    else this.jobs.push({ name, work });
  }

  busy(name) { return this.jobs.some((j) => j.name === name); }

  run() {
    const until = performance.now() + this.left(2.5);
    while (this.jobs.length && performance.now() < until) {
      const job = this.jobs[0];
      if (this.timed(job.name, () => job.work.next().done)) this.jobs.splice(this.jobs.indexOf(job), 1);
    }
  }
}

export const pace = new Pace();

// a mesh that will never change again: once it is on the graphics chip, let go
// of the copy in memory
function letGo() { this.array = null; }
export function settled(geometry) {
  for (const a of Object.values(geometry.attributes)) a.onUpload(letGo);
  geometry.index?.onUpload(letGo);
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry;
}
